/**
 * Unified All-32-Team + NFL Hub Edge Worker & Static Assets Middleware
 * (`*.joshal.com` -> `nfl-teams.pages.dev`, `nfl.joshal.com` -> `nfl-joshal.pages.dev`)
 *
 * Design Guarantees:
 * 1. Explicit 32-Team Subdomain Routing (`49ers.joshal.com` .. `vikings.joshal.com`) AND NFL Team Hub
 *    routing (`nfl.joshal.com/` -> 32-team portal, `nfl.joshal.com/?team=<slug>` -> full team app in
 *    same-origin standalone PWA mode, `nfl.joshal.com/key-sync` -> hermetic API key vault).
 *    NEVER intercepts `www.joshal.com`, `workouts.joshal.com`, or arbitrary non-NFL `joshal.com` subdomains.
 * 2. Zero-FOUC Edge Rendering via `HTMLRewriter`: streams per-team `<title>`, WCAG CSS vars,
 *    `apple-touch-icon.png`, header crest SVG, and dynamic `/manifest.json` (`start_url: "/"`, concise
 *    `short_name` nickname for Safari/Chrome Home Screen shortcuts) per subdomain — and identical team
 *    rendering (plus unobtrusive `#nflHubBackBtn`) on `nfl.joshal.com/?team=<slug>`.
 * 3. Dedicated `GEMINI_NFL_API_KEY` (`joshalbox@gmail.com`) — zero tokens drawn from `joshal7@gmail.com` —
 *    with Priority #0 SF Daily Quota Reservation (`SF_RESERVED_DAILY_CALLS = 6`) and transparent KV-miss
 *    upstream relay from `nfl-joshal` to `nfl-teams.pages.dev` when secrets aren't duplicated.
 * 4. 100% Card-Free Cloudflare Pages Free + KV Free (`<150 writes/day` vs. `1,000/day` cap, ZERO R2):
 *    short-TTL `/api/live-wire` (60s) and `/api/gameday-inactives` (120s) cache in unlimited `caches.default`.
 * 5. Strict BYOK Enforcement for Interactive AI: `/api/analyze` and `/api/podcast` reject unauthenticated
 *    public requests (`401`) unless private `GROUP_PASSCODE` matches — users run Auto Pods & Deep Analysis
 *    directly from their browser on their own free Gemini key.
 */

import {
  OFFICIAL_TEAM_X_HANDLES,
  TEAM_BY_SLUG,
  TEAM_REGISTRY,
  buildNflHubManifest,
  buildTeamCssVarsStyleBlock,
  getTeamByAbbr,
  hasCrossOpponentCoachLeak,
  hasCrossTeam49ersLeak,
  isNflHubHost,
  isOfficialTeamHost,
  normalizeAnyTeamAbbr,
  resolveExplicitQueryTeam
} from '../src/config/teamRegistry.js';
import {
  NATIONAL_FILM_ANALYTICS_RSS_FEEDS,
  NATIONAL_NEWS_ARTICLE_RSS_FEEDS,
  NATIONAL_YOUTUBE_FEEDS,
  TEAM_CURATED_YOUTUBE_CHANNELS_BY_ABBR,
  buildYouTubeFeedUrl,
  extractRssCanonicalLink,
  extractRssChannelTzOffset,
  extractRssHeroImageUrl,
  extractRssPubDateRaw,
  parseRssPubDateMs,
  resolveTeamBeatRssFeeds
} from '../scripts/lib/teamMediaFeeds.mjs';
import {
  buildCrossTeamReturnHref,
  parseCrossTeamReturnFromSearch
} from '../src/services/crossTeamLinkService.js';
import {
  canonicalInjuryPlayerKey,
  parseNflComLeagueInjuryReportHtml,
  parseOfficialClubInjuryReportHtml
} from '../src/engine/injuryProbabilityModel.js';
import {
  PRIMARY_GEMINI_REASONING_MODEL,
  buildGeminiThinkingConfig,
  resolveGeminiThinkingLevelLabel
} from '../src/engine/geminiStudioPrompts.js';
import {
  fetchLeaguePowerRankingsPayloads,
  parseCbsSportsHtml,
  parseEspnFpiJson,
  parseEspnPanelArticle,
  parseInpredictableHtml,
  parseNfeloHtml,
  parseRbsdmRatingsJson
} from '../src/engine/powerRankingsLiveFetcher.js';
import {
  DEFAULT_GEMINI_QUOTA_CONFIG,
  DEFAULT_LITE_FALLBACK_MODELS,
  GEMINI_CATALOG_SCHEMA_VERSION,
  createSerializedQuotaMutex,
  estimateGeminiCallTokens,
  getActivePremierModel,
  getQuotaPacificDateKey,
  isModelEligibleForFreeOverflow,
  isModernFrontierElementModel,
  isSearchGroundingAllowed,
  markSearchGroundingUnavailableToday,
  mergeGeminiQuotaStates,
  normalizeGeminiQuotaState,
  recordGeminiCallOutcome,
  refreshGeminiModelCatalogIfDue,
  reserveGeminiQuotaSlot,
  selectBestAvailableModel,
  shouldRetryWithoutSearchAfterError
} from '../src/engine/geminiQuotaManager.js';

const withWorkerQuotaLock = createSerializedQuotaMutex();
import {
  AMBIGUOUS_PLAYER_SURNAMES,
  TEAM_CANONICAL_HASHTAGS,
  decodeHtmlEntities,
  extractXSyndicationMedia,
  isAllowedInlineVideoStreamUrl,
  isCommercialFantasyOrBettingFiller,
  isLeagueWideFilmAnalyticsTweet,
  isPaywalledSubstackOrNewsletterEntry,
  isPromotionalAdvertisement,
  isStaleSeasonHeadline,
  normalizeMultilineSocialText,
  stripHtmlAndDecodeEntities
} from '../src/engine/linkIntegrity.js';
import {
  extractXEntityInlineLinks,
  isOpposingTeamOnlyInjuryOrRosterStory,
  isOpposingTeamSubjectLead
} from '../src/engine/breakingClassifier.js';
import { runConditionalFlashLiteGroundingGate } from '../src/engine/groundingValidator.js';
import { formatVideoDurationDisplay } from '../src/engine/digestExperienceEngine.js';
import {
  NFL_TEAM_OFFICIAL_RSS_URLS,
  ESPN_NFL_TEAM_IDS,
  discoverOfficialClubInactivesRssItem,
  parseOfficialClubInactivesArticle,
  parseRotoWireInactivesHtml,
  parseEspnCoreEventRosterInactives
} from '../src/engine/gameDayRosterEngine.js';
import {
  INACTIVES_RESPONSE_SCHEMA,
  MAX_TRIAGE_BATCH_SIZE,
  MAX_TRIAGE_TEXT_CHARS,
  POWER_RANKINGS_FALLBACK_SCHEMA,
  SEMANTIC_TRIAGE_SCHEMA_VERSION,
  TRIAGE_RESPONSE_SCHEMA,
  buildInactivesExtractionPrompt,
  buildPowerRankingsFallbackPrompt,
  buildSemanticTriageSystemPrompt,
  buildSemanticTriageUserPrompt,
  computeTriageItemHash,
  normalizeInactivesExtraction,
  safeParseFirstJson,
  validateAndNormalizeTriageBatch
} from '../src/engine/semanticTriageEngine.js';
import {
  IR_RETURN_OUTLOOK_RESPONSE_SCHEMA,
  IR_RETURN_OUTLOOK_SCHEMA_VERSION,
  buildIrReturnOutlookSystemPrompt,
  buildIrReturnOutlookUserPrompt,
  computeIrOutlookInputHash,
  validateAndNormalizeIrReturnOutlook
} from '../src/engine/irReturnRankingEngine.js';
import { buildKeySyncCspHeader } from '../src/services/sharedApiKeyStore.js';

const ALLOWED_SHORTENER_HOST_RE =
  /^(?:www\.)?(?:dlvr\.it|bit\.ly|tinyurl\.com|t\.co|ow\.ly|buff\.ly|ift\.tt|trib\.al|goo\.gl|es\.pn|on\.nfl\.com|nbcnews\.to|sbn\.to)$/i;

function stripEdgeTrackingParams(raw) {
  try {
    const u = new URL(raw);
    for (const k of [...u.searchParams.keys()]) {
      if (/^(?:utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref_src$|ref_url$|_osource$)/i.test(k)) {
        u.searchParams.delete(k);
      }
    }
    return u.toString();
  } catch {
    return raw;
  }
}

const SF_RESERVED_DAILY_CALLS = 8;
const DAILY_LEAGUE_SOFT_BUDGET = 48;
const UPSTREAM_AI_PAGES_ORIGIN = 'https://nfl-teams.pages.dev';
const ALLOWED_VIDEO_HOSTS = [
  'video.twimg.com',
  'media.video-cdn.espn.com',
  'cdn.espn.com',
  'a.espncdn.com',
  's.espncdn.com',
  'media.tenor.com',
  'c.tenor.com',
  'video.bsky.app'
];

function getRequestHost(request, url) {
  return String(request.headers.get('Host') || url.hostname || '').toLowerCase().split(':')[0];
}

function resolveTeamForRequest(request, url) {
  const qHit = resolveExplicitQueryTeam(url.search);
  if (qHit) return qHit;
  const host = getRequestHost(request, url);
  const m = host.match(/^([a-z0-9-]+)\.joshal\.com$/);
  if (m && TEAM_BY_SLUG[m[1]]) {
    return TEAM_BY_SLUG[m[1]];
  }
  const origin = String(request.headers.get('Origin') || '');
  const om = origin.match(/^https:\/\/([a-z0-9-]+)\.joshal\.com$/i);
  if (om) {
    const sub = om[1].toLowerCase();
    if (TEAM_BY_SLUG[sub]) return TEAM_BY_SLUG[sub];
  }
  return TEAM_REGISTRY.SF;
}

function buildCorsHeaders(request, team = null) {
  const origin = String(request.headers.get('Origin') || '');
  const allowed =
    /^https:\/\/[a-z0-9-]+\.joshal\.com$/i.test(origin) ||
    /^https:\/\/(?:[a-z0-9-]+\.)?nfl-(?:teams|joshal)\.pages\.dev$/i.test(origin) ||
    /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin);
  const fallbackOrigin = team?.domain ? `https://${team.domain}` : 'https://49ers.joshal.com';
  return {
    'Access-Control-Allow-Origin': allowed ? origin : fallbackOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Group-Passcode, Range',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin, Host'
  };
}

async function fetchStaticAssetNoRedirect(env, pathname, request, fallbackPathname = '') {
  if (!env?.ASSETS) return null;
  const baseUrl = new URL(request.url);
  const tryPath = async targetPath => {
    const assetUrl = new URL(targetPath, baseUrl.origin);
    let res = await env.ASSETS.fetch(new Request(assetUrl.toString(), { method: request.method }));
    if (res && res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('Location');
      if (loc) {
        try {
          const nextUrl = new URL(loc, baseUrl.origin);
          if (nextUrl.origin === baseUrl.origin) {
            res = await env.ASSETS.fetch(new Request(nextUrl.toString(), { method: request.method }));
          }
        } catch {}
      }
    }
    return res;
  };
  let res = await tryPath(pathname);
  if ((!res || !res.ok) && fallbackPathname) {
    res = await tryPath(fallbackPathname);
  }
  return res;
}

async function maybeForwardHubAiPost(request, url, env, rawBodyText, cors) {
  const hasLocalKey = Boolean(String(env?.GEMINI_NFL_API_KEY || env?.GEMINI_API_KEY || '').trim());
  if (hasLocalKey) return null;
  if (request.headers.get('X-NFL-Hub-Forwarded') === '1') return null;
  if (!isNflHubHost(getRequestHost(request, url))) return null;
  try {
    const upstreamUrl = `${UPSTREAM_AI_PAGES_ORIGIN}${url.pathname}${url.search}`;
    const upRes = await fetch(upstreamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-NFL-Hub-Forwarded': '1'
      },
      body: rawBodyText,
      signal: AbortSignal.timeout(85000)
    });
    const text = await upRes.text();
    return new Response(text, {
      status: upRes.status,
      headers: {
        'Content-Type': upRes.headers.get('Content-Type') || 'application/json; charset=utf-8',
        ...cors
      }
    });
  } catch (err) {
    return jsonResp({ error: `Upstream AI relay failed: ${err?.message || String(err)}` }, 502, cors);
  }
}

function jsonResp(data, status = 200, cors = {}, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...cors,
      ...extraHeaders
    }
  });
}

function buildDynamicManifest(team) {
  return {
    name: team.brandName,
    short_name: team.shortTitle,
    description: `High-signal ${team.fullName} analytics, roster spider charts, cap simulator, injury models, playoff Monte Carlo, beat synthesis, and Autopodcast PWA.`,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: team.themes.dark.bgPrimary,
    theme_color: team.themes.dark.bgPrimary,
    orientation: 'portrait-primary',
    icons: [
      {
        src: './apple-touch-icon.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any maskable'
      },
      {
        src: team.assets.appIconSvg,
        sizes: '512x512',
        type: 'image/svg+xml',
        purpose: 'any maskable'
      }
    ]
  };
}

function rewriteHtmlForTeam(response, team, { isHubMode = false, requestUrl = null } = {}) {
  const cssVars = buildTeamCssVarsStyleBlock(team);
  const hubBootFlag = isHubMode ? 'window.__NFL_HUB_MODE__=true;' : '';
  const crossReturn = requestUrl ? parseCrossTeamReturnFromSearch(requestUrl.search, team) : null;
  const crossReturnLink = crossReturn
    ? buildCrossTeamReturnHref(crossReturn, { locationLike: requestUrl })
    : null;
  const themeColors = {
    light: team.themes?.light?.themeColor || '#F7F5F0',
    dark: team.themes?.dark?.themeColor || '#0B0D10'
  };
  const prefsKey = team.storageKeys?.prefs || 'joshal_49ers_hq_prefs_v1';
  const bootScript = `<script>window.__ACTIVE_TEAM_SLUG__=${JSON.stringify(team.slug)};window.__PLATFORM_API_ENABLED__=true;window.__TEAM_PREFS_KEY__=${JSON.stringify(prefsKey)};window.__TEAM_THEME_COLORS__=${JSON.stringify(themeColors)};${hubBootFlag}</script><style id="teamThemeOverrides">${cssVars}</style>`;

  const headers = new Headers(response.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', crossReturnLink ? 'private, no-store' : 'public, max-age=0, must-revalidate');
  headers.set('Vary', 'Host');
  const baseResponse = new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });

  return new HTMLRewriter()
    .on('html', {
      element(el) {
        if (isHubMode) {
          el.setAttribute('data-nfl-hub', 'true');
        }
        if (crossReturnLink) {
          el.setAttribute('data-cross-team-return', crossReturnLink.originTeam.slug);
        }
      }
    })
    .on('title', {
      element(el) {
        el.setInnerContent(`${team.brandName} — ${team.domain}`);
      }
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute(
          'content',
          `High-signal ${team.fullName} facts, All-22 film synthesis, player spider charts, CBA cap simulator, injury play-probability models, Monte Carlo playoff odds, and Autopodcast Studio.`
        );
      }
    })
    .on('meta[name="apple-mobile-web-app-title"], meta[name="application-name"]', {
      element(el) {
        el.setAttribute('content', isHubMode ? 'NFL' : team.shortTitle);
      }
    })
    .on('meta[name="theme-color"]', {
      element(el) {
        el.setAttribute('content', team.themes.light.themeColor);
      }
    })
    .on('link[rel="icon"]', {
      element(el) {
        el.setAttribute('href', team.assets.appIconSvg);
      }
    })
    .on('link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"]', {
      element(el) {
        if (isHubMode) {
          el.setAttribute('href', './nfl-apple-touch-icon.png');
          return;
        }
        const sz = el.getAttribute('sizes');
        el.setAttribute('href', sz === '180x180' ? team.assets.appleTouchIcon180Png : './apple-touch-icon.png');
      }
    })
    .on('head', {
      element(el) {
        el.append(bootScript, { html: true });
      }
    })
    .on('#nflHubBackBtn', {
      element(el) {
        if (crossReturnLink) {
          el.removeAttribute('hidden');
          el.setAttribute('href', crossReturnLink.href);
          el.setAttribute('aria-label', `Back to ${crossReturnLink.originTeam.brandName}`);
          el.setAttribute('title', `Back to ${crossReturnLink.originTeam.nickname}`);
          el.setAttribute('data-cross-team-back', crossReturnLink.originTeam.slug);
          if (crossReturnLink.isCrossOrigin) {
            el.setAttribute('data-nfl-key-handoff', '1');
          }
        } else if (isHubMode) {
          el.removeAttribute('hidden');
        }
      }
    })
    .on('img.brand-medallion', {
      element(el) {
        el.setAttribute('src', team.assets.crestSvg);
        el.setAttribute('alt', team.nickname);
      }
    })
    .on('#brandHomeTrigger', {
      element(el) {
        el.setAttribute('aria-label', `${team.brandName} Home`);
      }
    })
    .on('#headerTitleText', {
      element(el) {
        el.setInnerContent(team.brandName);
      }
    })
    .on('#sheetEyebrow', {
      element(el) {
        el.setInnerContent(`${team.nickname} Dossier`);
      }
    })
    .on('main#mainView .card-title', {
      element(el) {
        el.setInnerContent(`Initializing ${team.brandName} Intelligence…`);
      }
    })
    .transform(baseResponse);
}

async function trackActiveTeamVisit(env, team) {
  if (!env.SHARED_CACHE || !team?.abbr) return;
  const todayUtc = new Date().toISOString().slice(0, 10);
  const key = `team:last_seen:${team.abbr}`;
  try {
    const existing = await env.SHARED_CACHE.get(key);
    if (existing === todayUtc) return;
    await env.SHARED_CACHE.put(key, todayUtc, { expirationTtl: 60 * 60 * 24 * 14 });
  } catch {}
}

async function checkAndReserveDailyQuota(env, team) {
  if (!env.SHARED_CACHE) return { allowed: true };
  const dayKey = `quota:nfl:${new Date().toISOString().slice(0, 10)}`;
  const raw = Number((await env.SHARED_CACHE.get(dayKey)) || 0);
  if (team.abbr !== 'SF' && raw >= DAILY_LEAGUE_SOFT_BUDGET - SF_RESERVED_DAILY_CALLS) {
    return { allowed: false, reason: 'sf_priority_quota_reserved', usedToday: raw };
  }
  await env.SHARED_CACHE.put(dayKey, String(raw + 1), { expirationTtl: 60 * 60 * 28 });
  return { allowed: true, usedToday: raw + 1 };
}

function buildTeamEditorialSystemPrompt(team) {
  const isSf = team?.abbr === 'SF';
  const clubGuardrail = isSf
    ? "SF GROUNDING: HC Kyle Shanahan, OC Klay Kubiak, DC Raheem Morris. Former 49ers coaches Robert Saleh, Nick Sorensen, Steve Wilks, DeMeco Ryans, Mike McDaniel, and Klint Kubiak are NO LONGER on San Francisco's staff. Never attribute retired/departed players (Bryce Huff, Javon Hargrave, Charvarius Ward, Talanoa Hufanga, Aaron Banks, Leonard Floyd, Maliek Collins, Jordan Mason, Elijah Mitchell, Jauan Jennings, Arik Armstead, Chase Young, Randy Gregory) to the active 49ers roster unless explicitly active in the live snapshot."
    : `CLUB GROUNDING: Treat the provided live ${team.fullName} snapshot and live Google Search Grounding as your sole source of truth for current coaches, active roster, injuries, records, and stats.`;

  return `You are an independent Lead Football Intelligence Analyst for "${team.brandName}" (${team.fullName}).
UNHURRIED HIGH-THINKING MANDATE — PRIORITIZE ACCURACY & ANALYTICAL QUALITY OVER GENERATION TIME:
1. Never rely on stale pre-trained model weights for rosters, coaches, injuries, records, trades, or stats. Use the provided AUTHORITATIVE LIVE DATA SNAPSHOT first, supplemented with targeted Google Search Grounding only for brand-new external facts.
2. ${clubGuardrail}
3. FAIR, BALANCED & NON-HOMER ASSESSMENT: Evaluate ${team.fullName} with sober, league-wide objectivity using third-person team references ("${team.city}", "the ${team.nickname}", "they") — never first-person fan pronouns ("we/us/our"). Benchmark strengths against bottom-half NFL vulnerabilities, give full analytical weight to opponent coordinators and top units, and calibrate confidence strictly to the Vegas spread.
4. STRICT EDITORIAL CHARTER: Zero clickbait, zero sensationalism, zero fluff. Ground every point in verified stats, All-22 scheme mechanics (personnel groupings, coverage shells, pass-rush fronts, EPA/play, CPOE, RYOE), and CBA salary cap math when relevant.`;
}

function extractFirstValidJsonObject(rawText = '') {
  const s = String(rawText || '');
  let idx = s.indexOf('{');
  while (idx >= 0) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = idx; i < s.length; i += 1) {
      const ch = s[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          try {
            const parsed = JSON.parse(s.slice(idx, i + 1));
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
          } catch {
            // Try next `{` candidate
          }
          break;
        }
      }
    }
    idx = s.indexOf('{', idx + 1);
  }
  return null;
}

function isCacheableStructuredIntel(rawText = '', team = null, oppAbbr = '', { checkOpponentCoach = true } = {}) {
  const s = String(rawText || '').trim();
  if (s.length < 80) return false;
  if (team && hasCrossTeam49ersLeak(s, team, oppAbbr)) return false;
  if (checkOpponentCoach && team && oppAbbr && hasCrossOpponentCoachLeak(s, team, oppAbbr)) return false;
  return Boolean(extractFirstValidJsonObject(s));
}

function serializeWorkerCatalogSnapshot(state) {
  return {
    catalogSchemaVersion: state.catalogSchemaVersion || GEMINI_CATALOG_SCHEMA_VERSION,
    pools: state.pools,
    catalogUpdatedAtMs: state.catalogUpdatedAtMs,
    limitProbeUpdatedAtMs: state.limitProbeUpdatedAtMs || 0,
    limitRevalidatedAtMs: state.limitRevalidatedAtMs || 0,
    modelCatalogMeta: state.modelCatalogMeta || {},
    deprecatedModels: state.deprecatedModels || {},
    zeroQuotaModels: state.zeroQuotaModels || {},
    discoveredLimits: state.discoveredLimits || {},
    probedModels: state.probedModels || {},
    learnedRpdCaps: state.learnedRpdCaps || {},
    learnedRpdCapsUpdatedAtMs: state.learnedRpdCapsUpdatedAtMs || {}
  };
}

async function loadAndRefreshWorkerQuotaState(env, apiKey, { probeLimits = true } = {}) {
  const nowMs = Date.now();
  const ptDate = getQuotaPacificDateKey(nowMs);
  const kvKey = `gemini:quota:v3:${ptDate}`;
  const catalogKvKey = 'gemini:catalog:v3';
  let stored = null;
  let storedCatalog = null;
  if (env?.SHARED_CACHE) {
    try {
      [stored, storedCatalog] = await Promise.all([
        env.SHARED_CACHE.get(kvKey, 'json'),
        env.SHARED_CACHE.get(catalogKvKey, 'json')
      ]);
    } catch {}
  }
  const merged = normalizeGeminiQuotaState(
    {
      ...(stored || {}),
      ...(storedCatalog?.catalogSchemaVersion ? { catalogSchemaVersion: storedCatalog.catalogSchemaVersion } : {}),
      ...(storedCatalog?.pools ? { pools: storedCatalog.pools } : {}),
      ...(storedCatalog?.catalogUpdatedAtMs ? { catalogUpdatedAtMs: storedCatalog.catalogUpdatedAtMs } : {}),
      ...(storedCatalog?.limitProbeUpdatedAtMs ? { limitProbeUpdatedAtMs: storedCatalog.limitProbeUpdatedAtMs } : {}),
      ...(storedCatalog?.limitRevalidatedAtMs ? { limitRevalidatedAtMs: storedCatalog.limitRevalidatedAtMs } : {}),
      ...(storedCatalog?.modelCatalogMeta ? { modelCatalogMeta: storedCatalog.modelCatalogMeta } : {}),
      deprecatedModels: {
        ...(storedCatalog?.deprecatedModels || {}),
        ...(stored?.deprecatedModels || {})
      },
      zeroQuotaModels: {
        ...(storedCatalog?.zeroQuotaModels || {}),
        ...(stored?.zeroQuotaModels || {})
      },
      discoveredLimits: {
        ...(storedCatalog?.discoveredLimits || {}),
        ...(stored?.discoveredLimits || {})
      },
      probedModels: {
        ...(storedCatalog?.probedModels || {}),
        ...(stored?.probedModels || {})
      },
      learnedRpdCaps: {
        ...(storedCatalog?.learnedRpdCaps || {}),
        ...(stored?.learnedRpdCaps || {})
      },
      learnedRpdCapsUpdatedAtMs: {
        ...(storedCatalog?.learnedRpdCapsUpdatedAtMs || {}),
        ...(stored?.learnedRpdCapsUpdatedAtMs || {})
      }
    },
    nowMs
  );
  const refreshed = await refreshGeminiModelCatalogIfDue(merged, apiKey, {
    nowMs,
    probeLimits,
    timeoutMs: 6000
  });
  if (refreshed.refreshed && env?.SHARED_CACHE) {
    await env.SHARED_CACHE.put(
      catalogKvKey,
      JSON.stringify(serializeWorkerCatalogSnapshot(refreshed.state)),
      { expirationTtl: 60 * 60 * 24 * 8 }
    ).catch(() => {});
  }
  return { state: refreshed.state, kvKey, catalogKvKey };
}

async function saveWorkerQuotaState(env, kvKey, catalogKvKey, state) {
  if (!env?.SHARED_CACHE || !state) return;
  try {
    await Promise.all([
      env.SHARED_CACHE.put(kvKey, JSON.stringify(state), { expirationTtl: 60 * 60 * 28 }),
      env.SHARED_CACHE.put(
        catalogKvKey,
        JSON.stringify(serializeWorkerCatalogSnapshot(state)),
        { expirationTtl: 60 * 60 * 24 * 8 }
      )
    ]);
  } catch {}
}

async function callGeminiSinglePass(
  env,
  {
    systemPrompt,
    userPrompt,
    thinkingLevel = 'XHIGH',
    jsonMode = false,
    responseSchema = null,
    useGoogleSearch = true,
    pool = 'premier',
    preferredModels = null,
    team = null,
    maxOutputTokens = 2048,
    temperature = 0.18
  }
) {
  const apiKey = String(env.GEMINI_NFL_API_KEY || env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return { ok: false, status: 503, error: 'GEMINI_NFL_API_KEY not configured' };

  const isPriorityTeam = team?.abbr === 'SF';
  const estTokens = estimateGeminiCallTokens(userPrompt, systemPrompt, maxOutputTokens);
  // Keep latency-sensitive Pool 2 (`lite`) triage calls fast: never block them on a 24h Premier limit probe!
  const { state: quotaState, kvKey, catalogKvKey } = await loadAndRefreshWorkerQuotaState(env, apiKey, {
    probeLimits: pool !== 'lite'
  });

  const attempted = new Set();
  let lastError = 'All Gemini cascade tiers exhausted or reserved';
  let stateDirty = false;

  // Worker prefers 3.5-flash-lite first on Pool 2 (`lite`), while GitHub Actions prefers 3.1-flash-lite first,
  // preventing CI-vs-Edge RPM contention across all 32 teams.
  const basePoolModels = (() => {
    const dynamicPool = quotaState.pools?.[pool] || [PRIMARY_GEMINI_REASONING_MODEL];
    if (Array.isArray(preferredModels) && preferredModels.length > 0) {
      const ordered = preferredModels.filter(m => dynamicPool.includes(m));
      const rest = dynamicPool.filter(m => !ordered.includes(m));
      return [...ordered, ...rest];
    }
    if (pool === 'lite') {
      const edgePreferred = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'].filter(m =>
        dynamicPool.includes(m)
      );
      const rest = dynamicPool.filter(m => !edgePreferred.includes(m));
      return [...edgePreferred, ...rest];
    }
    return dynamicPool;
  })();

  try {
    for (let step = 0; step < 6; step += 1) {
      const poolList = basePoolModels.filter(m => !attempted.has(m));
      if (poolList.length === 0) break;

      const slotRes = await withWorkerQuotaLock(async () => {
        const picked = selectBestAvailableModel(quotaState, {
          pool,
          isPriorityTeam,
          estimatedTokens: estTokens,
          nowMs: Date.now(),
          config: DEFAULT_GEMINI_QUOTA_CONFIG,
          preferredModels: poolList
        });
        if (!picked.ok || !picked.modelId) return { ok: false, reason: picked.reason };
        if (picked.waitMs > 16_000) return { ok: false, skipModel: picked.modelId };
        if (picked.waitMs > 0) await new Promise(r => setTimeout(r, picked.waitMs));
        const reservationId = reserveGeminiQuotaSlot(quotaState, {
          modelId: picked.modelId,
          estimatedTokens: estTokens,
          nowMs: Date.now()
        });
        return { ok: true, modelId: picked.modelId, reservationId };
      });
      if (!slotRes.ok) {
        if (slotRes.skipModel) {
          attempted.add(slotRes.skipModel);
          continue;
        }
        lastError = slotRes.reason || lastError;
        break;
      }

      const model = slotRes.modelId;
      let activeReservationId = slotRes.reservationId;
      attempted.add(model);

      const primaryThinking =
        String(thinkingLevel || '').toUpperCase() === 'OMIT'
          ? null
          : buildGeminiThinkingConfig(model, { preferredThinkingLevel: thinkingLevel });
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const trySearchFirst = Boolean(
        useGoogleSearch && !jsonMode && isSearchGroundingAllowed(quotaState, Date.now())
      );

      const attempts = [];
      if (trySearchFirst) {
        attempts.push({ withSearch: true, thinkingConfig: primaryThinking });
        attempts.push({ withSearch: false, thinkingConfig: primaryThinking });
      } else {
        attempts.push({ withSearch: false, thinkingConfig: primaryThinking });
      }
      if (primaryThinking?.thinkingLevel === 'XHIGH') {
        attempts.push({ withSearch: false, thinkingConfig: { thinkingLevel: 'HIGH' } });
      } else if (pool === 'lite' && primaryThinking) {
        attempts.push({ withSearch: false, thinkingConfig: null });
      }

      let searchFailedQuota = false;
      for (let idx = 0; idx < attempts.length; idx++) {
        const { withSearch, thinkingConfig } = attempts[idx];
        const attemptTimeoutMs = withSearch
          ? 15000
          : pool === 'lite'
            ? 12000
            : thinkingConfig?.thinkingLevel === 'XHIGH'
              ? 55000
              : 28000;
        try {
          const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              ...(withSearch ? { tools: [{ google_search: {} }] } : {}),
              generationConfig: {
                temperature,
                maxOutputTokens,
                ...(jsonMode && !withSearch ? { responseMimeType: 'application/json' } : {}),
                ...(jsonMode && !withSearch && responseSchema ? { responseSchema } : {}),
                ...(thinkingConfig ? { thinkingConfig } : {})
              },
              contents: [{ role: 'user', parts: [{ text: String(userPrompt).slice(0, 24000) }] }]
            }),
            signal: AbortSignal.timeout(attemptTimeoutMs)
          });
          if (!res.ok) {
            const errBody = await res.text().catch(() => '');
            const errSnippet = errBody.slice(0, 180);
            lastError = `${model} (${withSearch ? 'search' : 'direct'}, HTTP ${res.status}): ${errSnippet || res.statusText}`;
            recordGeminiCallOutcome(quotaState, {
              modelId: model,
              status: res.status,
              ok: false,
              estimatedTokens: estTokens,
              isPriorityTeam,
              usedSearch: withSearch,
              errorBody: errBody,
              headers: res.headers,
              reservationId: activeReservationId,
              nowMs: Date.now()
            });
            activeReservationId = null;
            stateDirty = true;
            const canRetryWithoutSearch =
              withSearch &&
              shouldRetryWithoutSearchAfterError(res.status, errBody, res.headers, {
                allowTransientServerFallback: true
              });
            if (canRetryWithoutSearch && (res.status === 429 || res.status === 403)) {
              searchFailedQuota = true;
            }
            if (canRetryWithoutSearch) continue;
            if (!withSearch && res.status === 400 && thinkingConfig?.thinkingLevel === 'XHIGH') continue;
            break;
          }
          const json = await res.json();
          const parts = json?.candidates?.[0]?.content?.parts || [];
          const text = parts.filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('').trim();
          if (!text) continue;
          const actualTokens = Number(json?.usageMetadata?.totalTokenCount) || estTokens;
          recordGeminiCallOutcome(quotaState, {
            modelId: model,
            status: 200,
            ok: true,
            actualTokens,
            estimatedTokens: estTokens,
            isPriorityTeam,
            usedSearch: withSearch,
            headers: res.headers,
            reservationId: activeReservationId,
            nowMs: Date.now()
          });
          activeReservationId = null;
          if (trySearchFirst && !withSearch && searchFailedQuota) {
            // Only disable search for rest of PT day on genuine 429/403 quota/permission failures (not transient 500/timeouts!)
            markSearchGroundingUnavailableToday(quotaState, Date.now());
          }
          stateDirty = true;
          return {
            ok: true,
            modelUsed: model,
            thinkingLevelUsed:
              thinkingConfig?.thinkingLevel || resolveGeminiThinkingLevelLabel(model, thinkingLevel),
            grounded: withSearch,
            rawText: text
          };
        } catch (err) {
          lastError = `${model} (${withSearch ? 'search' : 'direct'}): ${err?.message || String(err)}`;
          if (withSearch || thinkingConfig?.thinkingLevel === 'XHIGH') continue;
          break;
        }
      }
    }
    // Paid Tier 1 Free-Tier Overflow ONLY: triggered strictly if ALL Free Tier models were exhausted/failed,
    // protected by KV-persisted hard spend cap ($0.50/mo default), 25 calls/day fuse, allowlisted Flash/Hydrogen models,
    // and HTTP 402 auto-pause so Paid Tier 1 can NEVER accidentally rack up tens of dollars.
    const overflowKey = String(env.GEMINI_OVERFLOW_API_KEY || '').trim();
    if (overflowKey && overflowKey !== apiKey) {
      const monthKey = getQuotaPacificDateKey(Date.now()).slice(0, 7);
      const dayKey = getQuotaPacificDateKey(Date.now());
      const overflowKvKey = `gemini:overflow:v1:${monthKey}`;
      const capUsd = Math.min(2.0, Math.max(0.05, Number(env.GEMINI_OVERFLOW_MONTHLY_CAP_USD) || 0.5));
      const dailyCap = Math.min(50, Math.max(1, Number(env.GEMINI_OVERFLOW_DAILY_CALLS_CAP) || 25));
      let ovState = { monthKey, dayKey, monthlySpendUsd: 0, monthlyCalls: 0, dailyCalls: 0, autoPaused: false };
      if (env?.SHARED_CACHE) {
        try {
          const storedOv = await env.SHARED_CACHE.get(overflowKvKey, 'json');
          if (storedOv && storedOv.monthKey === monthKey) {
            ovState = {
              ...ovState,
              ...storedOv,
              dailyCalls: storedOv.dayKey === dayKey ? Number(storedOv.dailyCalls) || 0 : 0,
              dayKey
            };
          }
        } catch {}
      }
      const allowedOverflowModel =
        (quotaState.pools?.[pool] || [getActivePremierModel(quotaState)]).find(m =>
          isModelEligibleForFreeOverflow(m)
        ) || (pool === 'lite' ? DEFAULT_LITE_FALLBACK_MODELS[0] : getActivePremierModel(quotaState));

      if (!ovState.autoPaused && ovState.monthlySpendUsd < capUsd && ovState.dailyCalls < dailyCap) {
        try {
          const ovThinking = buildGeminiThinkingConfig(allowedOverflowModel, {
            preferredThinkingLevel: thinkingLevel === 'XHIGH' ? 'HIGH' : thinkingLevel
          });
          const ovEndpoint = `https://generativelanguage.googleapis.com/v1beta/models/${allowedOverflowModel}:generateContent?key=${encodeURIComponent(overflowKey)}`;
          const ovRes = await fetch(ovEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              generationConfig: {
                temperature: 0.18,
                maxOutputTokens,
                ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
                ...(ovThinking ? { thinkingConfig: ovThinking } : {})
              },
              contents: [{ role: 'user', parts: [{ text: String(userPrompt).slice(0, 24000) }] }]
            }),
            signal: AbortSignal.timeout(28000)
          });
          if (ovRes.status === 402) {
            ovState.autoPaused = true;
            if (env?.SHARED_CACHE) {
              await env.SHARED_CACHE.put(overflowKvKey, JSON.stringify(ovState), { expirationTtl: 60 * 60 * 24 * 35 }).catch(() => {});
            }
          } else if (ovRes.ok) {
            const ovJson = await ovRes.json();
            const ovParts = ovJson?.candidates?.[0]?.content?.parts || [];
            const ovText = ovParts.filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('').trim();
            const usage = ovJson?.usageMetadata || {};
            const inTok = Number(usage.promptTokenCount) || estTokens;
            const outTok = (Number(usage.candidatesTokenCount) || 0) + (Number(usage.thoughtsTokenCount) || 0) || Math.max(128, Math.ceil(ovText.length / 4));
            const isLiteOv = /\blite\b/i.test(allowedOverflowModel);
            const isElemOv = isModernFrontierElementModel(allowedOverflowModel);
            const inRate = isLiteOv ? 0.12 : isElemOv ? 1.5 : 0.35;
            const outRate = isLiteOv ? 0.48 : isElemOv ? 7.5 : 1.5;
            const callUsd = (inTok / 1_000_000) * inRate + (outTok / 1_000_000) * outRate;
            ovState.monthlyCalls += 1;
            ovState.dailyCalls += 1;
            ovState.monthlySpendUsd = Number((ovState.monthlySpendUsd + callUsd).toFixed(6));
            if (ovState.monthlySpendUsd >= capUsd) ovState.autoPaused = true;
            if (env?.SHARED_CACHE) {
              await env.SHARED_CACHE.put(overflowKvKey, JSON.stringify(ovState), { expirationTtl: 60 * 60 * 24 * 35 }).catch(() => {});
            }
            if (ovText) {
              return {
                ok: true,
                modelUsed: allowedOverflowModel,
                thinkingLevelUsed: ovThinking?.thinkingLevel || resolveGeminiThinkingLevelLabel(allowedOverflowModel, 'HIGH'),
                grounded: false,
                usedOverflow: true,
                rawText: ovText
              };
            }
          }
        } catch {}
      }
    }

    return { ok: false, status: 502, error: lastError };
  } finally {
    if (stateDirty) {
      await saveWorkerQuotaState(env, kvKey, catalogKvKey, quotaState);
    }
  }
}

async function handleCachedEdgeGet(request, teamAbbr, cacheTtlSec, fetcherFn, corsHeaders = null) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const scopedUrl = new URL(request.url);
  if (teamAbbr) scopedUrl.searchParams.set('__team', String(teamAbbr).toUpperCase());
  const cacheKey = new Request(scopedUrl.toString(), { method: 'GET' });
  const applyClientFreshHeaders = (baseResp, edgeTtlSec = cacheTtlSec) => {
    if (!baseResp) return baseResp;
    const out = new Response(baseResp.body, baseResp);
    // For short pending TTLs (e.g. <=15s while awaiting T-90m inactives), force no-store on client/CDN
    // so an empty pre-posting response can never be held for 90s by an upstream proxy.
    out.headers.set(
      'Cache-Control',
      edgeTtlSec <= 15
        ? 'no-store, must-revalidate'
        : `public, max-age=0, s-maxage=${edgeTtlSec}, must-revalidate`
    );
    if (corsHeaders) {
      for (const [k, v] of Object.entries(corsHeaders)) {
        out.headers.set(k, v);
      }
    }
    return out;
  };
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const storedTtl = Number(hit.headers.get('X-Edge-TTL'));
      const hitTtl = Number.isFinite(storedTtl) && storedTtl > 0 ? Math.round(storedTtl) : cacheTtlSec;
      return applyClientFreshHeaders(hit, hitTtl);
    }
  }
  const resp = await fetcherFn();
  if (cache && resp && resp.ok) {
    const customTtl = Number(resp.headers.get('X-Edge-TTL'));
    const effectiveTtl = Number.isFinite(customTtl) && customTtl > 0 ? Math.round(customTtl) : cacheTtlSec;
    const cloned = new Response(resp.body, resp);
    cloned.headers.set('Cache-Control', `public, max-age=${effectiveTtl}`);
    cloned.headers.set('X-Edge-TTL', String(effectiveTtl));
    await cache.put(cacheKey, cloned.clone());
    return applyClientFreshHeaders(cloned, effectiveTtl);
  }
  return applyClientFreshHeaders(resp, 0);
}

/**
 * Prevents `daily_news_brief_latest_v7:<TEAM>` from regressing backwards to an older pre-game cycle
 * (e.g. a delayed client seeding Friday's `@17PT` after Sunday's `@postgame-wkN` already published).
 */
export function shouldAdvanceLatestBriefPointer(existingLatest = null, incoming = null) {
  if (!incoming || typeof incoming !== 'object') return false;
  if (!existingLatest || typeof existingLatest !== 'object') return true;
  const exCycle = String(existingLatest.cycleKey || '');
  const inCycle = String(incoming.cycleKey || '');
  const exDate = exCycle.slice(0, 10);
  const inDate = inCycle.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(exDate) && /^\d{4}-\d{2}-\d{2}$/.test(inDate)) {
    if (inDate < exDate) return false;
    if (inDate === exDate && /@postgame-/i.test(exCycle) && !/@postgame-/i.test(inCycle)) {
      return false;
    }
  }
  const exGenMs = existingLatest.generatedAt ? Date.parse(existingLatest.generatedAt) : NaN;
  const inGenMs = incoming.generatedAt ? Date.parse(incoming.generatedAt) : NaN;
  if (Number.isFinite(exGenMs) && Number.isFinite(inGenMs) && inGenMs < exGenMs - 60_000) {
    return false;
  }
  return true;
}

/**
 * Resolves the Matchup Intel KV slot using the team's local timezone (default Pacific)
 * AND the upcoming game's kickoff day (handling Sun, Mon, Tue, Wed, Thu, Fri, Sat games!).
 * - SF keeps 1/day `YYYY-MM-DD` parity.
 * - Non-SF clubs switch from `tue-preview` to `fri-final` once Day-3 final injury designations
 *   drop (~13:00 local on the final practice day: Fri for Sun games, Wed for Thu games,
 *   Sat for Mon games, Thu for Fri/Sat games, Tue for Wed games, Mon for Tue games).
 */
async function runWorkerConditionalGroundingGate(env, { kind, rawText, team, oppAbbr, body }) {
  const ctx = body?.groundingContext && typeof body.groundingContext === 'object' ? body.groundingContext : {};
  const rosterPlayers = Array.isArray(ctx.activeRosterNames)
    ? ctx.activeRosterNames.slice(0, 90).map(entry =>
        typeof entry === 'string'
          ? { name: entry, rosterBucket: 'active' }
          : { name: String(entry?.name || ''), position: String(entry?.position || ''), rosterBucket: 'active' }
      ).filter(p => p.name)
    : [];
  const departedPlayers = Array.isArray(ctx.departedPlayers) ? ctx.departedPlayers.slice(0, 60) : [];
  const opponentPlayers = Array.isArray(ctx.opponentRosterNames) ? ctx.opponentRosterNames.slice(0, 75) : [];

  const gate = await runConditionalFlashLiteGroundingGate({
    kind,
    rawText,
    rosterPlayers,
    team,
    departedPlayers,
    opponentPlayers,
    opponentAbbr: oppAbbr,
    invokeLiteModel: async ({ systemPrompt, userPrompt, responseSchema }) => {
      const res = await callGeminiSinglePass(env, {
        systemPrompt,
        userPrompt,
        thinkingLevel: 'OFF',
        jsonMode: true,
        responseSchema,
        useGoogleSearch: false,
        pool: 'lite',
        team,
        maxOutputTokens: 4096,
        temperature: 0.05
      });
      return res.ok ? { rawText: res.rawText, modelUsed: res.modelUsed } : null;
    }
  });

  const groundingAudit = gate.triggered
    ? {
        verifiedBy: 'flash-lite',
        action: gate.action,
        repaired: Boolean(gate.repaired),
        approvedExternalNames: Array.isArray(gate.approvedExternalNames) ? gate.approvedExternalNames : [],
        ...(gate.modelUsed ? { modelUsed: gate.modelUsed } : {})
      }
    : { verifiedBy: 'deterministic', action: 'clean', repaired: false, approvedExternalNames: [] };

  return {
    rawText: gate.ok && gate.rawText ? gate.rawText : rawText,
    groundingAudit
  };
}

export function resolveMatchupIntelSlot(team = null, datePt = '', nowMs = Date.now(), kickoffIso = '') {
  if (String(team?.abbr || '').toUpperCase() === 'SF') {
    return String(datePt || new Date(nowMs).toISOString().slice(0, 10)).replace(/[^0-9-]/g, '');
  }
  const tz = team?.timezone || 'America/Los_Angeles';
  const getTzDayParts = (ms, timeZone) => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(new Date(ms));
    const yr = Number(parts.find(p => p.type === 'year')?.value || 1970);
    const mo = Number(parts.find(p => p.type === 'month')?.value || 1);
    const dy = Number(parts.find(p => p.type === 'day')?.value || 1);
    const wd = parts.find(p => p.type === 'weekday')?.value || '';
    const hr = Number(parts.find(p => p.type === 'hour')?.value || 0) % 24;
    const min = Number(parts.find(p => p.type === 'minute')?.value || 0);
    return {
      wd,
      hr,
      min,
      dayIndex: Math.floor(Date.UTC(yr, mo - 1, dy) / 86_400_000)
    };
  };
  try {
    const nowLocal = getTzDayParts(nowMs, tz);
    const koMs = kickoffIso ? Date.parse(kickoffIso) : NaN;
    if (Number.isFinite(koMs)) {
      const koEt = getTzDayParts(koMs, 'America/New_York');
      const koLocal = getTzDayParts(koMs, tz);
      const isTbdMidnightEt = koEt.hr === 0 && koEt.min === 0;
      const koWd = koEt.wd || 'Sun';
      const koDayIdx = isTbdMidnightEt ? koEt.dayIndex : koLocal.dayIndex;
      // Day-3 final practice report drops 1 day before Tue/Wed/Thu/Fri games and 2 days before Sat/Sun/Mon games
      const finalReportOffsetDays =
        koWd === 'Tue' || koWd === 'Wed' || koWd === 'Thu' || koWd === 'Fri' ? 1 : 2;
      const finalReportDayIdx = koDayIdx - finalReportOffsetDays;
      if (
        nowLocal.dayIndex > finalReportDayIdx ||
        (nowLocal.dayIndex === finalReportDayIdx && nowLocal.hr >= 13)
      ) {
        return 'fri-final';
      }
      return 'tue-preview';
    }
    // Fallback when kickoffIso is omitted (standard Sunday week: Fri >= 13:00 local, Sat, or Sun)
    if (nowLocal.wd === 'Sat' || nowLocal.wd === 'Sun' || (nowLocal.wd === 'Fri' && nowLocal.hr >= 13)) {
      return 'fri-final';
    }
    return 'tue-preview';
  } catch {
    const d = new Date(nowMs - 8 * 3_600_000).getUTCDay();
    return d === 5 || d === 6 || d === 0 ? 'fri-final' : 'tue-preview';
  }
}

function decodeWorkerXml(str = '') {
  return stripHtmlAndDecodeEntities(str);
}

export { OFFICIAL_TEAM_X_HANDLES };

const SCORING_PLAY_NON_PLAYER_PHRASES_RE =
  /^(?:field goal|extra point|fumble return|interception return|kickoff return|punt return|two point|pass from|rush by|yard run|yard pass|safety by|end zone|touchdown pass|touchdown run|blocked punt|blocked kick|kick is|good by|no good|point after|conversion pass|conversion run|first down|fourth down|third down|second down|red zone|two minute|quarter back|running back|wide receiver|tight end|line backer)$/i;

/**
 * Extracts active team player names, unique surnames, AND dynamic roster-derived player @handle tokens
 * from the active club's live `roster.json` + optional ESPN live `summary?event=` payload
 * so `@NFL` and national film/analytics clips match ANY of the 32 clubs dynamically as rosters change.
 */
export function buildActiveTeamGameDayMatchers(liveSummaryJson = null, team = null, rosterPlayers = []) {
  const fullNames = new Set();
  const uniqueSurnames = new Set();
  const handleProfiles = [];
  const seenProfileKeys = new Set();
  const teamAbbrUpper = String(team?.abbr || '').toUpperCase();
  const teamEspnIdStr = String(team?.espnId || '');
  const oppAbbrs = new Set();

  const addName = (rawName, jerseyRaw = '') => {
    const clean = String(rawName || '').trim().replace(/\s+/g, ' ');
    if (clean.length < 5) return;
    if (SCORING_PLAY_NON_PLAYER_PHRASES_RE.test(clean)) return;
    const fullLow = clean.toLowerCase();
    fullNames.add(fullLow);
    const stripped = clean.replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '').trim();
    const parts = stripped.split(/\s+/).filter(Boolean);
    const first = (parts[0] || '').replace(/[^a-zA-Z]/g, '').toLowerCase();
    const last = (parts[parts.length - 1] || '').toLowerCase().replace(/[^a-z'-]/g, '');
    const compactLast = last.replace(/[^a-z]/g, '');
    const compoundTail =
      parts.length >= 3 && /^(st\.?|de|la|le|van|von|mc|mac)$/i.test(parts[parts.length - 2])
        ? `${parts[parts.length - 2]}${parts[parts.length - 1]}`.replace(/[^a-z]/gi, '').toLowerCase()
        : '';
    const hyphenParts = last.includes('-')
      ? last.split('-').map(s => s.replace(/[^a-z]/g, '')).filter(s => s.length >= 5)
      : [];
    if (last.length >= 4 && !AMBIGUOUS_PLAYER_SURNAMES.has(last)) {
      uniqueSurnames.add(last);
    }
    const key = `${first}|${compactLast}`;
    if (compactLast.length >= 4 && !seenProfileKeys.has(key)) {
      seenProfileKeys.add(key);
      handleProfiles.push({
        first,
        last,
        compactLast,
        compoundTail,
        hyphenParts,
        compactFull: `${first}${compoundTail || compactLast}`,
        jersey: String(jerseyRaw || '').replace(/[^0-9]/g, ''),
        isAmbiguous: AMBIGUOUS_PLAYER_SURNAMES.has(last)
      });
    }
  };

  for (const p of Array.isArray(rosterPlayers) ? rosterPlayers : []) {
    if (p?.name) addName(p.name, p.jersey || '');
  }

  if (liveSummaryJson && typeof liveSummaryJson === 'object') {
    const comps = liveSummaryJson?.header?.competitions?.[0]?.competitors || [];
    for (const c of comps) {
      const ab = String(c?.team?.abbreviation || '').toUpperCase();
      if (ab && ab !== teamAbbrUpper) oppAbbrs.add(ab);
    }
    for (const tb of Array.isArray(liveSummaryJson?.boxscore?.players) ? liveSummaryJson.boxscore.players : []) {
      const ab = String(tb?.team?.abbreviation || '').toUpperCase();
      const id = String(tb?.team?.id || '');
      if ((teamAbbrUpper && ab === teamAbbrUpper) || (teamEspnIdStr && id === teamEspnIdStr)) {
        for (const statGrp of Array.isArray(tb.statistics) ? tb.statistics : []) {
          for (const ath of Array.isArray(statGrp?.athletes) ? statGrp.athletes : []) {
            addName(ath?.athlete?.displayName || ath?.athlete?.fullName || '', ath?.athlete?.jersey || '');
          }
        }
      }
    }
    for (const sp of Array.isArray(liveSummaryJson?.scoringPlays) ? liveSummaryJson.scoringPlays : []) {
      const ab = String(sp?.team?.abbreviation || '').toUpperCase();
      const id = String(sp?.team?.id || '');
      if ((teamAbbrUpper && ab === teamAbbrUpper) || (teamEspnIdStr && id === teamEspnIdStr)) {
        const txt = String(sp?.text || '');
        for (const m of txt.matchAll(/\b((?:[A-Z]\.|[A-Z][A-Za-z'’-]{1,16})\s+(?:St\.\s+)?[A-Z][A-Za-z'’-]{2,20})\b/g)) {
          addName(m[1]);
        }
      }
    }
  }

  return { fullNames, uniqueSurnames, handleProfiles, oppAbbrs };
}

function matchesDynamicPlayerHandle(relevanceBlob = '', handleProfiles = []) {
  if (!relevanceBlob || !Array.isArray(handleProfiles) || handleProfiles.length === 0) return false;
  const atHandles = [...String(relevanceBlob).toLowerCase().matchAll(/@([a-z0-9_]{3,25})\b/g)].map(m => m[1]);
  if (atHandles.length === 0) return false;
  const esc = s => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const h of atHandles) {
    if (
      WORKER_NATIONAL_HANDLE_SET.has(h) ||
      /^(?:profootballtalk|breakingnews|nfl|espn|nflnetwork|pff|nextgenstats|mysportsupdate|nfl_dovkleiman|nbcsports)$/i.test(h)
    ) {
      continue;
    }
    const hAlpha = h.replace(/[^a-z]/g, '');
    for (const prof of handleProfiles) {
      if (prof.compactFull.length >= 7 && hAlpha.includes(prof.compactFull)) return true;
      if (
        (prof.compoundTail && prof.compoundTail.length >= 6 && hAlpha.includes(prof.compoundTail)) ||
        prof.hyphenParts.some(hp => hp.length >= 6 && hAlpha.includes(hp))
      ) {
        return true;
      }
      if (prof.compactLast.length >= 5) {
        const lastBounded =
          hAlpha === prof.compactLast ||
          new RegExp(
            `(?:^|_|[0-9]|${prof.first ? esc(prof.first[0]) : '^'})${esc(prof.compactLast)}(?:$|_|[0-9]|qb|wr|rb|te|db|cb|lb|dl|ol|nfl)`,
            'i'
          ).test(h);
        if (lastBounded) {
          const hasTightJersey = Boolean(
            prof.jersey &&
              prof.jersey.length >= 1 &&
              new RegExp(`${esc(prof.compactLast)}_?${esc(prof.jersey)}$`).test(h)
          );
          if (
            !prof.isAmbiguous ||
            (prof.first && (hAlpha.startsWith(prof.first[0]) || h.includes(`_${prof.first[0]}`) || hasTightJersey))
          ) {
            return true;
          }
        }
      }
      if (prof.compactLast.length === 4 && hAlpha.includes(prof.compactLast)) {
        const hasFirstInit = Boolean(
          prof.first &&
            new RegExp(`^[a-z]{0,2}${esc(prof.first[0])}[a-z_]*${esc(prof.compactLast)}(?:$|_|[0-9]|qb|wr|rb|te|nfl)`).test(h)
        );
        const hasTightJersey = Boolean(
          prof.jersey && new RegExp(`${esc(prof.compactLast)}_?${esc(prof.jersey)}$`).test(h)
        );
        if (hasFirstInit || (hasTightJersey && !prof.isAmbiguous)) return true;
      }
    }
  }
  return false;
}

const WORKER_NATIONAL_FILM_X_SPECS = Object.freeze([
  { handle: 'BaldyNFL', isLeagueAccount: true, isBeatOrFilmAccount: true, allowLeagueWideFilmCharts: false },
  { handle: 'FB_FilmAnalysis', isLeagueAccount: true, isBeatOrFilmAccount: true, allowLeagueWideFilmCharts: false },
  { handle: 'BrandonThornNFL', isLeagueAccount: true, isBeatOrFilmAccount: true, allowLeagueWideFilmCharts: false },
  { handle: 'throwthedamball', isLeagueAccount: true, isBeatOrFilmAccount: true, allowLeagueWideFilmCharts: true },
  { handle: 'ghatz_28', isLeagueAccount: true, isBeatOrFilmAccount: true, allowLeagueWideFilmCharts: true }
]);

const WORKER_NATIONAL_OUTLET_IDS = new Set(['espn_national', 'nfl_network', 'national_film', 'overthecap']);
const WORKER_NATIONAL_HANDLE_SET = new Set([
  'adamschefter', 'rapsheet', 'tompelissero', 'mikegarafolo', 'dmrussini', 'jfowlerespn',
  'albertbreer', 'fieldyates', 'schultz_report', 'dangrazianoespn', 'jason_otc', 'stephania_espn',
  'dpbrugler', 'movethesticks', 'baldynfl', 'brandonthornnfl', 'fb_filmanalysis', 'qbklass',
  'kurt13warner', 'danorlovsky7', 'collinsworthpff', 'throwthedamball', 'ghatz_28', 'tejfbanalytics',
  'sumersports', 'pff_moo', 'nate_tice', 'benjaminsolak', 'minakimes', 'brettkollmann',
  'theqbschool', 'pff', 'nextgenstats', 'fball_insights', 'benbbaldwin', 'sethwalder', 'nfl', 'espnnfl', 'nflnetwork'
]);

/**
 * Unified 32-team Edge X-timeline selector: selects up to `maxLocal` local club film/clip/beat X handles
 * from the active team's own `reporters.json` + the 5 shared national film/analytics accounts identically for ALL 32 clubs.
 */
export function selectEdgeLiveWireXSpecs(team, reportersJson = null, maxLocal = 4) {
  const officialLow = String(OFFICIAL_TEAM_X_HANDLES[team?.abbr] || '').toLowerCase();
  const seen = new Set(officialLow ? [officialLow] : []);
  for (const ns of WORKER_NATIONAL_FILM_X_SPECS) seen.add(ns.handle.toLowerCase());

  const localSpecs = [];
  const reps = Array.isArray(reportersJson?.reporters) ? reportersJson.reporters : [];
  const localReps = reps.filter(r => {
    if (!r || r.isPodiumSubject || r.scope === 'national') return false;
    if (WORKER_NATIONAL_OUTLET_IDS.has(String(r.outletId || ''))) return false;
    if (['national_insider', 'draft', 'injury_analyst', 'official'].includes(String(r.category || '').toLowerCase())) return false;
    const h = String(r.handle || '').replace(/^@/, '').trim().toLowerCase();
    return Boolean(h && !WORKER_NATIONAL_HANDLE_SET.has(h));
  });

  const isFilm = r =>
    ['film', 'film_analyst', 'analytics'].includes(String(r.category || '').toLowerCase()) ||
    /all[- ]?22|film|tape|scheme|analytics|trench/i.test(`${r.role || ''} ${r.styleTag || ''}`);
  const isClip = r =>
    ['video_pod', 'audio_beat'].includes(String(r.category || '').toLowerCase()) ||
    /clip|video|pod|highlight/i.test(`${r.role || ''} ${r.styleTag || ''}`);
  const scoreDesc = (a, b) => (Number(b.baseScore) || 85) - (Number(a.baseScore) || 85);

  const prioritized = [
    ...localReps.filter(isFilm).sort(scoreDesc).slice(0, 2),
    ...localReps.filter(r => !isFilm(r) && isClip(r)).sort(scoreDesc).slice(0, 1),
    ...localReps.filter(r => !isFilm(r) && !isClip(r)).sort((a, b) => (Number(a.trustTier) || 2) - (Number(b.trustTier) || 2) || scoreDesc(a, b)),
    ...localReps.filter(isFilm).sort(scoreDesc).slice(2)
  ];

  for (const r of prioritized) {
    if (localSpecs.length >= maxLocal) break;
    const rawH =
      r.id === 'jonnydel'
        ? 'SulligentHUB'
        : String(r.handle || '').replace(/^@/, '').trim();
    if (!rawH || !/^[A-Za-z0-9_]{2,25}$/.test(rawH)) continue;
    const low = rawH.toLowerCase();
    if (seen.has(low)) continue;
    seen.add(low);
    localSpecs.push({
      handle: rawH,
      isLeagueAccount: false,
      isBeatOrFilmAccount: true,
      allowLeagueWideFilmCharts: false
    });
  }

  return [...localSpecs, ...WORKER_NATIONAL_FILM_X_SPECS];
}

/**
 * Parses official X syndication profile HTML (`syndication.twitter.com/srv/timeline-profile/screen-name/<handle>`)
 * into normalized live feed items with direct `video.twimg.com` HD MP4 streams, thumbnails, and durations.
 */
export function parseOfficialXSyndicationTimelineHtml(
  html = '',
  {
    handle = '49ers',
    team = null,
    isLeagueAccount = false,
    isBeatOrFilmAccount = false,
    allowLeagueWideFilmCharts = false,
    liveMode = false,
    teamMentionRe = null,
    gameDayMatchers = null,
    nowMs = Date.now(),
    maxAgeHours = 72,
    maxItems = 14
  } = {}
) {
  if (!html || typeof html !== 'string') return [];
  const nextDataMatch = html.match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!nextDataMatch) return [];
  let parsed = null;
  try {
    parsed = JSON.parse(nextDataMatch[1]);
  } catch {
    return [];
  }
  const entries = parsed?.props?.pageProps?.timeline?.entries || [];
  if (!Array.isArray(entries) || entries.length === 0) return [];

  const maxAgeMs = maxAgeHours * 3_600_000;
  const teamAbbrUpper = String(team?.abbr || '').toUpperCase();
  const teamXHandle = OFFICIAL_TEAM_X_HANDLES[teamAbbrUpper] || handle;
  const teamHashtags = (TEAM_CANONICAL_HASHTAGS[teamAbbrUpper] || [])
    .map(h => String(h).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .filter(Boolean);
  const teamHandleRe = new RegExp(
    `(?:[@#]${String(teamXHandle).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b${teamHashtags.length ? `|#(?:${teamHashtags.join('|')})\\b` : ''})`,
    'i'
  );
  const abbrEsc = String(team?.abbr || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const oppMatchupHashtagRe =
    abbrEsc && gameDayMatchers?.oppAbbrs?.size
      ? new RegExp(
          `#(?:${[...gameDayMatchers.oppAbbrs]
            .map(o => {
              const oe = o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
              return `${oe}vs${abbrEsc}|${abbrEsc}vs${oe}`;
            })
            .join('|')})\\b`,
          'i'
        )
      : null;

  const pickBestMp4FromTweet = tw => {
    const ownMedia = [
      ...(Array.isArray(tw?.extended_entities?.media) ? tw.extended_entities.media : []),
      ...(Array.isArray(tw?.entities?.media) ? tw.entities.media : [])
    ];
    const mediaSources =
      ownMedia.length > 0
        ? ownMedia
        : [
            ...(Array.isArray(tw?.quoted_status?.extended_entities?.media) ? tw.quoted_status.extended_entities.media : []),
            ...(Array.isArray(tw?.retweeted_status?.extended_entities?.media) ? tw.retweeted_status.extended_entities.media : [])
          ];
    const vidMedia = mediaSources.find(m => m && (m.type === 'video' || m.type === 'animated_gif') && m.video_info?.variants);
    const photoUrls = [];
    const seenPhotos = new Set();
    for (const m of mediaSources) {
      if (photoUrls.length >= 4) break;
      if (!m || m.type !== 'photo') continue;
      const u = String(m.media_url_https || '').trim();
      if (!u || !u.startsWith('https://') || seenPhotos.has(u)) continue;
      seenPhotos.add(u);
      photoUrls.push(u);
    }
    const photoMedia = mediaSources.find(m => m && m.media_url_https);
    if (!vidMedia) {
      const thumbUrl = photoUrls[0] || String(photoMedia?.media_url_https || '');
      return {
        mp4Url: '',
        isAnimatedGif: false,
        durationMs: 0,
        thumbUrl,
        imageUrls: photoUrls,
        isPhoto: Boolean(thumbUrl)
      };
    }
    const mp4Variants = (Array.isArray(vidMedia.video_info.variants) ? vidMedia.video_info.variants : [])
      .filter(
        v =>
          (v?.content_type === 'video/mp4' || v?.type === 'video/mp4') &&
          /^https:\/\/video\.twimg\.com\//i.test(String(v?.url || v?.src || ''))
      )
      .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
    const crispMobile = mp4Variants.find(v => (Number(v.bitrate) || 0) > 0 && Number(v.bitrate) <= 2_400_000) || mp4Variants[0];
    const mp4Url = String(crispMobile?.url || crispMobile?.src || '');
    const isAnimatedGif = Boolean(mp4Url && (vidMedia.type === 'animated_gif' || /\/tweet_video\//i.test(mp4Url)));
    const thumbUrl = String(vidMedia.media_url_https || photoUrls[0] || photoMedia?.media_url_https || '');
    return {
      mp4Url,
      isAnimatedGif,
      durationMs: Number(vidMedia.video_info?.duration_millis || 0),
      thumbUrl,
      imageUrls: photoUrls.filter(u => u !== thumbUrl),
      isPhoto: false
    };
  };

  const tweets = entries
    .filter(e => e?.type === 'tweet' && e?.content?.tweet)
    .map(e => e.content.tweet)
    .sort((a, b) => (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0));

  const xSelfThreadIds = new Set();
  for (const tw of tweets) {
    const sn = String(tw?.user?.screen_name || handle || '').trim().toLowerCase();
    const repToUser = String(tw?.in_reply_to_screen_name || '').trim().toLowerCase();
    const repToId = String(tw?.in_reply_to_status_id_str || '').trim();
    const convId = String(tw?.conversation_id_str || '').trim();
    const curId = String(tw?.id_str || tw?.id || '').trim();
    if (sn && repToId && repToUser === sn) {
      if (curId) xSelfThreadIds.add(curId);
      xSelfThreadIds.add(repToId);
      if (convId) xSelfThreadIds.add(convId);
    }
  }

  const results = [];
  const seenIds = new Set();
  for (const tw of tweets) {
    if (results.length >= maxItems) break;
    const idStr = String(tw.id_str || tw.id || '').trim();
    if (!idStr || seenIds.has(idStr)) continue;
    const pubMs = Date.parse(tw.created_at || '');
    if (!Number.isFinite(pubMs) || nowMs - pubMs > maxAgeMs) continue;

    const rawText = normalizeMultilineSocialText(
      decodeHtmlEntities(String(tw.full_text || tw.text || '')).replace(/https?:\/\/t\.co\/[A-Za-z0-9]+/gi, '')
    );
    // Skip raw retweets so third-party reposts never misattribute authorship or pollute live beat feeds
    if (tw.retweeted_status || /^RT\s+@[A-Za-z0-9_]+:/i.test(rawText)) continue;
    const quotedText = normalizeMultilineSocialText(
      decodeHtmlEntities(String(tw.quoted_status?.full_text || tw.quoted_status?.text || '')).replace(
        /https?:\/\/t\.co\/[A-Za-z0-9]+/gi,
        ''
      )
    );
    const { mp4Url, isAnimatedGif, durationMs, thumbUrl, imageUrls, isPhoto } = pickBestMp4FromTweet(tw);
    const caption = rawText || quotedText;
    if (!caption || (caption.length < (mp4Url || thumbUrl ? 6 : 12) && !mp4Url)) continue;
    const expandedTweetUrls = [
      ...(Array.isArray(tw?.entities?.urls) ? tw.entities.urls.map(u => u?.expanded_url || u?.unwound_url || '') : []),
      ...(Array.isArray(tw?.quoted_status?.entities?.urls)
        ? tw.quoted_status.entities.urls.map(u => u?.expanded_url || u?.unwound_url || '')
        : [])
    ].filter(Boolean);
    if (
      isPromotionalAdvertisement({
        type: mp4Url ? 'video' : 'tweet',
        title: caption,
        fullText: caption,
        summary: quotedText && quotedText !== caption ? quotedText : '',
        expandedUrls: expandedTweetUrls
      })
    ) {
      continue;
    }

    const relevanceBlob = `${caption} ${quotedText}`;
    let isLeagueWideFilmChart = false;
    let filmOnlyScope = false;
    if (isLeagueAccount) {
      // Strictly gate national/league accounts to active team, fan hashtag, matchup hashtag, game-day players,
      // OR verified league-wide analytics charts (strictly scoped to Film & Trench via filmOnlyScope: true)!
      const relLower = relevanceBlob.toLowerCase();
      let matchesTeam =
        (teamMentionRe && teamMentionRe.test(relevanceBlob)) ||
        teamHandleRe.test(relevanceBlob) ||
        Boolean(oppMatchupHashtagRe && oppMatchupHashtagRe.test(relevanceBlob));
      if (!matchesTeam && gameDayMatchers) {
        for (const fn of gameDayMatchers.fullNames) {
          if (new RegExp(`(?<![a-z0-9])${fn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`, 'i').test(relLower)) {
            matchesTeam = true;
            break;
          }
        }
        if (!matchesTeam && gameDayMatchers.handleProfiles?.length) {
          matchesTeam = matchesDynamicPlayerHandle(relevanceBlob, gameDayMatchers.handleProfiles);
        }
        if (!matchesTeam) {
          for (const sn of gameDayMatchers.uniqueSurnames) {
            if (new RegExp(`\\b${sn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(relevanceBlob)) {
              matchesTeam = true;
              break;
            }
          }
        }
      }
      if (!matchesTeam) {
        if (
          allowLeagueWideFilmCharts &&
          isLeagueWideFilmAnalyticsTweet(
            {
              title: caption,
              fullText: caption,
              summary: quotedText,
              authorHandle: `@${tw.user?.screen_name || handle}`,
              imageUrl: thumbUrl,
              videoStreamUrl: mp4Url,
              publishedAt: new Date(pubMs).toISOString()
            },
            team,
            { nowMs }
          )
        ) {
          isLeagueWideFilmChart = true;
          filmOnlyScope = true;
        } else {
          continue;
        }
      }
    }

    const screenName = String(tw.user?.screen_name || handle).trim();
    const screenNameLower = screenName.toLowerCase();
    const replyToScreenLower = String(tw.in_reply_to_screen_name || '').trim().toLowerCase();
    const replyToStatusId = String(tw.in_reply_to_status_id_str || '').trim();
    const convStatusId = String(tw.conversation_id_str || '').trim();
    const isSelfThreadPart = Boolean(
      (replyToStatusId && replyToScreenLower === screenNameLower) || xSelfThreadIds.has(idStr)
    );
    const xThreadPostId = isSelfThreadPart ? `x:${screenNameLower}:${idStr}` : undefined;
    const xThreadRootId = isSelfThreadPart
      ? `x:${screenNameLower}:${convStatusId || (replyToScreenLower === screenNameLower && replyToStatusId ? replyToStatusId : idStr)}`
      : undefined;
    const xThreadParentId =
      replyToStatusId && replyToScreenLower === screenNameLower
        ? `x:${screenNameLower}:${replyToStatusId}`
        : undefined;
    const postUrl = `https://x.com/${screenName}/status/${idStr}`;
    const hasVideo = Boolean(mp4Url && (isAnimatedGif || durationMs === 0 || durationMs >= 3500));
    const durFmt = !isAnimatedGif && durationMs >= 4000 ? formatVideoDurationDisplay(Math.round(durationMs / 1000)) : '';
    const isHighlightVideo = hasVideo && (isAnimatedGif || durationMs >= 4000 || durationMs === 0 || isLeagueAccount || liveMode);
    const tlInlineLinks = extractXEntityInlineLinks(tw?.entities, tw?.card);

    seenIds.add(idStr);
    results.push({
      id: `x_tl_${screenName.toLowerCase()}_${idStr}`,
      type: hasVideo && !isBeatOrFilmAccount ? 'video' : 'tweet',
      title: caption.slice(0, 320),
      fullText: caption,
      summary: quotedText && quotedText !== caption ? quotedText.slice(0, 220) : '',
      url: postUrl,
      ...(tlInlineLinks.length > 0 ? { inlineLinks: tlInlineLinks } : {}),
      ...(xThreadPostId ? { threadPostId: xThreadPostId } : {}),
      ...(xThreadRootId ? { threadRootId: xThreadRootId } : {}),
      ...(xThreadParentId ? { threadParentId: xThreadParentId } : {}),
      imageUrl: /^https:\/\//i.test(thumbUrl) ? thumbUrl : '',
      ...(Array.isArray(imageUrls) && imageUrls.length > (hasVideo ? 0 : 1) ? { imageUrls } : {}),
      videoStreamUrl: hasVideo ? mp4Url : undefined,
      isAnimatedGif: isAnimatedGif || undefined,
      isHighlightClip: isHighlightVideo,
      isLiveGameHighlight: Boolean(hasVideo && liveMode),
      hasInlineChartImage:
        Boolean(
          (Array.isArray(imageUrls) && imageUrls.length > 1) ||
            (isPhoto && (isLeagueWideFilmChart || allowLeagueWideFilmCharts || isBeatOrFilmAccount))
        ) || undefined,
      isLeagueWideFilmChart: isLeagueWideFilmChart || undefined,
      filmOnlyScope: filmOnlyScope || undefined,
      duration: durFmt || undefined,
      embeddable: true,
      outletId: isBeatOrFilmAccount
        ? 'x_beat'
        : isLeagueAccount
          ? 'nfl_official'
          : `${team?.slug || 'team'}_official`,
      outletName: isBeatOrFilmAccount
        ? 'X Beat'
        : isLeagueAccount
          ? 'NFL Official'
          : `@${screenName} Official`,
      author:
        isLeagueAccount && !isBeatOrFilmAccount
          ? 'NFL'
          : decodeHtmlEntities(tw.user?.name || team?.fullName || `@${screenName}`),
      authorHandle: `@${screenName}`,
      authorProfileUrl: `https://x.com/${screenName}`,
      trustTier: isBeatOrFilmAccount ? 2 : 1,
      publishedAt: new Date(Math.min(nowMs, pubMs)).toISOString()
    });
  }

  return results;
}

const KEY_VAULT_RATE_LIMIT = new Map();

function checkKeyVaultRateLimit(request) {
  const ip =
    String(request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'local')
      .split(',')[0]
      .trim() || 'local';
  const now = Date.now();
  const windowMs = 60_000;
  const maxReq = 30;
  const prev = KEY_VAULT_RATE_LIMIT.get(ip);
  if (!prev || now - prev.startMs >= windowMs) {
    if (KEY_VAULT_RATE_LIMIT.size > 500) {
      KEY_VAULT_RATE_LIMIT.clear();
    }
    KEY_VAULT_RATE_LIMIT.set(ip, { startMs: now, count: 1 });
    return true;
  }
  if (prev.count >= maxReq) return false;
  prev.count += 1;
  return true;
}

function isAllowedKeyVaultRequest(request, host) {
  const cleanHost = String(host || '').toLowerCase();
  const hostOk =
    cleanHost === 'localhost' ||
    cleanHost === '127.0.0.1' ||
    isNflHubHost(cleanHost) ||
    isOfficialTeamHost(cleanHost) ||
    /^(?:[a-z0-9-]+\.)?nfl-teams\.pages\.dev$/.test(cleanHost);
  if (!hostOk) return false;
  const origin = String(request.headers.get('Origin') || '').trim();
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const oHost = parsed.hostname.toLowerCase();
    if (parsed.protocol === 'http:') return oHost === 'localhost' || oHost === '127.0.0.1';
    if (parsed.protocol !== 'https:') return false;
    return (
      isNflHubHost(oHost) ||
      isOfficialTeamHost(oHost) ||
      /^(?:[a-z0-9-]+\.)?nfl-teams\.pages\.dev$/.test(oHost)
    );
  } catch {
    return false;
  }
}

const NFLVERSE_RELEASES_BASE = 'https://github.com/nflverse/nflverse-data/releases/download';

export function resolveAllowedNflverseFeedUrl(dataset = '', seasonInput = 2026) {
  const key = String(dataset || '').trim().toLowerCase();
  const season = Number(seasonInput);
  if (!Number.isInteger(season) || season < 2020 || season > 2035) return null;
  switch (key) {
    case 'stats_team_reg':
      return `${NFLVERSE_RELEASES_BASE}/stats_team/stats_team_reg_${season}.csv.gz`;
    case 'stats_team_week':
      return `${NFLVERSE_RELEASES_BASE}/stats_team/stats_team_week_${season}.csv.gz`;
    case 'stats_player_reg':
      return `${NFLVERSE_RELEASES_BASE}/stats_player/stats_player_reg_${season}.csv.gz`;
    case 'stats_player_week':
      return `${NFLVERSE_RELEASES_BASE}/stats_player/stats_player_week_${season}.csv.gz`;
    case 'snap_counts':
      return `${NFLVERSE_RELEASES_BASE}/snap_counts/snap_counts_${season}.csv.gz`;
    case 'games':
      return `${NFLVERSE_RELEASES_BASE}/schedules/games.csv.gz`;
    case 'ngs_passing':
      return `${NFLVERSE_RELEASES_BASE}/nextgen_stats/ngs_passing.csv.gz`;
    case 'ngs_receiving':
      return `${NFLVERSE_RELEASES_BASE}/nextgen_stats/ngs_receiving.csv.gz`;
    case 'ngs_rushing':
      return `${NFLVERSE_RELEASES_BASE}/nextgen_stats/ngs_rushing.csv.gz`;
    case 'pfr_week_pass':
      return `${NFLVERSE_RELEASES_BASE}/pfr_advstats/advstats_week_pass_${season}.csv.gz`;
    case 'pfr_week_rush':
      return `${NFLVERSE_RELEASES_BASE}/pfr_advstats/advstats_week_rush_${season}.csv.gz`;
    case 'pfr_week_rec':
      return `${NFLVERSE_RELEASES_BASE}/pfr_advstats/advstats_week_rec_${season}.csv.gz`;
    case 'pfr_week_def':
      return `${NFLVERSE_RELEASES_BASE}/pfr_advstats/advstats_week_def_${season}.csv.gz`;
    case 'qbr_week':
      return `${NFLVERSE_RELEASES_BASE}/espn_data/qbr_week_level.csv.gz`;
    default:
      return null;
  }
}

const EDGE_STRICT_FILM_ANALYTICS_CUE_RE =
  /\b(all[- ]?22|film|tape|scheme|epa|cpoe|dvoa|pff|grade[sd]?|trench|o[- ]?line|d[- ]?line|offensive\s+line|defensive\s+line|pass[- ]rush|pass[- ]block|run[- ]block|pressure\s+rate|win\s+rate|coverage|blitz|stunt|motion|personnel|play[- ]action|success\s+rate|dropbacks?|time\s+to\s+throw|advanced\s+review)\b/i;

/**
 * Pure, deterministic filter/parser for `/api/film-wire` across ALL 32 NFL clubs.
 * Transforms raw national + club YouTube `UULF` Atom feeds and free national film/trench/EPA
 * RSS/Substack feeds into strictly team-scoped, zero-paywall, zero-betting Film & Trench items.
 */
export function parseAndFilterEdgeFilmWireFeeds({
  youtubeFeeds = [],
  rssFeeds = [],
  team = null,
  rosterPlayers = [],
  nowMs = Date.now()
} = {}) {
  if (!team || !team.abbr) return [];
  const SHARED_CITIES = new Set(['new york', 'los angeles']);
  const allowCity =
    Boolean(team.city) &&
    !team.keywordRules?.excludeGenericCity &&
    !SHARED_CITIES.has(String(team.city).toLowerCase());
  const escapeRe = s => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const strictTeamTerms = [
    team.fullName,
    team.nickname,
    ...(team.keywordRules?.requiredNicknames || []),
    ...(allowCity ? [team.city] : [])
  ]
    .filter(Boolean)
    .map(escapeRe);
  const strictTeamNicknameRe = strictTeamTerms.length
    ? new RegExp(`\\b(?:${[...new Set(strictTeamTerms)].join('|')})\\b`, 'i')
    : null;

  const starNames = [];
  const hcName = String(team.coachesSeed?.hc || '').trim();
  if (hcName.length >= 6) starNames.push(hcName);
  const sortedRoster = (Array.isArray(rosterPlayers) ? rosterPlayers : [])
    .filter(p => p && p.name && String(p.name).trim().includes(' '))
    .sort((a, b) => Number(b.capHit2026 || 0) - Number(a.capHit2026 || 0) || Number(b.primarySnapPct || 0) - Number(a.primarySnapPct || 0));
  for (const p of sortedRoster.slice(0, 18)) {
    const clean = String(p.name).replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '').trim();
    if (clean.length >= 6) starNames.push(clean);
  }
  const teamOrStarTerms = [
    ...strictTeamTerms,
    ...(team.aliases || []).filter(a => String(a || '').length >= 4).map(escapeRe),
    ...starNames.map(escapeRe)
  ];
  const teamOrStarRe = teamOrStarTerms.length
    ? new RegExp(`\\b(?:${[...new Set(teamOrStarTerms)].join('|')})\\b`, 'i')
    : strictTeamNicknameRe;

  const items = [];
  const seenUrls = new Set();
  const seenVidIds = new Set();
  let leagueWideArticlesAdded = 0;

  // 1. Free National & Curated Local Film/Analytics RSS & Substack Feeds
  for (const feed of Array.isArray(rssFeeds) ? rssFeeds : []) {
    if (!feed?.xml || typeof feed.xml !== 'string') continue;
    const maxAgeDays = Number(feed.maxAgeDays) || 14;
    for (const m of feed.xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
      const b = m[0];
      const title = stripHtmlAndDecodeEntities((b.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
      const contentEncoded = (b.match(/<content:encoded[^>]*>([\s\S]*?)<\/content:encoded>/i) || [])[1] || '';
      const rawDesc = stripHtmlAndDecodeEntities(
        (b.match(/<description[^>]*>([\s\S]*?)<\/description>/i) || [])[1] || contentEncoded
      )
        .replace(/\s+/g, ' ')
        .trim();
      const plainBody = contentEncoded
        ? stripHtmlAndDecodeEntities(contentEncoded).replace(/\s+/g, ' ').trim()
        : rawDesc;
      const link = extractRssCanonicalLink(b, { allowBingUnwrap: false });
      const pubRaw = extractRssPubDateRaw(b);
      if (!title || !link || !link.startsWith('https://')) continue;
      const normUrl = link.toLowerCase();
      if (seenUrls.has(normUrl)) continue;
      if (isCommercialFantasyOrBettingFiller(title, rawDesc, link)) continue;
      if (isStaleSeasonHeadline(title)) continue;
      if (
        feed.strictAnalyticalOnly &&
        (/\b(worksheet|best\s+bets?|against\s+the\s+spread|game\s+total|prop\s+bets?|fantasy|start\/sit|waiver|dfs|mock\s+draft|power\s+rankings?)\b/i.test(
          `${title} ${rawDesc.slice(0, 260)}`
        ) ||
          !EDGE_STRICT_FILM_ANALYTICS_CUE_RE.test(`${title} ${rawDesc.slice(0, 400)}`))
      ) {
        continue;
      }
      if (feed.checkSubstackPaywall && isPaywalledSubstackOrNewsletterEntry(b, contentEncoded)) continue;
      const pubMs = parseRssPubDateMs(pubRaw, 0, nowMs);
      if (!Number.isFinite(pubMs) || nowMs - pubMs > maxAgeDays * 86_400_000) continue;

      const isTitleOrLeadMatch = Boolean(teamOrStarRe && teamOrStarRe.test(`${title} ${rawDesc.slice(0, 480)}`));
      const isOpposingLead = !isTitleOrLeadMatch && isOpposingTeamSubjectLead(`${title} ${rawDesc.slice(0, 220)}`, {}, team);
      if (isOpposingLead) continue;
      const isDeepBodyMatch =
        !isTitleOrLeadMatch &&
        Boolean(feed.allowDeepBodyTeamMatch) &&
        Boolean(strictTeamNicknameRe) &&
        plainBody.length > 0 &&
        strictTeamNicknameRe.test(plainBody.slice(0, 4500));
      const isDirectTeamMatch = isTitleOrLeadMatch || isDeepBodyMatch;
      let filmOnlyScope = false;
      if (!isDirectTeamMatch) {
        if (!feed.allowLeagueWideFilmOnly || leagueWideArticlesAdded >= 2) continue;
        if (isOpposingTeamOnlyInjuryOrRosterStory({ title, summary: rawDesc }, team)) continue;
        filmOnlyScope = true;
        leagueWideArticlesAdded += 1;
      }

      const img = extractRssHeroImageUrl(b) || '';
      seenUrls.add(normUrl);
      items.push({
        id: `edge_film_rss_${team.abbr.toLowerCase()}_${feed.id}_${items.length}`,
        type: 'article',
        category: 'film',
        ...(filmOnlyScope ? { filmOnlyScope: true, isLeagueWideFilmChart: true } : {}),
        title,
        summary: rawDesc.slice(0, 240),
        imageUrl: img.startsWith('https://') ? img : '',
        publishedAt: new Date(Math.min(nowMs, pubMs)).toISOString(),
        url: link,
        outletId: feed.id,
        outletName: feed.name,
        reporterId: feed.id,
        reporterName: feed.author || feed.name,
        author: feed.author || feed.name,
        authorHandle: feed.handle || '',
        authorProfileUrl: feed.profileUrl || link,
        trustTier: Number(feed.trustTier) || 1,
        wireSource: 'edge_film_wire'
      });
    }
  }

  // 2. National + Team-Curated All-22 YouTube `UULF` Long-Form Film Feeds
  for (const ytFeed of Array.isArray(youtubeFeeds) ? youtubeFeeds : []) {
    if (!ytFeed?.xml || typeof ytFeed.xml !== 'string') continue;
    const isClubDedicatedFilmChannel = Boolean(ytFeed.isTeamDedicatedChannel);
    const maxAgeDays = isClubDedicatedFilmChannel ? 45 : 30;
    for (const m of ytFeed.xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)) {
      const b = m[0];
      const videoId = (b.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i) || [])[1]?.trim() || '';
      const title = stripHtmlAndDecodeEntities((b.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
      const desc = stripHtmlAndDecodeEntities((b.match(/<media:description>([\s\S]*?)<\/media:description>/i) || [])[1] || '')
        .replace(/\s+/g, ' ')
        .trim();
      const pubRaw = (b.match(/<published>([^<]+)<\/published>/i) || [])[1]?.trim() || '';
      if (!videoId || !title || seenVidIds.has(videoId)) continue;
      if (/#shorts\b/i.test(title) || /youtube\.com\/shorts\//i.test(b)) continue;
      if (isCommercialFantasyOrBettingFiller(title, desc)) continue;
      if (isStaleSeasonHeadline(title)) continue;
      const pubMs = pubRaw ? Date.parse(pubRaw) : NaN;
      if (!Number.isFinite(pubMs) || nowMs - pubMs > maxAgeDays * 86_400_000) continue;

      if (!isClubDedicatedFilmChannel) {
        const isDirectInTitle = Boolean(teamOrStarRe && teamOrStarRe.test(title));
        const isDirectInDesc = !isDirectInTitle && Boolean(teamOrStarRe && teamOrStarRe.test(desc.slice(0, 320)));
        if (!isDirectInTitle && !isDirectInDesc) continue;
        if (!isDirectInTitle && isOpposingTeamSubjectLead(title, {}, team)) continue;
      }

      const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
      seenVidIds.add(videoId);
      seenUrls.add(watchUrl.toLowerCase());
      const creatorName = ytFeed.name || 'YouTube Film';
      items.push({
        id: `edge_film_yt_${team.abbr.toLowerCase()}_${videoId}`,
        type: 'video',
        category: 'film',
        videoId,
        embeddable: ytFeed.embeddable !== false,
        title,
        summary: desc.slice(0, 220),
        imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        publishedAt: new Date(Math.min(nowMs, pubMs)).toISOString(),
        url: watchUrl,
        externalVideoUrl: watchUrl,
        channel: creatorName,
        outletId: ytFeed.id || 'youtube_film',
        outletName: creatorName,
        reporterId: ytFeed.id || null,
        reporterName: creatorName,
        author: creatorName,
        authorHandle: ytFeed.handle || '',
        authorProfileUrl: ytFeed.handle ? `https://www.youtube.com/${ytFeed.handle}` : watchUrl,
        trustTier: Number(ytFeed.trustTier) || 2,
        wireSource: 'edge_film_wire'
      });
    }
  }

  return items.sort((a, b) => (Date.parse(b.publishedAt || '') || 0) - (Date.parse(a.publishedAt || '') || 0)).slice(0, 40);
}

async function fetchSharedLeagueFilmWireRawPayload() {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request('https://cache.internal/v1/film-wire-upstream-raw', { method: 'GET' });
  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const cached = await hit.json().catch(() => null);
        if (cached && Array.isArray(cached.youtubeFeeds) && Array.isArray(cached.rssFeeds)) {
          return cached;
        }
      }
    } catch {}
  }

  const filmYtSpecs = NATIONAL_YOUTUBE_FEEDS.filter(s => s.category === 'film');
  const rssHeaders = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8'
  };

  const [ytXmls, rssXmls] = await Promise.all([
    Promise.all(
      filmYtSpecs.map(async spec => {
        const primaryUrl = buildYouTubeFeedUrl(spec.channelId, spec.feedMode || 'uulf');
        let xml = await fetch(primaryUrl, { headers: rssHeaders, signal: AbortSignal.timeout(3500) })
          .then(r => (r.ok ? r.text() : ''))
          .catch(() => '');
        if ((!xml || !/<entry\b/i.test(xml)) && spec.feedMode === 'uulf') {
          xml = await fetch(buildYouTubeFeedUrl(spec.channelId, 'all'), { headers: rssHeaders, signal: AbortSignal.timeout(3000) })
            .then(r => (r.ok ? r.text() : ''))
            .catch(() => '');
        }
        return xml || '';
      })
    ),
    Promise.all(
      NATIONAL_FILM_ANALYTICS_RSS_FEEDS.map(spec =>
        fetch(spec.url, { headers: rssHeaders, signal: AbortSignal.timeout(3800) })
          .then(r => (r.ok ? r.text() : ''))
          .catch(() => '')
      )
    )
  ]);

  const payload = {
    fetchedAt: new Date().toISOString(),
    youtubeFeeds: filmYtSpecs.map((spec, i) => ({ ...spec, xml: ytXmls[i] || '' })),
    rssFeeds: NATIONAL_FILM_ANALYTICS_RSS_FEEDS.map((spec, i) => ({ ...spec, xml: rssXmls[i] || '' }))
  };

  if (cache && (ytXmls.some(Boolean) || rssXmls.some(Boolean))) {
    try {
      await cache.put(
        cacheKey,
        new Response(JSON.stringify(payload), {
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' }
        })
      );
    } catch {}
  }
  return payload;
}

const EDGE_NON_NFL_OTHER_SPORT_RE =
  /\b(nba|mlb|nhl|wnba|ncaa|college\s+basketball|college\s+football|march\s+madness|premier\s+league|champions\s+league|world\s+series|stanley\s+cup|ufc|pga\s+tour|wwe|nascar|formula\s+1|lakers|celtics|knicks|warriors|yankees|dodgers|mets|cubs|red\s+sox)\b/i;

/**
 * Pure, deterministic filter/parser for `/api/media-wire` across ALL 32 NFL clubs.
 * Transforms shared national NFL news/cap RSS feeds (Yahoo Sports, FOX Sports, CBS Sports /nfl/news/,
 * NBC PFT, NFL Trade Rumors, OverTheCap) + national broadcast/official YouTube `UULF` channels
 * (`@NFL`, `@NFLFilms`, `@NFLonFOX`, `@NFLonCBS`, `@NFLNetwork`) + each club's own Official YouTube
 * channel into strictly team-scoped, zero-betting, zero-clickbait Articles & Highlights.
 */
export function parseAndFilterEdgeMediaWireFeeds({
  youtubeFeeds = [],
  rssFeeds = [],
  team = null,
  rosterPlayers = [],
  nowMs = Date.now()
} = {}) {
  if (!team || !team.abbr) return [];
  const SHARED_CITIES = new Set(['new york', 'los angeles']);
  const allowCity =
    Boolean(team.city) &&
    !team.keywordRules?.excludeGenericCity &&
    !SHARED_CITIES.has(String(team.city).toLowerCase());
  const escapeRe = s => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const strictTeamTerms = [
    team.fullName,
    team.nickname,
    ...(team.keywordRules?.requiredNicknames || []),
    ...(allowCity ? [team.city] : [])
  ]
    .filter(Boolean)
    .map(escapeRe);
  const starNames = [];
  const hcName = String(team.coachesSeed?.hc || '').trim();
  if (hcName.length >= 6) starNames.push(hcName);
  const sortedRoster = (Array.isArray(rosterPlayers) ? rosterPlayers : [])
    .filter(p => p && p.name && String(p.name).trim().includes(' '))
    .sort(
      (a, b) =>
        Number(b.capHit2026 || 0) - Number(a.capHit2026 || 0) ||
        Number(b.primarySnapPct || 0) - Number(a.primarySnapPct || 0)
    );
  for (const p of sortedRoster.slice(0, 18)) {
    const clean = String(p.name).replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '').trim();
    if (clean.length >= 6) starNames.push(clean);
  }
  const teamOrStarTerms = [
    ...strictTeamTerms,
    ...(team.aliases || []).filter(a => String(a || '').length >= 4).map(escapeRe),
    ...starNames.map(escapeRe)
  ];
  const teamOrStarRe = teamOrStarTerms.length
    ? new RegExp(`\\b(?:${[...new Set(teamOrStarTerms)].join('|')})\\b`, 'i')
    : null;

  const items = [];
  const seenUrls = new Set();
  const seenVidIds = new Set();

  // 1. Shared National High-SNR NFL News, Transactions & Salary Cap RSS Feeds
  for (const feed of Array.isArray(rssFeeds) ? rssFeeds : []) {
    if (!feed?.xml || typeof feed.xml !== 'string') continue;
    const allowPathRe = feed.allowedUrlPathPattern ? new RegExp(feed.allowedUrlPathPattern, 'i') : null;
    const blockPathRe = feed.blockedUrlPathPattern ? new RegExp(feed.blockedUrlPathPattern, 'i') : null;
    const maxAgeDays = Number(feed.maxAgeDays) || 7;
    for (const m of feed.xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
      const b = m[0];
      const title = stripHtmlAndDecodeEntities((b.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
      const rawDesc = stripHtmlAndDecodeEntities((b.match(/<description[^>]*>([\s\S]*?)<\/description>/i) || [])[1] || '')
        .replace(/\s+/g, ' ')
        .trim();
      const link = extractRssCanonicalLink(b, { allowBingUnwrap: false });
      const pubRaw = extractRssPubDateRaw(b);
      if (!title || !link || !link.startsWith('https://')) continue;
      if (allowPathRe && !allowPathRe.test(link)) continue;
      if (blockPathRe && blockPathRe.test(link)) continue;
      const normUrl = link.toLowerCase();
      if (seenUrls.has(normUrl)) continue;
      if (isCommercialFantasyOrBettingFiller(title, rawDesc, link)) continue;
      if (isPromotionalAdvertisement({ type: 'article', title, summary: rawDesc, url: link })) continue;
      if (isStaleSeasonHeadline(title)) continue;
      if (EDGE_NON_NFL_OTHER_SPORT_RE.test(`${title} ${rawDesc.slice(0, 180)}`)) continue;
      const pubMs = parseRssPubDateMs(pubRaw, 0, nowMs);
      if (!Number.isFinite(pubMs) || nowMs - pubMs > maxAgeDays * 86_400_000) continue;

      if (!teamOrStarRe || !teamOrStarRe.test(`${title} ${rawDesc.slice(0, 320)}`)) continue;
      if (isOpposingTeamSubjectLead(`${title} ${rawDesc.slice(0, 220)}`, {}, team)) continue;
      if (isOpposingTeamOnlyInjuryOrRosterStory({ title, summary: rawDesc }, team)) continue;

      const img = extractRssHeroImageUrl(b) || '';
      seenUrls.add(normUrl);
      items.push({
        id: `edge_media_rss_${team.abbr.toLowerCase()}_${feed.id}_${items.length}`,
        type: 'article',
        ...(feed.defaultCategory ? { category: feed.defaultCategory } : {}),
        title,
        summary: rawDesc.slice(0, 240),
        imageUrl: img.startsWith('https://') ? img : '',
        publishedAt: new Date(Math.min(nowMs, pubMs)).toISOString(),
        url: link,
        outletId: feed.id,
        outletName: feed.name,
        reporterId: null,
        reporterName: feed.author || feed.name,
        author: feed.author || feed.name,
        authorHandle: feed.handle || '',
        authorProfileUrl: feed.profileUrl || link,
        trustTier: Number(feed.trustTier) || 1,
        wireSource: 'edge_media_wire'
      });
    }
  }

  // 2. Official Club YouTube `UULF` + National Official & Broadcast Highlight YouTube `UULF` Feeds
  for (const ytFeed of Array.isArray(youtubeFeeds) ? youtubeFeeds : []) {
    if (!ytFeed?.xml || typeof ytFeed.xml !== 'string') continue;
    const isClubDedicatedChannel = Boolean(ytFeed.isTeamDedicatedChannel);
    const maxAgeDays = isClubDedicatedChannel ? 14 : 10;
    for (const m of ytFeed.xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)) {
      const b = m[0];
      const videoId = (b.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i) || [])[1]?.trim() || '';
      const title = stripHtmlAndDecodeEntities((b.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
      const desc = stripHtmlAndDecodeEntities((b.match(/<media:description>([\s\S]*?)<\/media:description>/i) || [])[1] || '')
        .replace(/\s+/g, ' ')
        .trim();
      const pubRaw = (b.match(/<published>([^<]+)<\/published>/i) || [])[1]?.trim() || '';
      if (!videoId || !title || seenVidIds.has(videoId)) continue;
      if (/#shorts\b/i.test(title) || /youtube\.com\/shorts\//i.test(b)) continue;
      if (isCommercialFantasyOrBettingFiller(title, desc)) continue;
      if (isStaleSeasonHeadline(title)) continue;
      if (EDGE_NON_NFL_OTHER_SPORT_RE.test(title)) continue;
      const pubMs = pubRaw ? Date.parse(pubRaw) : NaN;
      if (!Number.isFinite(pubMs) || nowMs - pubMs > maxAgeDays * 86_400_000) continue;

      if (!isClubDedicatedChannel) {
        const isDirectInTitle = Boolean(teamOrStarRe && teamOrStarRe.test(title));
        const isDirectInDesc = !isDirectInTitle && Boolean(teamOrStarRe && teamOrStarRe.test(desc.slice(0, 260)));
        if (!isDirectInTitle && !isDirectInDesc) continue;
        if (!isDirectInTitle && isOpposingTeamSubjectLead(title, {}, team)) continue;
      }

      const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
      seenVidIds.add(videoId);
      seenUrls.add(watchUrl.toLowerCase());
      const creatorName = ytFeed.name || 'YouTube';
      items.push({
        id: `edge_media_yt_${team.abbr.toLowerCase()}_${videoId}`,
        type: 'video',
        category: 'beat',
        videoId,
        embeddable: ytFeed.embeddable !== false,
        title,
        summary: desc.slice(0, 220),
        imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        publishedAt: new Date(Math.min(nowMs, pubMs)).toISOString(),
        url: watchUrl,
        externalVideoUrl: watchUrl,
        channel: creatorName,
        outletId: ytFeed.id || 'youtube_highlights',
        outletName: creatorName,
        reporterId: ytFeed.id || null,
        reporterName: creatorName,
        author: creatorName,
        authorHandle: ytFeed.handle || '',
        authorProfileUrl: ytFeed.handle ? `https://www.youtube.com/${ytFeed.handle}` : watchUrl,
        trustTier: Number(ytFeed.trustTier) || 1,
        wireSource: 'edge_media_wire'
      });
    }
  }

  return items.sort((a, b) => (Date.parse(b.publishedAt || '') || 0) - (Date.parse(a.publishedAt || '') || 0)).slice(0, 48);
}

async function fetchSharedLeagueMediaWireRawPayload() {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request('https://cache.internal/v1/media-wire-upstream-raw', { method: 'GET' });
  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const cached = await hit.json().catch(() => null);
        if (cached && Array.isArray(cached.youtubeFeeds) && Array.isArray(cached.rssFeeds)) {
          return cached;
        }
      }
    } catch {}
  }

  const hlYtSpecs = NATIONAL_YOUTUBE_FEEDS.filter(s => s.category === 'highlights');
  const rssHeaders = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8'
  };

  const [ytXmls, rssXmls] = await Promise.all([
    Promise.all(
      hlYtSpecs.map(async spec => {
        const primaryUrl = buildYouTubeFeedUrl(spec.channelId, spec.feedMode || 'uulf');
        let xml = await fetch(primaryUrl, { headers: rssHeaders, signal: AbortSignal.timeout(3500) })
          .then(r => (r.ok ? r.text() : ''))
          .catch(() => '');
        if ((!xml || !/<entry\b/i.test(xml)) && spec.feedMode === 'uulf') {
          xml = await fetch(buildYouTubeFeedUrl(spec.channelId, 'all'), { headers: rssHeaders, signal: AbortSignal.timeout(3000) })
            .then(r => (r.ok ? r.text() : ''))
            .catch(() => '');
        }
        return xml || '';
      })
    ),
    Promise.all(
      NATIONAL_NEWS_ARTICLE_RSS_FEEDS.map(spec =>
        fetch(spec.url, { headers: rssHeaders, signal: AbortSignal.timeout(3800) })
          .then(r => (r.ok ? r.text() : ''))
          .catch(() => '')
      )
    )
  ]);

  const payload = {
    fetchedAt: new Date().toISOString(),
    youtubeFeeds: hlYtSpecs.map((spec, i) => ({ ...spec, xml: ytXmls[i] || '' })),
    rssFeeds: NATIONAL_NEWS_ARTICLE_RSS_FEEDS.map((spec, i) => ({ ...spec, xml: rssXmls[i] || '' }))
  };

  if (cache && (ytXmls.some(Boolean) || rssXmls.some(Boolean))) {
    try {
      await cache.put(
        cacheKey,
        new Response(JSON.stringify(payload), {
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=600' }
        })
      );
    } catch {}
  }
  return payload;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const host = getRequestHost(request, url);
    const hubHost = isNflHubHost(host);
    const explicitQueryTeam = resolveExplicitQueryTeam(url.search);
    const team = resolveTeamForRequest(request, url);
    const cors = buildCorsHeaders(request, team);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    // 0. Hermetically sealed Same-Site Gemini API Key Sync Vault (`nfl.joshal.com/key-sync` ONLY)
    if ((request.method === 'GET' || request.method === 'HEAD') && (url.pathname === '/key-sync' || url.pathname === '/key-sync.html')) {
      if (!hubHost && host !== 'localhost' && host !== '127.0.0.1') {
        return jsonResp({ error: 'Not Found' }, 404, cors);
      }
      const vaultRes = await fetchStaticAssetNoRedirect(env, '/key-sync', request, '/key-sync.html');
      if (vaultRes && vaultRes.ok) {
        const headers = new Headers(vaultRes.headers);
        headers.set('Content-Type', 'text/html; charset=utf-8');
        headers.set('Content-Security-Policy', buildKeySyncCspHeader());
        headers.set('X-Content-Type-Options', 'nosniff');
        headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
        headers.set('Cache-Control', 'public, max-age=300, stale-while-revalidate=3600');
        return new Response(request.method === 'HEAD' ? null : vaultRes.body, {
          status: 200,
          headers
        });
      }
      return jsonResp({ error: 'Key sync vault not found' }, 404, cors);
    }

    // 0b. Zero-Knowledge Client-Side Encrypted Key Sync Vault (`/api/key-vault`)
    //     Stores ONLY opaque client-encrypted AES-256-GCM ciphertext (`iv` + `ct`) keyed by a
    //     PBKDF2-derived 64-hex `vaultId` so separate iOS Home Screen PWAs & devices can sync safely.
    if (url.pathname === '/api/key-vault') {
      if (!isAllowedKeyVaultRequest(request, host)) {
        return jsonResp({ error: 'Forbidden origin' }, 403, cors, { 'Cache-Control': 'no-store' });
      }
      if (!checkKeyVaultRateLimit(request)) {
        return jsonResp({ error: 'Rate limit exceeded' }, 429, cors, { 'Cache-Control': 'no-store' });
      }
      if (!env.SHARED_CACHE) {
        return jsonResp({ error: 'Vault storage unavailable' }, 503, cors, { 'Cache-Control': 'no-store' });
      }

      if (request.method === 'GET') {
        const vaultId = String(url.searchParams.get('id') || '').trim().toLowerCase();
        if (!/^[a-f0-9]{64}$/.test(vaultId)) {
          return jsonResp({ error: 'Invalid vault id' }, 400, cors, { 'Cache-Control': 'no-store' });
        }
        const stored = await env.SHARED_CACHE.get(`key_vault_v1:${vaultId}`, 'json').catch(() => null);
        if (!stored || typeof stored !== 'object' || !stored.iv || !stored.ct) {
          return jsonResp({ ok: true, found: false, payload: null }, 200, cors, { 'Cache-Control': 'no-store' });
        }
        return jsonResp(
          {
            ok: true,
            found: true,
            payload: { v: 1, iv: stored.iv, ct: stored.ct, t: Number(stored.t) || 0 }
          },
          200,
          cors,
          { 'Cache-Control': 'no-store' }
        );
      }

      if (request.method === 'POST') {
        let body = null;
        try {
          body = await request.json();
        } catch {
          return jsonResp({ error: 'Invalid JSON body' }, 400, cors, { 'Cache-Control': 'no-store' });
        }
        const vaultId = String(body?.id || '').trim().toLowerCase();
        const iv = String(body?.iv || '').trim();
        const ct = String(body?.ct || '').trim();
        const t = Number(body?.t || 0);
        if (
          !/^[a-f0-9]{64}$/.test(vaultId) ||
          !/^[A-Za-z0-9_-]{16}$/.test(iv) ||
          !/^[A-Za-z0-9_-]{24,1024}$/.test(ct) ||
          !Number.isFinite(t) ||
          t <= 0
        ) {
          return jsonResp({ error: 'Invalid encrypted vault payload' }, 400, cors, { 'Cache-Control': 'no-store' });
        }

        const kvKey = `key_vault_v1:${vaultId}`;
        const existing = await env.SHARED_CACHE.get(kvKey, 'json').catch(() => null);
        const existingTs = Number(existing?.t || 0);
        if (existing && Number.isFinite(existingTs) && existingTs > Math.floor(t)) {
          return jsonResp(
            { ok: true, preservedNewer: true, t: existingTs },
            200,
            cors,
            { 'Cache-Control': 'no-store' }
          );
        }

        const nextRecord = { v: 1, iv, ct, t: Math.floor(t) };
        await env.SHARED_CACHE.put(kvKey, JSON.stringify(nextRecord), {
          expirationTtl: 365 * 86400
        });
        return jsonResp({ ok: true, preservedNewer: false, t: nextRecord.t }, 200, cors, {
          'Cache-Control': 'no-store'
        });
      }

      return jsonResp({ error: 'Method not allowed' }, 405, cors, { 'Cache-Control': 'no-store' });
    }

    // 1. Dynamic per-team PWA manifest & iOS apple-touch-icon.png (or NFL Team Hub manifest/icon on nfl.joshal.com)
    if (request.method === 'GET' && url.pathname === '/manifest.json') {
      return jsonResp(hubHost ? buildNflHubManifest() : buildDynamicManifest(team), 200, cors, {
        'Cache-Control': 'public, max-age=300'
      });
    }

    if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/apple-touch-icon.png') {
      const iconPath = hubHost
        ? '/nfl-apple-touch-icon.png'
        : `/assets/teams/${team.slug}/apple-touch-icon.png`;
      if (env.ASSETS) {
        const iconReq = new Request(new URL(iconPath, url.origin), request);
        const assetRes = await env.ASSETS.fetch(iconReq);
        if (assetRes.ok) {
          const out = new Response(assetRes.body, assetRes);
          out.headers.set('Cache-Control', 'public, max-age=86400');
          return out;
        }
      }
    }

    // 2. Static `/data/*` fallback (static Pages CDN normally serves directly via `_routes.json`)
    if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname.startsWith('/data/')) {
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return jsonResp({ error: 'Data asset not found' }, 404, cors);
    }

    // 3. Health & Active Team Metadata (dynamically resolves live discovered premier model from KV)
    if (request.method === 'GET' && url.pathname === '/api/health') {
      let cachedCatalog = null;
      if (env?.SHARED_CACHE) {
        try {
          cachedCatalog = await env.SHARED_CACHE.get('gemini:catalog:v3', 'json');
        } catch {}
      }
      const healthApiKey = String(env.GEMINI_NFL_API_KEY || env.GEMINI_API_KEY || '').trim();
      const catalogStale =
        !cachedCatalog?.catalogUpdatedAtMs ||
        Date.now() - Number(cachedCatalog.catalogUpdatedAtMs) >=
          DEFAULT_GEMINI_QUOTA_CONFIG.catalogRefreshIntervalHours * 3_600_000;
      if (healthApiKey && catalogStale && typeof ctx?.waitUntil === 'function') {
        ctx.waitUntil(loadAndRefreshWorkerQuotaState(env, healthApiKey, { probeLimits: true }).catch(() => {}));
      }
      const liveActiveModel = getActivePremierModel(cachedCatalog, PRIMARY_GEMINI_REASONING_MODEL);
      return jsonResp(
        {
          ok: true,
          hubHost,
          entryMode: hubHost ? (explicitQueryTeam ? 'hub-team' : 'hub-portal') : 'team-subdomain',
          teamAbbr: team.abbr,
          teamSlug: team.slug,
          brandName: team.brandName,
          shortTitle: team.shortTitle,
          conference: team.conference,
          division: team.division,
          timezone: team.timezone,
          priorityTier: team.priorityTier,
          activeModel: liveActiveModel,
          premierPool: Array.isArray(cachedCatalog?.pools?.premier)
            ? cachedCatalog.pools.premier
            : [liveActiveModel],
          catalogUpdatedAt: cachedCatalog?.catalogUpdatedAtMs
            ? new Date(cachedCatalog.catalogUpdatedAtMs).toISOString()
            : null,
          catalogRefreshIntervalHours: DEFAULT_GEMINI_QUOTA_CONFIG.catalogRefreshIntervalHours,
          limitProbeIntervalHours: DEFAULT_GEMINI_QUOTA_CONFIG.limitProbeIntervalHours,
          interactiveAiMode: 'BYOK_REQUIRED',
          fleet: 'all-32-nfl-teams'
        },
        200,
        cors
      );
    }

    // 3a. Authenticated Shared Gemini Quota & Active-Team Sync (`GET/POST /api/quota-state`)
    // Strictly gated by `GROUP_PASSCODE` so GitHub Actions CI and the Edge Worker share one
    // unified PT-day RPD/catalog ledger (`gemini:quota:v3:<ptDate>` + `gemini:catalog:v3`) and
    // recent team-visit visibility (`team:last_seen:<abbr>`) without blind 429 collisions.
    if ((request.method === 'GET' || request.method === 'POST') && url.pathname === '/api/quota-state') {
      const supplied = String(request.headers.get('X-Group-Passcode') || '').trim();
      const expected = String(env.GROUP_PASSCODE || '').trim();
      if (!expected || !supplied || supplied !== expected) {
        return jsonResp({ error: 'Unauthorized quota state sync request' }, 401, cors, {
          'Cache-Control': 'no-store'
        });
      }
      const noStoreHeaders = { 'Cache-Control': 'no-store, must-revalidate' };
      const nowMs = Date.now();
      const ptDate = getQuotaPacificDateKey(nowMs);
      const kvKey = `gemini:quota:v3:${ptDate}`;
      const catalogKvKey = 'gemini:catalog:v3';

      const loadCurrentState = async () => {
        let stored = null;
        let storedCatalog = null;
        if (env?.SHARED_CACHE) {
          try {
            [stored, storedCatalog] = await Promise.all([
              env.SHARED_CACHE.get(kvKey, 'json'),
              env.SHARED_CACHE.get(catalogKvKey, 'json')
            ]);
          } catch {}
        }
        return normalizeGeminiQuotaState(
          {
            ...(stored || {}),
            ...(storedCatalog?.catalogSchemaVersion ? { catalogSchemaVersion: storedCatalog.catalogSchemaVersion } : {}),
            ...(storedCatalog?.pools ? { pools: storedCatalog.pools } : {}),
            ...(storedCatalog?.catalogUpdatedAtMs ? { catalogUpdatedAtMs: storedCatalog.catalogUpdatedAtMs } : {}),
            ...(storedCatalog?.limitProbeUpdatedAtMs ? { limitProbeUpdatedAtMs: storedCatalog.limitProbeUpdatedAtMs } : {}),
            ...(storedCatalog?.limitRevalidatedAtMs ? { limitRevalidatedAtMs: storedCatalog.limitRevalidatedAtMs } : {}),
            ...(storedCatalog?.modelCatalogMeta ? { modelCatalogMeta: storedCatalog.modelCatalogMeta } : {}),
            deprecatedModels: {
              ...(storedCatalog?.deprecatedModels || {}),
              ...(stored?.deprecatedModels || {})
            },
            zeroQuotaModels: {
              ...(storedCatalog?.zeroQuotaModels || {}),
              ...(stored?.zeroQuotaModels || {})
            },
            discoveredLimits: {
              ...(storedCatalog?.discoveredLimits || {}),
              ...(stored?.discoveredLimits || {})
            },
            probedModels: {
              ...(storedCatalog?.probedModels || {}),
              ...(stored?.probedModels || {})
            },
            learnedRpdCaps: {
              ...(storedCatalog?.learnedRpdCaps || {}),
              ...(stored?.learnedRpdCaps || {})
            },
            learnedRpdCapsUpdatedAtMs: {
              ...(storedCatalog?.learnedRpdCapsUpdatedAtMs || {}),
              ...(stored?.learnedRpdCapsUpdatedAtMs || {})
            }
          },
          nowMs
        );
      };

      if (request.method === 'GET') {
        const quotaState = await loadCurrentState();
        let activeTeamAbbrs = ['SF'];
        if (url.searchParams.get('includeActiveTeams') === '1' && env?.SHARED_CACHE) {
          const seenSet = new Set(['SF']);
          const cutoffMs = nowMs - 14 * 86_400_000;
          const allAbbrs = Object.values(TEAM_REGISTRY || {})
            .map(t => String(t?.abbr || '').toUpperCase())
            .filter(Boolean);
          const reads = await Promise.all(
            allAbbrs.map(async abbr => {
              try {
                const rawDate = await env.SHARED_CACHE.get(`team:last_seen:${abbr}`);
                return [abbr, rawDate];
              } catch {
                return [abbr, null];
              }
            })
          );
          for (const [abbr, rawDate] of reads) {
            if (!rawDate) continue;
            const parsedMs = Date.parse(`${String(rawDate).slice(0, 10)}T12:00:00Z`);
            if (Number.isFinite(parsedMs) && parsedMs >= cutoffMs) {
              seenSet.add(abbr);
            }
          }
          activeTeamAbbrs = [...seenSet];
        }
        return jsonResp(
          {
            ok: true,
            datePt: ptDate,
            quotaState,
            activeTeamAbbrs
          },
          200,
          cors,
          noStoreHeaders
        );
      }

      let body = null;
      try {
        body = await request.json();
      } catch {}
      if (!body?.quotaState || typeof body.quotaState !== 'object') {
        return jsonResp({ error: 'Invalid quotaState payload' }, 400, cors, noStoreHeaders);
      }
      const current = await loadCurrentState();
      const merged = mergeGeminiQuotaStates(current, body.quotaState, nowMs);
      await saveWorkerQuotaState(env, kvKey, catalogKvKey, merged);
      return jsonResp(
        {
          ok: true,
          datePt: ptDate,
          quotaState: merged
        },
        200,
        cors,
        noStoreHeaders
      );
    }

    // 3b. Ultra-Low-Latency Edge-Cached Gamecast Proxy (2s live situation / 3s live summary / 1h final summary; 0 KV writes!)
    // Uses `site.api.espn.com` (Worker-safe; `site.web.api.espn.com` & `sports.core` WAF-block Worker IPs).
    if (request.method === 'GET' && url.pathname === '/api/gamecast') {
      const eventId = String(url.searchParams.get('event') || '').trim();
      const mode = String(url.searchParams.get('mode') || 'summary').trim().toLowerCase();
      if (!/^\d{6,12}$/.test(eventId)) {
        return jsonResp({ error: 'Invalid numeric ESPN event ID' }, 400, cors);
      }
      if (mode !== 'summary' && mode !== 'situation') {
        return jsonResp({ error: 'Invalid gamecast mode (use summary or situation)' }, 400, cors);
      }

      const upstreamUrl = `https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${encodeURIComponent(eventId)}`;
      const edgeCache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;
      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.search = `?event=${encodeURIComponent(eventId)}&mode=${encodeURIComponent(mode)}`;
      const cacheKeyReq = new Request(cacheKeyUrl.toString(), { method: 'GET' });
      const summaryKeyUrl = new URL(request.url);
      summaryKeyUrl.search = `?event=${encodeURIComponent(eventId)}&mode=summary`;
      const summaryKeyReq = new Request(summaryKeyUrl.toString(), { method: 'GET' });

      if (edgeCache) {
        try {
          const hit = await edgeCache.match(cacheKeyReq);
          if (hit) {
            const hitHeaders = new Headers(hit.headers);
            for (const [k, v] of Object.entries(cors)) hitHeaders.set(k, v);
            hitHeaders.set('X-Gamecast-Cache', 'HIT');
            return new Response(hit.body, { status: hit.status, headers: hitHeaders });
          }
        } catch {}
      }

      try {
        // Reuse cached upstream `summary` when `mode=situation` misses so we never double-fetch 400KB ESPN JSON!
        let rawText = '';
        let summaryCacheReused = false;
        if (mode === 'situation' && edgeCache) {
          try {
            const sumHit = await edgeCache.match(summaryKeyReq);
            if (sumHit && sumHit.ok) {
              rawText = await sumHit.text();
              summaryCacheReused = Boolean(rawText);
            }
          } catch {}
        }
        if (!rawText) {
          const upRes = await fetch(upstreamUrl, {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(5000)
          });
          if (!upRes.ok) {
            return jsonResp(
              { error: `Upstream ESPN returned ${upRes.status}` },
              upRes.status >= 400 && upRes.status < 500 ? upRes.status : 502,
              cors
            );
          }
          rawText = await upRes.text();
        }
        let parsed = null;
        try {
          parsed = JSON.parse(rawText);
        } catch {}
        const comp = parsed?.header?.competitions?.[0] || {};
        const st = String(comp?.status?.type?.state || '').toLowerCase();
        const kickoffMs = Date.parse(comp?.date || '');
        const isImminentPreKickoff =
          st === 'pre' && Number.isFinite(kickoffMs) && Date.now() >= kickoffMs - 15 * 60_000;
        const isNewlyPostSettling =
          st === 'post' && Number.isFinite(kickoffMs) && Date.now() - kickoffMs <= 6 * 3_600_000;
        const summaryTtlSec =
          st === 'post' ? (isNewlyPostSettling ? 45 : 3600) : st === 'pre' ? (isImminentPreKickoff ? 3 : 30) : 3;

        // Populate shared `summary` edge cache when fetched on behalf of `mode=situation`
        if (mode === 'situation' && !summaryCacheReused && edgeCache && rawText) {
          const sumPut = edgeCache
            .put(
              summaryKeyReq,
              new Response(rawText, {
                status: 200,
                headers: {
                  'Content-Type': 'application/json; charset=utf-8',
                  'Cache-Control': `public, max-age=${summaryTtlSec}, s-maxage=${summaryTtlSec}`
                }
              })
            )
            .catch(() => {});
          if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(sumPut);
          else await sumPut;
        }

        let bodyOut = rawText;
        let ttlSec = summaryTtlSec;
        if (mode === 'situation') {
          ttlSec = st === 'post' ? 60 : 2;
          const sit = parsed?.situation || comp?.situation || {};
          const curDrv = parsed?.drives?.current;
          const prevDrvs = Array.isArray(parsed?.drives?.previous) ? parsed.drives.previous : [];
          const lastDrv = curDrv?.plays?.length ? curDrv : prevDrvs[prevDrvs.length - 1];
          const lastPl = lastDrv?.plays?.[lastDrv.plays.length - 1] || null;
          const totalPlays =
            prevDrvs.reduce((acc, d) => acc + (Array.isArray(d?.plays) ? d.plays.length : 0), 0) +
            (Array.isArray(curDrv?.plays) ? curDrv.plays.length : 0);
          const sitPlayId = String(sit?.lastPlay?.id || '');
          const lastPlId = String(lastPl?.id || '');
          const useLastPlEnd = Boolean(lastPl && (!sitPlayId || (lastPlId && sitPlayId !== lastPlId)));
          const compactSit = {
            state: st || 'pre',
            clock: comp?.status?.displayClock || '',
            period: comp?.status?.period || 0,
            totalPlays,
            lastPlay: { id: lastPlId || sitPlayId },
            down: useLastPlEnd ? (lastPl?.end?.down ?? sit?.down ?? -1) : (sit?.down ?? lastPl?.end?.down ?? -1),
            distance: useLastPlEnd
              ? (lastPl?.end?.distance ?? sit?.distance ?? -1)
              : (sit?.distance ?? lastPl?.end?.distance ?? -1),
            yardLine: useLastPlEnd
              ? (lastPl?.end?.yardLine ?? sit?.yardLine ?? -1)
              : (sit?.yardLine ?? lastPl?.end?.yardLine ?? -1),
            possession: sit?.possession || lastPl?.end?.team?.id || '',
            homeTimeouts: sit?.homeTimeouts ?? -1,
            awayTimeouts: sit?.awayTimeouts ?? -1,
            isRedZone: Boolean(sit?.isRedZone),
            downDistanceText: String(
              useLastPlEnd
                ? lastPl?.end?.shortDownDistanceText || lastPl?.end?.downDistanceText || sit?.downDistanceText || ''
                : sit?.downDistanceText || sit?.shortDownDistanceText || lastPl?.end?.shortDownDistanceText || ''
            ).trim()
          };
          bodyOut = JSON.stringify(compactSit);
        }

        const outHeaders = new Headers({
          ...cors,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': `public, max-age=${ttlSec}, s-maxage=${ttlSec}`,
          'X-Gamecast-Cache': 'MISS',
          'X-Gamecast-TTL': String(ttlSec)
        });
        const responseToReturn = new Response(bodyOut, { status: 200, headers: outHeaders });
        if (edgeCache) {
          const toCache = responseToReturn.clone();
          const putPromise = edgeCache.put(cacheKeyReq, toCache).catch(() => {});
          if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putPromise);
          else await putPromise;
        }
        return responseToReturn;
      } catch {
        return jsonResp({ error: 'Upstream ESPN gamecast unreachable' }, 502, cors);
      }
    }

    // 3c. Edge-Cached ESPN Depth Chart Proxy (`/api/espn-depthchart?team=<slugOrId>`)
    // ESPN's `/teams/{team}/depthcharts` omits `Access-Control-Allow-Origin` headers in browsers,
    // which previously caused live client opponent & active-team depth-chart fetches to fail CORS.
    // Proxies Worker-safe `site.api.espn.com` with 300s `caches.default` TTL (0 KV writes).
    if (request.method === 'GET' && url.pathname === '/api/espn-depthchart') {
      const rawTeam = String(url.searchParams.get('team') || '').trim().toLowerCase();
      const normalizedTeam = rawTeam === 'was' ? 'wsh' : rawTeam;
      if (!/^(?:[a-z]{2,4}|\d{1,2})$/.test(normalizedTeam)) {
        return jsonResp({ error: 'Invalid ESPN team identifier' }, 400, cors);
      }

      const upstreamUrl = `https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${encodeURIComponent(normalizedTeam)}/depthcharts`;
      const edgeCache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;
      const cacheKeyUrl = new URL(request.url);
      cacheKeyUrl.search = `?team=${encodeURIComponent(normalizedTeam)}`;
      const cacheKeyReq = new Request(cacheKeyUrl.toString(), { method: 'GET' });

      if (edgeCache) {
        try {
          const hit = await edgeCache.match(cacheKeyReq);
          if (hit) {
            const hitHeaders = new Headers(hit.headers);
            for (const [k, v] of Object.entries(cors)) hitHeaders.set(k, v);
            hitHeaders.set('X-DepthChart-Cache', 'HIT');
            return new Response(hit.body, { status: hit.status, headers: hitHeaders });
          }
        } catch {}
      }

      try {
        const upRes = await fetch(upstreamUrl, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(5500)
        });
        if (!upRes.ok) {
          return jsonResp(
            { error: `Upstream ESPN depthchart returned ${upRes.status}` },
            upRes.status >= 400 && upRes.status < 500 ? upRes.status : 502,
            cors
          );
        }
        const rawText = await upRes.text();
        const ttlSec = 300;
        const outHeaders = new Headers({
          ...cors,
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': `public, max-age=${ttlSec}, s-maxage=${ttlSec}`,
          'X-DepthChart-Cache': 'MISS'
        });
        const responseToReturn = new Response(rawText, { status: 200, headers: outHeaders });
        if (edgeCache) {
          const toCache = responseToReturn.clone();
          const putPromise = edgeCache.put(cacheKeyReq, toCache).catch(() => {});
          if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putPromise);
          else await putPromise;
        }
        return responseToReturn;
      } catch {
        return jsonResp({ error: 'Upstream ESPN depthchart unreachable' }, 502, cors);
      }
    }

    // 3d. Zero-CPU Edge-Cached nflverse Live Stats & Snap Counts Streaming Proxy (30-min Edge TTL; 0 KV writes!)
    // Strictly allowlisted datasets only — ensures hourly updates & official NFL stat corrections propagate within 30–60m across all 32 teams.
    if (request.method === 'GET' && url.pathname === '/api/nflverse-feed') {
      const dataset = String(url.searchParams.get('dataset') || '').trim().toLowerCase();
      const seasonRaw = String(url.searchParams.get('season') || '2026').trim();
      const upstreamUrl = resolveAllowedNflverseFeedUrl(dataset, seasonRaw);
      if (!upstreamUrl) {
        return jsonResp({ error: 'Unsupported nflverse dataset or season' }, 400, cors);
      }
      const edgeTtlSec = 1800; // 30 min — balances rapid stat-correction propagation with free CDN caching
      const edgeCache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;
      const cacheKeyUrl = new URL(`${url.origin}/api/nflverse-feed`);
      cacheKeyUrl.searchParams.set('dataset', dataset);
      cacheKeyUrl.searchParams.set('season', String(Number(seasonRaw) || 2026));
      const cacheKeyReq = new Request(cacheKeyUrl.toString(), { method: 'GET' });

      if (edgeCache) {
        try {
          const hit = await edgeCache.match(cacheKeyReq);
          if (hit) {
            const hitHeaders = new Headers(hit.headers);
            for (const [k, v] of Object.entries(cors)) hitHeaders.set(k, v);
            hitHeaders.set('X-Nflverse-Cache', 'HIT');
            return new Response(hit.body, { status: hit.status, headers: hitHeaders });
          }
        } catch {}
      }

      try {
        const upstreamRes = await fetch(upstreamUrl, {
          redirect: 'follow',
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; 49ersFaithfulStatsSync/1.0)',
            Accept: '*/*'
          },
          signal: AbortSignal.timeout(12000)
        });
        if (!upstreamRes.ok) {
          return jsonResp(
            { error: `Upstream nflverse feed returned HTTP ${upstreamRes.status}` },
            upstreamRes.status === 404 ? 404 : 502,
            cors
          );
        }
        const outHeaders = new Headers({
          ...cors,
          'Content-Type': 'application/octet-stream',
          'Cache-Control': `public, max-age=${edgeTtlSec}, s-maxage=${edgeTtlSec}, stale-while-revalidate=3600`,
          'X-Nflverse-Dataset': dataset,
          'X-Nflverse-Cache': 'MISS',
          'X-Edge-Cached-At': new Date().toISOString()
        });
        const upstreamLastMod = upstreamRes.headers.get('last-modified');
        if (upstreamLastMod) outHeaders.set('X-Nflverse-Last-Modified', upstreamLastMod);
        const upstreamEtag = upstreamRes.headers.get('etag');
        if (upstreamEtag) outHeaders.set('ETag', upstreamEtag);

        const responseToReturn = new Response(upstreamRes.body, { status: 200, headers: outHeaders });
        if (edgeCache) {
          const toCache = responseToReturn.clone();
          const putPromise = edgeCache.put(cacheKeyReq, toCache).catch(() => {});
          if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putPromise);
          else await putPromise;
        }
        return responseToReturn;
      } catch {
        return jsonResp({ error: 'Upstream nflverse feed unreachable' }, 502, cors);
      }
    }

    // 3d-bis. Edge-Cached Official 32-Team Weekly Injury Report
    // Combines: (1) both clubs' official `/rss/news` Week-N Injury Report articles (exact Wed/Thu/Fri +
    // Injury / `NIR - Rest` reasons for both teams), (2) NFL.com league-wide GSIS report, and
    // (3) optional 15-min-cached nflverse `injuries_{season}.csv` body-part enrichment (0 KV writes!).
    if (request.method === 'GET' && url.pathname === '/api/injury-report') {
      const seasonYr = Math.max(2020, Math.min(2035, Number(url.searchParams.get('season')) || 2026));
      const weekNum = Math.max(1, Math.min(22, Number(url.searchParams.get('week')) || 1));
      const stRaw = String(url.searchParams.get('seasonType') || 'REG').trim().toUpperCase();
      const seasonType = stRaw === 'POST' || stRaw === 'PRE' ? stRaw : 'REG';
      const reqTeam = normalizeAnyTeamAbbr(url.searchParams.get('team') || '');
      const reqOpp = normalizeAnyTeamAbbr(url.searchParams.get('opp') || '');
      const nflWeekSeg =
        seasonType === 'POST'
          ? `POST${weekNum > 18 ? weekNum - 18 : weekNum}`
          : seasonType === 'PRE'
            ? `PRE${weekNum}`
            : `REG${weekNum}`;
      const edgeTtlSec = 180; // 3 min CDN cache across all 32 clubs
      const edgeCache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;
      const matchupKeyPart = [reqTeam, reqOpp].filter(Boolean).sort().join('_') || 'all32';
      const matchupCacheReq = new Request(
        `${url.origin}/api/injury-report?_v=2&_m=${matchupKeyPart}&season=${seasonYr}&week=${nflWeekSeg}`,
        { method: 'GET' }
      );
      const leagueCacheReq = new Request(
        `${url.origin}/api/injury-report?_v=2&_league=all32&season=${seasonYr}&week=${nflWeekSeg}`,
        { method: 'GET' }
      );

      const filterAndRespond = (obj, cacheStatus) => {
        let teamsOut = obj.teams || {};
        if (reqTeam || reqOpp) {
          const filtered = {};
          if (reqTeam && Array.isArray(teamsOut[reqTeam])) filtered[reqTeam] = teamsOut[reqTeam];
          if (reqOpp && Array.isArray(teamsOut[reqOpp])) filtered[reqOpp] = teamsOut[reqOpp];
          teamsOut = filtered;
        }
        return jsonResp(
          {
            ok: true,
            season: obj.season,
            week: obj.week,
            seasonType: obj.seasonType,
            fetchedAt: obj.fetchedAt,
            teams: teamsOut
          },
          200,
          {
            ...cors,
            'Cache-Control': `public, max-age=${edgeTtlSec}, s-maxage=${edgeTtlSec}, stale-while-revalidate=300`,
            'X-Injury-Cache': cacheStatus
          }
        );
      };

      if (edgeCache && (reqTeam || reqOpp)) {
        try {
          const mHit = await edgeCache.match(matchupCacheReq);
          if (mHit) {
            const cachedM = await mHit.json();
            if (cachedM?.teams && typeof cachedM.teams === 'object') {
              return filterAndRespond(cachedM, 'HIT');
            }
          }
        } catch {}
      }

      // Helper: fetch latest Week-N official injury/practice report article from a club's `/rss/news`
      const fetchClubInjuryArticleForDomain = async (domain, teamAbbrA, teamAbbrB) => {
        if (!domain) return null;
        try {
          const rssRes = await fetch(`https://www.${domain}/rss/news`, {
            redirect: 'follow',
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; 49ersFaithfulInjurySync/1.0)', Accept: 'application/rss+xml,application/xml,text/xml' },
            signal: AbortSignal.timeout(2800)
          }).catch(() => null);
          if (!rssRes?.ok) return null;
          const rssXml = await rssRes.text();
          const teamA = getTeamByAbbr(teamAbbrA);
          const teamB = teamAbbrB ? getTeamByAbbr(teamAbbrB) : null;
          const wkRe = new RegExp(`\\b(?:week[- ]?${weekNum}|wk[- ]?${weekNum})\\b`, 'i');
          const injRe = /\b(?:injury[- ]report|practice[- ]report)\b/i;
          const badRe = /\b(?:inactives?|postgame|post-game|watch|podcast|morning[- ]report|5[- ]takeaways)\b/i;
          const nickA = teamA?.nickname ? teamA.nickname.toLowerCase() : '';
          const nickB = teamB?.nickname ? teamB.nickname.toLowerCase() : '';
          let bestUrl = '';
          let bestScore = -1;
          for (const im of rssXml.matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
            const itemXml = im[0];
            const title = (itemXml.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '').trim();
            const link = (itemXml.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '').trim();
            const hay = `${title} ${link}`;
            if (!link || !injRe.test(hay) || badRe.test(hay)) continue;
            const pubRaw = itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1] || '';
            const pubMs = pubRaw ? Date.parse(pubRaw) : NaN;
            if (Number.isFinite(pubMs) && Date.now() - pubMs > 6.5 * 86_400_000) continue;
            let score = 0;
            if (wkRe.test(hay)) score += 10;
            if (nickA && hay.toLowerCase().includes(nickA)) score += 4;
            if (nickB && hay.toLowerCase().includes(nickB)) score += 4;
            if (/injury[- ]report/i.test(hay)) score += 2;
            if (score > bestScore) {
              bestScore = score;
              bestUrl = link;
            }
          }
          if (!bestUrl || bestScore < 4) return null;
          const artRes = await fetch(bestUrl, {
            redirect: 'follow',
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; 49ersFaithfulInjurySync/1.0)', Accept: 'text/html,application/xhtml+xml' },
            signal: AbortSignal.timeout(3200)
          }).catch(() => null);
          if (!artRes?.ok) return null;
          const artHtml = await artRes.text();
          if (!artHtml || !artHtml.includes('<table')) return null;
          return parseOfficialClubInjuryReportHtml(artHtml, teamB?.fullName || '', teamAbbrA);
        } catch {
          return null;
        }
      };

      try {
        // 1. Fetch/load league-wide NFL.com report (+ optional nflverse CSV enrichment)
        let leagueTeams = null;
        if (edgeCache) {
          try {
            const lHit = await edgeCache.match(leagueCacheReq);
            if (lHit) {
              const lObj = await lHit.json();
              if (lObj?.teams && typeof lObj.teams === 'object') leagueTeams = lObj.teams;
            }
          } catch {}
        }

        const teamCfgA = reqTeam ? getTeamByAbbr(reqTeam) : null;
        const teamCfgB = reqOpp ? getTeamByAbbr(reqOpp) : null;

        const [nflLeagueRes, clubArtA, clubArtB] = await Promise.all([
          leagueTeams
            ? Promise.resolve(leagueTeams)
            : (async () => {
                const nflUrl = `https://www.nfl.com/injuries/league/${seasonYr}/${nflWeekSeg}`;
                const nflRes = await fetch(nflUrl, {
                  redirect: 'follow',
                  headers: {
                    'User-Agent': 'Mozilla/5.0 (compatible; 49ersFaithfulInjurySync/1.0)',
                    Accept: 'text/html,application/xhtml+xml'
                  },
                  signal: AbortSignal.timeout(6000)
                }).catch(() => null);
                if (!nflRes?.ok) return {};
                const nflHtml = await nflRes.text();
                const parsedLeague = parseNflComLeagueInjuryReportHtml(nflHtml);
                const teamsByAbbr = parsedLeague.teamsByAbbr || {};
                // Best-effort body-part enrichment from nflverse `injuries_{season}.csv` (15-min cache)
                const hasAnyBlank = Object.values(teamsByAbbr).some(
                  rows => Array.isArray(rows) && rows.some(r => !r.injuryType)
                );
                if (hasAnyBlank) {
                  try {
                    const csvCacheReq = new Request(
                      `${url.origin}/api/injury-report?_nflverse_csv=1&season=${seasonYr}`,
                      { method: 'GET' }
                    );
                    let csvText = '';
                    if (edgeCache) {
                      const csvHit = await edgeCache.match(csvCacheReq).catch(() => null);
                      if (csvHit) csvText = await csvHit.text().catch(() => '');
                    }
                    if (!csvText) {
                      const csvRes = await fetch(
                        `${NFLVERSE_RELEASES_BASE}/injuries/injuries_${seasonYr}.csv`,
                        {
                          redirect: 'follow',
                          headers: { 'User-Agent': 'Mozilla/5.0 (compatible; 49ersFaithfulInjurySync/1.0)' },
                          signal: AbortSignal.timeout(3500)
                        }
                      ).catch(() => null);
                      if (csvRes?.ok) {
                        csvText = await csvRes.text();
                        if (edgeCache && csvText.length > 200) {
                          const csvPut = edgeCache.put(
                            csvCacheReq,
                            new Response(csvText, {
                              status: 200,
                              headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=900' }
                            })
                          ).catch(() => {});
                          if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(csvPut);
                          else await csvPut;
                        }
                      }
                    }
                    if (csvText) {
                      const lines = csvText.split(/\r?\n/);
                      const hdr = (lines[0] || '').split(',').map(s => s.trim().toLowerCase());
                      const iTeam = hdr.indexOf('team');
                      const iWeek = hdr.indexOf('week');
                      const iName = hdr.indexOf('full_name');
                      const iRep1 = hdr.indexOf('report_primary_injury');
                      const iRep2 = hdr.indexOf('report_secondary_injury');
                      const iPrac1 = hdr.indexOf('practice_primary_injury');
                      const iPrac2 = hdr.indexOf('practice_secondary_injury');
                      if (iTeam >= 0 && iWeek >= 0 && iName >= 0 && (iPrac1 >= 0 || iRep1 >= 0)) {
                        const splitCsv = line => {
                          const out = [];
                          let cur = '';
                          let inQ = false;
                          for (let ci = 0; ci < line.length; ci++) {
                            const ch = line[ci];
                            if (ch === '"') {
                              if (inQ && line[ci + 1] === '"') { cur += '"'; ci++; }
                              else inQ = !inQ;
                            } else if (ch === ',' && !inQ) {
                              out.push(cur);
                              cur = '';
                            } else {
                              cur += ch;
                            }
                          }
                          out.push(cur);
                          return out;
                        };
                        const injLookup = new Map();
                        for (let li = 1; li < lines.length; li++) {
                          const ln = lines[li];
                          if (!ln) continue;
                          const cols = splitCsv(ln);
                          if (Number(cols[iWeek]) !== weekNum) continue;
                          const ab = normalizeAnyTeamAbbr(cols[iTeam] || '');
                          const pk = canonicalInjuryPlayerKey(cols[iName] || '');
                          if (!ab || !pk) continue;
                          const parts = [
                            iRep1 >= 0 ? (cols[iRep1] || '').trim() : '',
                            iRep2 >= 0 ? (cols[iRep2] || '').trim() : '',
                            iPrac1 >= 0 ? (cols[iPrac1] || '').trim() : '',
                            iPrac2 >= 0 ? (cols[iPrac2] || '').trim() : ''
                          ].filter(Boolean);
                          const uniq = [...new Set(parts)];
                          if (uniq.length > 0) injLookup.set(`${ab}:${pk}`, uniq.slice(0, 2).join(', '));
                        }
                        for (const [ab, rows] of Object.entries(teamsByAbbr)) {
                          for (const r of rows) {
                            if (r.injuryType) continue;
                            const hitInj = injLookup.get(`${ab}:${canonicalInjuryPlayerKey(r.name)}`);
                            if (hitInj) r.injuryType = hitInj;
                          }
                        }
                      }
                    }
                  } catch {}
                }
                if (edgeCache && parsedLeague.teamCount > 0) {
                  const lPut = edgeCache.put(
                    leagueCacheReq,
                    new Response(
                      JSON.stringify({ season: seasonYr, week: weekNum, seasonType, fetchedAt: new Date().toISOString(), teams: teamsByAbbr }),
                      { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${edgeTtlSec}` } }
                    )
                  ).catch(() => {});
                  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(lPut);
                  else await lPut;
                }
                return teamsByAbbr;
              })(),
          teamCfgA?.clubDomain ? fetchClubInjuryArticleForDomain(teamCfgA.clubDomain, reqTeam, reqOpp) : Promise.resolve(null),
          teamCfgB?.clubDomain ? fetchClubInjuryArticleForDomain(teamCfgB.clubDomain, reqTeam, reqOpp) : Promise.resolve(null)
        ]);

        const mergedTeams = {};
        for (const [ab, rows] of Object.entries(nflLeagueRes || {})) {
          mergedTeams[ab] = Array.isArray(rows) ? rows.map(r => ({ ...r, source: 'nfl_league' })) : [];
        }

        const mergeClubMapIntoTeam = (abbr, clubMap) => {
          if (!abbr || !(clubMap instanceof Map) || clubMap.size === 0) return;
          const byKey = new Map();
          for (const r of mergedTeams[abbr] || []) {
            const pk = canonicalInjuryPlayerKey(r.name);
            if (pk) byKey.set(pk, { ...r });
          }
          for (const [pk, cr] of clubMap.entries()) {
            const prev = byKey.get(pk);
            const latestPs = cr.fri && cr.fri !== '-' ? cr.fri : cr.thu && cr.thu !== '-' ? cr.thu : cr.wed || prev?.practiceStatus || '-';
            byKey.set(pk, {
              name: cr.name || prev?.name || '',
              position: cr.position || prev?.position || '',
              injuryType: cr.injuryType || prev?.injuryType || '',
              wed: cr.wed || '-',
              thu: cr.thu || '-',
              fri: cr.fri || '-',
              practiceStatus: latestPs,
              gameStatus: cr.gameStatus || prev?.gameStatus || '',
              source: 'club_article'
            });
          }
          mergedTeams[abbr] = [...byKey.values()];
        };

        // Prefer whichever club article populated the team (if both exist, apply B first then A so A wins ties)
        if (clubArtB?.hasSfReport && reqTeam) mergeClubMapIntoTeam(reqTeam, clubArtB.sfByKey);
        if (clubArtB?.hasOppReport && reqOpp) mergeClubMapIntoTeam(reqOpp, clubArtB.oppByKey);
        if (clubArtA?.hasSfReport && reqTeam) mergeClubMapIntoTeam(reqTeam, clubArtA.sfByKey);
        if (clubArtA?.hasOppReport && reqOpp) mergeClubMapIntoTeam(reqOpp, clubArtA.oppByKey);

        const outObj = {
          season: seasonYr,
          week: weekNum,
          seasonType,
          fetchedAt: new Date().toISOString(),
          teams:
            reqTeam || reqOpp
              ? {
                  ...(reqTeam ? { [reqTeam]: mergedTeams[reqTeam] || [] } : {}),
                  ...(reqOpp ? { [reqOpp]: mergedTeams[reqOpp] || [] } : {})
                }
              : mergedTeams
        };
        if (edgeCache && (reqTeam || reqOpp) && Object.keys(outObj.teams).length > 0) {
          const mPut = edgeCache.put(
            matchupCacheReq,
            new Response(JSON.stringify(outObj), {
              status: 200,
              headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${edgeTtlSec}` }
            })
          ).catch(() => {});
          if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(mPut);
          else await mPut;
        }
        return filterAndRespond(outObj, 'MISS');
      } catch {
        return jsonResp({ error: 'Upstream NFL injury report unreachable' }, 502, cors);
      }
    }

    // 3e. Edge-Cached Live 6-Source NFL Power Rankings Endpoint (45-min Edge TTL; 0 KV writes!)
    // Fetches league-wide rankings payloads once and caches verified source entries for all 32 teams.
    if (request.method === 'GET' && url.pathname === '/api/live-power-rankings') {
      const seasonYr = Math.max(2020, Math.min(2035, Number(url.searchParams.get('season')) || 2026));
      const curWk = Math.max(1, Math.min(22, Number(url.searchParams.get('week')) || 1));
      const edgeTtlSec = 2700; // 45 min
      const edgeCache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;
      const leagueCacheUrl = new URL(`${url.origin}/api/live-power-rankings`);
      leagueCacheUrl.searchParams.set('_league', 'all32');
      leagueCacheUrl.searchParams.set('season', String(seasonYr));
      leagueCacheUrl.searchParams.set('week', String(curWk));
      const leagueCacheReq = new Request(leagueCacheUrl.toString(), { method: 'GET' });

      let leagueMap = null;
      let cacheStatus = 'MISS';
      if (edgeCache) {
        try {
          const hit = await edgeCache.match(leagueCacheReq);
          if (hit) {
            leagueMap = await hit.json();
            cacheStatus = 'HIT';
          }
        } catch {
          leagueMap = null;
        }
      }

      if (!leagueMap) {
        try {
          const sharedPayloads = await fetchLeaguePowerRankingsPayloads({
            seasonYear: seasonYr,
            currentWeek: curWk
          });
          const byTeam = {};
          let cbsParsedCount = 0;
          let espnPanelParsedCount = 0;
          for (const club of Object.values(TEAM_REGISTRY)) {
            const espnEntry = sharedPayloads.espnPanelRaw
              ? parseEspnPanelArticle(
                  sharedPayloads.espnPanelRaw.articleMeta,
                  sharedPayloads.espnPanelRaw.storyHtml,
                  club.abbr
                )
              : null;
            const cbsEntry = parseCbsSportsHtml(sharedPayloads.cbsHtml, club.abbr);
            if (espnEntry) espnPanelParsedCount += 1;
            if (cbsEntry) cbsParsedCount += 1;
            byTeam[club.abbr] = [
              parseInpredictableHtml(sharedPayloads.inpredictableHtml, club.abbr),
              parseNfeloHtml(sharedPayloads.nfeloHtml, { seasonYear: seasonYr, teamAbbr: club.abbr }),
              parseRbsdmRatingsJson(sharedPayloads.rbsdmRatingsJson, sharedPayloads.rbsdmMetaJson, club.abbr),
              parseEspnFpiJson(sharedPayloads.espnFpiJson, club.abbr),
              espnEntry,
              cbsEntry
            ].filter(Boolean);
          }

          // Tier 2 Self-Healing Fallback (~2-4 Flash-Lite calls/week total across all 32 teams):
          // Only fires when CBS or ESPN Panel HTML was fetched but a CMS redesign broke regex parsing (<28/32 teams).
          const healPowerRankingsSource = async (srcId, srcLabel, rawHtml, srcUrl) => {
            if (!rawHtml || rawHtml.length < 1500) return;
            const kvHealKey = `pr:ai:v1:${srcId}:${seasonYr}:w${curWk}`;
            let healed = null;
            if (env?.SHARED_CACHE) {
              try {
                const rawCached = await env.SHARED_CACHE.get(kvHealKey);
                if (rawCached) healed = JSON.parse(rawCached);
              } catch {}
            }
            if (!healed && (env?.GEMINI_NFL_API_KEY || env?.GEMINI_API_KEY)) {
              const gen = await callGeminiSinglePass(env, {
                systemPrompt: 'Extract NFL team power rankings into strict JSON.',
                userPrompt: buildPowerRankingsFallbackPrompt({ sourceName: srcLabel, rawHtml }),
                thinkingLevel: 'NONE',
                jsonMode: true,
                responseSchema: POWER_RANKINGS_FALLBACK_SCHEMA,
                useGoogleSearch: false,
                pool: 'lite',
                team,
                maxOutputTokens: 2048,
                temperature: 0.05
              });
              if (gen.ok && gen.rawText) {
                const parsedAi = safeParseFirstJson(gen.rawText);
                if (Array.isArray(parsedAi?.rankings) && parsedAi.rankings.length >= 24) {
                  healed = parsedAi;
                  if (env?.SHARED_CACHE) {
                    const putP = env.SHARED_CACHE.put(kvHealKey, JSON.stringify(healed), {
                      expirationTtl: 60 * 60 * 24 * 7
                    }).catch(() => {});
                    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putP);
                  }
                }
              }
            }
            if (Array.isArray(healed?.rankings)) {
              for (const r of healed.rankings) {
                const abbr = normalizeAnyTeamAbbr(r?.teamAbbr || '');
                const rankNum = Number(r?.rank);
                if (!abbr || !byTeam[abbr] || !Number.isInteger(rankNum) || rankNum < 1 || rankNum > 32) continue;
                if (byTeam[abbr].some(e => e?.id === srcId)) continue;
                byTeam[abbr].push({
                  id: srcId,
                  name: srcLabel,
                  rank: rankNum,
                  url: srcUrl,
                  blurb: String(r?.blurb || '').trim().slice(0, 140),
                  weekLabel: String(healed.weekLabel || `Week ${curWk}`).trim(),
                  selfHealedAi: true
                });
              }
            }
          };
          if (cbsParsedCount < 28 && sharedPayloads.cbsHtml) {
            await healPowerRankingsSource(
              'cbs_sports',
              'CBS Sports',
              sharedPayloads.cbsHtml,
              'https://www.cbssports.com/nfl/powerrankings/'
            );
          }
          if (espnPanelParsedCount < 28 && sharedPayloads.espnPanelRaw?.storyHtml) {
            await healPowerRankingsSource(
              'espn_panel',
              'ESPN Panel',
              sharedPayloads.espnPanelRaw.storyHtml,
              sharedPayloads.espnPanelRaw.articleMeta?.url || 'https://www.espn.com/nfl/story/_/page/NFLpowerrankings/'
            );
          }
          leagueMap = {
            fetchedAt: new Date().toISOString(),
            seasonYear: seasonYr,
            week: curWk,
            byTeam
          };
          if (edgeCache && Object.values(byTeam).some(arr => arr.length > 0)) {
            const cacheResp = new Response(JSON.stringify(leagueMap), {
              status: 200,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': `public, max-age=${edgeTtlSec}, s-maxage=${edgeTtlSec}`
              }
            });
            const putPromise = edgeCache.put(leagueCacheReq, cacheResp).catch(() => {});
            if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putPromise);
            else await putPromise;
          }
        } catch {
          return jsonResp({ error: 'Upstream power rankings unreachable' }, 502, cors);
        }
      }

      const teamSources = Array.isArray(leagueMap?.byTeam?.[team.abbr]) ? leagueMap.byTeam[team.abbr] : [];
      return new Response(
        JSON.stringify({
          ok: true,
          teamAbbr: team.abbr,
          teamSlug: team.slug,
          seasonYear: seasonYr,
          fetchedAt: leagueMap?.fetchedAt || new Date().toISOString(),
          sources: teamSources
        }),
        {
          status: 200,
          headers: {
            ...cors,
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': `public, max-age=${edgeTtlSec}, s-maxage=${edgeTtlSec}`,
            'X-PowerRankings-Cache': cacheStatus
          }
        }
      );
    }

    // 4. Ultra-Fast Edge-Cached Live Wire (10s live-game / 25s standard TTL; 0 KV writes via `caches.default`!)
    if (request.method === 'GET' && url.pathname === '/api/live-wire') {
      const liveMode = url.searchParams.get('live') === '1';
      const liveEventId = String(url.searchParams.get('event') || '').replace(/[^0-9]/g, '');
      const edgeTtlSec = liveMode ? 10 : 25;
      return handleCachedEdgeGet(request, team.abbr, edgeTtlSec, async () => {
        const teamOfficialXHandle = team.officialXHandle || OFFICIAL_TEAM_X_HANDLES[team.abbr] || '';
        const clubVideosUrl = team.clubRssUrls?.[1] || `https://www.${team.clubDomain}/rss/videos`;
        const clubVideosSitemapUrl = `https://www.${team.clubDomain}/sitemap-video-fast-changing.xml`;
        const xSyndicationHeaders = {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9'
        };

        // Load the active club's own static `reporters.json` & `roster.json` directly from local Pages ASSETS (0ms!)
        // so ALL 32 clubs get identical data-driven local beat/film X polling, dynamic player @handle matching,
        // local beat/blog/USA Today Wire RSS feeds, and embedded X allowlisting with zero SF-only hardcoding.
        const teamDataBasePath = `/data/teams/${team.slug}`;
        const readLocalTeamJson = async fileName => {
          if (!env?.ASSETS) return null;
          try {
            const res = await env.ASSETS.fetch(new Request(`${url.origin}${teamDataBasePath}/${fileName}`));
            return res.ok ? await res.json() : null;
          } catch {
            return null;
          }
        };
        const [teamReportersJson, teamRosterJson] = await Promise.all([
          readLocalTeamJson('reporters.json'),
          readLocalTeamJson('roster.json')
        ]);
        const teamExtraRssFeeds = resolveTeamBeatRssFeeds(team, teamReportersJson).slice(0, 7);
        const edgeFilmAndBeatXSpecs = selectEdgeLiveWireXSpecs(team, teamReportersJson, 4);

        let teamXStatus = 0;
        let nflXStatus = 0;
        const [
          rssXml,
          clubVideosXml,
          clubVideosSitemapXml,
          pfrXml,
          espnNews,
          liveSummaryJson,
          teamXTimelineHtml,
          nflXTimelineHtml,
          nflYtRssXml,
          extraFilmXHtmls,
          ...teamFeedXmls
        ] = await Promise.all([
          fetch(team.clubRssUrls[0], { signal: AbortSignal.timeout(4500) })
            .then(r => (r.ok ? r.text() : ''))
            .catch(() => ''),
          fetch(clubVideosUrl, { signal: AbortSignal.timeout(4000) })
            .then(r => (r.ok ? r.text() : ''))
            .catch(() => ''),
          fetch(clubVideosSitemapUrl, { signal: AbortSignal.timeout(3500) })
            .then(r => (r.ok ? r.text() : ''))
            .catch(() => ''),
          fetch(`https://www.profootballrumors.com/${team.otcSlug}/feed`, { signal: AbortSignal.timeout(4500) })
            .then(r => (r.ok ? r.text() : ''))
            .catch(() => ''),
          // Server-side Worker MUST use `site.api.espn.com` (no CORS needed; `site.web.api.espn.com` WAF blocks Worker IPs)
          fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/news?team=${team.espnId}&limit=25`, {
            signal: AbortSignal.timeout(4500)
          })
            .then(r => (r.ok ? r.json() : null))
            .catch(() => null),
          liveEventId
            ? fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${liveEventId}`, {
                signal: AbortSignal.timeout(4000)
              })
                .then(r => (r.ok ? r.json() : null))
                .catch(() => null)
            : Promise.resolve(null),
          teamOfficialXHandle
            ? fetch(`https://syndication.twitter.com/srv/timeline-profile/screen-name/${encodeURIComponent(teamOfficialXHandle)}`, {
                headers: xSyndicationHeaders,
                signal: AbortSignal.timeout(3500)
              })
                .then(r => {
                  teamXStatus = r.status;
                  return r.ok ? r.text() : '';
                })
                .catch(() => '')
            : Promise.resolve(''),
          liveMode
            ? fetch('https://syndication.twitter.com/srv/timeline-profile/screen-name/NFL', {
                headers: xSyndicationHeaders,
                signal: AbortSignal.timeout(3500)
              })
                .then(r => {
                  nflXStatus = r.status;
                  return r.ok ? r.text() : '';
                })
                .catch(() => '')
            : Promise.resolve(''),
          liveMode
            ? fetch('https://www.youtube.com/feeds/videos.xml?channel_id=UCDVYQ4Zhbm3S2dlz7P1GBDg', {
                signal: AbortSignal.timeout(3500)
              })
                .then(r => (r.ok ? r.text() : ''))
                .catch(() => '')
            : Promise.resolve(''),
          Promise.all(
            edgeFilmAndBeatXSpecs.map(spec =>
              fetch(`https://syndication.twitter.com/srv/timeline-profile/screen-name/${encodeURIComponent(spec.handle)}`, {
                headers: xSyndicationHeaders,
                signal: AbortSignal.timeout(2800)
              })
                .then(r => (r.ok ? r.text() : ''))
                .catch(() => '')
            )
          ),
          ...teamExtraRssFeeds.map(src =>
            fetch(src.url, {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8'
              },
              signal: AbortSignal.timeout(3800)
            })
              .then(r => (r.ok ? r.text() : ''))
              .catch(() => '')
          )
        ]);

        const items = [];
        const seenUrls = new Set();
        const nowEdgeMs = Date.now();
        const SHARED_CITIES = new Set(['new york', 'los angeles']);
        const allowCity =
          Boolean(team.city) &&
          !team.keywordRules?.excludeGenericCity &&
          !SHARED_CITIES.has(String(team.city).toLowerCase());
        const teamTerms = [
          team.nickname,
          ...(allowCity ? [team.city] : []),
          ...(team.keywordRules?.requiredNicknames || []),
          ...(team.aliases || [])
        ]
          .filter(Boolean)
          .map(s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        const teamMentionRe = teamTerms.length ? new RegExp(`\\b(?:${teamTerms.join('|')})\\b`, 'i') : null;
        const pickBestWorkerImg = imgs => {
          const list = Array.isArray(imgs) ? imgs : [];
          let bestUrl = '';
          let bestScore = -Infinity;
          for (let i = 0; i < list.length; i += 1) {
            const im = list[i];
            let u = String(im?.url || '').trim();
            if (u.startsWith('http://')) u = `https://${u.slice(7)}`;
            if (!u.startsWith('https://')) continue;
            if (String(im?.type || '').toLowerCase() === 'stitcher') continue;
            if (/stitcher\/sports|applewatch|\/teamlogos\/|\/i\/headshots\//i.test(u)) continue;
            const w = Number(im?.width || 0);
            const h = Number(im?.height || 0);
            const ratio = w > 0 && h > 0 ? w / h : 0;
            let sc = i === 0 ? 4 : 0;
            if (ratio >= 1.35 && ratio <= 2.1) sc += 28;
            else if (ratio >= 0.9 && ratio <= 1.1) sc -= 14;
            if (/\/photo\/\d{4}\/\d{4}\/r\d+/i.test(u) || /\b(?:getty|ap\b|associated press|usa today|imagn|reuters)\b/i.test(String(im?.credit || ''))) sc += 26;
            if (String(im?.type || '').toLowerCase() === 'header') sc += 10;
            if (/(?:data[_-]?viz|power[_-]?rankings|playoff[_-]?tiers|mock[_-]?draft|graphic|collage)/i.test(u)) sc -= 26;
            if (sc > bestScore) {
              bestScore = sc;
              bestUrl = u;
            }
          }
          return bestUrl;
        };

        // 4a-0. Direct Official @<teamXHandle>, Local Club Beat/Film & National Film/Analytics X Live Timelines
        const gameDayMatchers = buildActiveTeamGameDayMatchers(
          liveSummaryJson,
          team,
          Array.isArray(teamRosterJson?.players) ? teamRosterJson.players : []
        );
        const officialTeamXItems = parseOfficialXSyndicationTimelineHtml(teamXTimelineHtml, {
          handle: teamOfficialXHandle,
          team,
          isLeagueAccount: false,
          liveMode,
          teamMentionRe,
          gameDayMatchers,
          nowMs: nowEdgeMs,
          maxAgeHours: 72,
          maxItems: 14
        });
        const officialNflXItems = liveMode
          ? parseOfficialXSyndicationTimelineHtml(nflXTimelineHtml, {
              handle: 'NFL',
              team,
              isLeagueAccount: true,
              liveMode,
              teamMentionRe,
              gameDayMatchers,
              nowMs: nowEdgeMs,
              maxAgeHours: 36,
              maxItems: 10
            })
          : [];
        const extraFilmAndBeatXItems = [];
        edgeFilmAndBeatXSpecs.forEach((spec, idx) => {
          const html = Array.isArray(extraFilmXHtmls) ? extraFilmXHtmls[idx] : '';
          if (!html) return;
          const parsedList = parseOfficialXSyndicationTimelineHtml(html, {
            handle: spec.handle,
            team,
            isLeagueAccount: spec.isLeagueAccount,
            isBeatOrFilmAccount: spec.isBeatOrFilmAccount,
            allowLeagueWideFilmCharts: spec.allowLeagueWideFilmCharts,
            liveMode,
            teamMentionRe,
            gameDayMatchers,
            nowMs: nowEdgeMs,
            maxAgeHours: 96,
            maxItems: 8
          });
          extraFilmAndBeatXItems.push(...parsedList);
        });
        for (const xIt of [...officialTeamXItems, ...officialNflXItems, ...extraFilmAndBeatXItems]) {
          if (!xIt?.url || seenUrls.has(xIt.url)) continue;
          seenUrls.add(xIt.url);
          items.push(xIt);
        }

        // 4a-1. Official NFL YouTube Channel Live Highlights RSS (game highlights, Every Throw, in-game plays)
        if (nflYtRssXml && nflYtRssXml.includes('<entry>')) {
          for (const em of nflYtRssXml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)) {
            const eb = em[0];
            const vidId = (eb.match(/<yt:videoId>([A-Za-z0-9_-]{11})<\/yt:videoId>/i) || [])[1] || '';
            const title = decodeWorkerXml((eb.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
            const desc = decodeWorkerXml((eb.match(/<media:description[^>]*>([\s\S]*?)<\/media:description>/i) || [])[1] || '');
            const linkHref = (eb.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || (vidId ? `https://www.youtube.com/watch?v=${vidId}` : '');
            if (!vidId || !title || /\/shorts\//i.test(linkHref)) continue;
            const blob = `${title} ${desc}`;
            const blobLower = blob.toLowerCase();
            let matchesActiveTeam = Boolean(teamMentionRe && teamMentionRe.test(blob));
            if (!matchesActiveTeam && gameDayMatchers) {
              for (const fn of gameDayMatchers.fullNames) {
                if (new RegExp(`(?<![a-z0-9])${fn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`, 'i').test(blobLower)) {
                  matchesActiveTeam = true;
                  break;
                }
              }
            }
            if (!matchesActiveTeam) continue;
            const ytUrl = `https://www.youtube.com/watch?v=${vidId}`;
            if (seenUrls.has(ytUrl)) continue;
            seenUrls.add(ytUrl);
            const pubRaw = (eb.match(/<published>([\s\S]*?)<\/published>/i) || [])[1] || '';
            const pubMs = pubRaw ? Date.parse(pubRaw) : nowEdgeMs;
            if (Number.isFinite(pubMs) && nowEdgeMs - pubMs > 72 * 3_600_000) continue;
            items.push({
              id: `yt_nfl_live_${vidId}`,
              type: 'video',
              videoId: vidId,
              title,
              summary: desc.slice(0, 220),
              url: ytUrl,
              externalVideoUrl: ytUrl,
              imageUrl: `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
              embeddable: false,
              isHighlightClip: true,
              isLiveGameHighlight: liveMode,
              outletId: 'nfl_official',
              outletName: 'NFL',
              reporterName: 'NFL',
              author: 'NFL',
              authorHandle: '@NFL',
              authorProfileUrl: 'https://www.youtube.com/@NFL',
              trustTier: 1,
              publishedAt: Number.isFinite(pubMs) ? new Date(Math.min(nowEdgeMs, pubMs)).toISOString() : new Date(nowEdgeMs).toISOString()
            });
          }
        }

        // 4a. Instant Live Game ESPN HD MP4 Highlight Clips (`summary.videos`) when `?event=<id>` is active
        if (Array.isArray(liveSummaryJson?.videos)) {
          for (const vid of liveSummaryJson.videos.slice(0, 12)) {
            const headline = decodeWorkerXml(vid?.headline || '');
            const mp4Raw = vid?.links?.source?.HD?.href || vid?.links?.source?.full?.href || vid?.links?.source?.href || '';
            const mp4Https = mp4Raw.startsWith('http://') ? `https://${mp4Raw.slice(7)}` : mp4Raw;
            const webRaw = vid?.links?.web?.href || mp4Https;
            const webHttps = webRaw.startsWith('http://') ? `https://${webRaw.slice(7)}` : webRaw;
            if (!headline || !mp4Https.startsWith('https://') || seenUrls.has(webHttps)) continue;
            seenUrls.add(webHttps);
            const durNum = Number(vid?.duration || 0);
            const durFmt = durNum > 0 ? formatVideoDurationDisplay(Math.round(durNum)) : '';
            const thumbRaw = String(vid?.thumbnail || '');
            const thumbHttps = thumbRaw.startsWith('http://') ? `https://${thumbRaw.slice(7)}` : thumbRaw;
            items.push({
              id: `espn_hl_vid_${vid.id || items.length}`,
              type: 'video',
              title: headline,
              summary: decodeWorkerXml(vid?.description || '').slice(0, 220),
              url: webHttps,
              videoStreamUrl: mp4Https,
              isHighlightClip: true,
              isLiveGameHighlight: true,
              duration: durFmt || undefined,
              embeddable: true,
              imageUrl: thumbHttps.startsWith('https://') ? thumbHttps : '',
              publishedAt: vid?.lastModified || vid?.originalPublishDate || new Date(nowEdgeMs).toISOString(),
              outletId: 'espn',
              outletName: 'ESPN',
              author: 'ESPN',
              authorHandle: '@ESPNNFL',
              trustTier: 1
            });
          }
        }

        for (const a of espnNews?.articles || []) {
          if (!a?.headline || !a?.links?.web?.href || a.premium) continue;
          const teamCats = Array.isArray(a.categories) ? a.categories.filter(c => c?.type === 'team') : [];
          if (teamCats.length >= 6 && teamMentionRe && !teamMentionRe.test(`${a.headline} ${a.description || ''}`)) {
            continue;
          }
          if (seenUrls.has(a.links.web.href)) continue;
          seenUrls.add(a.links.web.href);
          items.push({
            id: `${team.abbr.toLowerCase()}_ew_${a.dataSourceIdentifier || a.id || ''}`,
            type: a.type === 'Media' ? 'video' : 'article',
            title: decodeWorkerXml(a.headline),
            summary: decodeWorkerXml(a.description || ''),
            url: a.links.web.href,
            imageUrl: pickBestWorkerImg(a.images),
            publishedAt: a.published || new Date().toISOString(),
            outletName: 'ESPN',
            author: decodeWorkerXml(a.byline || 'ESPN') || 'ESPN'
          });
        }

        const extractWorkerRssLink = block => {
          const altHref =
            (block.match(/<link\b[^>]*\brel=["']alternate["'][^>]*\bhref=["']([^"']+)["']/i) || [])[1] ||
            (block.match(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']alternate["']/i) || [])[1] ||
            (block.match(/<link\b[^>]*\bhref=["']([^"']+)["']/i) || [])[1] ||
            (block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i) || [])[1] ||
            '';
          return decodeWorkerXml(altHref);
        };
        const extractWorkerRssImg = block => {
          const mediaTags = block.match(/<media:(?:content|thumbnail)\b[^>]*>/gi) || [];
          for (const tag of mediaTags) {
            if (/medium=["']video["']|type=["']video\//i.test(tag)) continue;
            const u = (tag.match(/\burl=["']([^"']+)["']/i) || [])[1] || '';
            if (/^https:\/\//i.test(u) && !/\.(?:mp4|m3u8|mov)(?:\?|$)/i.test(u)) {
              return u.replace(/&amp;/g, '&');
            }
          }
          const enc = (block.match(/<enclosure\b[^>]*\burl=["']([^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i) || [])[1] || '';
          return enc.replace(/&amp;/g, '&');
        };

        // Parse Official Club News RSS into live wire
        const clubRssTz = extractRssChannelTzOffset(rssXml);
        for (const m of (rssXml || '').matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
          if (items.length >= 45) break;
          const b = m[0];
          const title = decodeWorkerXml((b.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
          const link = extractWorkerRssLink(b);
          if (!title || !link || !/^https:\/\//i.test(link) || seenUrls.has(link)) continue;
          const summary = decodeWorkerXml(
            (b.match(/<(description|content:encoded)[^>]*>([\s\S]*?)<\/\1>/i) || [])[2] || ''
          ).slice(0, 220);
          if (isPromotionalAdvertisement({ type: 'article', title, summary, url: link })) continue;
          seenUrls.add(link);
          const pubRaw = decodeWorkerXml((b.match(/<(pubDate|published|updated)[^>]*>([\s\S]*?)<\/\1>/i) || [])[2] || '');
          const img = extractWorkerRssImg(b);
          const pubMs = parseRssPubDateMs(pubRaw, clubRssTz, nowEdgeMs);
          items.push({
            id: `${team.abbr.toLowerCase()}_clubrss_${items.length}`,
            type: 'article',
            title,
            summary,
            url: link,
            imageUrl: /^https:\/\//i.test(img) ? img : '',
            publishedAt: Number.isFinite(pubMs) ? new Date(Math.min(nowEdgeMs, pubMs)).toISOString() : new Date().toISOString(),
            outletId: `${team.slug}_official`,
            outletName: `${team.clubDomain} Official`,
            author: `${team.clubDomain} Official`,
            trustTier: 1
          });
        }

        // Build exact club video duration map from official club video sitemap
        const clubVideoDurMap = new Map();
        for (const sm of (clubVideosSitemapXml || '').matchAll(/<url>([\s\S]*?)<\/url>/gi)) {
          const loc = (sm[1].match(/<loc>([^<]+)<\/loc>/i) || [])[1]?.trim();
          const sec = Number((sm[1].match(/<video:duration>(\d+)<\/video:duration>/i) || [])[1] || 0);
          const durStr = formatVideoDurationDisplay(sec);
          if (loc && durStr) clubVideoDurMap.set(loc.replace(/\/+$/, '').toLowerCase(), durStr);
        }

        // Parse Official Club Videos RSS into live wire (instant official TD & locker-room clips)
        const clubVidRssTz = extractRssChannelTzOffset(clubVideosXml);
        for (const m of (clubVideosXml || '').matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
          if (items.length >= 58) break;
          const b = m[0];
          const title = decodeWorkerXml((b.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
          const link = extractWorkerRssLink(b);
          if (!title || !link || !/^https:\/\//i.test(link) || seenUrls.has(link)) continue;
          const summary = decodeWorkerXml(
            (b.match(/<(description|content:encoded)[^>]*>([\s\S]*?)<\/\1>/i) || [])[2] || ''
          ).slice(0, 220);
          if (isPromotionalAdvertisement({ type: 'video', title, summary, url: link })) continue;
          seenUrls.add(link);
          const pubRaw = decodeWorkerXml((b.match(/<(pubDate|published|updated)[^>]*>([\s\S]*?)<\/\1>/i) || [])[2] || '');
          const img = extractWorkerRssImg(b);
          const pubMs = parseRssPubDateMs(pubRaw, clubVidRssTz, nowEdgeMs);
          const clubVidDur = clubVideoDurMap.get(link.replace(/\/+$/, '').toLowerCase()) || undefined;
          items.push({
            id: `${team.abbr.toLowerCase()}_clubvid_${items.length}`,
            type: 'video',
            title,
            summary,
            url: link,
            externalVideoUrl: link,
            duration: clubVidDur,
            embeddable: false,
            isHighlightClip: true,
            isLiveGameHighlight: liveMode,
            imageUrl: /^https:\/\//i.test(img) ? img : '',
            publishedAt: Number.isFinite(pubMs) ? new Date(Math.min(nowEdgeMs, pubMs)).toISOString() : new Date().toISOString(),
            outletId: `${team.slug}_official`,
            outletName: `${team.clubDomain} Official`,
            author: `${team.clubDomain} Video`,
            trustTier: 1
          });
        }

        // Parse Pro Football Rumors team feed into live wire
        const pfrRssTz = extractRssChannelTzOffset(pfrXml);
        for (const m of (pfrXml || '').matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
          if (items.length >= 68) break;
          const b = m[0];
          const title = decodeWorkerXml((b.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
          const link = extractWorkerRssLink(b);
          if (!title || !link || !/^https:\/\//i.test(link) || seenUrls.has(link)) continue;
          const summary = decodeWorkerXml(
            (b.match(/<(description|content:encoded)[^>]*>([\s\S]*?)<\/\1>/i) || [])[2] || ''
          ).slice(0, 220);
          if (isPromotionalAdvertisement({ type: 'article', title, summary, url: link })) continue;
          seenUrls.add(link);
          const pubRaw = decodeWorkerXml((b.match(/<(pubDate|published|updated)[^>]*>([\s\S]*?)<\/\1>/i) || [])[2] || '');
          const pubMs = parseRssPubDateMs(pubRaw, pfrRssTz, nowEdgeMs);
          items.push({
            id: `${team.abbr.toLowerCase()}_pfrlive_${items.length}`,
            type: 'article',
            title,
            summary,
            url: link,
            imageUrl: '',
            publishedAt: Number.isFinite(pubMs) ? new Date(Math.min(nowEdgeMs, pubMs)).toISOString() : new Date().toISOString(),
            outletId: 'pfrumors',
            outletName: 'Pro Football Rumors',
            author: 'Pro Football Rumors',
            trustTier: 2
          });
        }

        // Harvest embedded X status URLs across ALL 32 clubs using the active club's own reporters + national insiders/film analysts
        const discoveredXStatusMap = new Map();
        const xStatusRe = /https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{2,25})\/status\/(\d{15,22})/gi;
        const allowedTeamEmbeddedXHandles = new Set(WORKER_NATIONAL_HANDLE_SET);
        if (teamOfficialXHandle) allowedTeamEmbeddedXHandles.add(teamOfficialXHandle.toLowerCase());
        for (const spec of edgeFilmAndBeatXSpecs) {
          if (spec?.handle) allowedTeamEmbeddedXHandles.add(spec.handle.toLowerCase());
        }
        for (const r of Array.isArray(teamReportersJson?.reporters) ? teamReportersJson.reporters : []) {
          const rh = String(r?.handle || '').replace(/^@/, '').trim().toLowerCase();
          if (rh) allowedTeamEmbeddedXHandles.add(rh);
          for (const ha of Array.isArray(r?.handleAliases) ? r.handleAliases : []) {
            const ah = String(ha || '').replace(/^@/, '').trim().toLowerCase();
            if (ah) allowedTeamEmbeddedXHandles.add(ah);
          }
        }
        const scanXmlForX = rawXml => {
          if (!rawXml) return;
          for (const xm of String(rawXml).replace(/\\\//g, '/').matchAll(xStatusRe)) {
            const h = xm[1];
            const sid = xm[2];
            if (
              !/^(i|intent|share|hashtag|search)$/i.test(h) &&
              allowedTeamEmbeddedXHandles.has(h.toLowerCase()) &&
              !discoveredXStatusMap.has(sid)
            ) {
              discoveredXStatusMap.set(sid, h);
            }
          }
        };
        scanXmlForX(pfrXml);
        scanXmlForX(rssXml);

        teamExtraRssFeeds.forEach((src, sIdx) => {
          const xml = teamFeedXmls[sIdx] || '';
          if (!xml) return;
          scanXmlForX(xml);
          const channelTzOffset = extractRssChannelTzOffset(xml);
          const blocks = xml.match(/<(?:item|entry)\b[\s\S]*?<\/(?:item|entry)>/gi) || [];
          const maxBlocks = Math.max(4, Math.min(14, Number(src.maxItems) || 12));
          for (const block of blocks.slice(0, maxBlocks)) {
            const title = decodeWorkerXml((block.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
            const summary = decodeWorkerXml(
              (block.match(/<(description|summary|content:encoded|content)[^>]*>([\s\S]*?)<\/\1>/i) || [])[2] || ''
            ).slice(0, 240);
            const link = extractRssCanonicalLink(block, src);
            const pubRaw = extractRssPubDateRaw(block);
            const creator = decodeWorkerXml(
              (block.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i) || [])[1] ||
                (block.match(/<author>[\s\S]*?<name>([^<]+)<\/name>/i) || [])[1] ||
                ''
            );
            const img = extractRssHeroImageUrl(block);
            if (!title || !/^https:\/\//i.test(link) || seenUrls.has(link)) continue;
            if (isPromotionalAdvertisement({ type: 'article', title, summary, url: link })) continue;
            if (isCommercialFantasyOrBettingFiller(title, summary, link) || isStaleSeasonHeadline(title)) continue;
            if ((src.filterByTeam || src.sfOnly) && teamMentionRe && !teamMentionRe.test(`${title} ${summary}`)) continue;
            const pubMs = parseRssPubDateMs(pubRaw, channelTzOffset, nowEdgeMs);
            if (Number.isFinite(pubMs) && nowEdgeMs - pubMs > 14 * 86_400_000) continue;
            seenUrls.add(link);
            items.push({
              id: `team_edge_${team.slug}_${src.outletId}_${items.length}`,
              type: 'article',
              title,
              summary,
              url: link,
              imageUrl: /^https:\/\//i.test(img) && !/pixel|tracker|1x1|fb-og-image/i.test(img) ? img : '',
              publishedAt: Number.isFinite(pubMs) ? new Date(Math.min(nowEdgeMs, pubMs)).toISOString() : new Date().toISOString(),
              outletId: src.outletId,
              outletName: src.outletName,
              author: creator || src.outletName,
              trustTier: src.trustTier,
              isOriginalAnalysis: Boolean(src.isOriginalAnalysis)
            });
          }
        });

        // Hydrate up to 16 diverse newest X status tweets (max 3 per handle across ALL 32 teams!)
        if (discoveredXStatusMap.size > 0) {
          const sortedAllX = [...discoveredXStatusMap.entries()].sort((a, b) => (BigInt(b[0]) > BigInt(a[0]) ? 1 : -1));
          const handleCounts = new Map();
          const diverseXBatch = [];
          for (const entry of sortedAllX) {
            if (diverseXBatch.length >= 16) break;
            const hk = entry[1].toLowerCase();
            if ((handleCounts.get(hk) || 0) >= 3) continue;
            handleCounts.set(hk, (handleCounts.get(hk) || 0) + 1);
            diverseXBatch.push(entry);
          }
          await Promise.all(
            diverseXBatch.map(async ([sid, fallbackHandle]) => {
              try {
                const sr = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${sid}&token=x`, {
                  signal: AbortSignal.timeout(3000)
                });
                if (!sr.ok) return;
                const syn = await sr.json();
                const txt =
                  typeof syn?.text === 'string'
                    ? normalizeMultilineSocialText(
                        decodeHtmlEntities(syn.text).replace(/https?:\/\/t\.co\/[A-Za-z0-9]+/gi, '')
                      )
                    : '';
                const synMedia = extractXSyndicationMedia(syn);
                if (!txt || txt.length < (synMedia.mp4Url || synMedia.imageUrl ? 6 : 16)) return;
                const synExpandedUrls = Array.isArray(syn?.entities?.urls)
                  ? syn.entities.urls.map(u => u?.expanded_url || '').filter(Boolean)
                  : [];
                if (isPromotionalAdvertisement({ type: 'tweet', title: txt, fullText: txt, expandedUrls: synExpandedUrls })) {
                  return;
                }
                const handle = syn.user?.screen_name || fallbackHandle;
                const handleLower = String(handle || '').toLowerCase();
                const isNationalEmbeddedHandle = WORKER_NATIONAL_HANDLE_SET.has(handleLower);
                const snowMs = Number((BigInt(sid) >> 22n) + 1288834974657n);
                // Reject stale embedded tweets (>14 days old) and off-team national-insider tweets (e.g. Schefter/Rapoport
                // tweets about another club embedded inside a PFR/USA Today Wire roundup) before emitting to client!
                if (Number.isFinite(snowMs) && nowEdgeMs - snowMs > 14 * 86_400_000) return;
                if (isNationalEmbeddedHandle) {
                  let hitsTeam = Boolean(teamMentionRe && teamMentionRe.test(txt));
                  if (!hitsTeam && gameDayMatchers) {
                    const txtLow = txt.toLowerCase();
                    for (const fn of gameDayMatchers.fullNames) {
                      if (new RegExp(`(?<![a-z0-9])${fn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z0-9])`, 'i').test(txtLow)) {
                        hitsTeam = true;
                        break;
                      }
                    }
                    if (!hitsTeam && gameDayMatchers.handleProfiles?.length) {
                      hitsTeam = matchesDynamicPlayerHandle(txt, gameDayMatchers.handleProfiles);
                    }
                    if (!hitsTeam) {
                      for (const sn of gameDayMatchers.uniqueSurnames) {
                        if (new RegExp(`\\b${sn.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(txt)) {
                          hitsTeam = true;
                          break;
                        }
                      }
                    }
                  }
                  if (!hitsTeam) return;
                }
                const bestMp4 = synMedia.mp4Url;
                const durMs = synMedia.durationMs;
                const durFmt = !synMedia.isAnimatedGif && durMs >= 4000 ? formatVideoDurationDisplay(Math.round(durMs / 1000)) : '';
                const thumb = synMedia.imageUrl || '';
                const postUrl = `https://x.com/${handle}/status/${sid}`;
                if (seenUrls.has(postUrl)) return;
                seenUrls.add(postUrl);
                const synInlineLinks = extractXEntityInlineLinks(syn?.entities, syn?.card);
                items.push({
                  id: `x_edge_${sid}`,
                  type: 'tweet',
                  title: txt.slice(0, 320),
                  fullText: txt,
                  url: postUrl,
                  ...(synInlineLinks.length > 0 ? { inlineLinks: synInlineLinks } : {}),
                  imageUrl: thumb.startsWith('https://') ? thumb : '',
                  ...(Array.isArray(synMedia.imageUrls) && synMedia.imageUrls.length > (bestMp4 ? 0 : 1)
                    ? { imageUrls: synMedia.imageUrls }
                    : {}),
                  videoStreamUrl: bestMp4 || undefined,
                  isAnimatedGif: synMedia.isAnimatedGif || undefined,
                  isHighlightClip: Boolean(bestMp4 && (synMedia.isAnimatedGif || durMs >= 4000 || durMs === 0)),
                  isLiveGameHighlight: Boolean(liveMode && bestMp4 && (synMedia.isAnimatedGif || durMs >= 4000 || durMs === 0)),
                  hasInlineChartImage: Boolean(synMedia.isPhoto || (synMedia.imageUrls && synMedia.imageUrls.length > 1)) || undefined,
                  duration: durFmt || undefined,
                  embeddable: true,
                  outletId: isNationalEmbeddedHandle ? 'nfl_network' : 'x_beat',
                  outletName: isNationalEmbeddedHandle ? 'NFL Insiders' : 'X Beat',
                  author: syn.user?.name ? decodeHtmlEntities(syn.user.name) : `@${handle}`,
                  authorHandle: `@${handle}`,
                  authorProfileUrl: `https://x.com/${handle}`,
                  publishedAt: new Date(Math.min(nowEdgeMs, snowMs)).toISOString()
                });
              } catch {}
            })
          );
        }

        // Enrich verified durations for live ESPN video clips & live NFL YouTube clips (bounded parallel, 2.5s cap)
        const durEnrichJobs = [];
        let espnDurBudget = 6;
        let ytDurBudget = 4;
        for (const it of items) {
          if (!it || it.duration || it.isAnimatedGif) continue;
          if (it.type !== 'video' && !it.videoId && !it.videoStreamUrl && !it.externalVideoUrl) continue;
          const espnMatch = String(it.url || '').match(/espn\.com\/video\/clip\/_\/id\/(\d+)/i);
          if (espnMatch?.[1] && espnDurBudget > 0) {
            espnDurBudget -= 1;
            durEnrichJobs.push(
              fetch(`https://api-app.espn.com/v1/video/clips/${encodeURIComponent(espnMatch[1])}`, {
                signal: AbortSignal.timeout(2500)
              })
                .then(r => (r.ok ? r.json() : null))
                .then(j => {
                  const d = formatVideoDurationDisplay(Number(j?.videos?.[0]?.duration || 0));
                  if (d) it.duration = d;
                })
                .catch(() => {})
            );
          } else if (it.videoId && ytDurBudget > 0) {
            ytDurBudget -= 1;
            durEnrichJobs.push(
              fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(it.videoId)}`, {
                headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36' },
                signal: AbortSignal.timeout(2600)
              })
                .then(r => (r.ok ? r.text() : ''))
                .then(html => {
                  const lm = html.match(/"lengthSeconds"\s*:\s*"(\d+)"/);
                  const iso = html.match(/itemprop="duration"\s+content="(PT[^"]+)"/i);
                  const d = formatVideoDurationDisplay(lm?.[1] ? Number(lm[1]) : iso?.[1] || '');
                  if (d) it.duration = d;
                })
                .catch(() => {})
            );
          }
        }
        if (durEnrichJobs.length > 0) {
          await Promise.all(durEnrichJobs);
        }
        const normEdgeVidTitle = t =>
          String(t || '')
            .toLowerCase()
            .replace(/[’‘`]/g, "'")
            .replace(/\s*\|\s*[^|]+$/, '')
            .replace(/[^a-z0-9]+/g, ' ')
            .trim()
            .slice(0, 52);
        const edgeDurByTitle = new Map();
        for (const it of items) {
          if (!it?.duration) continue;
          const k = normEdgeVidTitle(it.title);
          if (k.length >= 14 && !edgeDurByTitle.has(k)) edgeDurByTitle.set(k, it.duration);
        }
        for (const it of items) {
          if (!it || it.duration || it.isAnimatedGif) continue;
          if (it.type !== 'video' && !it.videoId && !it.videoStreamUrl && !it.externalVideoUrl) continue;
          const k = normEdgeVidTitle(it.title);
          if (k.length >= 14 && edgeDurByTitle.has(k)) it.duration = edgeDurByTitle.get(k);
        }

        return jsonResp(
          {
            ok: true,
            teamAbbr: team.abbr,
            liveMode,
            cacheTtlSec: edgeTtlSec,
            fetchedAt: new Date().toISOString(),
            clubRssAvailable: Boolean(rssXml && rssXml.includes('<item')),
            sourceDiag: {
              teamXStatus,
              nflXStatus,
              espnSummaryVideos: Array.isArray(liveSummaryJson?.videos) ? liveSummaryJson.videos.length : 0
            },
            items
          },
          200,
          cors
        );
      }, cors);
    }

    // 4a-2. Dedicated 10-min Edge-Cached All-32-Team Live Film & Trench Wire (`GET /api/film-wire`)
    //       Shares ONE 15-min league-wide upstream fetch of National All-22 YouTube (`UULF`) + free
    //       Film/Trench/EPA RSS/Substack feeds across all 32 teams (0 KV writes, 0 X rate-limit risk).
    if (request.method === 'GET' && url.pathname === '/api/film-wire') {
      const filmEdgeTtlSec = 600;
      return handleCachedEdgeGet(request, team.abbr, filmEdgeTtlSec, async () => {
        const teamDataBasePath = `/data/teams/${team.slug}`;
        const readLocalTeamRoster = async () => {
          if (!env?.ASSETS) return null;
          try {
            const res = await env.ASSETS.fetch(new Request(`${url.origin}${teamDataBasePath}/roster.json`));
            return res.ok ? await res.json() : null;
          } catch {
            return null;
          }
        };
        const clubFilmYtSpecs = (TEAM_CURATED_YOUTUBE_CHANNELS_BY_ABBR[team.abbr] || []).filter(
          c => c && c.category === 'film'
        );
        const rssHeaders = {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8'
        };
        const [leagueRaw, teamRosterJson, clubFilmYtXmls] = await Promise.all([
          fetchSharedLeagueFilmWireRawPayload(),
          readLocalTeamRoster(),
          Promise.all(
            clubFilmYtSpecs.map(spec =>
              fetch(buildYouTubeFeedUrl(spec.id, 'uulf'), { headers: rssHeaders, signal: AbortSignal.timeout(3500) })
                .then(r => (r.ok ? r.text() : ''))
                .catch(() => '')
            )
          )
        ]);
        const combinedYtFeeds = [
          ...clubFilmYtSpecs.map((spec, idx) => ({
            id: `club_film_${spec.id}`,
            channelId: spec.id,
            name: spec.name,
            handle: spec.handle,
            category: 'film',
            embeddable: spec.embeddable !== false,
            trustTier: spec.trustTier || 2,
            isTeamDedicatedChannel: true,
            xml: clubFilmYtXmls[idx] || ''
          })),
          ...(leagueRaw.youtubeFeeds || [])
        ];
        const items = parseAndFilterEdgeFilmWireFeeds({
          youtubeFeeds: combinedYtFeeds,
          rssFeeds: leagueRaw.rssFeeds || [],
          team,
          rosterPlayers: teamRosterJson?.players || [],
          nowMs: Date.now()
        });
        return jsonResp(
          {
            ok: true,
            teamAbbr: team.abbr,
            cacheTtlSec: filmEdgeTtlSec,
            fetchedAt: new Date().toISOString(),
            upstreamFetchedAt: leagueRaw.fetchedAt || null,
            sourceCounts: {
              youtubeFeeds: combinedYtFeeds.filter(f => Boolean(f.xml)).length,
              rssFeeds: (leagueRaw.rssFeeds || []).filter(f => Boolean(f.xml)).length
            },
            items
          },
          200,
          cors
        );
      }, cors);
    }

    // 4a-3. Dedicated 8-min Edge-Cached All-32-Team Live Highlights & National Articles Wire (`GET /api/media-wire`)
    //       Shares ONE 10-min league-wide upstream fetch of 6 national free NFL RSS feeds (Yahoo, FOX, CBS /nfl/news/,
    //       NBC PFT, NFL Trade Rumors, OverTheCap) + 5 national highlight YouTube channels + the club's Official YouTube.
    if (request.method === 'GET' && url.pathname === '/api/media-wire') {
      const mediaEdgeTtlSec = 480;
      return handleCachedEdgeGet(request, team.abbr, mediaEdgeTtlSec, async () => {
        const teamDataBasePath = `/data/teams/${team.slug}`;
        const readLocalTeamRoster = async () => {
          if (!env?.ASSETS) return null;
          try {
            const res = await env.ASSETS.fetch(new Request(`${url.origin}${teamDataBasePath}/roster.json`));
            return res.ok ? await res.json() : null;
          } catch {
            return null;
          }
        };
        const clubHighlightYtSpecs = (TEAM_CURATED_YOUTUBE_CHANNELS_BY_ABBR[team.abbr] || [])
          .filter(c => c && c.category !== 'film' && !c.filterRadioHotTakes)
          .slice(0, 2);
        const rssHeaders = {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8'
        };
        const [leagueRaw, teamRosterJson, clubYtXmls] = await Promise.all([
          fetchSharedLeagueMediaWireRawPayload(),
          readLocalTeamRoster(),
          Promise.all(
            clubHighlightYtSpecs.map(spec =>
              fetch(buildYouTubeFeedUrl(spec.id, 'uulf'), { headers: rssHeaders, signal: AbortSignal.timeout(3500) })
                .then(r => (r.ok ? r.text() : ''))
                .catch(() => '')
            )
          )
        ]);
        const combinedYtFeeds = [
          ...clubHighlightYtSpecs.map((spec, idx) => ({
            id: `club_yt_${spec.id}`,
            channelId: spec.id,
            name: spec.name,
            handle: spec.handle,
            category: 'highlights',
            embeddable: spec.embeddable !== false,
            trustTier: spec.trustTier || 1,
            isTeamDedicatedChannel: true,
            xml: clubYtXmls[idx] || ''
          })),
          ...(leagueRaw.youtubeFeeds || [])
        ];
        const items = parseAndFilterEdgeMediaWireFeeds({
          youtubeFeeds: combinedYtFeeds,
          rssFeeds: leagueRaw.rssFeeds || [],
          team,
          rosterPlayers: teamRosterJson?.players || [],
          nowMs: Date.now()
        });
        return jsonResp(
          {
            ok: true,
            teamAbbr: team.abbr,
            cacheTtlSec: mediaEdgeTtlSec,
            fetchedAt: new Date().toISOString(),
            upstreamFetchedAt: leagueRaw.fetchedAt || null,
            sourceCounts: {
              youtubeFeeds: combinedYtFeeds.filter(f => Boolean(f.xml)).length,
              rssFeeds: (leagueRaw.rssFeeds || []).filter(f => Boolean(f.xml)).length
            },
            items
          },
          200,
          cors
        );
      }, cors);
    }

    // 4b. Shortened URL Expander (0 KV writes — uses unlimited `caches.default` + 13-host allowlist + UTM strip)
    if (request.method === 'POST' && url.pathname === '/api/expand-urls') {
      const body = await request.json().catch(() => null);
      const rawUrls = Array.isArray(body?.urls) ? body.urls.slice(0, 12) : [];
      const expanded = {};
      const cache = typeof caches !== 'undefined' ? caches.default : null;
      await Promise.all(
        rawUrls.map(async u => {
          const clean = String(u || '').trim();
          let parsed = null;
          try {
            parsed = new URL(clean);
          } catch {
            return;
          }
          if (parsed.protocol !== 'https:' || !ALLOWED_SHORTENER_HOST_RE.test(parsed.hostname)) return;
          const cacheKey = cache
            ? new Request(`https://cache.internal/expand-url?u=${encodeURIComponent(clean)}`, { method: 'GET' })
            : null;
          if (cache && cacheKey) {
            try {
              const hit = await cache.match(cacheKey);
              if (hit) {
                const cachedUrl = await hit.text();
                if (cachedUrl && /^https:\/\//i.test(cachedUrl)) {
                  expanded[clean] = cachedUrl;
                  return;
                }
              }
            } catch {}
          }
          for (const method of ['HEAD', 'GET']) {
            try {
              const res = await fetch(clean, {
                method,
                redirect: 'follow',
                headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NFLFaithfulBot/1.0)' },
                signal: AbortSignal.timeout(4000)
              });
              if (res?.url) {
                const dest = new URL(res.url.startsWith('http://') ? `https://${res.url.slice(7)}` : res.url);
                if (dest.protocol === 'https:' && !ALLOWED_SHORTENER_HOST_RE.test(dest.hostname.toLowerCase())) {
                  const resolved = stripEdgeTrackingParams(dest.toString());
                  expanded[clean] = resolved;
                  if (cache && cacheKey) {
                    await cache
                      .put(
                        cacheKey,
                        new Response(resolved, {
                          status: 200,
                          headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' }
                        })
                      )
                      .catch(() => {});
                  }
                  break;
                }
              }
            } catch {}
          }
        })
      );
      return jsonResp({ ok: true, expanded }, 200, cors);
    }

    // 4c. Option A Live Semantic Triage Gatekeeper (`POST /api/triage-wire`, Pool 2 Flash-Lite, Edge+KV hash-cached)
    if (request.method === 'POST' && url.pathname === '/api/triage-wire') {
      const originHdr = String(request.headers.get('Origin') || '').trim();
      const allowedOrigin =
        !originHdr ||
        /^https:\/\/(?:[a-z0-9-]+\.)?joshal\.com$/i.test(originHdr) ||
        /^https:\/\/[a-z0-9-]+\.pages\.dev$/i.test(originHdr) ||
        /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(originHdr);
      if (!allowedOrigin) {
        return jsonResp({ ok: false, error: 'Origin not permitted' }, 403, cors);
      }

      let body = null;
      try {
        body = await request.json();
      } catch {
        return jsonResp({ ok: false, error: 'Invalid JSON payload' }, 400, cors);
      }
      const rawItems = Array.isArray(body?.items) ? body.items.slice(0, MAX_TRIAGE_BATCH_SIZE) : [];
      if (rawItems.length === 0) {
        return jsonResp({ ok: true, verdicts: {}, fromCacheCount: 0, classifiedCount: 0 }, 200, cors);
      }

      const targetAbbr = normalizeAnyTeamAbbr(body?.teamAbbr || '') || team.abbr;
      const targetTeam = getTeamByAbbr(targetAbbr) || team;
      const weekNum = Number(body?.week || 0) || null;
      const gameState = String(body?.gameState || 'off_day').slice(0, 24);
      const opponentName = String(body?.opponentName || '').slice(0, 48);
      const currentDateIso = String(body?.currentDateIso || new Date().toISOString().slice(0, 10)).slice(0, 16);

      const normalizedItems = [];
      for (const it of rawItems) {
        if (!it || typeof it !== 'object') continue;
        const cleanItem = {
          title: String(it.title || '').slice(0, 320),
          fullText: String(it.fullText || '').slice(0, MAX_TRIAGE_TEXT_CHARS),
          summary: String(it.summary || '').slice(0, 500),
          source: String(it.source || it.author || '').slice(0, 80),
          publishedAt: String(it.publishedAt || '').slice(0, 32),
          _teamAbbr: targetTeam.abbr
        };
        const hash = computeTriageItemHash(targetTeam.abbr, cleanItem);
        normalizedItems.push({ ...cleanItem, triageHash: hash });
      }
      if (normalizedItems.length === 0) {
        return jsonResp({ ok: true, verdicts: {}, fromCacheCount: 0, classifiedCount: 0 }, 200, cors);
      }

      const verdicts = {};
      const misses = [];
      const edgeCache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;

      await Promise.all(
        normalizedItems.map(async it => {
          if (edgeCache) {
            try {
              const hit = await edgeCache.match(
                new Request(`https://triage-cache.internal/v${SEMANTIC_TRIAGE_SCHEMA_VERSION}/${encodeURIComponent(it.triageHash)}`)
              );
              if (hit) {
                const v = await hit.json();
                if (v && Number(v.schemaVersion || 0) >= SEMANTIC_TRIAGE_SCHEMA_VERSION) {
                  verdicts[it.triageHash] = v;
                  return;
                }
              }
            } catch {}
          }
          misses.push(it);
        })
      );

      const kvMapKey = `triage:v${SEMANTIC_TRIAGE_SCHEMA_VERSION}:${targetTeam.abbr}`;
      let kvMap = null;
      const stillMissing = [];
      if (misses.length > 0 && env?.SHARED_CACHE) {
        try {
          const rawKv = await env.SHARED_CACHE.get(kvMapKey);
          if (rawKv) {
            const parsedKv = JSON.parse(rawKv);
            if (parsedKv && typeof parsedKv === 'object') kvMap = parsedKv;
          }
        } catch {}
      }
      for (const it of misses) {
        const hitKv = kvMap?.[it.triageHash];
        if (hitKv && Number(hitKv.schemaVersion || 0) >= SEMANTIC_TRIAGE_SCHEMA_VERSION) {
          verdicts[it.triageHash] = hitKv;
          if (edgeCache) {
            const putEdge = edgeCache
              .put(
                new Request(`https://triage-cache.internal/v${SEMANTIC_TRIAGE_SCHEMA_VERSION}/${encodeURIComponent(it.triageHash)}`),
                new Response(JSON.stringify(hitKv), {
                  status: 200,
                  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=21600' }
                })
              )
              .catch(() => {});
            if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putEdge);
          }
        } else {
          stillMissing.push(it);
        }
      }

      const fromCacheCount = Object.keys(verdicts).length;
      let classifiedCount = 0;
      let modelUsed = '';

      if (stillMissing.length > 0) {
        let rosterPlayers = [];
        if (env?.ASSETS) {
          try {
            const rRes = await env.ASSETS.fetch(new Request(`${url.origin}/data/teams/${targetTeam.slug}/roster.json`));
            if (rRes.ok) {
              const rJson = await rRes.json();
              rosterPlayers = [
                ...(Array.isArray(rJson?.players) ? rJson.players : []),
                ...(Array.isArray(rJson?.irReservePlayers) ? rJson.irReservePlayers : [])
              ];
            }
          } catch {}
        }

        const gen = await callGeminiSinglePass(env, {
          systemPrompt: buildSemanticTriageSystemPrompt(),
          userPrompt: buildSemanticTriageUserPrompt({
            teamAbbr: targetTeam.abbr,
            teamName: targetTeam.fullName,
            currentDateIso,
            week: weekNum,
            gameState,
            opponentName,
            rosterPlayers,
            candidates: stillMissing
          }),
          thinkingLevel: 'NONE',
          jsonMode: true,
          responseSchema: TRIAGE_RESPONSE_SCHEMA,
          useGoogleSearch: false,
          pool: 'lite',
          team: targetTeam,
          maxOutputTokens: 2048,
          temperature: 0.05
        });

        if (gen.ok && gen.rawText) {
          modelUsed = gen.modelUsed || '';
          const freshVerdicts = validateAndNormalizeTriageBatch(gen.rawText, {
            teamAbbr: targetTeam.abbr,
            rosterPlayers,
            expectedHashes: stillMissing.map(i => i.triageHash),
            candidateTextByHash: Object.fromEntries(
              stillMissing.map(i => [i.triageHash, `${i.title || ''} ${i.fullText || ''} ${i.summary || ''}`.trim()])
            ),
            modelUsed
          });
          const freshKeys = Object.keys(freshVerdicts);
          classifiedCount = freshKeys.length;
          if (freshKeys.length > 0) {
            Object.assign(verdicts, freshVerdicts);
            if (edgeCache) {
              for (const [h, v] of Object.entries(freshVerdicts)) {
                const putEdge = edgeCache
                  .put(
                    new Request(`https://triage-cache.internal/v${SEMANTIC_TRIAGE_SCHEMA_VERSION}/${encodeURIComponent(h)}`),
                    new Response(JSON.stringify(v), {
                      status: 200,
                      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=21600' }
                    })
                  )
                  .catch(() => {});
                if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putEdge);
              }
            }
            if (env?.SHARED_CACHE) {
              const nextMap = { ...(kvMap || {}), ...freshVerdicts };
              const entries = Object.entries(nextMap)
                .sort((a, b) => Date.parse(b[1]?.classifiedAt || 0) - Date.parse(a[1]?.classifiedAt || 0))
                .slice(0, 160);
              const prunedMap = Object.fromEntries(entries);
              const putKv = env.SHARED_CACHE.put(kvMapKey, JSON.stringify(prunedMap), {
                expirationTtl: 60 * 60 * 72
              }).catch(() => {});
              if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putKv);
              else await putKv;
            }
          }
        }
      }

      return jsonResp(
        {
          ok: true,
          teamAbbr: targetTeam.abbr,
          verdicts,
          fromCacheCount,
          classifiedCount,
          modelUsed
        },
        200,
        cors,
        { 'Cache-Control': 'no-store' }
      );
    }

    // 4d. Sporadic Content-Hash-Cached IR Return Outlook (`POST /api/ir-return-outlook`, Pool 2 Flash-Lite, Edge+KV cached)
    if (request.method === 'POST' && url.pathname === '/api/ir-return-outlook') {
      const originHdr = String(request.headers.get('Origin') || '').trim();
      const allowedOrigin =
        !originHdr ||
        /^https:\/\/(?:[a-z0-9-]+\.)?joshal\.com$/i.test(originHdr) ||
        /^https:\/\/[a-z0-9-]+\.pages\.dev$/i.test(originHdr) ||
        /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(originHdr);
      if (!allowedOrigin) {
        return jsonResp({ ok: false, error: 'Origin not permitted' }, 403, cors);
      }

      let body = null;
      try {
        body = await request.json();
      } catch {
        return jsonResp({ ok: false, error: 'Invalid JSON payload' }, 400, cors);
      }

      const targetAbbr = normalizeAnyTeamAbbr(body?.teamAbbr || '') || team.abbr;
      const targetTeam = getTeamByAbbr(targetAbbr) || team;
      const weekNum = Math.max(1, Number(body?.currentWeek || body?.week || 1));
      const remainingRegularSlots = Number(body?.remainingRegularSlots ?? 8);
      const remainingCombinedSlots = Number(body?.remainingCombinedSlots ?? remainingRegularSlots + 2);
      const isEliminated = Boolean(body?.isEliminated);
      const currentDateIso = String(body?.currentDateIso || new Date().toISOString().slice(0, 10)).slice(0, 16);
      const irEntries = Array.isArray(body?.irEntries) ? body.irEntries.slice(0, 24) : [];
      const newsSnippetsByPlayerId =
        body?.newsSnippetsByPlayerId && typeof body.newsSnippetsByPlayerId === 'object'
          ? body.newsSnippetsByPlayerId
          : {};
      const irReturnHistory = Array.isArray(body?.irReturnHistory) ? body.irReturnHistory.slice(0, 20) : [];

      const inputHash = computeIrOutlookInputHash({
        teamAbbr: targetTeam.abbr,
        currentWeek: weekNum,
        remainingRegularSlots,
        remainingCombinedSlots,
        isEliminated,
        irEntries,
        newsSnippetsByPlayerId
      });

      if (!inputHash) {
        return jsonResp({ ok: true, teamAbbr: targetTeam.abbr, outlook: null, fromCache: true }, 200, cors);
      }

      const edgeCache = typeof caches !== 'undefined' && caches?.default ? caches.default : null;
      const edgeCacheReq = new Request(
        `https://ir-outlook-cache.internal/v${IR_RETURN_OUTLOOK_SCHEMA_VERSION}/${encodeURIComponent(inputHash)}`
      );

      if (edgeCache) {
        try {
          const hit = await edgeCache.match(edgeCacheReq);
          if (hit) {
            const cached = await hit.json();
            if (
              cached &&
              cached.inputHash === inputHash &&
              Number(cached.schemaVersion || 0) >= IR_RETURN_OUTLOOK_SCHEMA_VERSION
            ) {
              return jsonResp(
                { ok: true, teamAbbr: targetTeam.abbr, outlook: cached, fromCache: true },
                200,
                cors,
                { 'Cache-Control': 'no-store' }
              );
            }
          }
        } catch {}
      }

      const kvKey = `ir_outlook:v${IR_RETURN_OUTLOOK_SCHEMA_VERSION}:${targetTeam.abbr}`;
      if (env?.SHARED_CACHE) {
        try {
          const rawKv = await env.SHARED_CACHE.get(kvKey);
          if (rawKv) {
            const parsedKv = JSON.parse(rawKv);
            if (
              parsedKv &&
              parsedKv.inputHash === inputHash &&
              Number(parsedKv.schemaVersion || 0) >= IR_RETURN_OUTLOOK_SCHEMA_VERSION
            ) {
              if (edgeCache) {
                const putEdge = edgeCache
                  .put(
                    edgeCacheReq,
                    new Response(JSON.stringify(parsedKv), {
                      status: 200,
                      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=21600' }
                    })
                  )
                  .catch(() => {});
                if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putEdge);
              }
              return jsonResp(
                { ok: true, teamAbbr: targetTeam.abbr, outlook: parsedKv, fromCache: true },
                200,
                cors,
                { 'Cache-Control': 'no-store' }
              );
            }
          }
        } catch {}
      }

      let rosterPlayers = Array.isArray(body?.rosterSummary) ? body.rosterSummary.slice(0, 30) : [];
      if (rosterPlayers.length === 0 && env?.ASSETS) {
        try {
          const rRes = await env.ASSETS.fetch(new Request(`${url.origin}/data/teams/${targetTeam.slug}/roster.json`));
          if (rRes.ok) {
            const rJson = await rRes.json();
            rosterPlayers = Array.isArray(rJson?.players) ? rJson.players : [];
          }
        } catch {}
      }

      const gen = await callGeminiSinglePass(env, {
        systemPrompt: buildIrReturnOutlookSystemPrompt(),
        userPrompt: buildIrReturnOutlookUserPrompt({
          teamAbbr: targetTeam.abbr,
          teamName: targetTeam.fullName,
          currentWeek: weekNum,
          currentDateIso,
          remainingRegularSlots,
          remainingCombinedSlots,
          isEliminated,
          irEntries,
          rosterPlayers,
          irReturnHistory,
          newsSnippetsByPlayerId
        }),
        thinkingLevel: 'NONE',
        jsonMode: true,
        responseSchema: IR_RETURN_OUTLOOK_RESPONSE_SCHEMA,
        useGoogleSearch: false,
        pool: 'lite',
        team: targetTeam,
        maxOutputTokens: 1536,
        temperature: 0.0
      });

      let outlook = null;
      if (gen.ok && gen.rawText) {
        outlook = validateAndNormalizeIrReturnOutlook(gen.rawText, {
          teamAbbr: targetTeam.abbr,
          inputHash,
          currentWeek: weekNum,
          irEntries,
          modelUsed: gen.modelUsed || ''
        });
        if (outlook) {
          if (edgeCache) {
            const putEdge = edgeCache
              .put(
                edgeCacheReq,
                new Response(JSON.stringify(outlook), {
                  status: 200,
                  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=21600' }
                })
              )
              .catch(() => {});
            if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putEdge);
          }
          if (env?.SHARED_CACHE) {
            const putKv = env.SHARED_CACHE.put(kvKey, JSON.stringify(outlook), {
              expirationTtl: 60 * 60 * 72
            }).catch(() => {});
            if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putKv);
            else await putKv;
          }
        }
      }

      return jsonResp(
        {
          ok: true,
          teamAbbr: targetTeam.abbr,
          outlook,
          fromCache: false,
          modelUsed: gen?.modelUsed || ''
        },
        200,
        cors,
        { 'Cache-Control': 'no-store' }
      );
    }

    // 5. Short-TTL Edge-Cached Game-Day Inactives (0 KV writes on hit! Canonical Club RSS + Flash-Lite HTML Extractor + RotoWire + ESPN Core Roster)
    if (request.method === 'GET' && url.pathname === '/api/gameday-inactives') {
      return handleCachedEdgeGet(request, team.abbr, 90, async () => {
        const teamsParam = String(url.searchParams.get('teams') || team.abbr)
          .split(',')
          .map(s => normalizeAnyTeamAbbr(s.trim()))
          .filter(Boolean);
        const primaryAbbr = teamsParam[0] || team.abbr;
        const oppAbbr = teamsParam[1] && teamsParam[1] !== primaryAbbr ? teamsParam[1] : '';
        const targetTeams = [primaryAbbr, oppAbbr].filter(Boolean);
        const primaryTeam = getTeamByAbbr(primaryAbbr) || team;
        const oppTeam = oppAbbr ? getTeamByAbbr(oppAbbr) : null;
        const week = Number(url.searchParams.get('week') || 0) || null;
        const oppName = String(url.searchParams.get('oppName') || oppTeam?.fullName || '').slice(0, 48);
        const gameId = String(url.searchParams.get('gameId') || '').trim();
        const kickoffMsParam = Number(url.searchParams.get('kickoffMs') || 0) || 0;

        const [injJson, rotoHtml, ...clubRssXmls] = await Promise.all([
          fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/injuries?team=${primaryTeam.espnId}`, {
            signal: AbortSignal.timeout(5500)
          })
            .then(r => (r.ok ? r.json() : null))
            .catch(() => null),
          fetch('https://www.rotowire.com/football/inactives.php', {
            signal: AbortSignal.timeout(5500),
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NFLFaithfulBot/1.0)' }
          })
            .then(r => (r.ok ? r.text() : ''))
            .catch(() => ''),
          ...targetTeams.map(abbr => {
            const rssUrl = NFL_TEAM_OFFICIAL_RSS_URLS[abbr];
            if (!rssUrl) return Promise.resolve('');
            return fetch(rssUrl, {
              headers: { 'User-Agent': 'NFLFaithfulEdge/1.0' },
              signal: AbortSignal.timeout(5000)
            })
              .then(r => (r.ok ? r.text() : ''))
              .catch(() => '');
          })
        ]);

        const rwByTeam = parseRotoWireInactivesHtml(rotoHtml, targetTeams, { expectedWeek: week });
        const discoveredByTeam = {};
        const sourceUrlByTeam = {};
        targetTeams.forEach((abbr, idx) => {
          const discovered = discoverOfficialClubInactivesRssItem(clubRssXmls[idx] || '', {
            kickoffMs: kickoffMsParam,
            week
          });
          if (discovered?.url) {
            discoveredByTeam[abbr] = discovered;
            sourceUrlByTeam[abbr] = discovered.url;
          }
        });

        const clubParsedByTeam = {};
        const clubRawHtmlByTeam = {};
        await Promise.all(
          targetTeams.map(async abbr => {
            const disc = discoveredByTeam[abbr];
            if (!disc?.url) return;
            let artHtml = '';
            try {
              const artRes = await fetch(disc.url, {
                headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NFLFaithfulEdge/1.0)' },
                signal: AbortSignal.timeout(5000)
              });
              if (artRes.ok) artHtml = await artRes.text();
            } catch {}
            const parseSource = artHtml || disc.inlineHtml || disc.description || '';
            if (!parseSource) return;
            clubRawHtmlByTeam[abbr] = parseSource;
            const tCfg = abbr === primaryAbbr ? primaryTeam : oppTeam;
            const parsed = parseOfficialClubInactivesArticle(parseSource, [], {
              week,
              teamAbbr: abbr,
              teamName: tCfg?.fullName || (abbr === oppAbbr ? oppName : '')
            });
            if (parsed.officialPosted) {
              clubParsedByTeam[abbr] = parsed;
            }
          })
        );

        // Tier 2 Game-Day Inactives Semantic Extractor (<=16-32 Flash-Lite calls/week across all 32 teams, 6h KV cache):
        // Runs ONLY when an official club inactives article was fetched AND deterministic HTML scraping returned
        // abnormal counts (<5 or >8 inactives) or missed dual-team opponent lists!
        const primaryDetCount = clubParsedByTeam[primaryAbbr]?.inactives?.length || 0;
        const oppDetCount = oppAbbr ? clubParsedByTeam[oppAbbr]?.inactives?.length || 0 : 6;
        const rawClubArt = clubRawHtmlByTeam[primaryAbbr] || (oppAbbr ? clubRawHtmlByTeam[oppAbbr] : '') || '';
        const needsAiInactivesAssist =
          Boolean(rawClubArt && rawClubArt.length >= 250) &&
          (primaryDetCount < 5 || primaryDetCount > 8 || (oppAbbr && (oppDetCount < 5 || oppDetCount > 8)));

        if (needsAiInactivesAssist && (env?.GEMINI_NFL_API_KEY || env?.GEMINI_API_KEY)) {
          const gameKey = gameId || `${primaryAbbr}_${oppAbbr || 'opp'}_w${week || 0}`;
          const kvInactKey = `inactives:ai:v1:${gameKey}`;
          let aiInact = null;
          if (env?.SHARED_CACHE) {
            try {
              const rawCached = await env.SHARED_CACHE.get(kvInactKey);
              if (rawCached) aiInact = JSON.parse(rawCached);
            } catch {}
          }
          if (!aiInact) {
            const loadRoster = async tCfg => {
              if (!env?.ASSETS || !tCfg?.slug) return [];
              try {
                const r = await env.ASSETS.fetch(new Request(`${url.origin}/data/teams/${tCfg.slug}/roster.json`));
                if (!r.ok) return [];
                const j = await r.json();
                return Array.isArray(j?.players) ? j.players : [];
              } catch {
                return [];
              }
            };
            const [primRoster, oppRoster] = await Promise.all([loadRoster(primaryTeam), loadRoster(oppTeam)]);
            const gen = await callGeminiSinglePass(env, {
              systemPrompt: 'Extract official NFL game-day inactives into strict JSON.',
              userPrompt: buildInactivesExtractionPrompt({
                teamAbbr: primaryAbbr,
                teamName: primaryTeam?.fullName || primaryAbbr,
                oppAbbr,
                oppName: oppTeam?.fullName || oppName,
                week,
                rawArticleText: rawClubArt,
                teamRoster: primRoster,
                oppRoster
              }),
              thinkingLevel: 'NONE',
              jsonMode: true,
              responseSchema: INACTIVES_RESPONSE_SCHEMA,
              useGoogleSearch: false,
              pool: 'lite',
              team: primaryTeam,
              maxOutputTokens: 1024,
              temperature: 0.05
            });
            if (gen.ok && gen.rawText) {
              const normalized = normalizeInactivesExtraction(gen.rawText, {
                teamRoster: primRoster,
                oppRoster
              });
              if (normalized && (normalized.teamInactives.length >= 3 || normalized.oppInactives.length >= 3)) {
                aiInact = normalized;
                if (env?.SHARED_CACHE) {
                  const putInact = env.SHARED_CACHE.put(kvInactKey, JSON.stringify(aiInact), {
                    expirationTtl: 60 * 60 * 6
                  }).catch(() => {});
                  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(putInact);
                }
              }
            }
          }
          if (aiInact) {
            if (aiInact.teamInactives?.length >= 3 && (primaryDetCount < 5 || primaryDetCount > 8)) {
              clubParsedByTeam[primaryAbbr] = {
                officialPosted: true,
                inactives: aiInact.teamInactives,
                activeNames: aiInact.teamActiveNames || [],
                emergencyQbKeys: new Set(
                  (aiInact.teamEmergencyQbs || []).map(nm => String(nm || '').toLowerCase().replace(/[^a-z0-9]/g, ''))
                )
              };
            }
            if (oppAbbr && aiInact.oppInactives?.length >= 3 && (oppDetCount < 5 || oppDetCount > 8)) {
              clubParsedByTeam[oppAbbr] = {
                officialPosted: true,
                inactives: aiInact.oppInactives,
                activeNames: aiInact.oppActiveNames || [],
                emergencyQbKeys: new Set(
                  (aiInact.oppEmergencyQbs || []).map(nm => String(nm || '').toLowerCase().replace(/[^a-z0-9]/g, ''))
                )
              };
            }
          }
        }

        const normKeyForEmQb = nm =>
          String(nm || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '')
            .replace(/[^a-z0-9]/g, '');

        const buildTeamInactivesPayload = abbr => {
          const tCfg = abbr === primaryAbbr ? primaryTeam : oppTeam;
          const clubLabel = `${tCfg?.clubDomain || abbr} Official`;
          let list = [];
          let activeNames = [];
          let activePlayerIds = [];
          let emergencyQbNames = [];
          let sourceRank = 0;
          let sourceLabel = 'RotoWire NFL Inactives';
          let sourceUrl = 'https://www.rotowire.com/football/inactives.php';
          if (clubParsedByTeam[abbr]?.inactives?.length >= 3) {
            list = clubParsedByTeam[abbr].inactives;
            activeNames = Array.isArray(clubParsedByTeam[abbr].activeNames)
              ? [...clubParsedByTeam[abbr].activeNames]
              : [];
            emergencyQbNames = list
              .filter(p => clubParsedByTeam[abbr].emergencyQbKeys?.has(normKeyForEmQb(p.name)))
              .map(p => p.name);
            sourceRank = 4;
            sourceLabel = clubLabel;
            sourceUrl = sourceUrlByTeam[abbr] || sourceUrl;
          } else if ((rwByTeam[abbr] || []).length >= 3) {
            list = rwByTeam[abbr];
            sourceRank = 3;
            sourceLabel = 'RotoWire NFL Inactives';
            sourceUrl = 'https://www.rotowire.com/football/inactives.php';
          }
          return {
            teamAbbr: abbr,
            teamName: tCfg?.fullName || '',
            officialPosted: list.length >= 3,
            sourceRank,
            inactives: list,
            activeNames,
            activePlayerIds,
            emergencyQbNames,
            sourceUrl,
            ...(sourceUrlByTeam[abbr] ? { officialArticleUrl: sourceUrlByTeam[abbr] } : {}),
            sourceLabel
          };
        };

        const primaryOut = buildTeamInactivesPayload(primaryAbbr);
        const oppOut = oppAbbr ? buildTeamInactivesPayload(oppAbbr) : null;

        // Extract explicit same-game `Active` confirmations from ESPN `/injuries?team=` (within [kickoff - 2.5h, kickoff + 4h])
        if (primaryOut && Array.isArray(injJson?.injuries) && injJson.injuries.length > 0) {
          const minActMs = kickoffMsParam > 0 ? kickoffMsParam - 2.5 * 3_600_000 : Date.now() - 4 * 3_600_000;
          const maxActMs = kickoffMsParam > 0 ? kickoffMsParam + 4 * 3_600_000 : Date.now() + 2 * 3_600_000;
          const inactiveKeySetPrim = new Set((primaryOut.inactives || []).map(p => normKeyForEmQb(p.name)));
          for (const inj of injJson.injuries) {
            if (String(inj?.status || '').toLowerCase() !== 'active') continue;
            const dMs = inj?.date ? Date.parse(inj.date) : NaN;
            if (!Number.isFinite(dMs) || dMs < minActMs || dMs > maxActMs) continue;
            const shortC = String(inj?.shortComment || '');
            if (!/\b(?:is\s+(?:listed\s+as\s+|officially\s+)?active|will\s+play|officially\s+active)\b/i.test(shortC)) continue;
            const athName = String(inj?.athlete?.displayName || '').trim();
            const athId = inj?.athlete?.id != null ? String(inj.athlete.id) : '';
            if (athName && !inactiveKeySetPrim.has(normKeyForEmQb(athName))) {
              if (!primaryOut.activeNames.includes(athName)) primaryOut.activeNames.push(athName);
              if (athId && !primaryOut.activePlayerIds.includes(athId)) primaryOut.activePlayerIds.push(athId);
            }
          }
        }

        // Authoritative ESPN Core Event Competitor Roster enrichment (47/48 active list + playerIds + inactives fallback)
        if (/^\d{6,12}$/.test(gameId)) {
          await Promise.all(
            targetTeams.map(async abbr => {
              const tid = ESPN_NFL_TEAM_IDS[abbr];
              if (!tid) return;
              try {
                const eUrl = `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${encodeURIComponent(gameId)}/competitions/${encodeURIComponent(gameId)}/competitors/${tid}/roster`;
                const eRes = await fetch(eUrl, {
                  headers: { 'User-Agent': 'NFLFaithfulEdge/1.0' },
                  signal: AbortSignal.timeout(2500)
                });
                if (!eRes.ok) return;
                const eJson = await eRes.json();
                const parsed = parseEspnCoreEventRosterInactives(eJson, []);
                if (!parsed.officialPosted) return;
                const slot = abbr === primaryAbbr ? primaryOut : oppOut;
                if (!slot) return;
                if (parsed.activePlayerIds?.length >= 44) {
                  slot.activePlayerIds = Array.from(new Set([...(slot.activePlayerIds || []), ...parsed.activePlayerIds]));
                }
                if (parsed.activeNames?.length >= 44) {
                  slot.activeNames = Array.from(new Set([...(slot.activeNames || []), ...parsed.activeNames]));
                }
                // GameId-scoped ESPN Official Game Roster strictly supersedes undated RotoWire scrapes (`sourceRank <= 3`),
                // while respecting Official Club Inactives Articles (`sourceRank === 4`).
                // Also accept `usedDidNotPlayMode` when no other official list has been found yet and 44+ active IDs confirm live participation!
                const canUpgradeInactives =
                  (!parsed.usedDidNotPlayMode && (slot.inactives.length < 3 || Number(slot.sourceRank || 0) < 4)) ||
                  (parsed.usedDidNotPlayMode && slot.inactives.length < 3 && parsed.activePlayerIds?.length >= 44);
                if (canUpgradeInactives && parsed.inactives.length >= 3) {
                  slot.inactives = parsed.inactives;
                  slot.officialPosted = true;
                  slot.sourceRank = 3.5;
                  slot.sourceLabel = 'ESPN Official Game Roster';
                  slot.sourceUrl = `https://www.espn.com/nfl/team/injuries/_/name/${abbr.toLowerCase()}`;
                }
              } catch {}
            })
          );
        }

        const allRequestedPosted = Boolean(primaryOut?.officialPosted && (!oppOut || oppOut.officialPosted));
        return jsonResp(
          {
            ok: true,
            teamAbbr: primaryTeam.abbr,
            oppAbbr: oppTeam?.abbr || '',
            fetchedAt: new Date().toISOString(),
            sf: primaryOut,
            opp: oppOut,
            injuries: injJson?.injuries || []
          },
          200,
          cors,
          { 'X-Edge-TTL': allRequestedPosted ? '90' : '15' }
        );
      }, cors);
    }

    // 6. Allowlisted Inline MP4 Video Relay (Referer-free + post-redirect SSRF guard + explicit headers)
    if ((request.method === 'GET' || request.method === 'HEAD') && url.pathname === '/api/video-stream') {
      const target = String(url.searchParams.get('url') || '').trim();
      if (!isAllowedInlineVideoStreamUrl(target)) {
        return jsonResp({ error: 'Video host not allowlisted' }, 403, cors);
      }
      try {
        const upstream = await fetch(target, {
          method: request.method,
          headers: request.headers.get('Range') ? { Range: request.headers.get('Range') } : {},
          redirect: 'follow',
          signal: AbortSignal.timeout(12000)
        });
        if (upstream.url && !isAllowedInlineVideoStreamUrl(upstream.url)) {
          return jsonResp({ error: 'Redirected video host not allowlisted' }, 403, cors);
        }
        const headers = new Headers(cors);
        headers.set('Content-Type', upstream.headers.get('Content-Type') || 'video/mp4');
        headers.set('Accept-Ranges', upstream.headers.get('Accept-Ranges') || 'bytes');
        headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
        headers.set('Cache-Control', 'public, max-age=86400');
        for (const h of ['Content-Length', 'Content-Range', 'ETag', 'Last-Modified']) {
          const val = upstream.headers.get(h);
          if (val) headers.set(h, val);
        }
        return new Response(request.method === 'HEAD' ? null : upstream.body, {
          status: upstream.status,
          headers
        });
      } catch {
        return jsonResp({ error: 'Video stream upstream unreachable' }, 502, cors);
      }
    }

    // 7. Team-Scoped Daily Top-News Brief (GET + POST with atomic KV lock, 72h TTL, latest fallback & SF Priority #0 Quota Gate)
    if (url.pathname === '/api/daily-news-brief') {
      if (ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(trackActiveTeamVisit(env, team));
      }
      const noStoreHeaders = { 'Cache-Control': 'no-store' };
      const latestKvKey = `daily_news_brief_latest_v7:${team.abbr}`;
      const briefTtlSec = 60 * 60 * 72; // 72h survives full SNF/MNF game-day hold without expiring mid-game
      if (request.method === 'GET') {
        const cycleKey = String(url.searchParams.get('cycleKey') || new Date().toISOString().slice(0, 10)).replace(
          /[^A-Za-z0-9@_-]/g,
          ''
        );
        const oppAbbr = String(url.searchParams.get('oppAbbr') || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        const allowLatest = url.searchParams.get('allowLatest') === '1';
        const kvKey = `daily_news_brief_v7:${team.abbr}:${cycleKey}`;
        const existing = await env.SHARED_CACHE?.get(kvKey, 'json');
        const effectiveGetOpp = oppAbbr || String(existing?.oppAbbr || '').toUpperCase();
        if (existing && !hasCrossTeam49ersLeak(existing.rawText || JSON.stringify(existing.data || ''), team, effectiveGetOpp)) {
          return jsonResp({ cached: true, teamAbbr: team.abbr, ...existing }, 200, cors, noStoreHeaders);
        }
        if (allowLatest) {
          const latest = await env.SHARED_CACHE?.get(latestKvKey, 'json');
          const requestedPostGame = /@postgame-/i.test(cycleKey);
          const latestCycleStr = String(latest?.cycleKey || '');
          const latestDateStr = latestCycleStr.slice(0, 10);
          const reqDateStr = cycleKey.slice(0, 10);
          const latestIsSameOrNewerPostGame =
            !requestedPostGame ||
            latestDateStr > reqDateStr ||
            (/@postgame-/i.test(latestCycleStr) && latestDateStr >= reqDateStr);
          const effectiveLatestOpp = oppAbbr || String(latest?.oppAbbr || '').toUpperCase();
          if (
            latest &&
            latestIsSameOrNewerPostGame &&
            !hasCrossTeam49ersLeak(latest.rawText || JSON.stringify(latest.data || ''), team, effectiveLatestOpp)
          ) {
            return jsonResp(
              { cached: true, latestFallback: true, teamAbbr: team.abbr, ...latest },
              200,
              cors,
              noStoreHeaders
            );
          }
        }
        return jsonResp({ cached: false, teamAbbr: team.abbr, cycleKey, rawText: '' }, 200, cors, noStoreHeaders);
      }

      if (request.method === 'POST') {
        const rawBodyText = await request.text().catch(() => '');
        if (rawBodyText.length > 64_000) {
          return jsonResp({ error: 'Daily news brief payload too large' }, 413, cors, noStoreHeaders);
        }
        let body = null;
        try {
          body = rawBodyText ? JSON.parse(rawBodyText) : null;
        } catch {}
        if (!body || (!body.prompt && !body.seedData && !body.seedRawText)) {
          return jsonResp({ error: 'Invalid daily news brief payload' }, 400, cors, noStoreHeaders);
        }
        const cycleKey = String(body.cycleKey || new Date().toISOString().slice(0, 10)).replace(/[^A-Za-z0-9@_-]/g, '');
        const oppAbbr = String(body.oppAbbr || url.searchParams.get('oppAbbr') || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        const kvKey = `daily_news_brief_v7:${team.abbr}:${cycleKey}`;
        const existing = await env.SHARED_CACHE?.get(kvKey, 'json');
        const effectivePostOpp = oppAbbr || String(existing?.oppAbbr || '').toUpperCase();
        if (
          existing &&
          !body.forceRefresh &&
          !hasCrossTeam49ersLeak(existing.rawText || JSON.stringify(existing.data || ''), team, effectivePostOpp)
        ) {
          return jsonResp({ cached: true, teamAbbr: team.abbr, ...existing }, 200, cors, noStoreHeaders);
        }

        if ((body.seedData || body.seedRawText) && !body.prompt) {
          const validSeedData =
            body.seedData &&
            typeof body.seedData === 'object' &&
            !Array.isArray(body.seedData) &&
            typeof body.seedData.headline === 'string' &&
            body.seedData.headline.trim().length > 0 &&
            Array.isArray(body.seedData.bullets) &&
            body.seedData.bullets.length >= 2
              ? body.seedData
              : null;
          const cleanSeedRawText =
            typeof body.seedRawText === 'string' ? body.seedRawText.trim().slice(0, 16000) : '';
          if (!validSeedData && !cleanSeedRawText) {
            return jsonResp({ error: 'Invalid daily news brief seed payload' }, 400, cors, noStoreHeaders);
          }
          const seedCheckText = `${cleanSeedRawText} ${JSON.stringify(validSeedData || '')}`;
          if (hasCrossTeam49ersLeak(seedCheckText, team, oppAbbr)) {
            return jsonResp({ error: 'Rejected cross-team contamination in daily brief seed' }, 422, cors, noStoreHeaders);
          }
          const seeded = {
            teamAbbr: team.abbr,
            ...(oppAbbr ? { oppAbbr } : {}),
            cycleKey,
            modelUsed: String(body.modelUsed || PRIMARY_GEMINI_REASONING_MODEL).slice(0, 64),
            generatedAt: String(body.generatedAt || new Date().toISOString()).slice(0, 40),
            rawText: cleanSeedRawText,
            data: validSeedData
          };
          const serializedSeed = JSON.stringify(seeded);
          if (serializedSeed.length > 32_000) {
            return jsonResp({ error: 'Daily news brief seed exceeds size cap' }, 413, cors, noStoreHeaders);
          }
          const existingLatestSeed = await env.SHARED_CACHE?.get(latestKvKey, 'json').catch(() => null);
          const shouldPromoteSeedLatest = shouldAdvanceLatestBriefPointer(existingLatestSeed, seeded);
          await Promise.all([
            env.SHARED_CACHE?.put(kvKey, serializedSeed, { expirationTtl: briefTtlSec }),
            ...(shouldPromoteSeedLatest
              ? [env.SHARED_CACHE?.put(latestKvKey, serializedSeed, { expirationTtl: briefTtlSec })]
              : [])
          ]);
          return jsonResp({ cached: false, seeded: true, ...seeded }, 200, cors, noStoreHeaders);
        }

        const forwarded = await maybeForwardHubAiPost(request, url, env, rawBodyText, cors);
        if (forwarded) return forwarded;

        const lockKey = `lock:brief:${team.abbr}:${cycleKey}`;
        const existingLock = await env.SHARED_CACHE?.get(lockKey);
        if (existingLock) {
          return jsonResp({ cached: false, inFlight: true, teamAbbr: team.abbr, cycleKey }, 202, cors, noStoreHeaders);
        }
        await env.SHARED_CACHE?.put(lockKey, '1', { expirationTtl: 120 });

        try {
          const quota = await checkAndReserveDailyQuota(env, team);
          if (!quota.allowed) {
            return jsonResp({ error: 'Daily league quota reserved for priority teams', ...quota }, 429, cors, noStoreHeaders);
          }
          const editorialSystem = buildTeamEditorialSystemPrompt(team);
          const clientSystem = String(body.systemPrompt || '').slice(0, 8000);
          const effectiveSystem = clientSystem ? `${editorialSystem}\n\n${clientSystem}` : editorialSystem;
          const gen = await callGeminiSinglePass(env, {
            systemPrompt: effectiveSystem,
            userPrompt: String(body.prompt).slice(0, 24000),
            thinkingLevel: 'XHIGH',
            useGoogleSearch: true,
            pool: 'premier',
            team
          });
          if (!gen.ok) return jsonResp({ error: gen.error }, gen.status || 502, cors, noStoreHeaders);
          const gatedBrief = await runWorkerConditionalGroundingGate(env, {
            kind: 'daily_news_brief',
            rawText: gen.rawText,
            team,
            oppAbbr,
            body
          });
          const payloadOut = {
            teamAbbr: team.abbr,
            ...(oppAbbr ? { oppAbbr } : {}),
            cycleKey,
            modelUsed: gen.modelUsed,
            thinkingLevel: gen.thinkingLevelUsed,
            grounded: Boolean(gen.grounded),
            generatedAt: new Date().toISOString(),
            rawText: gatedBrief.rawText,
            groundingAudit: gatedBrief.groundingAudit
          };
          if (isCacheableStructuredIntel(gatedBrief.rawText, team, oppAbbr, { checkOpponentCoach: false })) {
            const serializedOut = JSON.stringify(payloadOut);
            const existingLatestGen = await env.SHARED_CACHE?.get(latestKvKey, 'json').catch(() => null);
            const shouldPromoteGenLatest = shouldAdvanceLatestBriefPointer(existingLatestGen, payloadOut);
            await Promise.all([
              env.SHARED_CACHE?.put(kvKey, serializedOut, { expirationTtl: briefTtlSec }),
              ...(shouldPromoteGenLatest
                ? [env.SHARED_CACHE?.put(latestKvKey, serializedOut, { expirationTtl: briefTtlSec })]
                : [])
            ]);
          }
          return jsonResp({ cached: false, ...payloadOut }, 200, cors, noStoreHeaders);
        } finally {
          await env.SHARED_CACHE?.delete(lockKey).catch(() => {});
        }
      }
    }

    // 8. Team-Scoped Matchup Intel (GET fast KV read + POST synthesis/seed; 1/day for SF VIP parity; Tue/Fri slots for non-SF clubs; XHIGH + Google Search)
    if (url.pathname === '/api/matchup-intel') {
      if (ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(trackActiveTeamVisit(env, team));
      }
      const noStoreHeaders = { 'Cache-Control': 'no-store' };

      if (request.method === 'GET') {
        const seasonYear = Number(url.searchParams.get('seasonYear') || 2026);
        const week = Number(url.searchParams.get('week') || 1);
        const oppAbbr = String(url.searchParams.get('oppAbbr') || 'OPP').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        const datePt = String(url.searchParams.get('datePt') || new Date().toISOString().slice(0, 10)).replace(/[^0-9-]/g, '');
        const kickoffIso = String(url.searchParams.get('kickoffIso') || '').trim();
        const allowLatest = url.searchParams.get('allowLatest') === '1';
        const slot = resolveMatchupIntelSlot(team, datePt, Date.now(), kickoffIso);
        const kvKey = `matchup_intel_v6:${team.abbr}:${seasonYear}:wk${week}:${oppAbbr}:${slot}`;
        const existing = await env.SHARED_CACHE?.get(kvKey, 'json');
        if (
          existing &&
          !hasCrossTeam49ersLeak(existing.rawText || JSON.stringify(existing.data || ''), team, oppAbbr) &&
          !hasCrossOpponentCoachLeak(existing.rawText || JSON.stringify(existing.data || ''), team, oppAbbr)
        ) {
          return jsonResp({ cached: true, teamAbbr: team.abbr, slot, ...existing }, 200, cors, noStoreHeaders);
        }
        const lockKey = `lock:matchup:${team.abbr}:${seasonYear}:wk${week}:${oppAbbr}:${slot}`;
        const existingLock = await env.SHARED_CACHE?.get(lockKey);
        if (allowLatest) {
          const latestKvKey = `matchup_intel_latest_v6:${team.abbr}:${seasonYear}:wk${week}:${oppAbbr}`;
          const latest = await env.SHARED_CACHE?.get(latestKvKey, 'json');
          if (
            latest &&
            Number(latest.week || 0) === week &&
            String(latest.oppAbbr || '').toUpperCase() === oppAbbr &&
            !hasCrossTeam49ersLeak(latest.rawText || JSON.stringify(latest.data || ''), team, oppAbbr) &&
            !hasCrossOpponentCoachLeak(latest.rawText || JSON.stringify(latest.data || ''), team, oppAbbr)
          ) {
            return jsonResp(
              { cached: true, latestFallback: true, inFlight: Boolean(existingLock), teamAbbr: team.abbr, ...latest },
              200,
              cors,
              noStoreHeaders
            );
          }
        }
        return jsonResp(
          { cached: false, inFlight: Boolean(existingLock), teamAbbr: team.abbr, slot, rawText: '' },
          200,
          cors,
          noStoreHeaders
        );
      }

      if (request.method === 'POST') {
        const rawBodyText = await request.text().catch(() => '');
        if (rawBodyText.length > 64_000) {
          return jsonResp({ error: 'Matchup intel payload too large' }, 413, cors, noStoreHeaders);
        }
        let body = null;
        try {
          body = rawBodyText ? JSON.parse(rawBodyText) : null;
        } catch {}
        if (!body || (!body.prompt && !body.seedData && !body.seedRawText)) {
          return jsonResp({ error: 'Invalid matchup intel payload' }, 400, cors, noStoreHeaders);
        }
        const seasonYear = Number(body.seasonYear || 2026);
        const week = Number(body.week || 1);
        const oppAbbr = String(body.oppAbbr || 'OPP').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
        const datePt = String(body.datePt || new Date().toISOString().slice(0, 10)).replace(/[^0-9-]/g, '');
        const kickoffIso = String(body.kickoffIso || '').trim();
        const slot = resolveMatchupIntelSlot(team, datePt, Date.now(), kickoffIso);
        const cacheTtlSec = team.abbr === 'SF' ? 60 * 60 * 26 : 60 * 60 * 84;
        const kvKey = `matchup_intel_v6:${team.abbr}:${seasonYear}:wk${week}:${oppAbbr}:${slot}`;
        const latestKvKey = `matchup_intel_latest_v6:${team.abbr}:${seasonYear}:wk${week}:${oppAbbr}`;
        const latestTtlSec = 60 * 60 * 96;
        const existing = await env.SHARED_CACHE?.get(kvKey, 'json');
        if (
          existing &&
          !body.forceRefresh &&
          !hasCrossTeam49ersLeak(existing.rawText || JSON.stringify(existing.data || ''), team, oppAbbr) &&
          !hasCrossOpponentCoachLeak(existing.rawText || JSON.stringify(existing.data || ''), team, oppAbbr)
        ) {
          return jsonResp({ cached: true, teamAbbr: team.abbr, slot, ...existing }, 200, cors, noStoreHeaders);
        }

        if ((body.seedData || body.seedRawText) && !body.prompt) {
          const validSeedData =
            body.seedData &&
            typeof body.seedData === 'object' &&
            !Array.isArray(body.seedData) &&
            body.seedData.coachingMatchup &&
            typeof body.seedData.coachingMatchup.summary === 'string' &&
            Array.isArray(body.seedData.coachingMatchup.bullets) &&
            body.seedData.coachingMatchup.bullets.length >= 3 &&
            Array.isArray(body.seedData.keyMatchupsMatrix) &&
            body.seedData.keyMatchupsMatrix.length >= 4
              ? body.seedData
              : null;
          const cleanSeedRawText =
            typeof body.seedRawText === 'string' ? body.seedRawText.trim().slice(0, 24000) : '';
          if (!validSeedData && !cleanSeedRawText) {
            return jsonResp({ error: 'Invalid matchup intel seed payload' }, 400, cors, noStoreHeaders);
          }
          const seedCheckText = `${cleanSeedRawText} ${JSON.stringify(validSeedData || '')}`;
          if (
            hasCrossTeam49ersLeak(seedCheckText, team, oppAbbr) ||
            hasCrossOpponentCoachLeak(seedCheckText, team, oppAbbr)
          ) {
            return jsonResp({ error: 'Rejected cross-team contamination in matchup intel seed' }, 422, cors, noStoreHeaders);
          }
          const seeded = {
            teamAbbr: team.abbr,
            datePt,
            seasonYear,
            week,
            oppAbbr,
            slot,
            modelUsed: String(body.modelUsed || PRIMARY_GEMINI_REASONING_MODEL).slice(0, 64),
            generatedAt: String(body.generatedAt || new Date().toISOString()).slice(0, 40),
            rawText: cleanSeedRawText,
            data: validSeedData
          };
          const serializedSeed = JSON.stringify(seeded);
          if (serializedSeed.length > 48_000) {
            return jsonResp({ error: 'Matchup intel seed exceeds size cap' }, 413, cors, noStoreHeaders);
          }
          await Promise.all([
            env.SHARED_CACHE?.put(kvKey, serializedSeed, { expirationTtl: cacheTtlSec }),
            env.SHARED_CACHE?.put(latestKvKey, serializedSeed, { expirationTtl: latestTtlSec })
          ]);
          return jsonResp({ cached: false, seeded: true, ...seeded }, 200, cors, noStoreHeaders);
        }

        const forwarded = await maybeForwardHubAiPost(request, url, env, rawBodyText, cors);
        if (forwarded) return forwarded;

        const lockKey = `lock:matchup:${team.abbr}:${seasonYear}:wk${week}:${oppAbbr}:${slot}`;
        const existingLock = await env.SHARED_CACHE?.get(lockKey);
        if (existingLock) {
          return jsonResp({ cached: false, inFlight: true, teamAbbr: team.abbr, slot }, 202, cors, noStoreHeaders);
        }
        await env.SHARED_CACHE?.put(lockKey, '1', { expirationTtl: 120 });

        try {
          const quota = await checkAndReserveDailyQuota(env, team);
          if (!quota.allowed) return jsonResp({ error: 'Daily league quota reserved', ...quota }, 429, cors, noStoreHeaders);
          const editorialSystem = buildTeamEditorialSystemPrompt(team);
          const clientSystem = String(body.systemPrompt || '').slice(0, 8000);
          const effectiveSystem = clientSystem ? `${editorialSystem}\n\n${clientSystem}` : editorialSystem;
          const gen = await callGeminiSinglePass(env, {
            systemPrompt: effectiveSystem,
            userPrompt: String(body.prompt).slice(0, 24000),
            thinkingLevel: 'XHIGH',
            useGoogleSearch: true,
            pool: 'premier',
            team
          });
          if (!gen.ok) return jsonResp({ error: gen.error }, gen.status || 502, cors, noStoreHeaders);
          const gatedMatchup = await runWorkerConditionalGroundingGate(env, {
            kind: 'matchup_intel',
            rawText: gen.rawText,
            team,
            oppAbbr,
            body
          });
          const out = {
            teamAbbr: team.abbr,
            datePt,
            seasonYear,
            week,
            oppAbbr,
            slot,
            modelUsed: gen.modelUsed,
            thinkingLevel: gen.thinkingLevelUsed,
            grounded: Boolean(gen.grounded),
            generatedAt: new Date().toISOString(),
            rawText: gatedMatchup.rawText,
            groundingAudit: gatedMatchup.groundingAudit
          };
          if (isCacheableStructuredIntel(gatedMatchup.rawText, team, oppAbbr)) {
            const serializedOut = JSON.stringify(out);
            await Promise.all([
              env.SHARED_CACHE?.put(kvKey, serializedOut, { expirationTtl: cacheTtlSec }),
              env.SHARED_CACHE?.put(latestKvKey, serializedOut, { expirationTtl: latestTtlSec })
            ]);
          }
          return jsonResp({ cached: false, ...out }, 200, cors, noStoreHeaders);
        } finally {
          await env.SHARED_CACHE?.delete(lockKey).catch(() => {});
        }
      }
    }

    // 9. Strict BYOK Protection: Public users CANNOT spend owner keys on Auto Pods or Deep Analysis
    if (request.method === 'POST' && (url.pathname === '/api/analyze' || url.pathname === '/api/podcast')) {
      const supplied = String(request.headers.get('X-Group-Passcode') || '').trim();
      const expected = String(env.GROUP_PASSCODE || '').trim();
      if (!expected || !supplied || supplied !== expected) {
        return jsonResp(
          {
            error:
              'Interactive Auto Pods and Deep Analysis use your own free Google AI Studio API key (enter it in Settings or the Auto Pod panel).'
          },
          401,
          cors
        );
      }
      return jsonResp({ error: 'Use direct browser BYOK mode for interactive generation.' }, 400, cors);
    }

    // Never let unmatched `/api/*` paths fall through to static SPA HTML (`200 OK` HTML breaks JSON callers)
    if (url.pathname.startsWith('/api/')) {
      return jsonResp({ error: 'Not Found' }, 404, cors);
    }

    // 10. Static PWA Assets + Edge HTMLRewriter on `/` & `/index.html` (Zero FOUC + Zero Safari Redirect!)
    if (env.ASSETS) {
      const isHtmlShellPath = url.pathname === '/' || url.pathname === '/index.html';

      // On `nfl.joshal.com` WITHOUT `?team=<valid-slug>`, serve the 32-team NFL Team Hub portal (`nfl-portal.html`)
      if (hubHost && isHtmlShellPath && !explicitQueryTeam) {
        const portalRes = await fetchStaticAssetNoRedirect(env, '/nfl-portal', request, '/nfl-portal.html');
        if (portalRes && portalRes.ok) {
          const headers = new Headers(portalRes.headers);
          headers.set('Content-Type', 'text/html; charset=utf-8');
          headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
          headers.set('X-Content-Type-Options', 'nosniff');
          headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
          return new Response(request.method === 'HEAD' ? null : portalRes.body, {
            status: 200,
            headers
          });
        }
      }

      const assetRes = isHtmlShellPath
        ? await fetchStaticAssetNoRedirect(env, `/${url.search}`, request, '/index.html')
        : await env.ASSETS.fetch(request);
      if (
        assetRes &&
        assetRes.ok &&
        isHtmlShellPath &&
        (assetRes.headers.get('Content-Type') || '').includes('text/html')
      ) {
        if (ctx && typeof ctx.waitUntil === 'function') {
          ctx.waitUntil(trackActiveTeamVisit(env, team));
        }
        return rewriteHtmlForTeam(assetRes, team, { isHubMode: hubHost, requestUrl: url });
      }
      if (assetRes) return assetRes;
    }

    return jsonResp({ error: 'Not Found' }, 404, cors);
  }
};
