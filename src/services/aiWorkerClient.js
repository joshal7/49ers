/**
 * On-Demand AI Deep Analysis & Gemini NotebookLM Autopodcast 3-Stage Pipeline Client
 *
 * Supports TWO live high-thinking execution transports:
 * 1. **Direct Browser Gemini Studio Mode (`prefs.geminiApiKey`)**:
 *    Calls `generativelanguage.googleapis.com/v1beta` directly from the browser (key stored privately
 *    in device `localStorage`, never committed to GitHub), dynamically discovering `gemini-4-hydrogen`
 *    (using `"HIGH"` thinking on live user-waiting Auto Pod & On-Demand AI Analysis for notably faster
 *    turnaround over compiled Stage-1 dossiers, while keeping `"XHIGH"` on non-time-sensitive 1/day
 *    Daily Top-News Briefs & Matchup Intel; cascading to `gemini-3.8-flash` `"HIGH"` / `gemini-2.5`),
 *    live `google_search` grounding, and **Gemini Native Multi-Speaker NotebookLM TTS**
 *    (`gemini-4-hydrogen-tts` -> `gemini-3.8-flash-tts` -> `gemini-2.5-pro/flash-preview-tts`, voices
 *    `Puck` + `Aoede` for two-host, `Charon` for solo).
 * 2. **Shared Cloudflare Edge Worker Mode (`prefs.workerBaseUrl`)**:
 *    Routes the same `gemini-4-hydrogen` (`HIGH` live / `XHIGH` scheduled) + NotebookLM TTS pipeline
 *    through `worker/index.js` with shared Cloudflare KV/R2 group caching.
 *
 * For shared links opened by colleagues without an API key or R2 stream, `synthesizeMissingEpisodeAudio`
 * renders the verified NotebookLM script through StyleTTS2-based **Kokoro-82M** (`af_heart` + `am_fenrir`)
 * in a background Web Worker.
 */

import {
  buildLiveGroundingSystemPrompt,
  buildAuthoritativeLiveContextSnapshot,
  buildDeduplicatedAnalysisContext,
  buildBalancedLeagueComparisonBlock,
  describeSpreadCalibration,
  getDisallowedFormerPlayers,
  runConditionalFlashLiteGroundingGate,
  sanitizeHallucinatedRosterText
} from '../engine/groundingValidator.js';
import {
  classifyAnalysisQuestionIntent,
  hasAuthoritativeLeagueScheduleData
} from '../engine/playoffTiebreakerContext.js';
import {
  resolveGameNewsContext,
  isSalientCapOrContractItem,
  sortNewsWithBreakingPriority,
  deduplicateAndGroupWireItems,
  balanceFeedTopSalience,
  promoteLinkDropTweetToArticle,
  filterOutCompletedGameAvailabilityItems,
  stripRedundantAuthorBoilerplate,
  buildStorySignatureKey,
  resolveNewsBriefCycleState,
  isAppDataAwaitingLivePostGameHydration,
  isDailyBriefStaleForLiveState,
  isPostGameBriefFormedForGame,
  evaluateGameDayAboveBriefWindow
} from '../engine/breakingClassifier.js';
import { formatCompletedGameRecapForPrompt } from '../engine/gameDayRosterEngine.js';
import { resolvePracticeDayColumnLabels } from '../engine/injuryProbabilityModel.js';
import {
  ALL_NFL_TEAMS,
  buildAuthoritativeOpponentStaffTitle,
  getActiveTeamConfig,
  getTeamCoaches,
  hasCrossOpponentCoachLeak,
  hasCrossTeam49ersLeak,
  isNflHubHost,
  isOfficialTeamHost,
  resolveTeamConfig
} from '../config/teamRegistry.js';
import {
  isPaywalledPublisher,
  sanitizeExternalUrl,
  MARKDOWN_ANY_INLINE_LINK_SOURCE,
  MARKDOWN_HTTPS_INLINE_LINK_SOURCE,
  encodeMarkdownLinkUrl,
  decodeMarkdownLinkUrlParens,
  normalizeMarkdownInlineLinksInText,
  stripMarkdownInlineLinks
} from '../engine/linkIntegrity.js';
import {
  isBlueskyPostUrl,
  isDirectXStatusUrl,
  resolveOriginalTweetUrl
} from '../engine/beatAttributionEngine.js';
import {
  normalizeDisplayTopic,
  compileDeepResearchDossier,
  buildNotebookLmPodcastScript,
  buildDeepScoutingAnalysisMarkdown
} from '../engine/deepResearchEngine.js';
import {
  isModernFrontierElementModel,
  parseGeminiQuotaErrorDetails
} from '../engine/geminiQuotaManager.js';
import {
  PRIMARY_GEMINI_REASONING_MODEL,
  PRIMARY_GEMINI_THINKING_LEVEL,
  LIVE_INTERACTIVE_GEMINI_THINKING_LEVEL,
  DEEP_ANALYSIS_GEMINI_THINKING_LEVEL,
  FAST_ANALYSIS_GEMINI_THINKING_LEVEL,
  DEFAULT_BEST_REASONING_CASCADE,
  DEFAULT_FAST_ANALYSIS_CASCADE,
  DEFAULT_NOTEBOOKLM_TTS_CASCADE,
  NOTEBOOKLM_VOICE_PROFILES,
  rankBestGeminiReasoningModels,
  rankSecondTierGeminiFlashModels,
  rankFastAnalysisGeminiModels,
  rankGeminiTtsModels,
  resolveGeminiThinkingLevelLabel,
  buildGeminiThinkingConfig,
  getDeepAnalysisStage2SystemPrompt,
  buildStage2AnalysisSynthesisPrompt,
  buildCompactAnalysisSystemPrompt,
  buildCompactAnalysisUserPrompt,
  getNotebookLmStage2SystemPrompt,
  buildStage2NotebookLmScriptPrompt,
  buildNotebookLmTtsDirectorHeader,
  chunkTurnsForGeminiTts
} from '../engine/geminiStudioPrompts.js';
import { saveEpisodeAudioBlob } from './podcastAudioStore.js';
import { fetchCrossTeamAnalysisBundles } from './remoteTeamDossierService.js';

export const PODCAST_PIPELINE_STAGES = [
  '1. Deep research on the topic',
  '2. Restructure into audio script',
  '3. Convert to podcast'
];

export const ANALYSIS_PIPELINE_STAGES = [
  '1. Deep research on the topic',
  '2. Audit film, EPA & CBA cap math',
  '3. Structure scouting & cap report'
];

const DEFAULT_GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const LIVE_PRODUCTION_FALLBACK_CASCADE = [
  'gemini-helium',
  'gemini-helium-preview',
  'gemini-4-hydrogen',
  'gemini-4-hydrogen-preview',
  'gemini-3.8-flash',
  'gemini-3.8-flash-preview',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.6-flash-preview',
  'gemini-3.5-flash',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash-lite-preview',
  'gemini-3.1-flash-lite-preview',
  'gemini-2.5-flash-lite',
  'gemini-2.0-flash'
];
const SHARED_AI_SINGLETON =
  globalThis.__FAITHFUL_AI_STATE__ ||
  (globalThis.__FAITHFUL_AI_STATE__ = {
    discoveredCascadeByKey: new Map(),
    unavailableModelsByKey: new Map(),
    unavailableSearchByKey: new Map(),
    unavailableTtsModelsByKey: new Map(),
    inFlightDailyMatchupByKey: new Map(),
    inFlightDailyMatchupKvByKey: new Map(),
    lastDailyMatchupKvCheckMsByKey: new Map(),
    inFlightDailyNewsBriefByKey: new Map(),
    inFlightDailyNewsBriefKvByKey: new Map(),
    lastDailyNewsBriefKvCheckMsByKey: new Map(),
    inFlightGameDayInactivesAiPromise: null,
    bskySearchBlockedUntilMs: 0
  });
if (!SHARED_AI_SINGLETON.unavailableSearchByKey) {
  SHARED_AI_SINGLETON.unavailableSearchByKey = new Map();
}
if (!SHARED_AI_SINGLETON.lastDailyNewsBriefKvCheckMsByKey) {
  SHARED_AI_SINGLETON.lastDailyNewsBriefKvCheckMsByKey = new Map();
}
if (!SHARED_AI_SINGLETON.inFlightDailyMatchupByKey) {
  SHARED_AI_SINGLETON.inFlightDailyMatchupByKey = new Map();
}
if (!SHARED_AI_SINGLETON.inFlightDailyMatchupKvByKey) {
  SHARED_AI_SINGLETON.inFlightDailyMatchupKvByKey = new Map();
}
if (!SHARED_AI_SINGLETON.lastDailyMatchupKvCheckMsByKey) {
  SHARED_AI_SINGLETON.lastDailyMatchupKvCheckMsByKey = new Map();
}
if (!SHARED_AI_SINGLETON.inFlightDailyNewsBriefByKey) {
  SHARED_AI_SINGLETON.inFlightDailyNewsBriefByKey = new Map();
}
if (!SHARED_AI_SINGLETON.inFlightDailyNewsBriefKvByKey) {
  SHARED_AI_SINGLETON.inFlightDailyNewsBriefKvByKey = new Map();
}
if (typeof SHARED_AI_SINGLETON.bskySearchBlockedUntilMs !== 'number') {
  SHARED_AI_SINGLETON.bskySearchBlockedUntilMs = 0;
}
const discoveredCascadeByKey = SHARED_AI_SINGLETON.discoveredCascadeByKey;
const unavailableModelsByKey = SHARED_AI_SINGLETON.unavailableModelsByKey;
const unavailableSearchByKey = SHARED_AI_SINGLETON.unavailableSearchByKey;
const unavailableTtsModelsByKey = SHARED_AI_SINGLETON.unavailableTtsModelsByKey;

function getDailySearchBlockedSet(cacheKey) {
  const todayPt = getPacificDateKey();
  const scopedKey = `${cacheKey}::${todayPt}`;
  let set = unavailableSearchByKey.get(scopedKey);
  if (!set) {
    for (const k of unavailableSearchByKey.keys()) {
      if (k.startsWith(`${cacheKey}::`) && k !== scopedKey) {
        unavailableSearchByKey.delete(k);
      }
    }
    set = new Set();
    unavailableSearchByKey.set(scopedKey, set);
  }
  return set;
}

function getDailyDeadModelSet(storeMap, cacheKey) {
  const todayPt = getPacificDateKey();
  const scopedKey = `${cacheKey}::${todayPt}`;
  let set = storeMap.get(scopedKey);
  if (!set) {
    // Prune prior-day entries so daily token replenishment at midnight PT automatically restores Gemini 4 Hydrogen (XHIGH)
    for (const k of storeMap.keys()) {
      if (k.startsWith(`${cacheKey}::`) && k !== scopedKey) {
        storeMap.delete(k);
      }
    }
    set = new Set(['gemini-3-pro-preview']);
    storeMap.set(scopedKey, set);
  }
  return set;
}

function isDailyOrHardModelExhaustion(status, errText = '') {
  if (status === 404) return true;
  const parsed = parseGeminiQuotaErrorDetails(status, errText, null);
  if (parsed.isZeroQuota) return true;
  if (status === 403 && /free tier|not available|permission/i.test(errText)) return true;
  if (status === 429) {
    if (parsed.isPerDay) return true;
    // Do NOT blacklist a model for the day if it only hit a rolling 60-second per-minute RPM/TPM cap
    if (parsed.isPerMinute || /retry(?:\s+in|Delay)/i.test(errText)) {
      return false;
    }
    if (/exceeded your current quota|free_tier|RESOURCE_EXHAUSTED/i.test(errText)) return true;
  }
  return false;
}

function isGeminiQuotaExhaustedError(err) {
  const msg = String(err?.message || err || '');
  return /HTTP 429|exceeded your current quota|RESOURCE_EXHAUSTED|rate[\s-]?limit|quota/i.test(msg);
}

function sanitizeRetiredModelId(modelId = '') {
  const clean = String(modelId || '').replace(/^models\//i, '').trim();
  if (/^gemini-3-pro-preview\b/i.test(clean)) {
    return PRIMARY_GEMINI_REASONING_MODEL;
  }
  return clean;
}

function migrateZeroQuotaFreeTierModelId(modelId = '') {
  const clean = sanitizeRetiredModelId(modelId);
  if (/^gemini-3\.1-pro(?:-preview)?\b|^gemini-2\.5-pro\b|^gemini-4-(?:carbon|argon|neon)\b|^gemini-(?:carbon|argon|neon)\b/i.test(clean)) {
    return PRIMARY_GEMINI_REASONING_MODEL;
  }
  return clean;
}

export function hasLiveAiConnection(prefs = {}) {
  return Boolean(
    String(prefs?.geminiApiKey || '').trim() || String(prefs?.workerBaseUrl || '').trim()
  );
}

/**
 * Resolves the API base for READ-ONLY shared site summaries (`/api/daily-news-brief`,
 * `/api/matchup-intel`, `/api/live-wire`, `/api/gameday-inactives`).
 * Deliberately NEVER used for interactive Auto Pods or Deep Analysis, which remain strictly BYOK.
 */
export function resolveReadOnlyPlatformApiBase(prefs = {}) {
  const explicit = String(prefs?.workerBaseUrl || '').trim().replace(/\/+$/, '');
  if (explicit) return explicit;
  if (typeof window !== 'undefined' && window.location) {
    const host = String(window.location.hostname || '').toLowerCase();
    const isHttps = window.location.protocol === 'https:';
    if (
      globalThis.__PLATFORM_API_ENABLED__ === true ||
      (isHttps &&
        (isOfficialTeamHost(host) ||
          isNflHubHost(host) ||
          host === 'nfl-teams.pages.dev' ||
          host.endsWith('.nfl-teams.pages.dev')))
    ) {
      return window.location.origin.replace(/\/+$/, '');
    }
  }
  return '';
}

export function formatActiveModelBadge(_modelId = PRIMARY_GEMINI_REASONING_MODEL, suffix = 'Accuracy-First') {
  return suffix || 'Accuracy-First';
}

export function resolveActiveHighQualityModelLabel(appData = null, prefs = null) {
  const verifiedModel = migrateZeroQuotaFreeTierModelId(prefs?.verifiedGeminiModel || '');
  const modelId =
    verifiedModel ||
    migrateZeroQuotaFreeTierModelId(appData?.meta?.aiEngine?.activeModel || PRIMARY_GEMINI_REASONING_MODEL);
  const thinkingLevel = String(
    verifiedModel
      ? resolveGeminiThinkingLevelLabel(verifiedModel)
      : appData?.meta?.aiEngine?.thinkingLevel || resolveGeminiThinkingLevelLabel(modelId)
  ).toUpperCase();
  return {
    modelId,
    thinkingLevel,
    shortModelName: 'Deep Research',
    displayLabel: 'Accuracy-First'
  };
}

export function estimateGenerationWait({
  kind = 'podcast',
  durationMinutes = 3,
  mode = null,
  prefs = {}
} = {}) {
  const isCloud = hasLiveAiConnection(prefs);

  if (kind === 'analysis') {
    const resolvedMode =
      String(mode || prefs?.analysisMode || 'fast').trim().toLowerCase() === 'deep'
        ? 'deep'
        : 'fast';
    const minSec = resolvedMode === 'deep' ? 18 : 5;
    const maxSec = resolvedMode === 'deep' ? 35 : 14;
    const rangeLabel = resolvedMode === 'deep' ? '18–35 sec' : '5–14 sec';
    return {
      isCloud,
      mode: resolvedMode,
      minSec,
      maxSec,
      rangeLabel,
      estLabel: rangeLabel,
      summaryText: `Est. ${rangeLabel}`,
      detailLabel: `Estimated generation time ${rangeLabel}`
    };
  }

  const mins = Math.max(2, Math.min(20, Number(durationMinutes || 3)));
  let minSec = 30;
  let maxSec = 65;
  let rangeLabel = '30–65 sec';

  if (mins >= 5 && mins <= 10) {
    minSec = 45;
    maxSec = 120;
    rangeLabel = '45–120 sec';
  } else if (mins > 10) {
    minSec = 90;
    maxSec = 180;
    rangeLabel = '1.5–3 min';
  }

  return {
    isCloud,
    minSec,
    maxSec,
    rangeLabel,
    estLabel: rangeLabel,
    summaryText: `${mins} min pod • Est. ${rangeLabel}`,
    detailLabel: `${mins} min pod • Est. ${rangeLabel}`
  };
}

function formatGeminiTransportError(err, fallback = 'Request timed out') {
  const raw = String(err?.message || err || '').trim();
  if (!raw || /signal is aborted|aborted without reason|the user aborted a request/i.test(raw)) {
    return fallback;
  }
  return raw;
}

async function fetchWithTimeout(url, fetchInit = {}, timeoutMs = 8000) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let didTimeout = false;
  const timeoutSec = Math.max(1, Math.round(timeoutMs / 1000));
  const timer = ctrl
    ? setTimeout(() => {
        didTimeout = true;
        try {
          ctrl.abort(new Error(`Request timed out after ${timeoutSec}s`));
        } catch {
          ctrl.abort();
        }
      }, timeoutMs)
    : null;
  try {
    return await fetch(url, {
      ...fetchInit,
      ...(ctrl ? { signal: ctrl.signal } : {})
    });
  } catch (err) {
    if (didTimeout || err?.name === 'AbortError' || /signal is aborted/i.test(String(err?.message || ''))) {
      const timeoutErr = new Error(`Request timed out after ${timeoutSec}s`);
      timeoutErr.name = 'TimeoutError';
      timeoutErr.isTimeout = true;
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function parseJsonResponseOrThrow(res) {
  const ct = String(res?.headers?.get?.('content-type') || '').toLowerCase();
  if (ct && ct.includes('text/html')) {
    throw new Error('API endpoint returned HTML instead of JSON. Check your network or API base URL.');
  }
  return await res.json();
}

export async function fetchSharedWorkerFeed(prefs) {
  const baseUrl = String(prefs?.workerBaseUrl || '').trim().replace(/\/+$/, '');
  if (!baseUrl) return null;
  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/api/shared-feed`,
      { headers: { 'X-Group-Passcode': prefs?.groupPasscode || '' } },
      6500
    );
    if (!res.ok) return null;
    const ct = String(res.headers?.get?.('content-type') || '').toLowerCase();
    if (ct && ct.includes('text/html')) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Verifies a Google AI Studio Gemini API Key against `/v1beta/models` and discovers the
 * strongest reasoning model + multi-speaker NotebookLM TTS models available on the key.
 */
export async function verifyGeminiApiKey(rawKey, apiBaseOverride = '') {
  const key = String(rawKey || '').trim();
  if (!key) {
    throw new Error('Please paste your Google AI Studio Gemini API Key.');
  }
  const apiBase = String(apiBaseOverride || DEFAULT_GEMINI_API_BASE)
    .trim()
    .replace(/\/+$/, '');

  const res = await fetchWithTimeout(`${apiBase}/models?key=${encodeURIComponent(key)}&pageSize=1000`, {}, 8000);
  if (!res.ok) {
    let detail = '';
    try {
      const errJson = await res.json();
      detail = errJson?.error?.message || '';
    } catch {}
    throw new Error(
      detail
        ? `Gemini API Key rejected (${res.status}): ${detail}`
        : `Gemini API Key check failed (HTTP ${res.status}). Double-check your key from aistudio.google.com/apikey.`
    );
  }

  const json = await parseJsonResponseOrThrow(res);
  const models = Array.isArray(json?.models) ? json.models : [];
  const catalogIds = models.map(m => String(m?.name || '').replace(/^models\//i, '').trim()).filter(Boolean);
  const cacheKey = `${apiBase}:${key}`;
  const deadSet = getDailyDeadModelSet(unavailableModelsByKey, cacheKey);

  // Rank strictly among models present on this key first (with Gemini 4 Hydrogen XHIGH #1 -> Gemini 3.8 Flash HIGH #2)
  const keyPresentRanked = rankBestGeminiReasoningModels(models).filter(
    id => (catalogIds.length === 0 || catalogIds.includes(id)) && !deadSet.has(id)
  );
  const matchingCatalogFallbacks = LIVE_PRODUCTION_FALLBACK_CASCADE.filter(
    m => (catalogIds.length === 0 || catalogIds.includes(m)) && !keyPresentRanked.includes(m) && !deadSet.has(m)
  );
  let fullCascade =
    keyPresentRanked.length > 0
      ? [...keyPresentRanked, ...matchingCatalogFallbacks]
      : [...DEFAULT_BEST_REASONING_CASCADE.filter(m => !deadSet.has(m))];

  // If a large real `/v1beta/models` catalog (>= 50 items) omits preview aliases, still try Gemini 4 Hydrogen (XHIGH) first until tokens run out
  if (
    catalogIds.length >= 50 &&
    !deadSet.has(PRIMARY_GEMINI_REASONING_MODEL) &&
    !fullCascade.includes(PRIMARY_GEMINI_REASONING_MODEL)
  ) {
    fullCascade = [PRIMARY_GEMINI_REASONING_MODEL, ...fullCascade];
  }

  // Fast-mode Flash-first cascade strictly ordered among models present on this key first
  const keyPresentFastRanked = rankFastAnalysisGeminiModels(models).filter(
    id => (catalogIds.length === 0 || catalogIds.includes(id)) && !deadSet.has(id)
  );
  const resolvedFastCascade =
    keyPresentFastRanked.length > 0
      ? keyPresentFastRanked
      : rankFastAnalysisGeminiModels(fullCascade).filter(m => !deadSet.has(m));

  // Dynamically rank all multi-speaker Gemini TTS models available on this key (Hydrogen TTS -> 3.8 TTS -> 2.5 TTS)
  const deadTtsSet = getDailyDeadModelSet(unavailableTtsModelsByKey, cacheKey);
  const resolvedTtsCascade = rankGeminiTtsModels(models).filter(id => !deadTtsSet.has(id));

  const state = {
    ok: true,
    bestModel: fullCascade[0] || PRIMARY_GEMINI_REASONING_MODEL,
    cascade: fullCascade,
    fastCascade: resolvedFastCascade.length > 0 ? resolvedFastCascade : [...DEFAULT_FAST_ANALYSIS_CASCADE],
    ttsCascade: resolvedTtsCascade,
    modelCount: catalogIds.length,
    checkedAtMs: Date.now()
  };
  discoveredCascadeByKey.set(cacheKey, state);
  return state;
}

/**
 * Checks Google AI Studio in the background to automatically upgrade to newer, more capable
 * free Gemini models (e.g. Gemini 3.5 Pro, 4.0 Pro) as Google deploys them to the user's key.
 */
export async function checkAndAutoUpdateBestGeminiModel(prefs = {}, onModelUpdated = null) {
  const key = String(prefs?.geminiApiKey || '').trim();
  if (!key) return null;
  const apiBase = String(prefs?.geminiApiBaseUrl || DEFAULT_GEMINI_API_BASE)
    .trim()
    .replace(/\/+$/, '');
  try {
    const verified = await verifyGeminiApiKey(key, apiBase);
    if (verified?.bestModel && verified.bestModel !== prefs.verifiedGeminiModel) {
      prefs.verifiedGeminiModel = verified.bestModel;
      onModelUpdated?.(verified.bestModel);
    }
    if (verified?.fastCascade?.[0] && verified.fastCascade[0] !== prefs.verifiedFastGeminiModel) {
      prefs.verifiedFastGeminiModel = verified.fastCascade[0];
    }
    return verified;
  } catch {
    return null;
  }
}

const FAST_FALLBACK_TTS_CASCADE = [...DEFAULT_NOTEBOOKLM_TTS_CASCADE];

async function resolveDirectGeminiCascades(prefs = {}, { allowBackgroundRefresh = false } = {}) {
  const key = String(prefs?.geminiApiKey || '').trim();
  const apiBase = String(prefs?.geminiApiBaseUrl || DEFAULT_GEMINI_API_BASE)
    .trim()
    .replace(/\/+$/, '');
  const cacheKey = `${apiBase}:${key}`;

  const cached = discoveredCascadeByKey.get(cacheKey);
  // Auto-refresh model catalog if cache is older than 20 minutes to pick up newly released models
  if (cached && Date.now() - Number(cached.checkedAtMs || 0) < 20 * 60 * 1000) {
    return { apiBase, key, ...cached };
  }

  // Zero-latency cold-start path: if we already have a previously verified model or stale cache,
  // start generation immediately at 0ms and refresh `/v1beta/models` asynchronously in the background.
  const verifiedSeed = migrateZeroQuotaFreeTierModelId(prefs?.verifiedGeminiModel || '');
  const verifiedFastSeed = sanitizeRetiredModelId(prefs?.verifiedFastGeminiModel || '');
  if (allowBackgroundRefresh && (cached || verifiedSeed || verifiedFastSeed)) {
    const deadSet = getDailyDeadModelSet(unavailableModelsByKey, cacheKey);
    const seedList = cached?.cascade?.length
      ? cached.cascade
      : [verifiedSeed, ...DEFAULT_BEST_REASONING_CASCADE];
    const immediateCascade = Array.from(new Set(seedList.filter(m => m && !deadSet.has(m))));
    const safeCascade = immediateCascade.length > 0 ? immediateCascade : [...DEFAULT_BEST_REASONING_CASCADE];
    const seedFastList = cached?.fastCascade?.length
      ? cached.fastCascade
      : [
          ...(verifiedFastSeed ? [verifiedFastSeed] : []),
          ...rankFastAnalysisGeminiModels(safeCascade)
        ];
    const immediateFastCascade = Array.from(new Set(seedFastList.filter(m => m && !deadSet.has(m))));
    const safeFastCascade =
      immediateFastCascade.length > 0 ? immediateFastCascade : [...DEFAULT_FAST_ANALYSIS_CASCADE];
    verifyGeminiApiKey(key, apiBase)
      .then(verified => {
        if (prefs && typeof prefs === 'object') {
          if (verified?.bestModel && verified.bestModel !== prefs.verifiedGeminiModel) {
            prefs.verifiedGeminiModel = verified.bestModel;
          }
          if (verified?.fastCascade?.[0] && verified.fastCascade[0] !== prefs.verifiedFastGeminiModel) {
            prefs.verifiedFastGeminiModel = verified.fastCascade[0];
          }
        }
      })
      .catch(() => {});
    return {
      apiBase,
      key,
      ok: true,
      bestModel: safeCascade[0],
      cascade: safeCascade,
      fastCascade: safeFastCascade,
      ttsCascade: cached?.ttsCascade || [...FAST_FALLBACK_TTS_CASCADE]
    };
  }

  try {
    const verified = await verifyGeminiApiKey(key, apiBase);
    if (prefs && typeof prefs === 'object') {
      if (verified?.bestModel && verified.bestModel !== prefs.verifiedGeminiModel) {
        prefs.verifiedGeminiModel = verified.bestModel;
      }
      if (verified?.fastCascade?.[0] && verified.fastCascade[0] !== prefs.verifiedFastGeminiModel) {
        prefs.verifiedFastGeminiModel = verified.fastCascade[0];
      }
    }
    return { apiBase, key, ...verified };
  } catch {
    if (cached) return { apiBase, key, ...cached };
    return {
      apiBase,
      key,
      bestModel: DEFAULT_BEST_REASONING_CASCADE[0],
      cascade: [...DEFAULT_BEST_REASONING_CASCADE],
      fastCascade: [...DEFAULT_FAST_ANALYSIS_CASCADE],
      ttsCascade: [...FAST_FALLBACK_TTS_CASCADE]
    };
  }
}

function extractGeminiResponseText(geminiJson) {
  const parts = geminiJson?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) return '';
  // NEVER fall back to returning `p.thought === true` reasoning tokens as user-facing output
  return parts
    .filter(p => p && !p.thought && typeof p.text === 'string')
    .map(p => p.text)
    .join('\n')
    .trim();
}

function extractGroundingSourceChips(geminiJson) {
  const chunks = geminiJson?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks) || chunks.length === 0) return [];
  const seen = new Set();
  const out = [];
  for (const ch of chunks) {
    const title = String(ch?.web?.title || '').trim();
    const uri = String(ch?.web?.uri || '').trim();
    if (!title && !uri) continue;
    const dedupeKey = uri || title;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push({
      label: title || 'Google Search Grounding',
      url: /^https:\/\//i.test(uri) ? uri : ''
    });
    if (out.length >= 6) break;
  }
  return out;
}

function parseJsonTurnsSafe(rawText = '') {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const arr = JSON.parse(cleaned);
    if (Array.isArray(arr) && arr.length > 0) return arr;
  } catch {
    let startIdx = cleaned.indexOf('[');
    while (startIdx >= 0) {
      let depth = 0;
      let inStr = false;
      let esc = false;
      for (let i = startIdx; i < cleaned.length; i++) {
        const ch = cleaned[i];
        if (inStr) {
          if (esc) esc = false;
          else if (ch === '\\') esc = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') inStr = true;
        else if (ch === '[') depth++;
        else if (ch === ']') {
          depth--;
          if (depth === 0) {
            try {
              const extracted = JSON.parse(cleaned.slice(startIdx, i + 1));
              if (Array.isArray(extracted) && extracted.length > 0) return extracted;
            } catch {}
            break;
          }
        }
      }
      startIdx = cleaned.indexOf('[', startIdx + 1);
    }
  }
  return null;
}

async function fetchPostJsonWithTimeout(url, payloadObj, timeoutMs = 55000) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let didTimeout = false;
  const timeoutSec = Math.max(1, Math.round(timeoutMs / 1000));
  const timer = ctrl
    ? setTimeout(() => {
        didTimeout = true;
        try {
          ctrl.abort(new Error(`Request timed out after ${timeoutSec}s`));
        } catch {
          ctrl.abort();
        }
      }, timeoutMs)
    : null;
  try {
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payloadObj),
      ...(ctrl ? { signal: ctrl.signal } : {})
    });
  } catch (err) {
    if (didTimeout || err?.name === 'AbortError' || /signal is aborted/i.test(String(err?.message || ''))) {
      const timeoutErr = new Error(`Request timed out after ${timeoutSec}s`);
      timeoutErr.name = 'TimeoutError';
      timeoutErr.isTimeout = true;
      throw timeoutErr;
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Executes a High-Thinking Gemini text generation call directly from the browser,
 * automatically matching `thinkingLevel: "HIGH"` (Gemini 3+) vs `thinkingBudget: 32768` (Gemini 2.5 Pro)
 * and cascading cleanly across models if a preview model returns 400/403/404/429/503 or times out.
 */
async function callGeminiDirectWithCascade({
  apiBase,
  key,
  cascade,
  systemInstructionText,
  userText,
  useGoogleSearch = false,
  temperature = 0.2,
  perAttemptTimeoutMs = 55000,
  preferredThinkingLevel = PRIMARY_GEMINI_THINKING_LEVEL
}) {
  let lastErrorText = '';
  let lastStatus = 500;
  let hasPrimaryModelError = false;

  const cacheKey = `${apiBase}:${key}`;
  const deadSet = getDailyDeadModelSet(unavailableModelsByKey, cacheKey);
  const searchBlockedSet = getDailySearchBlockedSet(cacheKey);

  const sanitizedCascade = [];
  for (const rawModel of cascade || []) {
    const cleanModel = sanitizeRetiredModelId(rawModel);
    if (cleanModel && !deadSet.has(cleanModel) && !sanitizedCascade.includes(cleanModel)) {
      sanitizedCascade.push(cleanModel);
    }
  }
  for (const fb of LIVE_PRODUCTION_FALLBACK_CASCADE) {
    if (!deadSet.has(fb) && !sanitizedCascade.includes(fb)) {
      sanitizedCascade.push(fb);
    }
  }
  if (sanitizedCascade.length === 0) {
    throw new Error(
      'Gemini High-Thinking request failed (HTTP 429): You exceeded your current quota, please check your plan and billing details.'
    );
  }

  for (let i = 0; i < sanitizedCascade.length; i++) {
    const model = sanitizedCascade[i];
    const thinkingConfig = buildGeminiThinkingConfig(model, null, {
      preferredThinkingLevel
    });
    let thinkingLevelUsed =
      thinkingConfig?.thinkingLevel || resolveGeminiThinkingLevelLabel(model, preferredThinkingLevel);
    const effectiveUseSearch = Boolean(useGoogleSearch && !searchBlockedSet.has(model));
    const payload = {
      systemInstruction: { parts: [{ text: systemInstructionText }] },
      ...(effectiveUseSearch ? { tools: [{ google_search: {} }] } : {}),
      generationConfig: {
        temperature,
        thinkingConfig
      },
      contents: [{ role: 'user', parts: [{ text: userText }] }]
    };

    const url = `${apiBase}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    let res;
    try {
      res = await fetchPostJsonWithTimeout(url, payload, perAttemptTimeoutMs);
    } catch (netErr) {
      lastStatus = 504;
      lastErrorText = formatGeminiTransportError(netErr, 'Request timed out');
      continue;
    }

    // Read 400/429 error text once to distinguish `thinkingConfig` (e.g. XHIGH gate) from `google_search` tool binding/quota errors
    let initialErrPreview = '';
    if (res.status === 400 || res.status === 429) {
      try {
        initialErrPreview = await res.clone().text();
      } catch {}
    }

    // Some preview models reject `google_search` tool binding with 400 (non-thinking error), or hit Free-Tier Google Search Grounding quota (429) while base model quota remains.
    // CRITICAL: Always preserve `thinkingConfig` on 429 search-fallback retries so Fast mode never silently reverts to unbounded default XHIGH thinking!
    const wasSearch429 = effectiveUseSearch && res.status === 429 && !/limit:\s*0\b/i.test(initialErrPreview);
    if (
      effectiveUseSearch &&
      ((res.status === 400 && !/thinking|xhigh/i.test(initialErrPreview)) || wasSearch429)
    ) {
      const retryPayload = {
        systemInstruction: { parts: [{ text: systemInstructionText }] },
        generationConfig: {
          temperature,
          ...(thinkingConfig ? { thinkingConfig } : {})
        },
        contents: [{ role: 'user', parts: [{ text: userText }] }]
      };
      try {
        res = await fetchPostJsonWithTimeout(url, retryPayload, perAttemptTimeoutMs);
        if (wasSearch429 && res.ok) {
          searchBlockedSet.add(model);
        }
      } catch (retryErr) {
        lastStatus = 504;
        lastErrorText = formatGeminiTransportError(retryErr, 'Retry timed out');
        continue;
      }
    }

    // If a checkpoint rejects explicit `thinkingConfig` with 400 (e.g. a preview build not yet supporting XHIGH),
    // first downgrade XHIGH -> HIGH on the same model (preserving google_search when supported) before falling back to native dynamic thinking
    if (res.status === 400) {
      let errPreview = initialErrPreview;
      if (!errPreview) {
        try {
          errPreview = await res.clone().text();
        } catch {}
      }
      if (/thinking|xhigh|invalid_argument/i.test(errPreview)) {
        if (thinkingConfig?.thinkingLevel === 'XHIGH') {
          const highFallbackPayload = {
            systemInstruction: { parts: [{ text: systemInstructionText }] },
            ...(effectiveUseSearch ? { tools: [{ google_search: {} }] } : {}),
            generationConfig: {
              temperature,
              thinkingConfig: { thinkingLevel: 'HIGH' }
            },
            contents: [{ role: 'user', parts: [{ text: userText }] }]
          };
          try {
            res = await fetchPostJsonWithTimeout(url, highFallbackPayload, perAttemptTimeoutMs);
            if (res.ok) thinkingLevelUsed = 'HIGH';
          } catch {}
        }
        if (res.status === 400) {
          const dynamicPayload = {
            systemInstruction: { parts: [{ text: systemInstructionText }] },
            generationConfig: {
              temperature,
              ...(thinkingConfig?.thinkingLevel === 'MEDIUM' || thinkingConfig?.thinkingLevel === 'LOW'
                ? { thinkingConfig: { thinkingLevel: 'LOW' } }
                : {})
            },
            contents: [{ role: 'user', parts: [{ text: userText }] }]
          };
          try {
            res = await fetchPostJsonWithTimeout(url, dynamicPayload, perAttemptTimeoutMs);
          } catch {
            continue;
          }
        }
      }
    }

    if (res.ok) {
      const json = await parseJsonResponseOrThrow(res);
      const text = extractGeminiResponseText(json);
      if (text) {
        // Keep higher-priority unexhausted models (e.g. Gemini 4 Hydrogen after a transient 60s RPM blip)
        // ahead of lower tiers, only dropping models whose daily tokens actually ran out (`deadSet`)!
        const preservedOrder = sanitizedCascade.filter(m => !deadSet.has(m));
        const finalCascade = preservedOrder.length > 0 ? preservedOrder : [model];
        const existingState = discoveredCascadeByKey.get(cacheKey);
        discoveredCascadeByKey.set(cacheKey, {
          ok: true,
          bestModel: finalCascade[0],
          cascade: finalCascade,
          ttsCascade: existingState?.ttsCascade || [...FAST_FALLBACK_TTS_CASCADE],
          checkedAtMs: Date.now()
        });
        return {
          text,
          modelUsed: model,
          thinkingLevelUsed,
          groundingChips: extractGroundingSourceChips(json)
        };
      }
    } else {
      let errText = '';
      try {
        errText = await res.text();
      } catch {}

      if (res.status === 401) {
        throw new Error('Invalid Gemini API Key. Update your key in Audio & AI or Settings.');
      }

      // Skip 404 or daily-token-exhausted models for the rest of the Pacific day (never on transient 60s RPM limits)
      if (isDailyOrHardModelExhaustion(res.status, errText)) {
        deadSet.add(model);
      }

      // Do not overwrite a real quota/parameter error (429/403/400/503) with a 404 from a fallback probe
      if (!hasPrimaryModelError || res.status !== 404) {
        lastStatus = res.status;
        lastErrorText = errText;
        if (res.status !== 404) {
          hasPrimaryModelError = true;
        }
      }

      if (![400, 403, 404, 429, 503].includes(res.status)) {
        break;
      }
    }
  }

  let parsedMsg = lastErrorText;
  try {
    parsedMsg = JSON.parse(lastErrorText)?.error?.message || lastErrorText;
  } catch {}
  const cleanErrMsg = formatGeminiTransportError(parsedMsg, 'Service unavailable').slice(0, 220);
  if (lastStatus === 504) {
    throw new Error(
      `Gemini High-Thinking timed out waiting for a response (HTTP 504): ${cleanErrMsg}. Please try again.`
    );
  }
  throw new Error(`Gemini High-Thinking request failed (HTTP ${lastStatus}): ${cleanErrMsg}`);
}

const NON_PERSON_CAPITALIZED_PHRASES = new Set([
  'wide receiver', 'wide receivers', 'tight end', 'tight ends', 'running back', 'running backs',
  'offensive line', 'defensive line', 'special teams', 'pass rush', 'play action', 'red zone',
  'third down', 'fourth down', 'first down', 'super bowl', 'pro bowl', 'all pro', 'salary cap',
  'cap space', 'dead money', 'post june', 'article thirteen', 'next gen', 'draft pick',
  'trade deadline', 'free agency', 'free agent', 'practice squad', 'injured reserve',
  'first round', 'second round', 'third round', 'fourth round', 'depth chart', 'snap share',
  'target share', 'power rankings', 'playoff odds', 'monte carlo', 'nfc west', 'nfc north',
  'nfc south', 'nfc east', 'afc west', 'afc north', 'afc south', 'afc east', 'over the',
  'the cap', 'deep dive', 'scouting breakdown', 'game plan', 'matchup preview', 'wide nine',
  'cover three', 'cover two', 'cover four', 'two high', 'single high', 'man coverage'
]);

const SENTENCE_STARTER_NON_PERSON_FIRST_WORDS = new Set([
  'should', 'will', 'can', 'does', 'did', 'would', 'could', 'how', 'what', 'why', 'when', 'where',
  'who', 'which', 'is', 'are', 'was', 'were', 'has', 'have', 'had', 'do', 'the', 'this', 'that',
  'these', 'those', 'with', 'from', 'after', 'before', 'during', 'between', 'against', 'since',
  'while', 'if', 'about', 'around', 'into', 'over', 'under', 'compare', 'comparing', 'explain',
  'analyze', 'break', 'give', 'tell', 'show', 'list', 'rank', 'evaluate', 'assess', 'project',
  'predict', 'will', 'may', 'might', 'must', 'let', 'make'
]);

/**
 * Decides whether an On-Demand AI Analysis query genuinely needs live `google_search` grounding:
 * - In `deep` mode: always true.
 * - In `fast` mode: true ONLY when the prompt asks about recency/breaking news/rumors, external NFL
 *   draft/free-agency/trade markets, another non-upcoming NFL club, or a named person not already
 *   present in the team's live roster/coaches/upcoming-opponent snapshot.
 */
export function shouldUseGoogleSearchForAnalysis(rawQuestion = '', appData = null, mode = 'fast', options = {}) {
  if (String(mode || 'fast').trim().toLowerCase() === 'deep') {
    return true;
  }
  const q = String(rawQuestion || '').trim();
  if (!q) return false;
  const qLower = q.toLowerCase();
  const externalTeamBundles = Array.isArray(options?.externalTeamBundles) ? options.externalTeamBundles : [];
  const preconditionedAbbrs = new Set(externalTeamBundles.map(b => String(b?.team?.abbr || '').toUpperCase()).filter(Boolean));
  const has32TeamStats = Boolean(
    appData?.scheduleMatchup?.teamStats?.flatByKey &&
      Object.keys(appData.scheduleMatchup.teamStats.flatByKey).length >= 10
  );

  // 1. Explicit breaking/recency/post-game/rumor/external-market/historical-research cues
  //    (guarding "practice/injury/scouting report", "signing bonus", "be fine", and verb "combine for/to")
  const qRecencyScrubbed = qLower
    .replace(/\b(?:practice|injury|scouting|health|status|game|snap)\s+reports?\b/g, ' ')
    .replace(/\bsigning\s+bonus(?:es)?\b/g, ' ')
    .replace(/\b(?:be|is|are|was|were|looks?|feel(?:s|ing)?|doing|seem(?:s|ed)?)\s+fine\b/g, ' ')
    .replace(/\bcombine\s+(?:for|to|with)\b/g, ' ');
  if (
    /\b(latest|today|tonight|yesterday|breaking|just\s+happened|rumors?|reported|reports?|press\s+conference|presser|interview|quote|signed|signing|waived|waiver|claimed|suspension|suspended|arrest|fine|hearing|weather|forecast|referee|officiating|announcer|tv\s+broadcast|recap|box\s*score|post-?game|final\s+score|last\s+game|last\s+week|sunday(?:'s)?\s+game|monday(?:'s)?\s+game|thursday(?:'s)?\s+game|what\s+happened|who\s+won|did\s+they\s+win)\b/i.test(
      qRecencyScrubbed
    )
  ) {
    return true;
  }
  if (
    /\b(free\s+agen(?:t|cy)|trade\s+target|trade\s+candidate|mock\s+draft|prospect|combine|college|ncaa|around\s+the\s+league|other\s+teams?|historical(?:ly)?|longer[-\s]?term|sports\s+science|stud(?:y|ies)|correlat(?:e|ed|es|ion)|mvp|all-?pro|pro\s+bowl|line\s+movement)\b/i.test(
      qRecencyScrubbed
    )
  ) {
    return true;
  }

  // 1B. Pure 2026 playoff / tiebreaker / standings / schedule math questions where ALL 32 clubs'
  // completed & remaining schedules and exact Section 16 tiebreakers are already deterministically
  // verified in `appData.seasonal.playoffPicture.simulatorInputs` — skip slow web search in Fast mode!
  const qIntent = classifyAnalysisQuestionIntent(q, appData);
  if (
    qIntent.isPurePlayoffOrScheduleMath &&
    !qIntent.isHistoricalOrTrivia &&
    hasAuthoritativeLeagueScheduleData(appData, qIntent.mentionedTeams)
  ) {
    return false;
  }

  // 1B2. Uniform/jersey history, all-time franchise splits, past-season records, Super Bowl/HOF trivia
  // are outside the 2026 live snapshot and require live Google Search grounding even in Fast mode.
  if (qIntent.isHistoricalOrTrivia) {
    return true;
  }

  // 1C. Pure active-team Draft strategy covered by local 2027 pickInventory, topNeeds2027 & consensusBigBoard
  if (
    /\bnfl\s+draft\b/i.test(qLower) &&
    !(
      Array.isArray(appData?.seasonal?.draftPrep2027?.pickInventory) &&
      appData.seasonal.draftPrep2027.pickInventory.length > 0 &&
      Array.isArray(appData?.seasonal?.draftPrep2027?.consensusBigBoard) &&
      appData.seasonal.draftPrep2027.consensusBigBoard.length > 0
    )
  ) {
    return true;
  }

  // 2. Mentions an NFL club that is NEITHER the active team NOR its immediate upcoming opponent
  // (AND not already preconditioned via our 32-team live site bundles + 32-team stats table!)
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || appData?.meta?.teamSlug || getActiveTeamConfig());
  const oppAbbr = String(appData?.scheduleMatchup?.upcomingMatchup?.oppAbbr || '').toUpperCase();
  const oppNameLower = String(appData?.scheduleMatchup?.upcomingMatchup?.oppName || '').toLowerCase();
  const SHARED_CITIES_SEARCH = new Set(['new york', 'los angeles']);
  for (const extAb of qIntent.nonUpcomingExternalTeams || []) {
    if (extAb && !(preconditionedAbbrs.has(extAb) && has32TeamStats)) {
      return true;
    }
  }
  for (const t of ALL_NFL_TEAMS) {
    if (t.abbr === activeTeam.abbr || (oppAbbr && t.abbr === oppAbbr)) continue;
    if (preconditionedAbbrs.has(t.abbr) && has32TeamStats) continue;
    const nickLower = String(t.nickname || '').toLowerCase();
    const cityLower = String(t.city || '').toLowerCase();
    if (nickLower && oppNameLower.includes(nickLower)) continue;
    if (nickLower && new RegExp(`\\b${nickLower}\\b`, 'i').test(qLower)) return true;
    if (
      cityLower &&
      cityLower.length >= 5 &&
      !SHARED_CITIES_SEARCH.has(cityLower) &&
      new RegExp(`\\b${cityLower}\\b`, 'i').test(qLower)
    ) {
      return true;
    }
  }

  // 3. Capitalized "First Last" name not already present in the live snapshot (active roster, cap,
  // coaches, upcoming opponent stars, or any preconditioned external team bundles)
  const knownTextParts = [
    activeTeam.fullName,
    activeTeam.city,
    activeTeam.nickname,
    appData?.scheduleMatchup?.upcomingMatchup?.oppName || ''
  ];
  const coaches = getTeamCoaches(activeTeam, appData?.meta?.coaches);
  for (const v of Object.values(coaches || {})) {
    if (v) knownTextParts.push(String(v));
  }
  for (const p of appData?.roster?.players || []) {
    if (p?.name) knownTextParts.push(p.name);
  }
  for (const p of appData?.cap?.players || []) {
    if (p?.name) knownTextParts.push(p.name);
  }
  for (const p of appData?.roster?.departedPlayers || []) {
    knownTextParts.push(typeof p === 'string' ? p : p?.name || '');
  }
  for (const p of appData?.scheduleMatchup?.upcomingMatchup?.opponentHealth?.keyStartersHealthy || []) {
    if (p?.name) knownTextParts.push(p.name);
  }
  for (const p of appData?.scheduleMatchup?.upcomingMatchup?.opponentHealth?.injuryReport || []) {
    if (p?.name) knownTextParts.push(p.name);
  }
  for (const b of externalTeamBundles) {
    if (b?.team?.fullName) knownTextParts.push(b.team.fullName);
    if (b?.team?.city) knownTextParts.push(b.team.city);
    if (b?.team?.nickname) knownTextParts.push(b.team.nickname);
    for (const v of Object.values(b?.meta?.coaches || {})) {
      if (v) knownTextParts.push(String(v));
    }
    for (const p of b?.roster?.players || []) {
      if (p?.name) knownTextParts.push(p.name);
    }
    for (const p of b?.health?.practiceReport || []) {
      if (p?.name) knownTextParts.push(p.name);
    }
    for (const p of b?.cap?.players || []) {
      if (p?.name) knownTextParts.push(p.name);
    }
  }
  const knownHaystack = knownTextParts.join(' | ').toLowerCase();

  // Strip trailing possessives (`Nick Bosa's` -> `Nick Bosa`, `Trent Williams'` -> `Trent Williams`)
  // and support initial/internal-cap names (`AJ Brown`, `DeAndre Hopkins`, `Ja'Marr Chase`, `Amon-Ra St. Brown`)
  // while excluding sentence-starter interrogatives/modals (`Should Purdy`, `How Kyle`, `Will Trent`).
  const namePairs =
    q.match(/\b(?:[A-Z]{2}|[A-Z]\.[A-Z]\.|[A-Z][A-Za-z'’-]{2,})\s+(?:St\.\s+|Van\s+|De\s+)?[A-Z][A-Za-z'’-]{2,}\b/g) || [];
  for (const pair of namePairs) {
    const pairLower = pair
      .replace(/['’]s$/i, '')
      .replace(/['’]$/i, '')
      .trim()
      .toLowerCase();
    if (!pairLower || NON_PERSON_CAPITALIZED_PHRASES.has(pairLower)) continue;
    const firstWord = pairLower.split(/\s+/)[0] || '';
    if (SENTENCE_STARTER_NON_PERSON_FIRST_WORDS.has(firstWord)) continue;
    if (!knownHaystack.includes(pairLower)) {
      return true;
    }
  }

  return false;
}

async function readGeminiSseResponse(
  res,
  { onTextChunk, modelUsed, thinkingLevelUsed, chunkTimeoutMs = 45000 } = {}
) {
  const ct = String(res?.headers?.get?.('content-type') || '').toLowerCase();
  // Graceful fallback if endpoint returned standard JSON instead of text/event-stream
  if (!ct.includes('text/event-stream') || !res.body || typeof res.body.getReader !== 'function') {
    const json = await parseJsonResponseOrThrow(res);
    const text = extractGeminiResponseText(json);
    const groundingChips = extractGroundingSourceChips(json);
    const webQueries = Array.isArray(json?.candidates?.[0]?.groundingMetadata?.webSearchQueries)
      ? json.candidates[0].groundingMetadata.webSearchQueries.filter(Boolean)
      : [];
    if (text) onTextChunk?.(text, { modelUsed, thinkingLevelUsed });
    return {
      text,
      groundingChips,
      webSearchQueries: webQueries,
      didInvokeGoogleSearch: groundingChips.length > 0 || webQueries.length > 0
    };
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulatedText = '';
  let fallbackThoughtText = '';
  const groundingMap = new Map();
  const searchQuerySet = new Set();

  const readChunkWithTimeout = () => {
    if (!Number.isFinite(chunkTimeoutMs) || chunkTimeoutMs <= 0) {
      return reader.read();
    }
    let timer = null;
    return Promise.race([
      reader.read().finally(() => {
        if (timer) clearTimeout(timer);
      }),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          try {
            reader.cancel('SSE chunk timeout').catch(() => {});
          } catch {}
          reject(new Error('Stream stalled before completion'));
        }, chunkTimeoutMs);
      })
    ]);
  };

  const processEventData = rawData => {
    const trimmed = String(rawData || '').trim();
    if (!trimmed || trimmed === '[DONE]') return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return;
    }
    const parts = parsed?.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
      let appended = false;
      for (const p of parts) {
        if (!p || typeof p.text !== 'string' || !p.text) continue;
        if (p.thought) {
          fallbackThoughtText += p.text;
        } else {
          accumulatedText += p.text;
          appended = true;
        }
      }
      if (appended && accumulatedText.trim()) {
        onTextChunk?.(accumulatedText, { modelUsed, thinkingLevelUsed });
      }
    }
    for (const chip of extractGroundingSourceChips(parsed)) {
      const k = chip.url || chip.label;
      if (k && !groundingMap.has(k) && groundingMap.size < 6) {
        groundingMap.set(k, chip);
      }
    }
    const rawWebQueries = parsed?.candidates?.[0]?.groundingMetadata?.webSearchQueries;
    if (Array.isArray(rawWebQueries)) {
      for (const q of rawWebQueries) {
        const cleanQ = String(q || '').trim();
        if (cleanQ) searchQuerySet.add(cleanQ);
      }
    }
  };

  while (true) {
    const { done, value } = await readChunkWithTimeout();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newlineIdx;
    while ((newlineIdx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newlineIdx).replace(/\r$/, '');
      buffer = buffer.slice(newlineIdx + 1);
      if (line.startsWith('data:')) {
        processEventData(line.slice(5));
      }
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    for (const line of buffer.split(/\r?\n/)) {
      if (line.startsWith('data:')) {
        processEventData(line.slice(5));
      }
    }
  }

  // Never leak raw internal thinking tokens when Gemini returns an empty final answer;
  // returning '' lets the cascade cleanly failover to the next healthy model.
  const finalText = accumulatedText.trim();
  const chips = Array.from(groundingMap.values());
  const webSearchQueries = Array.from(searchQuerySet);
  return {
    text: finalText,
    groundingChips: chips,
    webSearchQueries,
    didInvokeGoogleSearch: chips.length > 0 || webSearchQueries.length > 0
  };
}

/**
 * Streaming variant of `callGeminiDirectWithCascade` using `:streamGenerateContent?alt=sse`
 * for snappy time-to-first-token interactive AI Analysis, with automatic fallback to
 * `:generateContent` on the same model if a proxy/mock does not expose `:streamGenerateContent`,
 * plus a strict end-to-end pre-stream budget & adaptive timeout downgrade so interactive analysis
 * can NEVER cascade blindly for minutes.
 */
async function callGeminiDirectStreamWithCascade({
  apiBase,
  key,
  cascade,
  systemInstructionText,
  userText,
  useGoogleSearch = false,
  requireWebSearch = false,
  temperature = 0.2,
  perAttemptTimeoutMs = 28000,
  totalPreStreamBudgetMs = 48000,
  chunkTimeoutMs = 35000,
  maxAttempts = 5,
  preservePrimaryCascade = false,
  adaptiveTimeoutDowngrade = true,
  preferredThinkingLevel = FAST_ANALYSIS_GEMINI_THINKING_LEVEL,
  onTextChunk = null
}) {
  let lastErrorText = '';
  let lastStatus = 500;
  let hasPrimaryModelError = false;
  let hadPriorTimeout = false;
  let timeoutCount = 0;
  let firstTimedOutModel = null;
  let didZeroSearchRetry = false;
  let ungroundedFallback = null;
  const cascadeStartedMs = Date.now();

  const cacheKey = `${apiBase}:${key}`;
  const deadSet = getDailyDeadModelSet(unavailableModelsByKey, cacheKey);
  const searchBlockedSet = getDailySearchBlockedSet(cacheKey);

  const sanitizedCascade = [];
  for (const rawModel of cascade || []) {
    const cleanModel = sanitizeRetiredModelId(rawModel);
    if (cleanModel && !deadSet.has(cleanModel) && !sanitizedCascade.includes(cleanModel)) {
      sanitizedCascade.push(cleanModel);
    }
  }
  const fallbackPool = preservePrimaryCascade
    ? [...DEFAULT_FAST_ANALYSIS_CASCADE, ...LIVE_PRODUCTION_FALLBACK_CASCADE]
    : LIVE_PRODUCTION_FALLBACK_CASCADE;
  for (const fb of fallbackPool) {
    if (!deadSet.has(fb) && !sanitizedCascade.includes(fb)) {
      sanitizedCascade.push(fb);
    }
  }
  if (sanitizedCascade.length === 0) {
    throw new Error(
      'Gemini request failed (HTTP 429): You exceeded your current quota, please check your plan and billing details.'
    );
  }

  let attemptsRun = 0;
  for (let i = 0; i < sanitizedCascade.length; i++) {
    const elapsedBeforeMs = Date.now() - cascadeStartedMs;
    const remainingBudgetMs = Math.max(0, Number(totalPreStreamBudgetMs || 48000) - elapsedBeforeMs);
    if (attemptsRun >= maxAttempts || (attemptsRun > 0 && remainingBudgetMs < 4500)) {
      break;
    }

    const model = sanitizedCascade[i];
    attemptsRun++;

    // Adaptive downgrade after a timeout so fallback completes fast instead of stacking long timeouts
    const attemptPreferredLevel =
      adaptiveTimeoutDowngrade && hadPriorTimeout ? 'LOW' : preferredThinkingLevel;
    const thinkingConfig = buildGeminiThinkingConfig(model, null, {
      preferredThinkingLevel: attemptPreferredLevel
    });
    let thinkingLevelUsed =
      thinkingConfig?.thinkingLevel || resolveGeminiThinkingLevelLabel(model, attemptPreferredLevel);
    const dropSearchForBudget =
      adaptiveTimeoutDowngrade &&
      hadPriorTimeout &&
      (timeoutCount >= 2 || (!requireWebSearch && preservePrimaryCascade && remainingBudgetMs < 18000));
    const effectiveUseSearch = Boolean(
      useGoogleSearch && !searchBlockedSet.has(model) && !dropSearchForBudget
    );
    const attemptTimeoutMs =
      attemptsRun === 1
        ? perAttemptTimeoutMs
        : Math.min(perAttemptTimeoutMs, Math.max(10000, remainingBudgetMs));

    const payload = {
      systemInstruction: { parts: [{ text: systemInstructionText }] },
      ...(effectiveUseSearch ? { tools: [{ google_search: {} }] } : {}),
      generationConfig: {
        temperature,
        thinkingConfig
      },
      contents: [{ role: 'user', parts: [{ text: userText }] }]
    };

    const streamUrl = `${apiBase}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;
    const nonStreamUrl = `${apiBase}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    let activeUrl = streamUrl;
    let res;
    try {
      res = await fetchPostJsonWithTimeout(activeUrl, payload, attemptTimeoutMs);
    } catch (netErr) {
      lastStatus = 504;
      lastErrorText = formatGeminiTransportError(netErr, 'Request timed out');
      hadPriorTimeout = true;
      timeoutCount++;
      if (!firstTimedOutModel) firstTimedOutModel = model;
      continue;
    }

    // If an endpoint/proxy does not expose `:streamGenerateContent` (404/405), fall back cleanly to `:generateContent` on the same model —
    // EXCEPT when 404 explicitly indicates the model ID itself does not exist on this API key (avoid wasting a second round-trip!).
    if (res.status === 404 || res.status === 405) {
      let streamMissText = '';
      if (res.status === 404) {
        try {
          streamMissText = await res.clone().text();
        } catch {}
      }
      const isMissingModel404 =
        res.status === 404 &&
        /models\/[^\s"']+.*not found|not found for api version|not supported for generateContent/i.test(
          streamMissText
        );
      if (!isMissingModel404) {
        activeUrl = nonStreamUrl;
        try {
          res = await fetchPostJsonWithTimeout(activeUrl, payload, attemptTimeoutMs);
        } catch (netErr) {
          lastStatus = 504;
          lastErrorText = formatGeminiTransportError(netErr, 'Request timed out');
          hadPriorTimeout = true;
          timeoutCount++;
          if (!firstTimedOutModel) firstTimedOutModel = model;
          continue;
        }
      }
    }

    let initialErrPreview = '';
    if (res.status === 400 || res.status === 429) {
      try {
        initialErrPreview = await res.clone().text();
      } catch {}
    }

    // CRITICAL: Always preserve `thinkingConfig` on 429 search-fallback retries so Fast mode never
    // silently reverts to unbounded default thinking, and cache daily search-grounding 429 exhaustion!
    // When a model rejects `google_search` with HTTP 400 (model-specific unsupported tool) on a
    // `requireWebSearch` query, fail over to the next search-capable model instead of stripping search.
    // (Note: HTTP 429 search quota is typically key-wide, so preserve fast direct fallback on 429.)
    const wasSearch429 = effectiveUseSearch && res.status === 429 && !/limit:\s*0\b/i.test(initialErrPreview);
    const wasSearch400 = effectiveUseSearch && res.status === 400 && !/thinking|xhigh|medium|low/i.test(initialErrPreview);
    if (wasSearch400 || wasSearch429) {
      const hasOtherSearchModel =
        requireWebSearch &&
        wasSearch400 &&
        sanitizedCascade.slice(i + 1).some(m => !deadSet.has(m) && !searchBlockedSet.has(m));
      if (hasOtherSearchModel) {
        searchBlockedSet.add(model);
        lastStatus = res.status;
        lastErrorText = initialErrPreview || 'Google Search grounding unsupported on primary model';
        continue;
      }
      const retryPayload = {
        systemInstruction: { parts: [{ text: systemInstructionText }] },
        generationConfig: {
          temperature,
          ...(thinkingConfig ? { thinkingConfig } : {})
        },
        contents: [{ role: 'user', parts: [{ text: userText }] }]
      };
      try {
        res = await fetchPostJsonWithTimeout(activeUrl, retryPayload, attemptTimeoutMs);
        if (wasSearch429 && res.ok) {
          searchBlockedSet.add(model);
        }
      } catch (retryErr) {
        lastStatus = 504;
        lastErrorText = formatGeminiTransportError(retryErr, 'Retry timed out');
        hadPriorTimeout = true;
        timeoutCount++;
        if (!firstTimedOutModel) firstTimedOutModel = model;
        continue;
      }
    }

    if (res.status === 400) {
      let errPreview = initialErrPreview;
      if (!errPreview) {
        try {
          errPreview = await res.clone().text();
        } catch {}
      }
      if (/thinking|xhigh|medium|low|invalid_argument/i.test(errPreview)) {
        if (thinkingConfig?.thinkingLevel === 'XHIGH' || thinkingConfig?.thinkingLevel === 'MEDIUM') {
          // Never upgrade MEDIUM -> HIGH on 400 (which explodes latency); downgrade MEDIUM -> LOW, XHIGH -> HIGH!
          const nextLevel = thinkingConfig?.thinkingLevel === 'MEDIUM' ? 'LOW' : 'HIGH';
          const fallbackThinkingPayload = {
            systemInstruction: { parts: [{ text: systemInstructionText }] },
            ...(effectiveUseSearch ? { tools: [{ google_search: {} }] } : {}),
            generationConfig: {
              temperature,
              thinkingConfig: { thinkingLevel: nextLevel }
            },
            contents: [{ role: 'user', parts: [{ text: userText }] }]
          };
          try {
            res = await fetchPostJsonWithTimeout(activeUrl, fallbackThinkingPayload, attemptTimeoutMs);
            if (res.ok) thinkingLevelUsed = nextLevel;
          } catch {}
        }
        if (res.status === 400) {
          const dynamicPayload = {
            systemInstruction: { parts: [{ text: systemInstructionText }] },
            generationConfig: { temperature },
            contents: [{ role: 'user', parts: [{ text: userText }] }]
          };
          try {
            res = await fetchPostJsonWithTimeout(activeUrl, dynamicPayload, attemptTimeoutMs);
          } catch {
            hadPriorTimeout = true;
            continue;
          }
        }
      }
    }

    if (res.ok) {
      let streamed;
      try {
        streamed = await readGeminiSseResponse(res, {
          onTextChunk,
          modelUsed: model,
          thinkingLevelUsed,
          chunkTimeoutMs
        });
      } catch (streamErr) {
        lastStatus = 504;
        lastErrorText = formatGeminiTransportError(streamErr, 'Stream stalled');
        hadPriorTimeout = true;
        timeoutCount++;
        if (!firstTimedOutModel) firstTimedOutModel = model;
        continue;
      }
      if (streamed.text) {
        // Zero-search hallucination guard: on historical/uniform/recency queries where live web
        // verification is required, if the model ignored `tools: [{ google_search: {} }]` and answered
        // purely from pre-training memory (0 search queries & 0 grounding chunks), run ONE targeted
        // search-enforcement retry on the same model before accepting an unverified draft!
        const postStreamRemainingMs = Math.max(
          0,
          Number(totalPreStreamBudgetMs || 50000) - (Date.now() - cascadeStartedMs)
        );
        if (
          requireWebSearch &&
          effectiveUseSearch &&
          !streamed.didInvokeGoogleSearch &&
          !didZeroSearchRetry &&
          postStreamRemainingMs >= 10000
        ) {
          didZeroSearchRetry = true;
          ungroundedFallback = {
            text: streamed.text,
            modelUsed: model,
            thinkingLevelUsed,
            groundingChips: streamed.groundingChips || []
          };
          const enforcedPayload = {
            systemInstruction: { parts: [{ text: systemInstructionText }] },
            tools: [{ google_search: {} }],
            generationConfig: {
              temperature: Math.min(temperature, 0.15),
              thinkingConfig
            },
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `${userText}\n\nCRITICAL VERIFICATION MANDATE: You did NOT call google_search on your first pass. You MUST invoke google_search right now to verify every historical game, uniform/jersey era (including 2025–2026 Nike Rivalries / alternate uniforms and games played today), and exact win-loss record before answering. Never rely on pre-training memory.`
                  }
                ]
              }
            ]
          };
          try {
            const enforcedRes = await fetchPostJsonWithTimeout(
              activeUrl,
              enforcedPayload,
              Math.min(perAttemptTimeoutMs, Math.max(10000, postStreamRemainingMs))
            );
            if (enforcedRes.ok) {
              const enforcedStreamed = await readGeminiSseResponse(enforcedRes, {
                onTextChunk,
                modelUsed: model,
                thinkingLevelUsed,
                chunkTimeoutMs
              });
              if (enforcedStreamed.text) {
                streamed = enforcedStreamed;
              }
            }
          } catch {}
        }

        const preservedOrder = sanitizedCascade.filter(m => !deadSet.has(m));
        const finalCascade = preservedOrder.length > 0 ? preservedOrder : [model];
        const existingState = discoveredCascadeByKey.get(cacheKey);
        if (preservePrimaryCascade) {
          // Fast mode must NOT clobber the flagship `cascade` / `bestModel` used by Deep mode & Podcasts!
          discoveredCascadeByKey.set(cacheKey, {
            ok: true,
            bestModel: existingState?.bestModel || DEFAULT_BEST_REASONING_CASCADE[0],
            cascade: existingState?.cascade || [...DEFAULT_BEST_REASONING_CASCADE],
            fastCascade: finalCascade,
            ttsCascade: existingState?.ttsCascade || [...FAST_FALLBACK_TTS_CASCADE],
            checkedAtMs: existingState?.checkedAtMs || Date.now()
          });
        } else {
          discoveredCascadeByKey.set(cacheKey, {
            ok: true,
            bestModel: finalCascade[0],
            cascade: finalCascade,
            fastCascade: existingState?.fastCascade || rankFastAnalysisGeminiModels(finalCascade),
            ttsCascade: existingState?.ttsCascade || [...FAST_FALLBACK_TTS_CASCADE],
            checkedAtMs: Date.now()
          });
        }
        return {
          text: streamed.text,
          modelUsed: model,
          thinkingLevelUsed,
          groundingChips: streamed.groundingChips || []
        };
      }
      // Empty candidate text (e.g. model returned thought tokens only) -> failover cleanly to next model
      lastStatus = 502;
      lastErrorText = `Model ${model} returned an empty response`;
      continue;
    } else {
      let errText = '';
      try {
        errText = await res.text();
      } catch {}

      if (res.status === 401) {
        throw new Error('Invalid Gemini API Key. Update your key in Audio & AI or Settings.');
      }

      if (isDailyOrHardModelExhaustion(res.status, errText)) {
        deadSet.add(model);
      }
      // Fast 404 model-not-found misses on speculative newer model aliases must NOT burn `maxAttempts`
      // and starve real available models further down the cascade!
      if (res.status === 404) {
        attemptsRun = Math.max(0, attemptsRun - 1);
      }

      if (!hasPrimaryModelError || res.status !== 404) {
        lastStatus = res.status;
        lastErrorText = errText;
        if (res.status !== 404) {
          hasPrimaryModelError = true;
        }
      }

      if (![400, 403, 404, 429, 503].includes(res.status)) {
        break;
      }
    }
  }

  // Single-model / slow-search rescue: if every live attempt timed out and we still have >= 10s of
  // budget, run one lean non-streaming LOW-thinking rescue without search on the first timed-out model.
  const rescueRemainingMs = Math.max(0, Number(totalPreStreamBudgetMs || 50000) - (Date.now() - cascadeStartedMs));
  if (
    lastStatus === 504 &&
    firstTimedOutModel &&
    !deadSet.has(firstTimedOutModel) &&
    rescueRemainingMs >= 10000 &&
    (useGoogleSearch || preferredThinkingLevel !== 'LOW')
  ) {
    const rescueThinkingConfig = buildGeminiThinkingConfig(firstTimedOutModel, null, {
      preferredThinkingLevel: 'LOW'
    });
    const rescueThinkingLabel =
      rescueThinkingConfig?.thinkingLevel || resolveGeminiThinkingLevelLabel(firstTimedOutModel, 'LOW');
    const rescuePayload = {
      systemInstruction: { parts: [{ text: systemInstructionText }] },
      generationConfig: {
        temperature,
        thinkingConfig: rescueThinkingConfig
      },
      contents: [{ role: 'user', parts: [{ text: userText }] }]
    };
    const rescueUrl = `${apiBase}/models/${encodeURIComponent(firstTimedOutModel)}:generateContent?key=${encodeURIComponent(key)}`;
    try {
      const rescueRes = await fetchPostJsonWithTimeout(
        rescueUrl,
        rescuePayload,
        Math.min(20000, rescueRemainingMs)
      );
      if (rescueRes.ok) {
        const rescueJson = await parseJsonResponseOrThrow(rescueRes);
        const rescueText = extractGeminiResponseText(rescueJson);
        if (rescueText) {
          onTextChunk?.(rescueText, {
            modelUsed: firstTimedOutModel,
            thinkingLevelUsed: rescueThinkingLabel
          });
          return {
            text: rescueText,
            modelUsed: firstTimedOutModel,
            thinkingLevelUsed: rescueThinkingLabel,
            groundingChips: extractGroundingSourceChips(rescueJson)
          };
        }
      }
    } catch {}
  }

  if (ungroundedFallback?.text) {
    return ungroundedFallback;
  }

  let parsedMsg = lastErrorText;
  try {
    parsedMsg = JSON.parse(lastErrorText)?.error?.message || lastErrorText;
  } catch {}
  const cleanErrMsg = formatGeminiTransportError(parsedMsg, 'Service unavailable').slice(0, 220);
  if (lastStatus === 504) {
    throw new Error(
      `Gemini timed out waiting for a response (HTTP 504): ${cleanErrMsg}. Please try again or switch between Fast and Deep mode.`
    );
  }
  throw new Error(`Gemini request failed (HTTP ${lastStatus}): ${cleanErrMsg}`);
}

function resampleFloatMono(samples, fromRate, toRate = 24000) {
  if (!samples || samples.length === 0) return new Int16Array(0);
  if (!fromRate || fromRate === toRate) {
    const out = new Int16Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      const clamped = Math.max(-1, Math.min(1, samples[i]));
      out[i] = Math.round(clamped * 32767);
    }
    return out;
  }
  const ratio = fromRate / toRate;
  const outLen = Math.max(1, Math.round(samples.length / ratio));
  const out = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const srcPos = i * ratio;
    const idx0 = Math.min(samples.length - 1, Math.floor(srcPos));
    const idx1 = Math.min(samples.length - 1, idx0 + 1);
    const frac = srcPos - idx0;
    const interp = samples[idx0] * (1 - frac) + samples[idx1] * frac;
    const clamped = Math.max(-1, Math.min(1, interp));
    out[i] = Math.round(clamped * 32767);
  }
  return out;
}

/**
 * Decodes Gemini TTS `inlineData` (`audio/L16;rate=24000` raw PCM on Gemini 2.5 TTS OR
 * containerized RIFF `audio/wav` on `gemini-3.8-flash-tts` / `gemini-3.8-flash-lite-tts`)
 * into clean, header-free 24 kHz mono `Int16Array` PCM samples.
 */
export function decodeGeminiAudioInlineDataToPcm24k(b64String, mimeType = '') {
  const bin = atob(b64String);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }

  const isRiffWav =
    bytes.byteLength >= 44 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45;

  if (isRiffWav) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let audioFormat = 1;
    let numChannels = 1;
    let wavSampleRate = 24000;
    let bitsPerSample = 16;
    let dataOffset = 44;
    let dataBytes = Math.max(0, bytes.byteLength - 44);

    let cursor = 12;
    while (cursor + 8 <= bytes.byteLength) {
      const id = String.fromCharCode(
        bytes[cursor],
        bytes[cursor + 1],
        bytes[cursor + 2],
        bytes[cursor + 3]
      );
      const size = view.getUint32(cursor + 4, true);
      if (id === 'fmt ' && cursor + 24 <= bytes.byteLength) {
        audioFormat = view.getUint16(cursor + 8, true);
        numChannels = Math.max(1, view.getUint16(cursor + 10, true));
        wavSampleRate = view.getUint32(cursor + 12, true) || 24000;
        bitsPerSample = view.getUint16(cursor + 22, true) || 16;
      } else if (id === 'data') {
        dataOffset = cursor + 8;
        dataBytes = Math.min(size, bytes.byteLength - dataOffset);
        break;
      }
      cursor += 8 + size + (size % 2);
    }

    const bytesPerSample = Math.max(2, Math.floor(bitsPerSample / 8));
    const blockAlign = numChannels * bytesPerSample;
    const frameCount = Math.floor(dataBytes / blockAlign);
    const monoFloat = new Float32Array(frameCount);

    for (let f = 0; f < frameCount; f++) {
      let sum = 0;
      const frameBase = dataOffset + f * blockAlign;
      for (let ch = 0; ch < numChannels; ch++) {
        const sampleOff = frameBase + ch * bytesPerSample;
        if (audioFormat === 3 && bitsPerSample === 32) {
          sum += view.getFloat32(sampleOff, true);
        } else if (bitsPerSample === 24) {
          const b0 = bytes[sampleOff];
          const b1 = bytes[sampleOff + 1];
          const b2 = bytes[sampleOff + 2];
          let int24 = b0 | (b1 << 8) | (b2 << 16);
          if (int24 & 0x800000) int24 |= ~0xffffff;
          sum += int24 / 8388608;
        } else if (bitsPerSample === 32) {
          sum += view.getInt32(sampleOff, true) / 2147483648;
        } else {
          sum += view.getInt16(sampleOff, true) / 32768;
        }
      }
      monoFloat[f] = sum / numChannels;
    }

    return resampleFloatMono(monoFloat, wavSampleRate, 24000);
  }

  // Raw headerless signed 16-bit little-endian PCM (`audio/L16;codec=pcm;rate=24000`)
  const rateMatch = String(mimeType || '').match(/rate=(\d+)/i);
  const rawRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
  const evenByteLen = bytes.byteLength - (bytes.byteLength % 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, evenByteLen);
  const sampleCount = evenByteLen / 2;

  if (rawRate === 24000) {
    const samples = new Int16Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      samples[i] = view.getInt16(i * 2, true);
    }
    return samples;
  }

  const monoFloat = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    monoFloat[i] = view.getInt16(i * 2, true) / 32768;
  }
  return resampleFloatMono(monoFloat, rawRate, 24000);
}

/**
 * Stitches one or more 24 kHz mono PCM studio chunks from Gemini Native Multi-Speaker TTS
 * with smooth 18ms cosine edge fades and 140ms inter-block studio breath pauses into a
 * true 2-channel Stereo 16-bit WAV `ArrayBuffer`.
 */
function stitchGeminiPcmChunksToStereoWav(pcmChunks = [], sampleRate = 24000) {
  const fadeSamples = Math.round(sampleRate * 0.018);
  const interChunkPauseSamples = Math.round(sampleRate * 0.14);
  const leadPadSamples = Math.round(sampleRate * 0.12);
  const trailPadSamples = Math.round(sampleRate * 0.25);

  let totalFrames = leadPadSamples + trailPadSamples;
  for (let c = 0; c < pcmChunks.length; c++) {
    totalFrames += pcmChunks[c].length;
    if (c < pcmChunks.length - 1) totalFrames += interChunkPauseSamples;
  }

  const monoTimeline = new Int16Array(Math.max(1, totalFrames));
  let writeCursor = leadPadSamples;

  for (let c = 0; c < pcmChunks.length; c++) {
    const src = pcmChunks[c];
    const len = src.length;
    const fLen = Math.min(fadeSamples, Math.floor(len / 4));
    for (let i = 0; i < len; i++) {
      let gain = 1.0;
      if (fLen > 0 && i < fLen) {
        gain = 0.5 * (1 - Math.cos((Math.PI * i) / fLen));
      } else if (fLen > 0 && i >= len - fLen) {
        const rem = len - 1 - i;
        gain = 0.5 * (1 - Math.cos((Math.PI * rem) / fLen));
      }
      monoTimeline[writeCursor + i] = Math.round(src[i] * gain);
    }
    writeCursor += len;
    if (c < pcmChunks.length - 1) {
      writeCursor += interChunkPauseSamples;
    }
  }

  const numChannels = 2;
  const stereoDataBytes = monoTimeline.length * numChannels * 2;
  const wavBuf = new ArrayBuffer(44 + stereoDataBytes);
  const view = new DataView(wavBuf);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + stereoDataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, stereoDataBytes, true);

  let outByte = 44;
  for (let i = 0; i < monoTimeline.length; i++) {
    const s = monoTimeline[i];
    view.setInt16(outByte, s, true);
    view.setInt16(outByte + 2, s, true);
    outByte += 4;
  }

  return {
    wavBuffer: wavBuf,
    durationSec: Math.max(1, Math.round(monoTimeline.length / sampleRate))
  };
}

function isStructuredSpeechMetadataTtsModel(modelId = '') {
  const clean = String(modelId || '').toLowerCase();
  if (/^gemini-2\.5-/i.test(clean)) return false;
  // Preview checkpoints (`*-preview-tts`) use the 2.5 Transcript prompt format; GA `gemini-3.x-*-tts` / `gemini-4*-tts` / element TTS use `speechMetadata`
  if (clean.includes('-preview-tts')) return false;
  return /^gemini-(?:[3-9]|\d{2})/i.test(clean) || isModernFrontierElementModel(clean);
}

function buildGeminiTtsRequestPayload(block, { solo = false, directorHeader = '', useSpeechMetadata = false } = {}) {
  const uniqueSpeakers = [...new Set(block.map(t => (t.speaker === 'Elena' ? 'Elena' : 'Marcus')))];

  if (solo) {
    const singleVoiceConfig = {
      voiceConfig: {
        prebuiltVoiceConfig: {
          voiceName: NOTEBOOKLM_VOICE_PROFILES.solo.Marcus
        }
      }
    };
    if (useSpeechMetadata) {
      return {
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: block.map(t => t.cleanSpokenText || t.text || '').join(' '),
                speechMetadata: {
                  style: 'warm, relaxed, smooth, natural conversational podcast host'
                }
              }
            ]
          }
        ],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: singleVoiceConfig
        }
      };
    }
    return {
      contents: [{ parts: [{ text: directorHeader + block.map(t => t.spokenLine).join('\n') }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: singleVoiceConfig
      }
    };
  }

  // Handle single-speaker tail blocks cleanly so multi-speaker validation never rejects a 1-turn closing remark
  if (uniqueSpeakers.length === 1) {
    const onlySpeaker = uniqueSpeakers[0];
    const matchingVoiceName =
      onlySpeaker === 'Elena'
        ? NOTEBOOKLM_VOICE_PROFILES.twoHost.Elena
        : NOTEBOOKLM_VOICE_PROFILES.twoHost.Marcus;
    const singleSpeakerCfg = {
      voiceConfig: {
        prebuiltVoiceConfig: { voiceName: matchingVoiceName }
      }
    };
    if (useSpeechMetadata) {
      return {
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: block.map(t => t.cleanSpokenText || t.text || '').join(' '),
                speechMetadata: {
                  style:
                    onlySpeaker === 'Elena'
                      ? 'warm, breezy, articulate, natural conversational podcast co-host'
                      : 'lively, curious, smooth, natural conversational podcast host'
                }
              }
            ]
          }
        ],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: singleSpeakerCfg
        }
      };
    }
    return {
      contents: [
        {
          parts: [{ text: block.map(t => t.cleanSpokenText || t.text || '').join(' ') }]
        }
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: singleSpeakerCfg
      }
    };
  }

  const multiVoiceConfig = {
    multiSpeakerVoiceConfig: {
      speakerVoiceConfigs: [
        {
          speaker: 'Marcus',
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: NOTEBOOKLM_VOICE_PROFILES.twoHost.Marcus }
          }
        },
        {
          speaker: 'Elena',
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: NOTEBOOKLM_VOICE_PROFILES.twoHost.Elena }
          }
        }
      ]
    }
  };

  if (useSpeechMetadata) {
    return {
      contents: [
        {
          role: 'user',
          parts: block.map(t => ({
            text: t.cleanSpokenText || t.text || '',
            speechMetadata: {
              speaker: t.speaker === 'Elena' ? 'Elena' : 'Marcus',
              style:
                t.speaker === 'Elena'
                  ? 'warm, breezy, articulate, natural conversational podcast co-host'
                  : 'lively, curious, smooth, natural conversational podcast host'
            }
          }))
        }
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: multiVoiceConfig
      }
    };
  }

  return {
    contents: [{ parts: [{ text: directorHeader + block.map(t => t.spokenLine).join('\n') }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: multiVoiceConfig
    }
  };
}

function parseRetryDelayMs(errText = '') {
  const m = String(errText || '').match(/retry(?:\s+in|Delay["']?\s*:\s*["']?)\s*(\d+(?:\.\d+)?)\s*s/i);
  if (!m) return 5500;
  const sec = Number(m[1]);
  if (!Number.isFinite(sec) || sec <= 0) return 5500;
  return Math.min(16000, Math.max(2000, Math.ceil(sec * 1000) + 400));
}

/**
 * Renders smooth, ultra-natural multi-speaker podcast audio using Google's native
 * Gemini NotebookLM TTS cascade (`gemini-2.5-flash-preview-tts` -> `gemini-3.8-flash-tts` ->
 * `gemini-3.8-flash-lite-tts` -> `gemini-2.5-pro-preview-tts`) with `Puck` (Marcus) + `Aoede` (Elena)
 * or `Charon` (Solo), splitting 3-min episodes into 2 parallel ~90s studio blocks (~18-26s total).
 */
async function synthesizeWithGeminiNotebookLmTts({
  apiBase,
  key,
  ttsCascade,
  episodeId,
  turns,
  solo = false,
  skipBlobSave = false,
  onProgress
}) {
  // ~1,850-char studio blocks split a 3-min podcast (~3,000 chars) into 2 parallel ~90s studio halves
  // that synthesize simultaneously in ~18–26s instead of hitting 65s+ single-call latency ceilings.
  const chunks = chunkTurnsForGeminiTts(turns, 1850);
  if (chunks.length === 0) {
    throw new Error('No spoken podcast dialogue generated.');
  }

  const directorHeader = buildNotebookLmTtsDirectorHeader({
    format: solo ? 'solo' : 'two_host'
  });

  const cacheKey = `${apiBase}:${key}`;
  const deadTtsSet = getDailyDeadModelSet(unavailableTtsModelsByKey, cacheKey);
  const rawTtsCascade =
    Array.isArray(ttsCascade) && ttsCascade.length > 0
      ? ttsCascade
      : [...DEFAULT_NOTEBOOKLM_TTS_CASCADE];
  const filteredTtsCascade = rawTtsCascade.filter(m => !deadTtsSet.has(m));
  const activeTtsCascade =
    filteredTtsCascade.length > 0 ? filteredTtsCascade : [...rawTtsCascade];

  const pcmChunks = new Array(chunks.length).fill(null);
  const chunkDurationsSec = new Array(chunks.length).fill(0);
  let resolvedAudioModel = activeTtsCascade[0] || DEFAULT_NOTEBOOKLM_TTS_CASCADE[0];
  const sampleRate = 24000;
  let completedBlocks = 0;

  const attemptModelOnBlock = async (ttsModel, block) => {
    const ttsUrl = `${apiBase}/models/${encodeURIComponent(ttsModel)}:generateContent?key=${encodeURIComponent(key)}`;
    const primarySchema = isStructuredSpeechMetadataTtsModel(ttsModel);
    const schemasToTry = [primarySchema, !primarySchema];
    let lastStatus = 0;
    let lastErr = '';

    for (let sIdx = 0; sIdx < schemasToTry.length; sIdx++) {
      const useSpeechMetadata = schemasToTry[sIdx];
      const payload = buildGeminiTtsRequestPayload(block, {
        solo,
        directorHeader,
        useSpeechMetadata
      });

      let res;
      try {
        res = await fetchPostJsonWithTimeout(ttsUrl, payload, 105000);
      } catch (timeoutErr) {
        return {
          ok: false,
          status: 408,
          errText: timeoutErr?.message || 'TTS request timed out'
        };
      }

      if (res.ok) {
        const json = await parseJsonResponseOrThrow(res);
        const audioPart = json?.candidates?.[0]?.content?.parts?.find(p => p?.inlineData?.data);
        if (audioPart?.inlineData?.data) {
          const samples = decodeGeminiAudioInlineDataToPcm24k(
            audioPart.inlineData.data,
            audioPart.inlineData.mimeType || ''
          );
          if (samples && samples.length > 0) {
            return { ok: true, samples, model: ttsModel };
          }
        }
        return { ok: false, status: 502, errText: 'Empty audio payload from Gemini TTS' };
      }

      lastStatus = res.status;
      try {
        lastErr = await res.text();
      } catch {}

      // If endpoint returned HTTP 400 on schema mismatch, immediately try the alternate TTS payload schema
      if (res.status === 400 && sIdx === 0) {
        continue;
      }
      break;
    }

    return { ok: false, status: lastStatus, errText: lastErr };
  };

  let abortedBatch = false;

  const synthesizeSingleBlock = async cIdx => {
    const block = chunks[cIdx];
    let chunkSamples = null;
    let lastTtsErr = '';
    let transientRpmCandidate = null;

    for (const ttsModel of activeTtsCascade) {
      if (abortedBatch) return;
      if (deadTtsSet.has(ttsModel) && activeTtsCascade.some(m => !deadTtsSet.has(m))) {
        continue;
      }
      const outcome = await attemptModelOnBlock(ttsModel, block);
      if (abortedBatch) return;
      if (outcome.ok) {
        chunkSamples = outcome.samples;
        resolvedAudioModel = outcome.model;
        break;
      }
      lastTtsErr = outcome.errText || `HTTP ${outcome.status}`;
      if (isDailyOrHardModelExhaustion(outcome.status, lastTtsErr)) {
        deadTtsSet.add(ttsModel);
      }
      const isTransientMinuteThrottle =
        outcome.status === 503 ||
        (outcome.status === 429 &&
          /retry(?:\s+in|Delay)|requests_per_minute|per_minute/i.test(lastTtsErr) &&
          !/limit:\s*0\b|per_day|PerDay/i.test(lastTtsErr));
      if (isTransientMinuteThrottle && !transientRpmCandidate) {
        transientRpmCandidate = { model: ttsModel, delayMs: parseRetryDelayMs(lastTtsErr) };
      }
    }

    // If every model in the cascade missed due to a rolling 60s RPM window, honor retryDelay once
    if ((!chunkSamples || chunkSamples.length === 0) && transientRpmCandidate && !abortedBatch) {
      await new Promise(r => setTimeout(r, transientRpmCandidate.delayMs));
      if (abortedBatch) return;
      const retryOutcome = await attemptModelOnBlock(transientRpmCandidate.model, block);
      if (abortedBatch) return;
      if (retryOutcome.ok) {
        chunkSamples = retryOutcome.samples;
        resolvedAudioModel = retryOutcome.model;
      } else {
        lastTtsErr = retryOutcome.errText || lastTtsErr;
      }
    }

    if (!chunkSamples || chunkSamples.length === 0) {
      abortedBatch = true;
      throw new Error(`Gemini NotebookLM TTS unavailable (${String(lastTtsErr).slice(0, 140)})`);
    }

    pcmChunks[cIdx] = chunkSamples;
    chunkDurationsSec[cIdx] = chunkSamples.length / sampleRate;
    completedBlocks += 1;
    onProgress?.({
      subPercent: Math.round(14 + (completedBlocks / chunks.length) * 78),
      detail:
        chunks.length === 1
          ? `Recorded studio conversation with Gemini NotebookLM voices (${solo ? 'Charon' : 'Puck & Aoede'})…`
          : `Recorded studio segment ${completedBlocks} of ${chunks.length} (${solo ? 'Charon' : 'Puck & Aoede'})…`
    });
  };

  onProgress?.({
    subPercent: 12,
    detail:
      chunks.length === 1
        ? `Recording studio conversation with Gemini NotebookLM voices (${solo ? 'Charon' : 'Puck & Aoede'})…`
        : `Recording ${chunks.length} studio segments with Gemini NotebookLM voices (${solo ? 'Charon' : 'Puck & Aoede'})…`
  });

  // Synthesize up to 2 TTS blocks in parallel (~18–26s wall-clock for 3-min podcasts)
  const maxConcurrency = 2;
  try {
    for (let start = 0; start < chunks.length; start += maxConcurrency) {
      const indices = [];
      for (let j = start; j < Math.min(chunks.length, start + maxConcurrency); j++) {
        indices.push(j);
      }
      await Promise.all(indices.map(idx => synthesizeSingleBlock(idx)));
    }
  } catch (batchErr) {
    abortedBatch = true;
    throw batchErr;
  }

  onProgress?.({
    subPercent: 94,
    detail: 'Mastering 24 kHz 2-channel Stereo NotebookLM studio broadcast WAV…'
  });

  const { wavBuffer, durationSec } = stitchGeminiPcmChunksToStereoWav(pcmChunks, sampleRate);
  const blobUrl = skipBlobSave ? null : await saveEpisodeAudioBlob(episodeId, wavBuffer);

  // Compute proportional turn timestamps per recorded studio segment
  const timedTranscript = [];
  let cursorSec = 0.12;
  let globalIdx = 0;

  for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
    const block = chunks[cIdx];
    const segDurSec = chunkDurationsSec[cIdx] || 1;
    const totalWords = Math.max(
      1,
      block.reduce((sum, t) => sum + Math.max(1, Number(t.wordCount || 1)), 0)
    );

    for (const t of block) {
      const share = Math.max(1, Number(t.wordCount || 1)) / totalWords;
      const turnDur = segDurSec * share;
      const startSec = Math.floor(cursorSec);
      cursorSec += turnDur;
      const endSec = Math.max(startSec + 1, Math.round(cursorSec));

      timedTranscript.push({
        idx: globalIdx++,
        speaker: t.speaker === 'Elena' ? 'Elena' : 'Marcus',
        speakerRole:
          t.speaker === 'Elena' ? 'Cap & Quantitative Insider' : "X's & O's Film Analyst",
        text: t.text,
        startSec,
        endSec
      });
    }
    cursorSec += 0.14;
  }

  return {
    audioUrl: blobUrl,
    audioModelUsed: resolvedAudioModel,
    durationSec,
    sampleRate,
    pcmChunks,
    transcript: timedTranscript
  };
}

async function fetchJsonWithTimeout(url, timeoutMs = 3500, { onAuthDenied = null } = {}) {
  if (typeof fetch !== 'function') return null;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      mode: 'cors',
      ...(ctrl ? { signal: ctrl.signal } : {})
    });
    if (!res.ok) {
      if ((res.status === 401 || res.status === 403) && typeof onAuthDenied === 'function') {
        onAuthDenied(res.status);
      }
      return null;
    }
    return await res.json();
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const BSKY_SEARCH_AUTH_BACKOFF_MS = 6 * 3_600_000;

/**
 * Queries real-time ESPN team coverage and Bluesky beat wire for the exact user topic.
 */
export async function fetchLiveTopicSignals(rawTopic = '', teamInput = null) {
  const topic = normalizeDisplayTopic(rawTopic);
  if (!topic) return [];
  const activeTeam = resolveTeamConfig(teamInput || getActiveTeamConfig());

  const bskyQuery = encodeURIComponent(`${activeTeam.nickname} ${topic.slice(0, 64)}`);
  const bskyUrl = `https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${bskyQuery}&limit=8`;
  const espnUrl = `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/news?team=${activeTeam.espnId || 25}&limit=10`;
  const bskyBlocked = Date.now() < (SHARED_AI_SINGLETON.bskySearchBlockedUntilMs || 0);

  const [bskyJson, espnJson] = await Promise.all([
    bskyBlocked
      ? Promise.resolve(null)
      : fetchJsonWithTimeout(bskyUrl, 3200, {
          onAuthDenied: () => {
            SHARED_AI_SINGLETON.bskySearchBlockedUntilMs = Date.now() + BSKY_SEARCH_AUTH_BACKOFF_MS;
          }
        }),
    fetchJsonWithTimeout(espnUrl, 3200)
  ]);

  const items = [];
  if (Array.isArray(bskyJson?.posts)) {
    for (const post of bskyJson.posts) {
      const text = String(post?.record?.text || '').trim();
      if (text.length >= 28) {
        items.push({
          outlet: `@${post?.author?.handle || 'Bluesky Beat'}`,
          author: post?.author?.displayName || post?.author?.handle || 'Beat Wire',
          publishedAt: post?.record?.createdAt || post?.indexedAt || null,
          text
        });
      }
    }
  }

  if (Array.isArray(espnJson?.articles)) {
    for (const art of espnJson.articles) {
      const headline = String(art?.headline || '').trim();
      const desc = String(art?.description || '').trim();
      if (headline) {
        items.push({
          outlet: 'ESPN NFL Nation',
          headline,
          summary: desc,
          publishedAt: art?.published || art?.lastModified || null
        });
      }
    }
  }

  return items;
}

let sharedTtsWorker = null;
let nextTtsJobSeq = 1;
const pendingTtsJobs = new Map();
const TTS_WORKER_INACTIVITY_TIMEOUT_MS = 90_000;

function terminateAndResetTtsWorker(reasonError = null) {
  if (sharedTtsWorker) {
    try {
      sharedTtsWorker.terminate();
    } catch {}
    sharedTtsWorker = null;
  }
  if (reasonError) {
    for (const [, job] of pendingTtsJobs.entries()) {
      job.clearWatchdog?.();
      job.reject(reasonError);
    }
    pendingTtsJobs.clear();
  }
}

function getOrCreateTtsWorker() {
  if (typeof Worker === 'undefined') return null;
  if (sharedTtsWorker) return sharedTtsWorker;

  sharedTtsWorker = new Worker(new URL('../workers/neuralTtsWorker.js?v=59', import.meta.url), {
    type: 'module'
  });

  sharedTtsWorker.addEventListener('message', event => {
    const msg = event?.data || {};
    const job = pendingTtsJobs.get(msg.jobId);
    if (!job) return;

    if (msg.type === 'progress') {
      job.touchWatchdog?.();
      job.onProgress?.(msg);
    } else if (msg.type === 'complete') {
      job.clearWatchdog?.();
      pendingTtsJobs.delete(msg.jobId);
      job.resolve(msg);
    } else if (msg.type === 'error') {
      job.clearWatchdog?.();
      pendingTtsJobs.delete(msg.jobId);
      terminateAndResetTtsWorker();
      job.reject(new Error(msg.error || 'Studio neural audio synthesis failed.'));
    }
  });

  sharedTtsWorker.addEventListener('error', err => {
    const errObj = new Error(err?.message || 'Neural TTS Web Worker crashed.');
    terminateAndResetTtsWorker(errObj);
  });

  sharedTtsWorker.addEventListener('messageerror', () => {
    const errObj = new Error('Neural TTS Web Worker message serialization failed.');
    terminateAndResetTtsWorker(errObj);
  });

  return sharedTtsWorker;
}

function buildNodeFallbackWavAndTranscript(turns = []) {
  let cursor = 0;
  const transcript = turns.map((t, idx) => {
    const words = String(t.text || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    const dur = Math.max(4, Math.round((words / 148) * 60));
    const seg = {
      idx,
      speaker: t.speaker === 'Elena' ? 'Elena' : 'Marcus',
      speakerRole:
        t.speaker === 'Elena' ? 'Cap & Quantitative Insider' : "X's & O's Film Analyst",
      text: t.text,
      startSec: cursor,
      endSec: cursor + dur
    };
    cursor += dur;
    return seg;
  });

  const sampleRate = 8000;
  const numFrames = Math.max(sampleRate, cursor * sampleRate);
  const dataBytes = numFrames * 4;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  return {
    wavBuffer: buf,
    durationSec: cursor,
    transcript
  };
}

async function synthesizeTurnsWithKokoroWorker(episodeId, turns, onWorkerProgress) {
  const isFastTestStub =
    typeof globalThis !== 'undefined' && Boolean(globalThis.__49ersFastTestTtsFallback);
  const worker = isFastTestStub ? null : getOrCreateTtsWorker();
  if (!worker) {
    if (isFastTestStub) {
      onWorkerProgress?.({
        subPercent: 32,
        detail: 'Caching studio voice weights (48% • 42 / 88 MB — 1-time download)…'
      });
      await new Promise(r => setTimeout(r, 80));
      onWorkerProgress?.({
        subPercent: 78,
        detail: `Synthesizing studio voices — Turn ${Math.max(1, Math.ceil((turns?.length || 2) / 2))} of ${turns?.length || 2} (Elena)…`
      });
      await new Promise(r => setTimeout(r, 80));
    }
    const fallback = buildNodeFallbackWavAndTranscript(turns);
    const url = await saveEpisodeAudioBlob(episodeId, fallback.wavBuffer);
    return {
      audioUrl: url,
      audioModelUsed: 'node-test-fallback',
      durationSec: fallback.durationSec,
      transcript: fallback.transcript
    };
  }

  const jobId = `tts_${Date.now()}_${nextTtsJobSeq++}`;
  let watchdogTimer = null;
  const clearWatchdog = () => {
    if (watchdogTimer) {
      clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
  };

  return new Promise((resolve, reject) => {
    const touchWatchdog = () => {
      clearWatchdog();
      watchdogTimer = setTimeout(() => {
        pendingTtsJobs.delete(jobId);
        const stallErr = new Error(
          'Studio audio synthesis timed out waiting for voice weights or browser memory. Tap Retry Studio Audio or Listen Now (Device Voice).'
        );
        terminateAndResetTtsWorker(stallErr);
        reject(stallErr);
      }, TTS_WORKER_INACTIVITY_TIMEOUT_MS);
    };

    touchWatchdog();
    pendingTtsJobs.set(jobId, {
      onProgress: onWorkerProgress,
      resolve: async fullMsg => {
        const fullUrl = await saveEpisodeAudioBlob(episodeId, fullMsg.wavBuffer);
        resolve({
          audioUrl: fullUrl,
          audioModelUsed: 'kokoro-82m-studio',
          durationSec: fullMsg.durationSec,
          transcript: fullMsg.transcript
        });
      },
      reject,
      touchWatchdog,
      clearWatchdog
    });

    worker.postMessage({
      type: 'synthesize_podcast',
      jobId,
      turns
    });
  });
}

/**
 * Synthesizes smooth, full-duration human studio `.wav` audio for a shared or uncached custom podcast:
 * - Uses Google Gemini Native Multi-Speaker NotebookLM TTS (`Puck` & `Aoede` / `Charon` across
 *   2 parallel studio blocks in ~18–26s, 0 MB weight download, cascading across `2.5-flash-preview-tts`,
 *   `3.8-flash-tts`, `3.8-flash-lite-tts`, and `2.5-pro-preview-tts`) via either `prefs.geminiApiKey`
 *   or the sender's fragment-scoped `_sharedVoiceKey`.
 * - Never writes partial/truncated clips (`0:38`) to storage and never silently degrades studio voices
 *   on transient network hiccups (surfaces `Retry Studio Audio` unless all Gemini TTS daily RPD quotas
 *   are genuinely exhausted or opening an older keyless link without `_sharedVoiceKey`).
 */
export async function synthesizeMissingEpisodeAudio(episode, onProgress, prefs = {}) {
  if (!episode?.id || !Array.isArray(episode.transcript) || episode.transcript.length === 0) {
    return null;
  }

  const solo = episode.format === 'Solo Executive Briefing';
  const effectiveKey = String(prefs?.geminiApiKey || episode?._sharedVoiceKey || '').trim();
  let rendered = null;

  if (effectiveKey) {
    const startedMs = Date.now();
    let cloudMaxPct = 14;
    const smoothTicker =
      typeof setInterval === 'function' && typeof onProgress === 'function'
        ? setInterval(() => {
            const elapsedSec = Math.max(0, (Date.now() - startedMs) / 1000);
            const curvePct = Math.min(93, Math.round(14 + 79 * (1 - Math.exp(-elapsedSec / 11.5))));
            if (curvePct > cloudMaxPct) {
              cloudMaxPct = curvePct;
              onProgress({
                stepIdx: 3,
                totalSteps: 3,
                stages: PODCAST_PIPELINE_STAGES,
                subPercent: cloudMaxPct,
                percent: cloudMaxPct,
                stagePercents: [100, 100, cloudMaxPct],
                engineLabel: 'NotebookLM Studio TTS',
                message: `Recording podcast with Gemini NotebookLM studio voices (${solo ? 'Charon' : 'Puck & Aoede'})…`,
                subDetail: 'Preparing full-length smooth human multi-speaker audio (~20–30 sec).'
              });
            }
          }, 350)
        : null;

    try {
      const effectivePrefs = {
        ...prefs,
        geminiApiKey: effectiveKey
      };
      const conn = await resolveDirectGeminiCascades(effectivePrefs);
      rendered = await synthesizeWithGeminiNotebookLmTts({
        apiBase: conn.apiBase,
        key: conn.key,
        ttsCascade: conn.ttsCascade,
        episodeId: episode.id,
        turns: episode.transcript,
        solo,
        onProgress: info => {
          const subPct = Math.min(98, Math.max(cloudMaxPct, Math.round(Number(info.subPercent || 20))));
          cloudMaxPct = subPct;
          onProgress?.({
            stepIdx: 3,
            totalSteps: 3,
            stages: PODCAST_PIPELINE_STAGES,
            subPercent: subPct,
            percent: subPct,
            stagePercents: [100, 100, subPct],
            engineLabel: 'NotebookLM Studio TTS',
            message:
              info.detail ||
              `Recording podcast with Gemini NotebookLM studio voices (${solo ? 'Charon' : 'Puck & Aoede'})…`,
            subDetail: 'Preparing full-length smooth human multi-speaker audio (~20–30 sec).'
          });
        }
      });
    } catch (ttsErr) {
      if (!isGeminiQuotaExhaustedError(ttsErr)) {
        throw ttsErr;
      }
      rendered = null;
    } finally {
      if (smoothTicker) clearInterval(smoothTicker);
    }
  }

  if (!rendered) {
    rendered = await synthesizeTurnsWithKokoroWorker(episode.id, episode.transcript, info => {
      const subPct = Math.min(99, Math.max(10, Math.round(Number(info.subPercent || 16))));
      onProgress?.({
        stepIdx: 3,
        totalSteps: 3,
        stages: PODCAST_PIPELINE_STAGES,
        subPercent: subPct,
        percent: subPct,
        stagePercents: [100, 100, subPct],
        engineLabel: 'Kokoro-82M Studio',
        message: info.detail || 'Synthesizing full-episode Kokoro-82M human studio voices…',
        subDetail: 'Caching complete 2-channel Stereo WAV on this device.'
      });
    });
  }

  if (rendered?.audioUrl) {
    episode.audioUrl = rendered.audioUrl;
    if (rendered.durationSec) episode.durationSec = rendered.durationSec;
    if (Array.isArray(rendered.transcript)) episode.transcript = rendered.transcript;
  }
  return rendered?.audioUrl || null;
}

function createMissingGeminiKeyError() {
  const err = new Error(
    'Connect your free Google AI Studio Gemini API Key above (or a Cloudflare Worker URL in Settings) to run live 25–60s Gemini Pro Deep Research and NotebookLM Studio Voices.'
  );
  err.code = 'GEMINI_KEY_REQUIRED';
  return err;
}

/**
 * Pure, deterministic stage-progress & per-stage timer allocator for both AI Analysis (20–60s)
 * and Auto Podcast (1–2m for 3m pod), ensuring every pipeline bar reflects real work across
 * Stage 1 (Live Search Grounding & Dossier Research), Stage 2 (High-Thinking Film/Cap Audit or Script),
 * and Stage 3 (Report Structuring/Fact-Audit or Multi-Speaker Studio TTS).
 */
export function computeLiveStageProgressState({
  kind = 'analysis',
  elapsedMs = 0,
  durationMinutes = 3,
  phaseFloor = 1,
  allowAutoStage3 = true,
  phase3ElapsedMs = null,
  ttsSubPercent = null,
  solo = false,
  topicLabel = ''
} = {}) {
  const sec = Math.max(0, Number(elapsedMs || 0) / 1000);
  const mins = Math.max(2, Math.min(20, Number(durationMinutes || 3)));

  if (kind === 'analysis') {
    const s1Budget = 10; // ~10s live wire + Google Search grounding + 88-player ledger cross-check
    const s2Budget = 14; // ~14s High-Thinking EPA, coverage mechanics & CBA Article 13 cap audit
    const s3Budget = 12; // ~12s structured Markdown synthesis & roster anti-hallucination check

    if (phaseFloor >= 4) {
      const s1Sec = Math.min(s1Budget, Math.max(1, Math.round(sec * 0.3)));
      const s2Sec = Math.min(s2Budget, Math.max(1, Math.round(sec * 0.45)));
      const s3Sec = Math.max(1, Math.round(sec) - s1Sec - s2Sec);
      return {
        stepIdx: 3,
        percent: 100,
        stagePercents: [100, 100, 100],
        stageElapsedSec: [s1Sec, s2Sec, s3Sec],
        message: 'Step 3 of 3: Verified scouting & cap report complete!',
        subDetail: 'Cross-checked zero retired/departed roster claims and saved to library.'
      };
    }

    if (phaseFloor < 2 && sec < s1Budget) {
      const p1 = Math.min(98, Math.max(10, Math.round(10 + (sec / s1Budget) * 88)));
      return {
        stepIdx: 1,
        percent: Math.round(8 + p1 * 0.28),
        stagePercents: [p1, 0, 0],
        stageElapsedSec: [Math.floor(sec), 0, 0],
        message: 'Step 1 of 3: Deep research on the topic…',
        subDetail: `Querying live Google Search Grounding, ESPN/Bluesky beat wire & ${getActiveTeamConfig().nickname} roster ledger.`
      };
    }

    if (phaseFloor < 3 && (sec < s1Budget + s2Budget || !allowAutoStage3)) {
      const s1Done = Math.min(s1Budget, Math.max(1, Math.floor(sec)));
      const s2Sec = sec >= s1Budget ? sec - s1Budget : Math.max(0.5, sec * 0.5);
      const p2 = Math.min(97, Math.max(12, Math.round(12 + 85 * (1 - Math.exp(-s2Sec / (s2Budget * 0.72))))));
      return {
        stepIdx: 2,
        percent: Math.round(36 + p2 * 0.38),
        stagePercents: [100, p2, 0],
        stageElapsedSec: [s1Done, Math.floor(s2Sec), 0],
        message: 'Step 2 of 3: Auditing All-22 film, EPA splits & CBA cap math…',
        subDetail: 'Evaluating scheme cause-and-effect, efficiency splits & 2026–2027 Article 13 cap trade-offs.'
      };
    }

    const s1Done = Math.min(s1Budget, Math.max(1, Math.floor(sec * 0.34)));
    const s2Done = Math.min(s2Budget, Math.max(1, Math.floor(Math.max(1, sec - s1Done) * 0.62)));
    const s3Sec =
      phase3ElapsedMs != null
        ? Math.max(0, Number(phase3ElapsedMs) / 1000)
        : Math.max(0, sec - (s1Budget + s2Budget));
    const p3 =
      phaseFloor >= 3
        ? Math.min(97, Math.max(35, Math.round(35 + 60 * (1 - Math.exp(-s3Sec / 4)))))
        : Math.min(95, Math.max(10, Math.round(10 + 85 * (1 - Math.exp(-s3Sec / s3Budget)))));

    return {
      stepIdx: 3,
      percent: Math.min(98, Math.round(74 + p3 * 0.24)),
      stagePercents: [100, 100, p3],
      stageElapsedSec: [
        sec >= s1Budget ? s1Budget : s1Done,
        sec >= s1Budget + s2Budget ? s2Budget : s2Done,
        Math.floor(s3Sec)
      ],
      message: 'Step 3 of 3: Adversarial fact-check & structuring final report…',
      subDetail: 'Auditing player roster buckets, OverTheCap figures, draft slots & polishing Markdown sections.'
    };
  }

  // Podcast 3-stage progress allocation
  const s1PodBudget = Math.min(14, Math.max(9, Math.round(7 + mins * 1.0))); // ~10s for 3m pod
  const s2PodBudget = Math.max(15, Math.round(10 + mins * 2.0)); // ~16s for 3m pod
  const s3PodBudget = Math.max(22, Math.round(16 + mins * 3.5)); // ~26s single-pass TTS for 3m pod
  const targetWordEst = Math.round(mins * 140);

  if (phaseFloor >= 4) {
    const s1Sec = Math.min(s1PodBudget, Math.max(1, Math.round(sec * 0.2)));
    const s2Sec = Math.min(s2PodBudget, Math.max(1, Math.round(sec * 0.35)));
    const s3Sec = Math.max(1, Math.round(sec) - s1Sec - s2Sec);
    return {
      stepIdx: 3,
      percent: 100,
      stagePercents: [100, 100, 100],
      stageElapsedSec: [s1Sec, s2Sec, s3Sec],
      message: 'Podcast ready to play!',
      subDetail: 'Mastered 24 kHz 2-channel Stereo studio broadcast WAV.'
    };
  }

  if (phaseFloor < 2 && sec < s1PodBudget) {
    const p1 = Math.min(98, Math.max(10, Math.round(10 + (sec / s1PodBudget) * 88)));
    return {
      stepIdx: 1,
      percent: Math.round(8 + p1 * 0.22),
      stagePercents: [p1, 0, 0],
      stageElapsedSec: [Math.floor(sec), 0, 0],
      message: 'Step 1 of 3: Deep research on the topic…',
      subDetail: `Investigating "${topicLabel || `${getActiveTeamConfig().nickname} topic`}" across Google Search Grounding, beat wire & roster ledger.`
    };
  }

  if (phaseFloor < 3 && (!allowAutoStage3 || sec < s1PodBudget + s2PodBudget)) {
    const s1Done = Math.min(s1PodBudget, Math.max(1, Math.floor(sec)));
    const s2Sec = sec >= s1PodBudget ? sec - s1PodBudget : Math.max(0.5, sec * 0.5);
    const p2 = Math.min(96, Math.max(12, Math.round(12 + 84 * (1 - Math.exp(-s2Sec / (s2PodBudget * 0.78))))));
    return {
      stepIdx: 2,
      percent: Math.round(30 + p2 * 0.3),
      stagePercents: [100, p2, 0],
      stageElapsedSec: [s1Done, Math.floor(s2Sec), 0],
      message: `Step 2 of 3: Restructuring deep research into ${mins}-min audio script…`,
      subDetail: `Writing natural ~${targetWordEst}-word ${solo ? 'solo briefing' : 'Marcus & Elena studio conversation'} grounded in live stats & cap math.`
    };
  }

  const s1Done = sec >= s1PodBudget ? s1PodBudget : Math.max(1, Math.floor(sec * 0.4));
  const preTtsSec =
    phase3ElapsedMs != null ? Math.max(1, sec - Number(phase3ElapsedMs) / 1000) : s1PodBudget + s2PodBudget;
  const s2Done = Math.max(1, Math.round(Math.max(1, preTtsSec - s1Done)));
  const s3Sec =
    phase3ElapsedMs != null
      ? Math.max(0, Number(phase3ElapsedMs) / 1000)
      : Math.max(0, sec - (s1PodBudget + s2PodBudget));
  const timeBasedP3 = Math.min(95, Math.max(8, Math.round(8 + 87 * (1 - Math.exp(-s3Sec / (s3PodBudget * 0.75))))));
  const p3 =
    ttsSubPercent != null
      ? Math.min(99, Math.max(timeBasedP3, Math.round(Number(ttsSubPercent))))
      : timeBasedP3;

  return {
    stepIdx: 3,
    percent: Math.min(99, Math.round(60 + p3 * 0.39)),
    stagePercents: [100, 100, p3],
    stageElapsedSec: [s1Done, s2Done, Math.floor(s3Sec)],
    message: 'Step 3 of 3: Converting script to studio podcast audio…',
    subDetail: `Recording conversational studio voices (${solo ? 'Charon' : 'Puck & Aoede'}) & mastering 2-channel Stereo WAV.`
  };
}

function createPipelineStageTracker({
  kind = 'analysis',
  stages = ANALYSIS_PIPELINE_STAGES,
  durationMinutes = 3,
  solo = false,
  topicLabel = '',
  allowAutoStage3 = true,
  waitEst,
  initialModelLabel = 'Accuracy-First',
  onProgress
}) {
  const isBrowserRuntime = typeof window !== 'undefined' && typeof document !== 'undefined';
  const startedAtMs = Date.now();
  let phaseFloor = 1;
  let phase3StartedAtMs = null;
  let ttsSubPercent = null;
  let customSubDetail = '';
  let customMessage = '';
  let activeModelLabel = initialModelLabel;
  let maxPercentEmitted = 8;
  let maxStagePercents = [0, 0, 0];
  let timerId = null;

  const emitNow = () => {
    const now = Date.now();
    const computed = computeLiveStageProgressState({
      kind,
      elapsedMs: now - startedAtMs,
      durationMinutes,
      phaseFloor,
      allowAutoStage3,
      phase3ElapsedMs: phase3StartedAtMs != null ? now - phase3StartedAtMs : null,
      ttsSubPercent,
      solo,
      topicLabel
    });
    maxPercentEmitted = Math.max(maxPercentEmitted, computed.percent);
    maxStagePercents = [
      Math.max(maxStagePercents[0], computed.stagePercents[0]),
      Math.max(maxStagePercents[1], computed.stagePercents[1]),
      Math.max(maxStagePercents[2], computed.stagePercents[2])
    ];
    onProgress?.({
      kind,
      stepIdx: computed.stepIdx,
      totalSteps: 3,
      stages,
      percent: phaseFloor >= 4 ? 100 : maxPercentEmitted,
      stagePercents: phaseFloor >= 4 ? [100, 100, 100] : [...maxStagePercents],
      stageElapsedSec: computed.stageElapsedSec,
      estLabel: waitEst.estLabel,
      summaryText: waitEst.summaryText,
      modelLabel: activeModelLabel,
      message: customMessage || computed.message,
      subDetail: customSubDetail || computed.subDetail
    });
  };

  if (isBrowserRuntime && typeof onProgress === 'function') {
    timerId = setInterval(emitNow, 300);
  }

  return {
    emitInitial() {
      emitNow();
    },
    setModelLabel(label) {
      if (label) activeModelLabel = label;
    },
    async ensureMinimumVisualStageDwell(targetMinTotalMs) {
      if (!isBrowserRuntime) return;
      const elapsed = Date.now() - startedAtMs;
      if (elapsed < targetMinTotalMs) {
        await new Promise(r => setTimeout(r, targetMinTotalMs - elapsed));
      }
    },
    enterStage2(msg = '', detail = '', badge = '') {
      phaseFloor = Math.max(phaseFloor, 2);
      maxStagePercents[0] = 100;
      maxStagePercents[1] = Math.max(maxStagePercents[1], 14);
      if (badge) activeModelLabel = badge;
      customMessage = msg;
      customSubDetail = detail;
      emitNow();
    },
    enterStage3({ ttsPct = null, msg = '', detail = '', badge = '' } = {}) {
      if (phaseFloor < 3) {
        phaseFloor = 3;
        phase3StartedAtMs = Date.now();
      }
      maxStagePercents[0] = 100;
      maxStagePercents[1] = 100;
      if (ttsPct != null) ttsSubPercent = ttsPct;
      if (badge) activeModelLabel = badge;
      customMessage = msg;
      customSubDetail = detail;
      emitNow();
    },
    updateStage3Progress({ subPercent = null, detail = '', msg = '', badge = '' } = {}) {
      if (phaseFloor < 3) {
        phaseFloor = 3;
        phase3StartedAtMs = Date.now();
      }
      if (subPercent != null) ttsSubPercent = subPercent;
      if (detail) customSubDetail = detail;
      if (msg) customMessage = msg;
      if (badge) activeModelLabel = badge;
      emitNow();
    },
    complete(msg = '', detail = '') {
      phaseFloor = 4;
      customMessage = msg;
      customSubDetail = detail;
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
      emitNow();
    },
    stop() {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    }
  };
}

export async function runOnDemandDeepAnalysis({
  prompt,
  category,
  appData,
  prefs,
  onProgress,
  thinkingLevel,
  mode
}) {
  const rawPrompt = String(prompt || '').trim();
  if (!rawPrompt) throw new Error('Please enter an analysis topic or question.');
  if (!hasLiveAiConnection(prefs)) {
    throw createMissingGeminiKeyError();
  }

  const analysisMode =
    String(mode || prefs?.analysisMode || 'fast').trim().toLowerCase() === 'deep'
      ? 'deep'
      : 'fast';
  const explicitThinking = String(thinkingLevel || '').trim().toUpperCase();
  const effectiveThinkingLevel = ['XHIGH', 'HIGH', 'MEDIUM', 'LOW'].includes(explicitThinking)
    ? explicitThinking
    : analysisMode === 'deep'
      ? DEEP_ANALYSIS_GEMINI_THINKING_LEVEL
      : FAST_ANALYSIS_GEMINI_THINKING_LEVEL;

  const cleanPrompt = normalizeDisplayTopic(rawPrompt) || rawPrompt;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const waitEst = estimateGenerationWait({ kind: 'analysis', mode: analysisMode, prefs, appData });
  const rosterPlayers = appData?.roster?.players || [];
  const isTradeTopic = /\b(trade|deadline|seller|buyer|target|acquire|rental)\b/i.test(cleanPrompt);
  const questionIntent = classifyAnalysisQuestionIntent(cleanPrompt, appData);
  const modeBadge = analysisMode === 'deep' ? 'Deep' : 'Fast';

  // Determine which external NFL teams (from all 32 clubs hosted on `/data/teams/<slug>/`)
  // should be preconditioned in parallel (~25–120ms CDN fetch, 0ms when cached).
  const upcomingOppAbbr = String(appData?.scheduleMatchup?.upcomingMatchup?.oppAbbr || '').toUpperCase();
  const externalTeamsToLoad = [];
  if (!questionIntent.isPurePlayoffOrScheduleMath) {
    for (const ab of questionIntent.externalTeams || []) {
      if (ab && ab !== activeTeam.abbr && !externalTeamsToLoad.includes(ab)) {
        externalTeamsToLoad.push(ab);
      }
    }
    if (
      upcomingOppAbbr &&
      upcomingOppAbbr !== activeTeam.abbr &&
      (questionIntent.isMatchup || questionIntent.isHealth) &&
      !externalTeamsToLoad.includes(upcomingOppAbbr)
    ) {
      externalTeamsToLoad.push(upcomingOppAbbr);
    }
  }
  const hasExplicitExternalPlayerCue =
    externalTeamsToLoad.length > 0 &&
    (/\b[A-Z][a-z'’]{2,}\s+[A-Z][a-z'’]{2,}\b/.test(cleanPrompt) ||
      questionIntent.isHealth ||
      questionIntent.isMatchup ||
      questionIntent.isTrade ||
      questionIntent.isCapOrContract);

  const loadCrossTeamBundlesFast = () => {
    if (externalTeamsToLoad.length === 0) return Promise.resolve([]);
    // Skip remote cross-origin fetches in pure mocked Node tests where no browser origin / override is set
    const hasOverride = Boolean(typeof globalThis !== 'undefined' && globalThis.__REMOTE_TEAM_DATA_BASE_OVERRIDE__);
    const hasBrowserOrigin = Boolean(
      typeof window !== 'undefined' &&
        window.location?.origin &&
        /^https?:$/i.test(window.location?.protocol || '')
    );
    if (!hasOverride && !hasBrowserOrigin) return Promise.resolve([]);
    return fetchCrossTeamAnalysisBundles(externalTeamsToLoad, {
      needCap: questionIntent.isCapOrContract || questionIntent.isTrade,
      needNews: questionIntent.isRecencyOrBreaking || questionIntent.isHealth || questionIntent.isTrade || analysisMode === 'deep',
      needRoster: hasExplicitExternalPlayerCue,
      maxTeams: 3,
      timeoutMs: analysisMode === 'deep' ? 1800 : 1100
    }).catch(() => []);
  };

  let useGoogleSearch = shouldUseGoogleSearchForAnalysis(cleanPrompt, appData, analysisMode);

  const emitAnalysisProgress = ({
    phase = 'thinking',
    message = '',
    subDetail = '',
    streamedText = '',
    modelLabel = modeBadge
  } = {}) => {
    onProgress?.({
      kind: 'analysis',
      mode: analysisMode,
      phase,
      useGoogleSearch,
      estLabel: waitEst.estLabel,
      summaryText: waitEst.summaryText,
      modelLabel,
      message:
        message ||
        (phase === 'streaming'
          ? 'Streaming analysis…'
          : analysisMode === 'deep'
            ? 'Running deep analysis…'
            : useGoogleSearch
              ? 'Checking live context & web…'
              : 'Analyzing…'),
      subDetail,
      streamedText
    });
  };

  emitAnalysisProgress({ phase: 'thinking' });

  const disallowedSample = getDisallowedFormerPlayers(rosterPlayers, {
    team: activeTeam,
    departedPlayers: appData?.roster?.departedPlayers || []
  })
    .slice(0, 20)
    .join(', ');

  // =========================================================================
  // Cloud Worker Transport (`prefs.workerBaseUrl`)
  // =========================================================================
  const baseUrl = String(prefs?.workerBaseUrl || '').trim().replace(/\/+$/, '');
  if (baseUrl) {
    const externalTeamBundles = await loadCrossTeamBundlesFast();
    useGoogleSearch = shouldUseGoogleSearchForAnalysis(cleanPrompt, appData, analysisMode, {
      externalTeamBundles
    });
    const dossier = compileDeepResearchDossier({
      query: cleanPrompt,
      appData,
      liveSearchItems: []
    });
    const compactContext = buildDeduplicatedAnalysisContext({
      appData,
      dossier,
      question: cleanPrompt,
      includeTradeMatrix: isTradeTopic,
      mode: analysisMode,
      externalTeamBundles
    });
    const isPurePlayoffMath =
      questionIntent.isPurePlayoffOrScheduleMath &&
      !dossier?.intent?.explicitlyNamedPlayers?.length &&
      !dossier?.intent?.matchedGroups?.length;
    const currentDateLabel = new Date().toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    });
    const needsLiveWebVerification = Boolean(
      useGoogleSearch && (questionIntent.isHistoricalOrTrivia || questionIntent.isHistoricalOrLeagueWide)
    );
    const resolvedEffectiveThinking = explicitThinking
      ? effectiveThinkingLevel
      : needsLiveWebVerification
        ? analysisMode === 'deep'
          ? 'HIGH'
          : 'MEDIUM'
        : effectiveThinkingLevel;
    const compactSystem = buildCompactAnalysisSystemPrompt(activeTeam, {
      coaches: appData?.meta?.coaches,
      mode: analysisMode,
      disallowedSample,
      syncStamp: appData?.meta?.updatedAt || '',
      isPurePlayoffMath,
      useGoogleSearch,
      isHistoricalOrTrivia: questionIntent.isHistoricalOrTrivia,
      currentDateLabel
    });

    const res = await fetchWithTimeout(
      `${baseUrl}/api/analyze?team=${encodeURIComponent(activeTeam.abbr)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Group-Passcode': prefs?.groupPasscode || ''
        },
        body: JSON.stringify({
          teamAbbr: activeTeam.abbr,
          prompt: rawPrompt,
          category: category || 'Scouting & Cap Analysis',
          author: prefs?.authorName || activeTeam.brandName,
          deepResearchPass: false,
          verifyPass: false,
          mode: analysisMode,
          thinkingLevel: resolvedEffectiveThinking,
          qualityPriority: analysisMode === 'deep' ? 'accuracy_over_latency' : 'balanced_speed',
          systemPrompt: compactSystem,
          contextSummary: compactContext
        })
      },
      analysisMode === 'deep' ? 65000 : 48000
    );
    const json = await parseJsonResponseOrThrow(res);
    if (!res.ok) {
      throw new Error(json.error || `Worker HTTP ${res.status}`);
    }
    if (json.item?.markdown) {
      const oppCtx = collectOpponentRosterContext(appData?.scheduleMatchup?.upcomingMatchup, appData);
      json.item.markdown = repairHallucinatedTeamRecordsInText(
        sanitizeHallucinatedRosterText(json.item.markdown, rosterPlayers, {
          team: activeTeam,
          departedPlayers: appData?.roster?.departedPlayers || [],
          opponentPlayers: oppCtx.opponentPlayers,
          opponentAbbr: oppCtx.opponentAbbr
        }),
        appData
      );
    }
    emitAnalysisProgress({ phase: 'done', message: 'Analysis ready!' });
    return json.item;
  }

  // =========================================================================
  // Direct Browser Gemini Streaming Pipeline (`prefs.geminiApiKey`)
  // =========================================================================
  // Both modes run 0ms cached model cascade + parallel same-origin 32-team CDN preconditioning
  // (never blocking on 403 Bluesky or redundant ESPN news fetches!).
  const [conn, externalTeamBundles] = await Promise.all([
    resolveDirectGeminiCascades(prefs, { allowBackgroundRefresh: true }),
    loadCrossTeamBundlesFast()
  ]);
  useGoogleSearch = shouldUseGoogleSearchForAnalysis(cleanPrompt, appData, analysisMode, {
    externalTeamBundles
  });

  const dossier = compileDeepResearchDossier({
    query: cleanPrompt,
    appData,
    liveSearchItems: []
  });
  const compactContext = buildDeduplicatedAnalysisContext({
    appData,
    dossier,
    question: cleanPrompt,
    includeTradeMatrix: isTradeTopic,
    mode: analysisMode,
    externalTeamBundles
  });
  const isPurePlayoffMath =
    questionIntent.isPurePlayoffOrScheduleMath &&
    !dossier?.intent?.explicitlyNamedPlayers?.length &&
    !dossier?.intent?.matchedGroups?.length;
  const currentDateLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });
  // For search-required external/historical/uniform/recency queries, elevate thinking by one tier
  // (Fast: LOW -> MEDIUM on Flash, ~7–14s; Deep: MEDIUM -> HIGH on Hydrogen, ~20–35s) so Gemini
  // reliably calls Google Search and cross-verifies every historical game/era without deviating from
  // reported Fast (5–14s) / Deep (18–35s) timelines!
  const needsLiveWebVerification = Boolean(
    useGoogleSearch && (questionIntent.isHistoricalOrTrivia || questionIntent.isHistoricalOrLeagueWide)
  );
  const directThinkingLevel = explicitThinking
    ? effectiveThinkingLevel
    : needsLiveWebVerification
      ? analysisMode === 'deep'
        ? 'HIGH'
        : 'MEDIUM'
      : effectiveThinkingLevel;
  const compactSystemPrompt = buildCompactAnalysisSystemPrompt(activeTeam, {
    coaches: appData?.meta?.coaches,
    mode: analysisMode,
    disallowedSample,
    syncStamp: appData?.meta?.updatedAt || '',
    isPurePlayoffMath,
    useGoogleSearch,
    isHistoricalOrTrivia: questionIntent.isHistoricalOrTrivia,
    currentDateLabel
  });
  const compactUserPrompt = buildCompactAnalysisUserPrompt({
    question: rawPrompt,
    contextBlock: compactContext,
    mode: analysisMode,
    useGoogleSearch,
    isHistoricalOrTrivia: questionIntent.isHistoricalOrTrivia,
    currentDateLabel,
    team: activeTeam
  });

  const activeCascade =
    analysisMode === 'fast'
      ? conn.fastCascade?.length
        ? conn.fastCascade
        : rankFastAnalysisGeminiModels(conn.cascade)
      : conn.cascade;

  let finalMarkdown = '';
  let finalModel = activeCascade?.[0] || conn.bestModel;
  let synthThinkingLevel = null;
  let groundingChips = [];

  try {
    let lastStreamEmitMs = 0;
    const synthRes = await callGeminiDirectStreamWithCascade({
      apiBase: conn.apiBase,
      key: conn.key,
      cascade: activeCascade,
      systemInstructionText: compactSystemPrompt,
      userText: compactUserPrompt,
      useGoogleSearch,
      requireWebSearch: needsLiveWebVerification,
      temperature: 0.2,
      perAttemptTimeoutMs: analysisMode === 'deep' ? 45000 : useGoogleSearch ? 26000 : 22000,
      totalPreStreamBudgetMs: analysisMode === 'deep' ? 75000 : 50000,
      chunkTimeoutMs: analysisMode === 'deep' ? 45000 : 30000,
      maxAttempts: analysisMode === 'deep' ? 4 : 4,
      preservePrimaryCascade: analysisMode === 'fast',
      adaptiveTimeoutDowngrade: true,
      preferredThinkingLevel: directThinkingLevel,
      onTextChunk: partialText => {
        const nowMs = Date.now();
        if (nowMs - lastStreamEmitMs >= 75 || partialText.length < 180) {
          lastStreamEmitMs = nowMs;
          emitAnalysisProgress({
            phase: 'streaming',
            message: 'Streaming analysis…',
            streamedText: partialText
          });
        }
      }
    });
    if (prefs && typeof prefs === 'object' && synthRes.modelUsed) {
      if (analysisMode === 'deep') {
        prefs.verifiedGeminiModel =
          discoveredCascadeByKey.get(`${conn.apiBase}:${conn.key}`)?.bestModel || synthRes.modelUsed;
      } else if (/\bflash\b/i.test(synthRes.modelUsed)) {
        prefs.verifiedFastGeminiModel = synthRes.modelUsed;
      }
    }
    groundingChips = synthRes.groundingChips || [];
    finalMarkdown = synthRes.text;
    finalModel = synthRes.modelUsed;
    synthThinkingLevel = synthRes.thinkingLevelUsed || null;
  } catch (err) {
    if (!isGeminiQuotaExhaustedError(err)) {
      throw err;
    }
    emitAnalysisProgress({
      phase: 'thinking',
      message: 'Quota reached — compiling local verified dossier…',
      modelLabel: 'Dossier Engine'
    });
    finalMarkdown = buildDeepScoutingAnalysisMarkdown({
      query: rawPrompt,
      appData,
      dossier
    });
    finalModel = `${conn.bestModel}-dossier-fallback`;
  }

  const oppCtxDirect = collectOpponentRosterContext(appData?.scheduleMatchup?.upcomingMatchup, appData);
  const verifiedMarkdown = repairHallucinatedTeamRecordsInText(
    sanitizeHallucinatedRosterText(finalMarkdown, rosterPlayers, {
      team: activeTeam,
      departedPlayers: appData?.roster?.departedPlayers || [],
      opponentPlayers: oppCtxDirect.opponentPlayers,
      opponentAbbr: oppCtxDirect.opponentAbbr
    }),
    appData
  );
  emitAnalysisProgress({
    phase: 'done',
    message: 'Analysis ready!',
    streamedText: verifiedMarkdown
  });

  const externalSiteChips = (externalTeamBundles || [])
    .slice(0, 2)
    .map(b => ({
      label: `${b.team.nickname} 2026 Live Data`,
      url: `https://${b.team.domain}`
    }));

  const isPureTriviaSources =
    questionIntent.isHistoricalOrTrivia &&
    !questionIntent.isCapOrContract &&
    !questionIntent.isTrade &&
    !questionIntent.isRosterOrFilm &&
    groundingChips.length > 0;
  const sourcesCited = isPureTriviaSources
    ? [
        ...groundingChips,
        { label: `ESPN ${activeTeam.nickname} Coverage`, url: `https://www.espn.com/nfl/team/_/name/${activeTeam.espnAbbr}/${activeTeam.otcSlug}` }
      ].slice(0, 6)
    : [
        ...groundingChips,
        ...externalSiteChips,
        { label: 'nflverse 2026 Play-by-Play', url: 'https://github.com/nflverse/nflverse-data/releases' },
        { label: `OverTheCap ${activeTeam.nickname} Cap`, url: `https://overthecap.com/salary-cap/${activeTeam.otcSlug}` },
        { label: `ESPN ${activeTeam.nickname} Coverage`, url: `https://www.espn.com/nfl/team/_/name/${activeTeam.espnAbbr}/${activeTeam.otcSlug}` }
      ].slice(0, 6);

  return {
    id: `local_analysis_${Date.now()}`,
    title: rawPrompt,
    category: dossier.primaryGroup?.label
      ? `${dossier.primaryGroup.label} ${analysisMode === 'deep' ? 'Deep Dive' : 'Analysis'}`
      : category || (analysisMode === 'deep' ? 'Deep Scouting & Cap Synthesis' : 'Scouting & Cap Analysis'),
    modelUsed: finalModel,
    analysisMode,
    useGoogleSearch,
    thinkingLevel:
      synthThinkingLevel || resolveGeminiThinkingLevelLabel(finalModel, directThinkingLevel),
    qualityPriority: analysisMode === 'deep' ? 'accuracy_over_latency' : 'balanced_speed',
    verifiedPasses: 1,
    createdAt: new Date().toISOString(),
    createdBy: prefs?.authorName || 'Josh',
    sourcesCited,
    markdown: verifiedMarkdown
  };
}

export async function generateOnDemandAutopodcast({
  topic,
  durationMinutes,
  format,
  appData,
  prefs,
  onProgress,
  thinkingLevel
}) {
  const rawTopic = String(topic || '').trim();
  if (!rawTopic) throw new Error('Please enter or select a podcast topic.');
  if (!hasLiveAiConnection(prefs)) {
    throw createMissingGeminiKeyError();
  }

  // Live Auto Pod defaults to Gemini 4 Hydrogen `HIGH` (~40–55% faster script synthesis ahead of Studio TTS)
  const effectiveThinkingLevel =
    String(thinkingLevel || LIVE_INTERACTIVE_GEMINI_THINKING_LEVEL).trim().toUpperCase() === 'XHIGH'
      ? 'XHIGH'
      : 'HIGH';

  const cleanTopic = normalizeDisplayTopic(rawTopic) || rawTopic;
  const mins = Math.max(2, Math.min(20, Number(durationMinutes || 3)));
  const solo = format === 'solo';

  const modelInfo = resolveActiveHighQualityModelLabel(appData, prefs);
  const waitEst = estimateGenerationWait({
    kind: 'podcast',
    durationMinutes: mins,
    prefs,
    appData
  });
  const rosterPlayers = appData?.roster?.players || [];
  const isTradeTopic = /\b(trade|deadline|seller|buyer|target|acquire|rental)\b/i.test(cleanTopic);
  const liveSnapshot = buildAuthoritativeLiveContextSnapshot(appData, {
    compactForDossier: true,
    includeTradeMatrix: isTradeTopic
  });
  const groundingRules = buildLiveGroundingSystemPrompt(appData);
  const baseUrl = String(prefs?.workerBaseUrl || '').trim().replace(/\/+$/, '');

  const tracker = createPipelineStageTracker({
    kind: 'podcast',
    stages: PODCAST_PIPELINE_STAGES,
    durationMinutes: mins,
    solo,
    topicLabel: cleanTopic,
    // Cloud Worker runs Script + R2 TTS inside one HTTP request; Direct Browser enters Stage 3 explicitly when TTS starts
    allowAutoStage3: Boolean(baseUrl),
    waitEst,
    initialModelLabel: modelInfo.displayLabel,
    onProgress
  });
  tracker.emitInitial();

  try {
    // =========================================================================
    // Cloud Worker Transport (`prefs.workerBaseUrl`)
    // =========================================================================
    const activeTeamPodCloud = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
    if (baseUrl) {
      const liveSearchItems = await fetchLiveTopicSignals(cleanTopic, activeTeamPodCloud);
      const dossier = compileDeepResearchDossier({
        query: cleanTopic,
        appData,
        liveSearchItems
      });

      const res = await fetchWithTimeout(
        `${baseUrl}/api/podcast?team=${encodeURIComponent(activeTeamPodCloud.abbr)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Group-Passcode': prefs?.groupPasscode || ''
          },
          body: JSON.stringify({
            teamAbbr: activeTeamPodCloud.abbr,
            topic: cleanTopic,
            durationMinutes: mins,
            format,
            author: prefs?.authorName || activeTeamPodCloud.brandName,
            deepResearchPass: false,
            verifyPass: false,
            thinkingLevel: effectiveThinkingLevel,
            qualityPriority: 'accuracy_over_latency',
            systemPrompt: groundingRules,
            researchDossier: dossier.dossierSummaryText,
            contextSummary: `${dossier.dossierSummaryText}\n\n${liveSnapshot}`
          })
        },
        150000
      );
      const json = await parseJsonResponseOrThrow(res);
      if (!res.ok) {
        throw new Error(json.error || `Worker HTTP ${res.status}`);
      }
      const cloudEp = json.episode;
      if (cloudEp && Array.isArray(cloudEp.transcript)) {
        const oppCtxPodCloud = collectOpponentRosterContext(appData?.scheduleMatchup?.upcomingMatchup, appData);
        cloudEp.transcript = cloudEp.transcript.map(seg => ({
          ...seg,
          text: repairHallucinatedTeamRecordsInText(
            sanitizeHallucinatedRosterText(seg.text || '', rosterPlayers, {
              team: activeTeamPodCloud,
              departedPlayers: appData?.roster?.departedPlayers || [],
              opponentPlayers: oppCtxPodCloud.opponentPlayers,
              opponentAbbr: oppCtxPodCloud.opponentAbbr
            }),
            appData
          )
        }));
      }

      await tracker.ensureMinimumVisualStageDwell(420);
      tracker.enterStage2();
      await tracker.ensureMinimumVisualStageDwell(800);

      if (cloudEp && !cloudEp.audioUrl && Array.isArray(cloudEp.transcript) && cloudEp.transcript.length > 0) {
        tracker.enterStage3({
          ttsPct: 12,
          msg: 'Step 3 of 3: Converting verified script into studio Stereo podcast audio…',
          detail: 'Rendering natural multi-speaker studio voices.'
        });
        const rendered = await synthesizeTurnsWithKokoroWorker(
          cloudEp.id,
          cloudEp.transcript,
          info => {
            tracker.updateStage3Progress({
              subPercent: Number(info.subPercent || 15),
              msg: 'Step 3 of 3: Converting script into studio podcast audio…',
              detail: info.detail
            });
          }
        );
        cloudEp.audioUrl = rendered.audioUrl;
        cloudEp.durationSec = rendered.durationSec;
        cloudEp.transcript = rendered.transcript;
      } else {
        tracker.enterStage3({
          ttsPct: 96,
          msg: 'Step 3 of 3: Studio podcast mastered & ready to play!',
          detail: 'Gemini NotebookLM multi-speaker audio verified and indexed.'
        });
        await tracker.ensureMinimumVisualStageDwell(1150);
      }
      tracker.complete(
        'Podcast ready to play!',
        'Gemini NotebookLM multi-speaker audio verified and indexed.'
      );
      return cloudEp;
    }

    // =========================================================================
    // Direct Browser Gemini High-Thinking + Gemini NotebookLM Multi-Speaker TTS
    // =========================================================================
    const [conn, liveSearchItems] = await Promise.all([
      resolveDirectGeminiCascades(prefs),
      fetchLiveTopicSignals(cleanTopic, activeTeamPodCloud)
    ]);
    const activeBadge = formatActiveModelBadge(conn.bestModel, 'Accuracy-First');
    tracker.setModelLabel(activeBadge);

    const dossier = compileDeepResearchDossier({
      query: cleanTopic,
      appData,
      liveSearchItems
    });

    let parsedTurns = null;
    let scriptModelUsed = conn.bestModel;
    let scriptThinkingLevel = null;
    let groundingChips = [];

    try {
      const activeTeamPod = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
      // Unified High-Thinking + Google Search Grounding script synthesis (~12–25s on Hydrogen HIGH, spanning Stage 1 -> Stage 2)
      const stage2Draft = await callGeminiDirectWithCascade({
        apiBase: conn.apiBase,
        key: conn.key,
        cascade: conn.cascade,
        systemInstructionText: `${getNotebookLmStage2SystemPrompt(activeTeamPod, appData?.meta?.coaches)}\n\n${groundingRules}`,
        userText: buildStage2NotebookLmScriptPrompt({
          topic: cleanTopic,
          durationMinutes: mins,
          format: solo ? 'solo' : 'two_host',
          researchMemo: dossier.dossierSummaryText,
          liveContextSnapshot: liveSnapshot,
          team: activeTeamPod
        }),
        useGoogleSearch: true,
        temperature: 0.3,
        preferredThinkingLevel: effectiveThinkingLevel
      });

      if (prefs && typeof prefs === 'object' && stage2Draft.modelUsed) {
        prefs.verifiedGeminiModel =
          discoveredCascadeByKey.get(`${conn.apiBase}:${conn.key}`)?.bestModel || stage2Draft.modelUsed;
      }
      groundingChips = stage2Draft.groundingChips || [];
      parsedTurns = parseJsonTurnsSafe(stage2Draft.text);
      scriptModelUsed = stage2Draft.modelUsed;
      scriptThinkingLevel = stage2Draft.thinkingLevelUsed || null;
    } catch (err) {
      if (!isGeminiQuotaExhaustedError(err)) {
        throw err;
      }
      tracker.enterStage2(
        `Step 2 of 3: Google AI Studio Free-Tier quota reached — building ${mins}-min NotebookLM script from live dossier…`,
        `Synthesizing verified ${solo ? 'solo briefing' : 'Marcus & Elena studio dialogue'} from 88-player ledger, EPA & beat wire.`,
        formatActiveModelBadge(conn.bestModel, 'Deep Dossier Engine')
      );
      parsedTurns = buildNotebookLmPodcastScript({
        query: cleanTopic,
        durationMinutes: mins,
        format: solo ? 'solo' : 'two_host',
        appData,
        dossier
      });
      scriptModelUsed = `${conn.bestModel}-dossier-fallback`;
    }

    if (!parsedTurns || parsedTurns.length === 0) {
      parsedTurns = buildNotebookLmPodcastScript({
        query: cleanTopic,
        durationMinutes: mins,
        format: solo ? 'solo' : 'two_host',
        appData,
        dossier
      });
    }

    // Ensure Stage 1 & Stage 2 both show cleanly even when mock/cached LLM resolves rapidly
    await tracker.ensureMinimumVisualStageDwell(400);
    tracker.enterStage2();
    await tracker.ensureMinimumVisualStageDwell(780);

    const activeTeamPodEnd = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
    const oppCtxPodEnd = collectOpponentRosterContext(appData?.scheduleMatchup?.upcomingMatchup, appData);
    const sanitizedTurns = parsedTurns
      .map(t => ({
        speaker: solo ? 'Marcus' : t?.speaker === 'Elena' ? 'Elena' : 'Marcus',
        text: repairHallucinatedTeamRecordsInText(
          sanitizeHallucinatedRosterText(String(t?.text || '').trim(), rosterPlayers, {
            team: activeTeamPodEnd,
            departedPlayers: appData?.roster?.departedPlayers || [],
            opponentPlayers: oppCtxPodEnd.opponentPlayers,
            opponentAbbr: oppCtxPodEnd.opponentAbbr
          }),
          appData
        )
      }))
      .filter(t => t.text.length > 0);

    // STAGE 3: Convert Script to Podcast via Single-Pass Gemini Native Multi-Speaker NotebookLM TTS (`Puck` + `Aoede`)
    const episodeId = `custom_ep_${Date.now()}`;
    tracker.enterStage3({
      ttsPct: 10,
      msg: 'Step 3 of 3: Converting script to podcast (Gemini NotebookLM Studio Voices)…',
      detail: `Synthesizing smooth multi-speaker studio dialogue (${solo ? 'Charon' : 'Puck & Aoede'}).`,
      badge: formatActiveModelBadge(scriptModelUsed, 'NotebookLM TTS')
    });

    let renderedAudio = null;
    try {
      renderedAudio = await synthesizeWithGeminiNotebookLmTts({
        apiBase: conn.apiBase,
        key: conn.key,
        ttsCascade: conn.ttsCascade,
        episodeId,
        turns: sanitizedTurns,
        solo,
        onProgress: info => {
          tracker.updateStage3Progress({
            subPercent: Number(info.subPercent || 14),
            msg: 'Step 3 of 3: Recording Gemini NotebookLM studio podcast…',
            detail: info.detail || 'Synthesizing conversational studio voices…',
            badge: formatActiveModelBadge(scriptModelUsed, 'NotebookLM TTS')
          });
        }
      });
    } catch (ttsErr) {
      if (!isGeminiQuotaExhaustedError(ttsErr)) {
        throw ttsErr;
      }
      renderedAudio = await synthesizeTurnsWithKokoroWorker(episodeId, sanitizedTurns, info => {
        tracker.updateStage3Progress({
          subPercent: Number(info.subPercent || 12),
          msg: 'Step 3 of 3: Converting script to Kokoro-82M human podcast audio…',
          detail: info.detail || 'Synthesizing Kokoro-82M human voices…',
          badge: formatActiveModelBadge(scriptModelUsed, 'Kokoro-82M')
        });
      });
    }

    await tracker.ensureMinimumVisualStageDwell(1150);
    tracker.complete(
      'Podcast ready to play!',
      `Mastered 2-channel Stereo WAV (${Math.floor(renderedAudio.durationSec / 60)}m ${renderedAudio.durationSec % 60}s).`
    );

    const sourceLinks = [
      ...groundingChips.filter(c => c.url),
      { label: 'nflverse EPA & PBP', url: 'https://github.com/nflverse/nflverse-data/releases' },
      { label: `OverTheCap ${activeTeamPodEnd.nickname}`, url: `https://overthecap.com/salary-cap/${activeTeamPodEnd.otcSlug}` },
      { label: `ESPN ${activeTeamPodEnd.nickname} Coverage`, url: `https://www.espn.com/nfl/team/_/name/${activeTeamPodEnd.espnAbbr}/${activeTeamPodEnd.otcSlug}` }
    ].slice(0, 5);

    return {
      id: episodeId,
      title: cleanTopic,
      topic: cleanTopic,
      format: solo ? 'Solo Executive Briefing' : 'Two-Host Analytical Banter',
      presetLabel: `${mins}m On-Demand Pod`,
      modelUsed: scriptModelUsed,
      audioModelUsed: renderedAudio.audioModelUsed,
      thinkingLevel:
        scriptThinkingLevel ||
        resolveGeminiThinkingLevelLabel(scriptModelUsed, effectiveThinkingLevel),
      qualityPriority: 'accuracy_over_latency',
      createdBy: prefs?.authorName || 'Josh',
      createdAt: new Date().toISOString(),
      audioUrl: renderedAudio.audioUrl,
      durationSec: renderedAudio.durationSec,
      sourceLinks,
      transcript: renderedAudio.transcript
    };
  } finally {
    tracker.stop();
  }
}

/* ==========================================================================
   1/Day Live Gemini 4 Hydrogen (XHIGH) Matchup Intel (Strictly <= 1 Credit / PT Day)
   ========================================================================== */
const DAILY_MATCHUP_CACHE_KEY = 'joshal_49ers_daily_matchup_v6';
const DAILY_MATCHUP_ATTEMPT_KEY = 'joshal_49ers_daily_matchup_attempt_v6';
const LEGACY_DAILY_MATCHUP_ATTEMPT_KEY = 'joshal_49ers_daily_matchup_attempt_v5';

const DAILY_MATCHUP_INTERRUPTED_COOLDOWN_MS = 2 * 60_000;
const DAILY_MATCHUP_RETRY_COOLDOWN_MS = 10 * 60_000;
const DAILY_MATCHUP_LONG_COOLDOWN_MS = 45 * 60_000;
const DAILY_MATCHUP_KV_RECHECK_MS = 2 * 60_000;
const DAILY_MATCHUP_MAX_RETRIES_PER_DAY = 4;

function getDailyMatchupCacheKey(teamInput = null) {
  const team = resolveTeamConfig(teamInput || getActiveTeamConfig());
  return team.abbr === 'SF' ? DAILY_MATCHUP_CACHE_KEY : `joshal_${team.slug}_daily_matchup_v6`;
}

function getDailyMatchupAttemptKey(teamInput = null) {
  const team = resolveTeamConfig(teamInput || getActiveTeamConfig());
  return team.abbr === 'SF' ? DAILY_MATCHUP_ATTEMPT_KEY : `joshal_${team.slug}_daily_matchup_attempt_v6`;
}

function clearLegacyDailyMatchupAttemptKey(teamInput = null) {
  const team = resolveTeamConfig(teamInput || getActiveTeamConfig());
  safeDeleteLocalKey(
    team.abbr === 'SF' ? LEGACY_DAILY_MATCHUP_ATTEMPT_KEY : `joshal_${team.slug}_daily_matchup_attempt_v5`
  );
}

function isMatchupIntelSynthesisCoolingDown(attempt, attemptId, nowMs = Date.now()) {
  if (!attempt || attempt.attemptId !== attemptId) return false;
  if (attempt.succeeded === true) return true;
  // Ignore legacy v5-style attempt records that lacked `completedWithoutAi`
  if (typeof attempt.completedWithoutAi !== 'boolean') return false;
  const attemptedMs = Date.parse(attempt.attemptedAt || '');
  if (!Number.isFinite(attemptedMs)) return false;
  if (attempt.completedWithoutAi === false) {
    // Tab/PWA suspended or closed mid-flight without finishing: short cooldown instead of a 24h poison lock
    return nowMs - attemptedMs < DAILY_MATCHUP_INTERRUPTED_COOLDOWN_MS;
  }
  const failCount = Math.max(1, Number(attempt.failCount) || 1);
  if (failCount >= DAILY_MATCHUP_MAX_RETRIES_PER_DAY) return true;
  const cooldownMs =
    failCount >= 3 ? DAILY_MATCHUP_LONG_COOLDOWN_MS : DAILY_MATCHUP_RETRY_COOLDOWN_MS;
  return nowMs - attemptedMs < cooldownMs;
}

function collectOpponentRosterContext(umInput = null, appData = null) {
  const um = umInput || appData?.scheduleMatchup?.upcomingMatchup || {};
  const oppAbbr = String(um?.oppAbbr || '').toUpperCase().trim();
  const oh = um?.opponentHealth || {};
  const names = [];
  const seen = new Set();
  const addName = raw => {
    const s = String(raw || '').trim();
    if (!s) return;
    const k = s.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    names.push(s);
  };
  for (const list of [oh.activeRoster, oh.keyStartersHealthy, oh.injuryReport, oh.irReserve]) {
    for (const p of Array.isArray(list) ? list : []) {
      addName(typeof p === 'string' ? p : p?.name || p?.player);
    }
  }
  for (const unit of Array.isArray(um?.opponentDepthChart?.units) ? um.opponentDepthChart.units : []) {
    for (const row of Array.isArray(unit?.rows) ? unit.rows : []) {
      for (const slot of Array.isArray(row?.chain) ? row.chain : Array.isArray(row?.baselineChain) ? row.baselineChain : []) {
        addName(slot?.name || slot?.player);
      }
    }
  }
  return { opponentPlayers: names, opponentAbbr: oppAbbr };
}

function buildCompactGroundingContextPayload(appData = null, umInput = null) {
  const rosterPlayers = Array.isArray(appData?.roster?.players) ? appData.roster.players : [];
  const activeRosterNames = rosterPlayers
    .filter(p => p?.name && (!p.rosterBucket || p.rosterBucket === 'active' || p.rosterBucket === 'ir'))
    .slice(0, 85)
    .map(p => (p.position ? { name: p.name, position: p.position } : p.name));
  const departedPlayers = (Array.isArray(appData?.roster?.departedPlayers) ? appData.roster.departedPlayers : [])
    .slice(0, 50)
    .map(dp => (typeof dp === 'string' ? dp : dp?.name ? { name: dp.name, position: dp.position || '' } : null))
    .filter(Boolean);
  const oppCtx = collectOpponentRosterContext(umInput || appData?.scheduleMatchup?.upcomingMatchup, appData);
  return {
    activeRosterNames,
    departedPlayers,
    opponentRosterNames: oppCtx.opponentPlayers.slice(0, 70)
  };
}

const DIRECT_FLASH_LITE_CASCADE = Object.freeze(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);

async function invokeDirectFlashLiteJson({
  apiBase,
  key,
  systemPrompt,
  userPrompt,
  responseSchema = null,
  timeoutMs = 9000
}) {
  if (!apiBase || !key) return null;
  for (const model of DIRECT_FLASH_LITE_CASCADE) {
    const url = `${apiBase}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    const payload = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      generationConfig: {
        temperature: 0.05,
        maxOutputTokens: 4096,
        responseMimeType: 'application/json',
        ...(responseSchema ? { responseSchema } : {})
      },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }]
    };
    try {
      const res = await fetchPostJsonWithTimeout(url, payload, timeoutMs);
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      const rawText = (data?.candidates?.[0]?.content?.parts || [])
        .filter(p => !p?.thought && typeof p?.text === 'string')
        .map(p => p.text)
        .join('')
        .trim();
      if (rawText) return { rawText, modelUsed: model };
    } catch {
      continue;
    }
  }
  return null;
}

export function getPacificDateKey(nowMs = Date.now()) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(nowMs));
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
}

function safeReadLocalJson(storageKey) {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function safeWriteLocalJson(storageKey, value) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(storageKey, JSON.stringify(value));
  } catch {}
}

function extractBalancedJsonObject(rawText = '') {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return null;
  try {
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) return direct;
  } catch {}

  let startIdx = cleaned.indexOf('{');
  while (startIdx >= 0) {
    let depth = 0;
    let inStr = false;
    let escCh = false;
    for (let i = startIdx; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (inStr) {
        if (escCh) escCh = false;
        else if (ch === '\\') escCh = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          try {
            const obj = JSON.parse(cleaned.slice(startIdx, i + 1));
            if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
          } catch {}
          break;
        }
      }
    }
    startIdx = cleaned.indexOf('{', startIdx + 1);
  }
  return null;
}

export function formatBriefVenueString(venue) {
  if (!venue) return '';
  if (typeof venue === 'string') return venue.trim();
  if (typeof venue === 'object') {
    const name = String(venue.name || venue.fullName || '').trim();
    const city = String(venue.city || '').trim();
    if (name && city && !name.toLowerCase().includes(city.toLowerCase())) {
      return `${name} (${city})`;
    }
    return name || city || '';
  }
  return '';
}

export function resolveNextUpcomingGameForBrief(appData, completedTargetGame = null) {
  const m = appData?.meta || {};
  const um = appData?.scheduleMatchup?.upcomingMatchup || {};
  const sched = Array.isArray(appData?.scheduleMatchup?.schedule) ? appData.scheduleMatchup.schedule : [];
  const activeTeam = resolveTeamConfig(m.teamAbbr || m.teamSlug || getActiveTeamConfig());
  const compWk = completedTargetGame ? Number(completedTargetGame.week || 0) : 0;
  const compId = completedTargetGame?.id ? String(completedTargetGame.id) : '';
  const umMatchesCompleted = Boolean(
    completedTargetGame &&
      ((compId && um.gameId && String(um.gameId) === compId) ||
        (compWk > 0 && Number(um.week || 0) <= compWk) ||
        um.completed === true)
  );
  const nextSched =
    sched.find(
      g =>
        g &&
        !g.completed &&
        !g.isByeWeek &&
        (compWk <= 0 || Number(g.week || 0) > compWk) &&
        (!compId || String(g.id || '') !== compId)
    ) || null;

  if (umMatchesCompleted && nextSched) {
    const dt = nextSched.dateIso ? new Date(nextSched.dateIso) : null;
    const tz = activeTeam.timezone || 'America/Los_Angeles';
    const tzShort =
      tz === 'America/Los_Angeles'
        ? 'PT'
        : tz === 'America/New_York' || tz === 'America/Detroit'
          ? 'ET'
          : tz === 'America/Chicago'
            ? 'CT'
            : tz === 'America/Denver'
              ? 'MT'
              : 'ET';
    const kickoffDisplay =
      dt && !Number.isNaN(dt.getTime())
        ? `${dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: tz })} • ${dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz })} ${tzShort}`
        : nextSched.statusDetail || '';
    const venueStr = formatBriefVenueString(nextSched.venue);
    const isMexicoCity = Boolean(
      nextSched.venue?.isInternational && /mexico/i.test(`${nextSched.venue?.city || ''} ${nextSched.venue?.country || ''} ${venueStr}`)
    );
    return {
      week: Number(nextSched.week) || Number(m.currentWeek) || compWk + 1,
      oppAbbr: String(nextSched.opponent?.abbr || '').toUpperCase(),
      oppName: nextSched.opponent?.name || nextSched.opponent?.abbr || 'Opponent',
      oppRecord: nextSched.opponent?.record || '',
      homeAway: nextSched.homeAway || 'home',
      kickoffIso: nextSched.dateIso || nextSched.kickoffIso || '',
      kickoffDisplay,
      venue: venueStr,
      isMexicoCity
    };
  }

  const venueStr = formatBriefVenueString(um.venue);
  const matchedSched =
    sched.find(g => g && ((um.gameId && String(g.id) === String(um.gameId)) || Number(g.week) === Number(um.week))) ||
    nextSched;
  const isMexicoCity = Boolean(
    (matchedSched?.venue?.isInternational || um.venue?.isInternational) &&
      /mexico/i.test(`${matchedSched?.venue?.city || ''} ${matchedSched?.venue?.country || ''} ${venueStr}`)
  );
  return {
    week: Number(um.week || m.currentWeek || '') || '',
    oppAbbr: String(um.oppAbbr || '').toUpperCase(),
    oppName: um.oppName || um.oppAbbr || 'Opponent',
    oppRecord: um.oppRecord || '',
    homeAway: um.homeAway || 'home',
    kickoffIso: um.kickoffIso || um.dateIso || matchedSched?.dateIso || matchedSched?.kickoffIso || '',
    kickoffDisplay: um.kickoffDisplay || '',
    venue: venueStr,
    isMexicoCity
  };
}

export function buildDailyMatchupIntelPrompt(appData) {
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || appData?.meta?.teamSlug || getActiveTeamConfig());
  const coaches = getTeamCoaches(activeTeam, appData?.meta?.coaches);
  const teamAbbr = activeTeam.abbr || 'SF';
  const teamFull = activeTeam.fullName || 'San Francisco 49ers';
  const teamNick = activeTeam.nickname || '49ers';
  const teamCity = activeTeam.city || 'San Francisco';
  const um = appData?.scheduleMatchup?.upcomingMatchup || {};
  const tsUnits = appData?.scheduleMatchup?.teamStats?.units || [];
  const oppAbbr = String(um.oppAbbr || 'OPP').toUpperCase();
  const oppName = um.oppName || oppAbbr;
  const sfPr = (appData?.health?.practiceReport || [])
    .slice(0, 10)
    .map(p => `${p.name} (${p.position}, ${p.injuryType}: ${p.playBadgeLabel})`)
    .join('; ');
  const oppInjList = um.opponentHealth?.injuryReport || [];
  const oppIrList = um.opponentHealth?.irReserve || [];
  const oppHealthyList = um.opponentHealth?.keyStartersHealthy || [];
  const oppActiveRoster = um.opponentHealth?.activeRoster || [];

  const oppInj = oppInjList
    .slice(0, 12)
    .map(
      p =>
        `${p.name} (${p.depthSlot || p.position}, ${p.injuryType}: ${p.playBadgeLabel}${p.snapPct != null ? `, ${p.snapPct}% snaps` : ''}${p.statLine2026 ? ` — ${p.statLine2026}` : ''})`
    )
    .join('; ');
  const oppHealthy = oppHealthyList
    .map(
      p =>
        `${p.name} (${p.depthSlot || p.position}${p.jersey != null ? ` #${p.jersey}` : ''}${p.snapPct != null ? `, ${p.snapPct}% snaps` : ''}${p.statLine2026 ? ` — ${p.statLine2026}` : ''})`
    )
    .join('; ');

  // Build explicit Opponent Position-by-Position Depth Hierarchy (merging healthy starters, active rotation, injury report & IR)
  // so the model ALWAYS sees WR1 / RB1 / QB1 / TE1 / Pass-Rush #1 alongside injured depth players!
  const normKey = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const oppMergedByKey = new Map();
  for (const p of oppActiveRoster) {
    const k = normKey(p.name);
    if (k) oppMergedByKey.set(k, { ...p, availTag: 'Active' });
  }
  for (const p of oppHealthyList) {
    const k = normKey(p.name);
    if (k) oppMergedByKey.set(k, { ...(oppMergedByKey.get(k) || {}), ...p, isStarter: true, availTag: 'Active' });
  }
  for (const p of oppInjList) {
    const k = normKey(p.name);
    if (k) {
      oppMergedByKey.set(k, {
        ...(oppMergedByKey.get(k) || {}),
        ...p,
        availTag: `${p.injuryType || 'Injured'}: ${p.playBadgeLabel || p.gameStatus || 'Questionable'}`
      });
    }
  }
  for (const p of oppIrList) {
    const k = normKey(p.name);
    if (k && !oppMergedByKey.has(k) && ((p.snapPct || 0) >= 35 || p.statLine2026 || p.depthSlot)) {
      oppMergedByKey.set(k, {
        ...p,
        availTag: `IR (${p.injuryType || 'Injured'}): ${p.playBadgeLabel || '0% • IR'}`
      });
    }
  }

  const slotRankOrder = p => {
    const ds = String(p.depthSlot || '');
    if (/^(?:QB1|RB1|WR1|WR2|WR3|TE1|LT|LG|C|RG|RT|LDE|RDE|LDT|RDT|WLB|MLB|SLB|LCB|RCB|FS|SS|NB)$/.test(ds)) {
      const n = ds.match(/(\d)$/)?.[1];
      return n ? Number(n) : 1;
    }
    return p.isStarter ? 1.5 : 4;
  };
  const formatOppGroupLine = (label, posSet, limit = 5) => {
    const matches = [...oppMergedByKey.values()]
      .filter(p => posSet.has(String(p.position || '').toUpperCase()))
      .filter(p => p.isStarter || p.depthSlot || (p.snapPct || 0) >= 25 || p.statLine2026 || p.availTag !== 'Active')
      .sort((a, b) => slotRankOrder(a) - slotRankOrder(b) || (b.snapPct ?? 0) - (a.snapPct ?? 0))
      .slice(0, limit);
    if (matches.length === 0) return null;
    const formatted = matches
      .map(
        p =>
          `${p.depthSlot || p.position} ${p.name}${p.jersey != null ? ` #${p.jersey}` : ''} [${p.availTag}${p.snapPct != null ? `, ${p.snapPct}% snaps` : ''}${p.statLine2026 ? ` — ${p.statLine2026}` : ''}]`
      )
      .join('; ');
    return `  • ${label}: ${formatted}`;
  };
  const oppDepthSummary = [
    formatOppGroupLine('QBs', new Set(['QB']), 3),
    formatOppGroupLine('RBs', new Set(['RB', 'FB']), 3),
    formatOppGroupLine('WRs (ordered WR1 -> depth)', new Set(['WR']), 6),
    formatOppGroupLine('TEs', new Set(['TE']), 3),
    formatOppGroupLine('Starting OL', new Set(['OT', 'T', 'G', 'OG', 'C', 'OL']), 6),
    formatOppGroupLine('DL & Edge Rush', new Set(['DE', 'DT', 'NT', 'DL', 'OLB', 'EDGE']), 6),
    formatOppGroupLine('Linebackers & Secondary', new Set(['LB', 'ILB', 'MLB', 'CB', 'S', 'FS', 'SS', 'DB']), 7)
  ]
    .filter(Boolean)
    .join('\n');

  const unitBenchmarks = tsUnits
    .map(u => {
      const rows = [...(u.coreRows || []), ...(u.expandedGroups || []).flatMap(g => g.rows || [])];
      const top = rows
        .slice(0, 8)
        .map(r => {
          const us = (r.leaderboard || []).find(x => x.team === teamAbbr);
          const op = (r.leaderboard || []).find(x => x.team === oppAbbr);
          return `${r.label}: ${teamAbbr} ${us?.disp || '—'} (#${us?.rank || '—'}) vs ${oppAbbr} ${op?.disp || '—'} (#${op?.rank || '—'})`;
        })
        .join(' | ');
      return `[${u.shortLabel}] ${top}`;
    })
    .join('\n');

  const activeSfStars = (appData?.roster?.players || [])
    .filter(p => (p.rosterBucket || 'active') === 'active' && (p.primarySnapPct || 0) >= 50)
    .slice(0, 18)
    .map(p => {
      const st = p.stats2026 || {};
      const statBits = [];
      const fmtSigned = (n, d = 1) => {
        const v = Number(n || 0);
        return `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;
      };
      if (st.passing?.attempts > 20) {
        statBits.push(
          `${st.passing.yards} pass yds, ${st.passing.tds} TD, ${fmtSigned(st.passing.epa)} EPA, ${fmtSigned(st.passing.cpoe)}% CPOE, ${Number(st.passing.qbr || 0).toFixed(1)} QBR`
        );
      }
      if (st.rushing?.carries > 20) {
        statBits.push(`${st.rushing.yards} rush yds, ${st.rushing.tds} TD, ${fmtSigned(st.rushing.epa)} EPA`);
      }
      if (st.receiving?.receptions >= 12) {
        statBits.push(`${st.receiving.receptions} rec, ${st.receiving.yards} yds, ${st.receiving.tds} TD, ${fmtSigned(st.receiving.epa)} EPA`);
      }
      if ((st.defense?.sacks || 0) > 0 || (st.defense?.ints || 0) > 0 || (st.defense?.totalTackles || 0) >= 25) {
        statBits.push(
          `${st.defense.totalTackles || 0} tkl, ${st.defense.sacks || 0} sk, ${st.defense.qbHits || 0} QBH, ${st.defense.ints || 0} INT, ${st.defense.passDefended || 0} PD`
        );
      }
      return `${p.name} (${p.position}${p.jersey != null ? ` #${p.jersey}` : ''}${statBits.length ? ` — ${statBits.join('; ')}` : ''})`;
    })
    .join('\n');

  const spreadCal = describeSpreadCalibration(um.betting?.spread || '', oppName, um.oppRecord || '', activeTeam);
  const balancedComparison = buildBalancedLeagueComparisonBlock(appData, { compact: true });
  const sameHcDc = coaches.hc && coaches.dc && coaches.hc.toLowerCase() === coaches.dc.toLowerCase();
  const ourLead = sameHcDc ? `HC/DC ${coaches.hc}` : `${coaches.hc} & DC ${coaches.dc}`;
  const oppStaffTitle = buildAuthoritativeOpponentStaffTitle(oppAbbr, oppName);
  const authoritativeHeadline = `${ourLead} vs. ${oppStaffTitle}`;
  const existingHeadline =
    um.coachingMatchup?.headline &&
    !hasCrossTeam49ersLeak(um.coachingMatchup.headline, activeTeam, oppAbbr) &&
    !hasCrossOpponentCoachLeak(um.coachingMatchup.headline, activeTeam, oppAbbr)
      ? um.coachingMatchup.headline
      : authoritativeHeadline;
  const ourStaffDesc = [coaches.hc, coaches.oc && coaches.oc !== coaches.hc ? `OC ${coaches.oc}` : '', `DC ${coaches.dc}`]
    .filter(Boolean)
    .join(', ');

  return [
    `DAILY_MATCHUP_INTEL_JSON — Synthesize today's impartial, two-sided All-22 film & situational preview for Week ${um.week || ''} ${teamFull} (${um.sfRecord || ''}) vs. ${oppName} (${um.oppRecord || ''}).`,
    `AUTHORITATIVE 2026 COACHING STAFFS (MANDATORY — NEVER SUBSTITUTE ANOTHER TEAM'S COACHES): ${teamAbbr}: ${ourStaffDesc} | ${oppAbbr} (${oppName}): ${oppStaffTitle}.`,
    `Current Coaching Headline to preserve/refine (keep exact authoritative HC/OC/DC names for BOTH teams): "${existingHeadline}"`,
    `Venue & Line: ${formatBriefVenueString(um.venue)} | Spread ${um.betting?.spread || '—'}, O/U ${um.betting?.overUnder || '—'}, ${um.betting?.restAdvantage || ''}`,
    `SPREAD & IMPARTIALITY CALIBRATION: ${spreadCal.guidanceLine}`,
    balancedComparison ? `LEAGUE-WIDE SYMMETRIC COMPARISON (BOTH SIDES' STRENGTHS & WEAKNESSES):\n${balancedComparison}` : '',
    `${teamNick} Injury Designations: ${sfPr || 'None'}`,
    `${oppAbbr} Injury Designations: ${oppInj || 'None'}`,
    `${oppAbbr} Healthy Starters: ${oppHealthy || 'See live roster'}`,
    `${oppAbbr} Depth-Chart Hierarchy & 2026 Production (GROUND TRUTH — respect WR1/RB1/QB1 order!):\n${oppDepthSummary || '  • See Healthy Starters & Injury Designations above'}`,
    `2026 Unit Rank Benchmarks:\n${unitBenchmarks}`,
    `Active 2026 ${teamNick} Starters & Verified Stats:\n${activeSfStars}`,
    '',
    'STRICT NON-OVERLAP & FAIR-AND-BALANCED EDITORIAL ARCHITECTURE (MANDATORY):',
    `0. OPPONENT DEPTH-CHART ACCURACY & IMPARTIAL TWO-SIDED CALIBRATION: Write like an objective national NFL scout—NEVER a ${teamNick} homer. Give full, substantive tactical credit to ${oppName}'s top-10 units, coaching scheme, and star players AND be candid about ${teamCity}'s bottom-half NFL rankings and injury vulnerabilities. Match your confidence strictly to the betting spread (${um.betting?.spread || 'TBD'}). Ground every opponent player ranking/role claim strictly in "${oppAbbr} Depth-Chart Hierarchy & 2026 Production" above—NEVER call injured WR2–WR4/depth players an opponent's "top wideouts" or "#1 option" when a healthy WR1/RB1 star starter with higher snap share/production is Active!`,
    '1. `coachingMatchup` = PURE COORDINATOR CHESS, SCHEME TENDENCIES & SITUATIONAL LEVERS ONLY (BOTH SIDELINES):',
    `   - ZERO active player names inside \`coachingMatchup.summary\` or \`coachingMatchup.bullets\`! Talk strictly about coaches/coordinators (${ourStaffDesc}, and opponent HC/OC/DC), personnel groupings (11/12/21 personnel, condensed splits), motion & coverage tendencies (pre-snap motion, play-action, spot-drop Cover 3, Tampa-2, two-high, Quarters, Cover 6, cloud-trap, hook/curl, curl/flat, between the hashes), run-scheme vs box math (gap-scheme, zone-read, counter, duo, A- and B-gaps, light boxes), and 3rd-down / red-zone / penalty / special-teams / game-script triggers backed by exact rankings for BOTH teams (explicitly detailing how ${oppName}'s top units can disrupt ${teamCity}, not just how ${teamAbbr} attacks).`,
    '   - `bullets` must have 4 items, each starting with a concrete 3-to-6-word tactical heading and colon (e.g., `"Pass-Game Efficiency & Coverage Shell Delta: Crisp 2-sentence two-sided coordinator analysis"` — NEVER write generic placeholder words like `"Subtopic"` or `"Heading"`). Bullet 1 MUST begin with `"Pass-Game Efficiency & Coverage Shell Delta:"`.',
    '2. `keyMatchupsMatrix` = 5 SPECIFIC PLAYER-VS-PLAYER / TRENCH SCOUTING BATTLES (HONEST, SYMMETRIC ADVANTAGES):',
    `   - Zero repetition of generic coordinator summaries! Put ALL specific ${teamNick} & opponent player names, 2026 player stats, injury/GTD leverage, and physical technique clashes here.`,
    `   - Each of the 5 objects MUST include: \`phaseTag\` (short 2-3 word label), \`unitMatchup\` ("${teamAbbr} Player(s) vs. ${oppAbbr} Player(s)"), \`advantage\` (strictly calibrated to the verified 32-team ranks & injuries—use balanced labels across BOTH sides such as "${teamAbbr} Edge", "${teamAbbr} Heavy Edge", "Strength vs. Strength", "Even Star Clash", "Even Trench Battle", "${oppAbbr} Edge", "${oppAbbr} Heavy Edge"; NEVER hand ${teamCity} lopsided edges where ${oppAbbr} holds superior unit ranks or healthier personnel!), \`sfPlayers\` (array of 1-3 exact ${teamNick} player full names), \`statComparison\` ("${teamAbbr}: <exact metric> | ${oppAbbr}: <exact metric>"), \`tacticalDetail\` (2 vivid, even-handed sentences on 1-on-1 leverage, technique, health & risk for both sides), and \`filmTell\` (1 concrete TV viewing tell starting without a prefix).`,
    '3. Output ONLY valid raw JSON matching: {"coachingMatchup":{"headline":"...","summary":"...","bullets":["..."]},"keyMatchupsMatrix":[{"phaseTag":"...","unitMatchup":"...","advantage":"...","sfPlayers":["..."],"statComparison":"...","tacticalDetail":"...","filmTell":"..."}]}.'
  ]
    .filter(Boolean)
    .join('\n');
}

export function parseAndSanitizeDailyMatchupIntel(rawTextOrObj, um = {}, rosterPlayers = [], options = {}) {
  const parsed =
    rawTextOrObj && typeof rawTextOrObj === 'object' && !Array.isArray(rawTextOrObj)
      ? rawTextOrObj
      : extractBalancedJsonObject(rawTextOrObj);
  if (!parsed) return null;

  const activeTeam = resolveTeamConfig(options?.team || getActiveTeamConfig());
  const oppAbbr = String(um?.oppAbbr || options?.oppAbbr || '').toUpperCase().trim();
  const cm = parsed.coachingMatchup;
  const km = parsed.keyMatchupsMatrix;
  if (!cm || typeof cm !== 'object' || !Array.isArray(cm.bullets) || cm.bullets.length < 3) {
    return null;
  }
  if (!Array.isArray(km) || km.length < 4) {
    return null;
  }

  const oppCtx = collectOpponentRosterContext(um, options?.appData || null);
  const effectiveOppPlayers = Array.isArray(options?.opponentPlayers)
    ? options.opponentPlayers
    : oppCtx.opponentPlayers;
  const cleanStr = s =>
    repairHallucinatedTeamRecordsInText(
      sanitizeHallucinatedRosterText(String(s || '').trim(), rosterPlayers, {
        team: activeTeam,
        departedPlayers: options?.departedPlayers || [],
        opponentPlayers: effectiveOppPlayers,
        opponentAbbr: oppAbbr || oppCtx.opponentAbbr,
        approvedExternalNames: options?.approvedExternalNames || []
      }),
      options?.appData || null
    );
  // For "Our Player(s) vs. Opponent Player(s)", only sanitize the active-team side (left of "vs.")
  // so former players currently starting for the opponent (e.g., KC LT Jaylon Moore) are NEVER replaced with our players!
  const cleanUnitMatchup = s => {
    const raw = String(s || '').trim();
    const vsSplit = raw.match(/^([\s\S]*?)(\s+vs\.?\s+)([\s\S]*)$/i);
    if (vsSplit) {
      return `${cleanStr(vsSplit[1])}${vsSplit[2]}${repairHallucinatedTeamRecordsInText(vsSplit[3].trim(), options?.appData || null)}`;
    }
    return cleanStr(raw);
  };
  const headline = cleanStr(cm.headline) || um.coachingMatchup?.headline || '';
  const summary = cleanStr(cm.summary);
  if (!headline || summary.length < 50) return null;

  const bullets = cm.bullets
    .map(b => stripLiteralBoldSubtopicPrefix(cleanStr(b)))
    .filter(b => b.length >= 35)
    .slice(0, 5);
  if (bullets.length < 3) return null;

  const combinedCoachText = [headline, summary, ...bullets].join(' ');
  if (
    hasCrossTeam49ersLeak(combinedCoachText, activeTeam, oppAbbr) ||
    hasCrossOpponentCoachLeak(combinedCoachText, activeTeam, oppAbbr)
  ) {
    return null;
  }

  const matrix = km
    .map(item => {
      if (!item || typeof item !== 'object') return null;
      const unitMatchup = cleanUnitMatchup(item.unitMatchup);
      const tacticalDetail = cleanStr(item.tacticalDetail);
      if (!unitMatchup || tacticalDetail.length < 35) return null;
      const rowText = `${unitMatchup} ${tacticalDetail} ${item.filmTell || ''}`;
      if (hasCrossTeam49ersLeak(rowText, activeTeam, oppAbbr) || hasCrossOpponentCoachLeak(rowText, activeTeam, oppAbbr)) {
        return null;
      }
      return {
        phaseTag: cleanStr(item.phaseTag || ''),
        unitMatchup,
        advantage: cleanStr(item.advantage || 'Even Matchup'),
        sfPlayers: Array.isArray(item.sfPlayers)
          ? item.sfPlayers.map(n => cleanStr(n)).filter(Boolean).slice(0, 3)
          : [],
        statComparison: cleanStr(item.statComparison || ''),
        tacticalDetail,
        filmTell: cleanStr(item.filmTell || '').replace(/^(?:broadcast\s+tell|film\s+tell|tv\s+tell)\s*:\s*/i, '')
      };
    })
    .filter(Boolean)
    .slice(0, 5);

  if (matrix.length < 4) return null;

  return {
    coachingMatchup: { headline, summary, bullets },
    keyMatchupsMatrix: matrix
  };
}

export function hydrateCachedDailyMatchupIntel(appData, nowMs = Date.now()) {
  const um = appData?.scheduleMatchup?.upcomingMatchup;
  if (!um || !um.week || !um.oppAbbr || Boolean(um.completed)) return false;
  const umKoMs = um.dateIso || um.kickoffIso ? Date.parse(um.dateIso || um.kickoffIso) : NaN;
  if (Number.isFinite(umKoMs) && nowMs >= umKoMs + 3.25 * 3_600_000) return false;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const oppAbbr = String(um.oppAbbr).toUpperCase();
  const seasonYear = Number(appData?.meta?.seasonYear || 2026);
  const baseScope = `${seasonYear}:wk${um.week}:${oppAbbr}`;
  const scopeId = activeTeam.abbr === 'SF' ? baseScope : `${activeTeam.abbr}:${baseScope}`;
  const cacheKey = getDailyMatchupCacheKey(activeTeam);
  const cached = safeReadLocalJson(cacheKey);
  if (!cached || cached.scopeId !== scopeId || !cached.coachingMatchup || !cached.keyMatchupsMatrix) {
    return false;
  }
  const cachedCoachText = [
    cached.coachingMatchup?.headline,
    cached.coachingMatchup?.summary,
    ...(cached.coachingMatchup?.bullets || [])
  ].join(' ');
  if (
    hasCrossTeam49ersLeak(cachedCoachText, activeTeam, oppAbbr) ||
    hasCrossOpponentCoachLeak(cachedCoachText, activeTeam, oppAbbr)
  ) {
    safeDeleteLocalKey(cacheKey);
    return false;
  }
  // Only overlay if cached date is >= upstream aiMatchupMeta date
  const upstreamDate = String(um.aiMatchupMeta?.datePt || '');
  if (upstreamDate && cached.datePt && cached.datePt < upstreamDate) {
    return false;
  }
  const alreadyApplied =
    Boolean(um.aiMatchupMeta?.datePt) &&
    !um.coachingMatchup?.isDeterministicFallback &&
    um.aiMatchupMeta.datePt === cached.datePt &&
    Number(um.aiMatchupMeta.week) === Number(um.week) &&
    String(um.aiMatchupMeta.oppAbbr || '').toUpperCase() === oppAbbr &&
    um.coachingMatchup?.summary === cached.coachingMatchup?.summary &&
    Array.isArray(um.keyMatchupsMatrix) &&
    um.keyMatchupsMatrix.length === cached.keyMatchupsMatrix.length;
  um.coachingMatchup = cached.coachingMatchup;
  um.keyMatchupsMatrix = cached.keyMatchupsMatrix;
  um.aiMatchupMeta = {
    datePt: cached.datePt,
    generatedDatePt: cached.generatedDatePt || cached.datePt,
    ...(cached.slot ? { slot: cached.slot } : {}),
    ...(cached.generatedAt ? { generatedAt: cached.generatedAt } : {}),
    week: um.week,
    oppAbbr,
    source: cached.source || 'live-gemini-daily'
  };
  return !alreadyApplied;
}

function isUpcomingMatchupActiveForIntel(um, nowMs = Date.now()) {
  const oppAbbr = String(um?.oppAbbr || '').toUpperCase().trim();
  const umKoMs = um?.dateIso || um?.kickoffIso ? Date.parse(um.dateIso || um.kickoffIso) : NaN;
  const umElapsedFinished = Number.isFinite(umKoMs) && nowMs >= umKoMs + 3.25 * 3_600_000;
  return Boolean(
    um &&
      um.week &&
      oppAbbr &&
      oppAbbr !== 'BYE' &&
      oppAbbr !== 'TBD' &&
      !um.isTbd &&
      !um.completed &&
      !umElapsedFinished &&
      !um.seasonConcluded
  );
}

function hasCurrentValidDailyMatchupIntel(um, activeTeam, oppAbbr, todayPt) {
  if (!um?.aiMatchupMeta?.datePt || um.coachingMatchup?.isDeterministicFallback) return false;
  if (um.aiMatchupMeta.datePt !== todayPt) return false;
  if (Number(um.aiMatchupMeta.week) !== Number(um.week)) return false;
  if (String(um.aiMatchupMeta.oppAbbr || '').toUpperCase() !== oppAbbr) return false;
  if (!Array.isArray(um.keyMatchupsMatrix) || um.keyMatchupsMatrix.length < 4) return false;
  const txt = [
    um.coachingMatchup?.headline,
    um.coachingMatchup?.summary,
    ...(um.coachingMatchup?.bullets || [])
  ].join(' ');
  return !hasCrossTeam49ersLeak(txt, activeTeam, oppAbbr) && !hasCrossOpponentCoachLeak(txt, activeTeam, oppAbbr);
}

/**
 * Fast, 0-credit read-only lookup against Shared Worker KV (`GET /api/matchup-intel?allowLatest=1`)
 * that runs immediately on boot, Wave 1A week resolution, tab switch, and visibility resume WITHOUT
 * waiting for heavy Wave 2 wire hydration or bypassing local BYOK keys.
 */
export async function hydrateDailyMatchupIntelFromSharedKv({
  appData,
  prefs = {},
  nowMs = Date.now(),
  force = false
} = {}) {
  const um = appData?.scheduleMatchup?.upcomingMatchup;
  if (!isUpcomingMatchupActiveForIntel(um, nowMs)) {
    return { updated: false, reason: 'no_active_matchup' };
  }
  const baseUrl = resolveReadOnlyPlatformApiBase(prefs);
  if (!baseUrl) {
    return { updated: false, reason: 'no_worker_base' };
  }

  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const oppAbbr = String(um.oppAbbr).toUpperCase().trim();
  const seasonYear = Number(appData?.meta?.seasonYear || 2026);
  const todayPt = getPacificDateKey(nowMs);
  const baseScope = `${seasonYear}:wk${um.week}:${oppAbbr}`;
  const scopeId = activeTeam.abbr === 'SF' ? baseScope : `${activeTeam.abbr}:${baseScope}`;

  hydrateCachedDailyMatchupIntel(appData, nowMs);
  if (!force && hasCurrentValidDailyMatchupIntel(um, activeTeam, oppAbbr, todayPt)) {
    return { updated: false, fromCache: true, datePt: todayPt };
  }

  const throttleKey = `${activeTeam.abbr}:${todayPt}:${scopeId}`;
  const lastCheckMs = SHARED_AI_SINGLETON.lastDailyMatchupKvCheckMsByKey.get(throttleKey) || 0;
  if (!force && lastCheckMs > 0 && nowMs - lastCheckMs < DAILY_MATCHUP_KV_RECHECK_MS) {
    return { updated: false, throttled: true, datePt: todayPt };
  }

  if (SHARED_AI_SINGLETON.inFlightDailyMatchupKvByKey.has(throttleKey)) {
    return SHARED_AI_SINGLETON.inFlightDailyMatchupKvByKey.get(throttleKey);
  }

  SHARED_AI_SINGLETON.lastDailyMatchupKvCheckMsByKey.set(throttleKey, nowMs);
  const matchupCacheKey = getDailyMatchupCacheKey(activeTeam);
  const matchupAttemptKey = getDailyMatchupAttemptKey(activeTeam);
  const kickoffIso = String(um.kickoffIso || um.dateIso || '').trim();

  const kvPromise = (async () => {
    try {
      const qs = new URLSearchParams({
        team: activeTeam.abbr,
        seasonYear: String(seasonYear),
        week: String(um.week),
        oppAbbr,
        datePt: todayPt,
        allowLatest: '1'
      });
      if (kickoffIso) qs.set('kickoffIso', kickoffIso);
      const res = await fetchWithTimeout(
        `${baseUrl}/api/matchup-intel?${qs.toString()}`,
        {
          method: 'GET',
          cache: 'no-store',
          headers: {
            'X-Group-Passcode': prefs?.groupPasscode || ''
          }
        },
        5500
      );
      if (!res.ok) {
        return { updated: false, reason: 'kv_http_error', status: res.status, datePt: todayPt };
      }
      const kvJson = await res.json();
      const inFlight = Boolean(kvJson?.inFlight);
      if (!kvJson?.cached || (!kvJson.data && !kvJson.rawText)) {
        return { updated: false, reason: 'kv_miss', inFlight, datePt: todayPt };
      }

      const normalized = parseAndSanitizeDailyMatchupIntel(
        kvJson.data || kvJson.rawText,
        um,
        appData?.roster?.players || [],
        {
          team: activeTeam,
          oppAbbr,
          departedPlayers: appData?.roster?.departedPlayers || [],
          appData,
          approvedExternalNames: kvJson?.groundingAudit?.approvedExternalNames || []
        }
      );
      if (!normalized) {
        return { updated: false, reason: 'kv_invalid_payload', inFlight, datePt: todayPt };
      }

      const isLatestFallback = Boolean(kvJson.latestFallback);
      const kvGeneratedDatePt = String(kvJson.datePt || '').trim();
      const effectiveDatePt = isLatestFallback ? kvGeneratedDatePt : todayPt;
      const kvGeneratedAt = String(kvJson.generatedAt || new Date(nowMs).toISOString());

      if (isLatestFallback) {
        const curDate = String(um.aiMatchupMeta?.datePt || '');
        const curGenMs = Date.parse(um.aiMatchupMeta?.generatedAt || '') || 0;
        const kvGenMs = Date.parse(kvGeneratedAt) || 0;
        if (
          !um.coachingMatchup?.isDeterministicFallback &&
          ((curDate && curDate === todayPt) || (curGenMs > 0 && kvGenMs > 0 && curGenMs >= kvGenMs))
        ) {
          return { updated: false, fromCache: true, inFlight, datePt: curDate || todayPt };
        }
      } else {
        safeDeleteLocalKey(matchupAttemptKey);
        clearLegacyDailyMatchupAttemptKey(activeTeam);
      }

      const record = {
        scopeId,
        datePt: effectiveDatePt || kvGeneratedDatePt || todayPt,
        generatedDatePt: kvGeneratedDatePt || todayPt,
        ...(kvJson.slot ? { slot: String(kvJson.slot) } : {}),
        seasonYear,
        week: um.week,
        oppAbbr,
        modelUsed: kvJson.modelUsed || PRIMARY_GEMINI_REASONING_MODEL,
        source: 'live-gemini-daily',
        generatedAt: kvGeneratedAt,
        coachingMatchup: normalized.coachingMatchup,
        keyMatchupsMatrix: normalized.keyMatchupsMatrix
      };
      if (!isLatestFallback) {
        safeWriteLocalJson(matchupCacheKey, record);
      }

      um.coachingMatchup = normalized.coachingMatchup;
      um.keyMatchupsMatrix = normalized.keyMatchupsMatrix;
      um.aiMatchupMeta = {
        datePt: effectiveDatePt || kvGeneratedDatePt,
        generatedDatePt: kvGeneratedDatePt || todayPt,
        ...(kvJson.slot ? { slot: String(kvJson.slot) } : {}),
        generatedAt: kvGeneratedAt,
        week: um.week,
        oppAbbr,
        source: 'live-gemini-daily'
      };

      return {
        updated: true,
        fromSharedWorkerCache: true,
        latestFallback: isLatestFallback,
        inFlight,
        modelUsed: record.modelUsed,
        datePt: effectiveDatePt || todayPt,
        slot: kvJson.slot || ''
      };
    } catch {
      return { updated: false, reason: 'kv_fetch_error', datePt: todayPt };
    } finally {
      if (SHARED_AI_SINGLETON.inFlightDailyMatchupKvByKey.get(throttleKey) === kvPromise) {
        SHARED_AI_SINGLETON.inFlightDailyMatchupKvByKey.delete(throttleKey);
      }
    }
  })();

  SHARED_AI_SINGLETON.inFlightDailyMatchupKvByKey.set(throttleKey, kvPromise);
  return kvPromise;
}

/**
 * Lightweight synchronous check used by background wire polling & refresh completion
 * to decide whether today's Daily Matchup Intel is missing and eligible for KV read or synthesis.
 */
export function shouldTriggerDailyMatchupIntelRefresh(appData, prefs = {}, nowMs = Date.now()) {
  const um = appData?.scheduleMatchup?.upcomingMatchup;
  if (!isUpcomingMatchupActiveForIntel(um, nowMs)) return false;
  const directKey = String(prefs?.geminiApiKey || '').trim();
  const baseUrl = resolveReadOnlyPlatformApiBase(prefs);
  if (!directKey && !baseUrl) return false;

  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const oppAbbr = String(um.oppAbbr).toUpperCase().trim();
  const seasonYear = Number(appData?.meta?.seasonYear || 2026);
  const todayPt = getPacificDateKey(nowMs);
  if (hasCurrentValidDailyMatchupIntel(um, activeTeam, oppAbbr, todayPt)) return false;

  const baseScope = `${seasonYear}:wk${um.week}:${oppAbbr}`;
  const scopeId = activeTeam.abbr === 'SF' ? baseScope : `${activeTeam.abbr}:${baseScope}`;
  const inFlightKey = `${activeTeam.abbr}:${todayPt}:${scopeId}`;
  if (SHARED_AI_SINGLETON.inFlightDailyMatchupByKey.has(inFlightKey)) return false;

  const attempt = safeReadLocalJson(getDailyMatchupAttemptKey(activeTeam));
  if (isMatchupIntelSynthesisCoolingDown(attempt, `${todayPt}:${scopeId}`, nowMs)) {
    if (!baseUrl) return false;
    const lastKvMs = Date.parse(attempt?.lastKvCheckAt || attempt?.attemptedAt || '');
    if (Number.isFinite(lastKvMs) && nowMs - lastKvMs < DAILY_MATCHUP_KV_RECHECK_MS) {
      return false;
    }
  }
  return true;
}

/**
 * Refreshes Coaching Matchup + 5 Key Matchups using 1 single-pass Gemini 4 Hydrogen (XHIGH) + Google Search
 * request at most ONCE per Pacific calendar day (`<= 1` daily Free-Tier credit).
 */
export async function refreshDailyMatchupIntelIfDue({
  appData,
  prefs = {},
  force = false,
  nowMs = Date.now()
} = {}) {
  const baseUrl = resolveReadOnlyPlatformApiBase(prefs);
  const directKey = String(prefs?.geminiApiKey || '').trim();
  if (!directKey && !baseUrl) {
    return { updated: false, reason: 'no_ai_connection' };
  }
  const um = appData?.scheduleMatchup?.upcomingMatchup;
  if (!isUpcomingMatchupActiveForIntel(um, nowMs)) {
    return { updated: false, reason: 'no_active_matchup' };
  }
  const oppAbbr = String(um.oppAbbr).toUpperCase().trim();

  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const matchupCacheKey = getDailyMatchupCacheKey(activeTeam);
  const matchupAttemptKey = getDailyMatchupAttemptKey(activeTeam);
  const seasonYear = Number(appData?.meta?.seasonYear || 2026);
  const todayPt = getPacificDateKey(nowMs);
  const baseScope = `${seasonYear}:wk${um.week}:${oppAbbr}`;
  const scopeId = activeTeam.abbr === 'SF' ? baseScope : `${activeTeam.abbr}:${baseScope}`;
  const attemptId = `${todayPt}:${scopeId}`;

  clearLegacyDailyMatchupAttemptKey(activeTeam);
  const hydratedFromLocal = hydrateCachedDailyMatchupIntel(appData, nowMs);

  const priorAttempt = safeReadLocalJson(matchupAttemptKey);
  const synthesisCoolingDown = !force && isMatchupIntelSynthesisCoolingDown(priorAttempt, attemptId, nowMs);

  if (!force) {
    if (hasCurrentValidDailyMatchupIntel(um, activeTeam, oppAbbr, todayPt)) {
      return { updated: hydratedFromLocal, fromCache: true, datePt: todayPt };
    }
    const cached = safeReadLocalJson(matchupCacheKey);
    if (cached && cached.scopeId === scopeId && cached.datePt === todayPt && hasCurrentValidDailyMatchupIntel(um, activeTeam, oppAbbr, todayPt)) {
      return { updated: hydratedFromLocal, fromCache: true, datePt: todayPt };
    }
    if (synthesisCoolingDown && !baseUrl) {
      return { updated: hydratedFromLocal, alreadyAttemptedToday: true, coolingDown: true, datePt: todayPt };
    }
  }

  const matchupInFlightKey = `${activeTeam.abbr}:${todayPt}:${scopeId}`;
  if (SHARED_AI_SINGLETON.inFlightDailyMatchupByKey.has(matchupInFlightKey)) {
    return SHARED_AI_SINGLETON.inFlightDailyMatchupByKey.get(matchupInFlightKey);
  }

  const matchupPromise = (async () => {
    let kvRes = null;
    try {
      // 1. ALWAYS check Shared Worker KV first whenever `baseUrl` is available (even if a local
      //    `geminiApiKey` is set or a prior synthesis attempt is cooling down!) — 0 credits spent
      //    so Phone and Laptop immediately converge on the exact same brief.
      if (baseUrl && !force) {
        kvRes = await hydrateDailyMatchupIntelFromSharedKv({
          appData,
          prefs,
          nowMs,
          force: true
        });
        if (kvRes?.updated && !kvRes.latestFallback) {
          return kvRes;
        }
        if (kvRes?.inFlight) {
          return {
            updated: Boolean(hydratedFromLocal || kvRes.updated),
            inFlight: true,
            datePt: todayPt
          };
        }
      }

      if (synthesisCoolingDown) {
        if (priorAttempt && priorAttempt.attemptId === attemptId) {
          safeWriteLocalJson(matchupAttemptKey, {
            ...priorAttempt,
            lastKvCheckAt: new Date(nowMs).toISOString()
          });
        }
        return {
          updated: Boolean(hydratedFromLocal || kvRes?.updated),
          alreadyAttemptedToday: true,
          coolingDown: true,
          datePt: todayPt
        };
      }

      const prevFailCount =
        priorAttempt && priorAttempt.attemptId === attemptId && priorAttempt.completedWithoutAi === true
          ? Math.max(0, Number(priorAttempt.failCount) || 1)
          : 0;

      safeWriteLocalJson(matchupAttemptKey, {
        attemptId,
        attemptedAt: new Date(nowMs).toISOString(),
        completedWithoutAi: false,
        failCount: prevFailCount
      });

      const rosterPlayers = appData?.roster?.players || [];
      const departedPlayers = appData?.roster?.departedPlayers || [];
      const promptText = buildDailyMatchupIntelPrompt(appData);
      const systemPrompt = buildLiveGroundingSystemPrompt(appData);

      let normalized = null;
      let rawSynthesizedText = '';
      let modelUsed = PRIMARY_GEMINI_REASONING_MODEL;
      let workerSlot = '';
      let generatedDatePt = todayPt;

      if (baseUrl) {
        try {
          const res = await fetchWithTimeout(
            `${baseUrl}/api/matchup-intel?team=${encodeURIComponent(activeTeam.abbr)}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Group-Passcode': prefs?.groupPasscode || ''
              },
              body: JSON.stringify({
                teamAbbr: activeTeam.abbr,
                seasonYear,
                week: um.week,
                oppAbbr,
                kickoffIso: um.kickoffIso || um.dateIso || '',
                datePt: todayPt,
                forceRefresh: Boolean(force),
                prompt: promptText,
                systemPrompt,
                groundingContext: buildCompactGroundingContextPayload(appData, um)
              })
            },
            90000
          );
          if (res.status === 202) {
            // Another visitor is actively generating today's shared brief; do NOT penalize local cooldown.
            safeDeleteLocalKey(matchupAttemptKey);
            return { updated: Boolean(hydratedFromLocal || kvRes?.updated), inFlight: true, datePt: todayPt };
          }
          if (res.ok) {
            const json = await parseJsonResponseOrThrow(res);
            modelUsed = json?.modelUsed || modelUsed;
            workerSlot = String(json?.slot || '');
            generatedDatePt = String(json?.datePt || todayPt);
            rawSynthesizedText = String(json?.rawText || '');
            normalized = parseAndSanitizeDailyMatchupIntel(json?.data || json?.rawText, um, rosterPlayers, {
              team: activeTeam,
              oppAbbr,
              departedPlayers,
              appData,
              approvedExternalNames: json?.groundingAudit?.approvedExternalNames || []
            });
          }
        } catch {
          // Fall through to direct browser key if Worker is unreachable and `directKey` is configured
        }
      }

      if (!normalized && directKey) {
        const conn = await resolveDirectGeminiCascades(prefs);
        // Non-time-sensitive 1/day background Matchup Intel keeps Gemini 4 Hydrogen `XHIGH`
        const gen = await callGeminiDirectWithCascade({
          apiBase: conn.apiBase,
          key: conn.key,
          cascade: conn.cascade,
          systemInstructionText: systemPrompt,
          userText: promptText,
          useGoogleSearch: true,
          temperature: 0.18,
          perAttemptTimeoutMs: 45000,
          preferredThinkingLevel: 'XHIGH'
        });
        modelUsed = gen.modelUsed || modelUsed;
        const oppCtxDirectMatchup = collectOpponentRosterContext(um, appData);
        const gateRes = await runConditionalFlashLiteGroundingGate({
          kind: 'matchup_intel',
          rawText: gen.text,
          rosterPlayers,
          team: activeTeam,
          departedPlayers,
          opponentPlayers: oppCtxDirectMatchup.opponentPlayers,
          opponentAbbr: oppAbbr || oppCtxDirectMatchup.opponentAbbr,
          coaches: appData?.meta?.coaches,
          invokeLiteModel: args =>
            invokeDirectFlashLiteJson({
              apiBase: conn.apiBase,
              key: conn.key,
              ...args
            })
        });
        rawSynthesizedText = String(gateRes.ok && gateRes.rawText ? gateRes.rawText : gen.text || '');
        normalized = parseAndSanitizeDailyMatchupIntel(rawSynthesizedText, um, rosterPlayers, {
          team: activeTeam,
          oppAbbr,
          departedPlayers,
          appData,
          approvedExternalNames: gateRes.approvedExternalNames || []
        });

        // Seed Shared Worker KV when `baseUrl` is configured so other devices immediately adopt the identical brief
        if (normalized && baseUrl && rawSynthesizedText) {
          await fetchWithTimeout(
            `${baseUrl}/api/matchup-intel?team=${encodeURIComponent(activeTeam.abbr)}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Group-Passcode': prefs?.groupPasscode || ''
              },
              body: JSON.stringify({
                teamAbbr: activeTeam.abbr,
                seasonYear,
                week: um.week,
                oppAbbr,
                kickoffIso: um.kickoffIso || um.dateIso || '',
                datePt: todayPt,
                seedRawText: rawSynthesizedText,
                seedData: normalized,
                modelUsed,
                generatedAt: new Date(nowMs).toISOString()
              })
            },
            2500
          ).catch(() => {});
        }
      }

      if (!normalized) {
        safeWriteLocalJson(matchupAttemptKey, {
          attemptId,
          attemptedAt: new Date(nowMs).toISOString(),
          lastKvCheckAt: new Date(nowMs).toISOString(),
          completedWithoutAi: true,
          failCount: prevFailCount + 1
        });
        return { updated: Boolean(hydratedFromLocal || kvRes?.updated), reason: 'invalid_or_empty_payload' };
      }

      const generatedAtIso = new Date(nowMs).toISOString();
      const record = {
        scopeId,
        datePt: todayPt,
        generatedDatePt,
        ...(workerSlot ? { slot: workerSlot } : {}),
        seasonYear,
        week: um.week,
        oppAbbr,
        modelUsed,
        source: 'live-gemini-daily',
        generatedAt: generatedAtIso,
        coachingMatchup: normalized.coachingMatchup,
        keyMatchupsMatrix: normalized.keyMatchupsMatrix
      };
      safeDeleteLocalKey(matchupAttemptKey);
      clearLegacyDailyMatchupAttemptKey(activeTeam);
      safeWriteLocalJson(matchupCacheKey, record);

      um.coachingMatchup = normalized.coachingMatchup;
      um.keyMatchupsMatrix = normalized.keyMatchupsMatrix;
      um.aiMatchupMeta = {
        datePt: todayPt,
        generatedDatePt,
        ...(workerSlot ? { slot: workerSlot } : {}),
        generatedAt: generatedAtIso,
        week: um.week,
        oppAbbr,
        source: 'live-gemini-daily'
      };

      return { updated: true, modelUsed, datePt: todayPt, slot: workerSlot };
    } catch {
      const latestAttempt = safeReadLocalJson(matchupAttemptKey);
      const nextFail =
        latestAttempt && latestAttempt.attemptId === attemptId && latestAttempt.completedWithoutAi === true
          ? Math.max(1, Number(latestAttempt.failCount) || 1) + 1
          : Math.max(1, Number(priorAttempt?.attemptId === attemptId ? priorAttempt.failCount : 0) + 1);
      safeWriteLocalJson(matchupAttemptKey, {
        attemptId,
        attemptedAt: new Date(nowMs).toISOString(),
        lastKvCheckAt: new Date(nowMs).toISOString(),
        completedWithoutAi: true,
        failCount: nextFail
      });
      return { updated: Boolean(hydratedFromLocal || kvRes?.updated), reason: 'request_failed_graceful_fallback' };
    } finally {
      if (SHARED_AI_SINGLETON.inFlightDailyMatchupByKey.get(matchupInFlightKey) === matchupPromise) {
        SHARED_AI_SINGLETON.inFlightDailyMatchupByKey.delete(matchupInFlightKey);
      }
    }
  })();

  SHARED_AI_SINGLETON.inFlightDailyMatchupByKey.set(matchupInFlightKey, matchupPromise);
  return matchupPromise;
}

/* ==========================================================================
   1/Day Gemini 4 Hydrogen (XHIGH) Top-News Brief (5:00 PM PT Peak-News Cycle)
   ========================================================================== */
/**
 * 5:00 PM PT (17:00 America/Los_Angeles) sits immediately after the daily NFL news peak:
 * - 1:00 PM PT (4:00 PM ET): Official NFL Daily Transaction & Personnel Wire
 * - 11:00 AM–2:00 PM PT: Kyle Shanahan / coordinator pressers & open media practice window
 * - 3:30–4:15 PM PT: Official 49ers Wed/Thu/Fri Practice & Game-Status Injury Report + beat recaps
 * - 4:25 PM PT: Final whistle of 1:05/1:25 PM PT Sunday afternoon games + podium reaction
 */
export const DAILY_NEWS_BRIEF_PEAK_HOUR_PT = 17;

const DAILY_NEWS_BRIEF_CACHE_KEY = 'joshal_49ers_daily_news_brief_v5';
const DAILY_NEWS_BRIEF_ATTEMPT_KEY = 'joshal_49ers_daily_news_brief_attempt_v5';

export function getDailyNewsBriefCacheKey(teamInput = null) {
  const team = resolveTeamConfig(teamInput || getActiveTeamConfig());
  return team.abbr === 'SF' ? DAILY_NEWS_BRIEF_CACHE_KEY : `joshal_${team.slug}_daily_news_brief_v5`;
}

export function getDailyNewsBriefAttemptKey(teamInput = null) {
  const team = resolveTeamConfig(teamInput || getActiveTeamConfig());
  return team.abbr === 'SF' ? DAILY_NEWS_BRIEF_ATTEMPT_KEY : `joshal_${team.slug}_daily_news_brief_attempt_v5`;
}

/**
 * Computes the active schedule-aware daily news-cycle identifier:
 * - Non-game days: `YYYY-MM-DD@17PT` (rolls at 5:00 PM PT).
 * - Game days: holds on the prior cycle throughout `[T-90m, Final + podium buffer)` regardless of kickoff time,
 *   then advances to `YYYY-MM-DD@postgame-wk{N}` once the game finishes (holding through 5:00 PM PT the next day).
 */
export function getDailyNewsBriefCycleKey(
  nowMs = Date.now(),
  appDataOrPeakHour = null,
  maybePeakHourPt = DAILY_NEWS_BRIEF_PEAK_HOUR_PT
) {
  const isHourNum = typeof appDataOrPeakHour === 'number';
  const peakHourPt = isHourNum ? appDataOrPeakHour : maybePeakHourPt;
  const appData =
    !isHourNum && appDataOrPeakHour && typeof appDataOrPeakHour === 'object'
      ? appDataOrPeakHour
      : null;
  return resolveNewsBriefCycleState(nowMs, appData, peakHourPt).activeCycleKey;
}

function stripEmojisAndUrls(str = '') {
  return String(str || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/\s*(?:https?:\/\/|www\.)\S+/gi, '')
    .replace(/\s+(?:[a-z0-9-]+\.)+(?:com|org|net|co|app)\/\S+/gi, '')
    .replace(/\s*(?:To\s+read|Read\s+more|Read|More|Watch|Story|Link):\s*$/i, '')
    .replace(/^#49ers\b/i, '49ers')
    .replace(/\s+#[A-Za-z0-9_]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const ABBREV_DOT_PROTECT_RE =
  /\b(vs|No|St|Jr|Sr|Dr|Mr|Mrs|Ms|U\.S|a\.m|p\.m|Ft|Mt|Est|Jan|Feb|Mar|Apr|Aug|Sep|Sept|Oct|Nov|Dec)\./gi;

export function extractCompleteRssSentences(rawSummary = '') {
  const clean = stripEmojisAndUrls(rawSummary);
  if (!clean) return '';
  const protectedText = clean
    .replace(/(\d)\.(\d)/g, '$1__DECDOT__$2')
    .replace(ABBREV_DOT_PROTECT_RE, '$1__ABBRDOT__');
  if (/[.!?]["'”’)]?$/.test(protectedText)) {
    return clean;
  }
  // Drop trailing mid-word/mid-sentence RSS truncation fragments lacking terminal punctuation
  const sentences = protectedText.match(/[^.!?]+[.!?]+["'”’)]?(?=\s|$)/g);
  if (!sentences || sentences.length === 0) return '';
  return sentences
    .join(' ')
    .replace(/__DECDOT__/g, '.')
    .replace(/__ABBRDOT__/g, '.')
    .trim();
}

function formatBriefSourceRelativeAge(publishedAt, nowMs = Date.now()) {
  if (!publishedAt) return 'Recent';
  const pubMs = Date.parse(publishedAt);
  if (!Number.isFinite(pubMs)) return 'Recent';
  const diffMin = Math.max(1, Math.round((nowMs - pubMs) / 60_000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  return `${Math.round(diffHr / 24)}d ago`;
}

function isRawSnapCountThreadFragment(text = '') {
  const s = String(text || '').trim();
  if (!s) return { isSnapList: false, isContinuation: false };
  const isContinuation =
    /^[2-9]\/[2-9]\s+(?:LB-|DB-|TE-|OL-|DL-|QB-|RB-|WR-|[A-Z][A-Za-z'’-]+\s+[A-Z][A-Za-z'’-]+\s+\d+)/.test(s);
  const isSnapList =
    isContinuation ||
    /\bsnap counts?\s+\d+\/\d+\b/i.test(s) ||
    /\b(?:Offense|Defense|Special teams)\s*\(\d+\s+plays\)\s*(?:QB-|DL-|LB-|RB-|Luke\s+)/i.test(s);
  return { isSnapList, isContinuation };
}

/**
 * Selects up to `maxSources` verified, non-paywalled, StoryRank-prioritized tweets & articles
 * (`S1..S18`) from `appData.news.rawStream` to ground and inline-link the Daily Top News Brief.
 */
export function selectTopNewsBriefSourceCandidates(
  appData,
  maxSources = 18,
  nowMs = Date.now(),
  { maxPublishedMs = null } = {}
) {
  const rawStream = Array.isArray(appData?.news?.rawStream) ? appData.news.rawStream : [];
  if (rawStream.length === 0) return [];

  const briefCtx = resolveGameNewsContext(appData, nowMs);
  const afterAvail = filterOutCompletedGameAvailabilityItems(rawStream, appData, nowMs);
  const articleHeadlineKeys = new Set(
    afterAvail
      .filter(it => it && (it.type === 'article' || it.type === 'post') && it.title)
      .map(it =>
        String(it.title)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim()
          .slice(0, 44)
      )
      .filter(k => k.length >= 16)
  );

  const filteredAll = afterAvail.filter(it => {
    if (!it || it.filmOnlyScope || it.type === 'video' || Boolean(it.videoId) || it.isClickbait) return false;
    const ttl = String(it.title || '');
    const sum = String(it.summary || '');
    const full = String(it.fullText || ttl);
    // Skip generic sponsor-shell link roundups and non-football uniform/novelty slideshows
    if (/^morning report:/i.test(ttl) && /catch up on the latest|powered by cisco/i.test(sum)) {
      return false;
    }
    if (/\b(?:nfl\s+)?week\s+\d+\s+uniforms?\b|luchador mask|all-time sack list/i.test(ttl)) {
      return false;
    }
    // Skip continuation tweets (2/2, 2/3, 3/3) of raw snap-count lists that carry no standalone context
    if (isRawSnapCountThreadFragment(full).isContinuation) {
      return false;
    }
    // Skip bare social link-echo teasers ("#49ers ... Read:") when the canonical article is already in the stream
    if (
      (it.type === 'tweet' || it.type === 'social') &&
      /\b(?:Read|More|Story|Link):\s*$/i.test(full.replace(/\s*https?:\/\/\S+/gi, '').trim())
    ) {
      const echoKey = stripEmojisAndUrls(full)
        .toLowerCase()
        .replace(/^49ers['’]?\s*/, '49ers ')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .slice(0, 44);
      if (echoKey.length >= 16 && articleHeadlineKeys.has(echoKey)) {
        return false;
      }
    }
    return Boolean(sanitizeExternalUrl(it.url, null)) && !isPaywalledPublisher(it.outletName, it.url);
  });

  // Optional upper publish-time ceiling (used during pre-game hold rebuilds so live game-day items never leak into the prior brief)
  const boundedByCutoff = Number.isFinite(maxPublishedMs)
    ? filteredAll.filter(it => {
        const pMs = it.publishedAt ? Date.parse(it.publishedAt) : NaN;
        return Number.isFinite(pMs) && pMs <= maxPublishedMs;
      })
    : [];
  const filteredBase =
    Number.isFinite(maxPublishedMs) && boundedByCutoff.length >= 2 ? boundedByCutoff : filteredAll;

  // During the 24h post-game window, if >=2 post-kickoff reports exist, exclude stale pre-kickoff previews
  // so the post-game & Monday morning briefs anchor strictly on actual game outcome, X pressers & post-game injuries!
  const cycleStateForPool = resolveNewsBriefCycleState(nowMs, appData, DAILY_NEWS_BRIEF_PEAK_HOUR_PT);
  const effectiveCompKoMs = Number.isFinite(briefCtx.completedKickoffMs)
    ? briefCtx.completedKickoffMs
    : cycleStateForPool.isPostGameCycle && Number.isFinite(cycleStateForPool.targetKickoffMs)
      ? cycleStateForPool.targetKickoffMs
      : NaN;
  const inPostGameBriefWindow =
    (briefCtx.postGameImmediate || cycleStateForPool.isPostGameCycle) && Number.isFinite(effectiveCompKoMs);
  const postKickoffPool = inPostGameBriefWindow
    ? filteredBase.filter(it => {
        const pMs = it.publishedAt ? Date.parse(it.publishedAt) : NaN;
        return (
          (Number.isFinite(pMs) && pMs >= effectiveCompKoMs - 10 * 60_000) ||
          it.storyTier === 'tier1_major'
        );
      })
    : [];
  const nonPreviewFallbackPool = inPostGameBriefWindow
    ? filteredBase.filter(it => {
        const body = `${it.title || ''} ${it.summary || ''} ${it.fullText || ''}`;
        return !/\b(ahead of|before|keys to beat|matchup preview|practice report|thursday practice|wednesday practice)\b/i.test(
          body
        );
      })
    : filteredBase;
  const effectivePool =
    postKickoffPool.length >= 2
      ? postKickoffPool
      : postKickoffPool.length === 1
        ? [...postKickoffPool, ...nonPreviewFallbackPool.filter(x => x !== postKickoffPool[0])]
        : nonPreviewFallbackPool.length >= 2
          ? nonPreviewFallbackPool
          : filteredBase;

  const prioritized = sortNewsWithBreakingPriority(effectivePool, nowMs, { appData });
  const deduped = balanceFeedTopSalience(deduplicateAndGroupWireItems(prioritized, { nowMs, appData }), {
    nowMs,
    appData
  });

  const seenUrls = new Set();
  const seenNormTitles = new Set();
  const candidates = [];
  let snapListCount = 0;

  const pushCandidate = (rawIt, parentStoryKey = '') => {
    if (!rawIt || candidates.length >= maxSources) return;
    const it = promoteLinkDropTweetToArticle(rawIt);
    let isTw = it.type === 'tweet' || it.type === 'social';
    let resolvedUrl = isTw ? resolveOriginalTweetUrl(it, prioritized) : it.url;
    const activeTeamCand = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
    const beatFallback = `${activeTeamCand.nickname} Beat`;
    let effectiveAuthor = String(it.author || it.reporterName || it.outletName || beatFallback).trim();
    let effectiveOutlet = String(it.outletName || effectiveAuthor || beatFallback).trim();

    // For genuine salient Bluesky tweets, prefer a corroborating direct X status link when available
    if (isTw && isBlueskyPostUrl(resolvedUrl)) {
      const confirmingX = Array.isArray(it.confirmingReports)
        ? it.confirmingReports.find(cr => {
            const crUrl =
              cr?.type === 'tweet' || cr?.type === 'social'
                ? resolveOriginalTweetUrl(cr, prioritized)
                : cr?.url;
            return isDirectXStatusUrl(crUrl);
          })
        : null;
      if (confirmingX) {
        resolvedUrl = resolveOriginalTweetUrl(confirmingX, prioritized);
        effectiveAuthor = String(
          confirmingX.author || confirmingX.reporterName || effectiveAuthor
        ).trim();
        effectiveOutlet = String(confirmingX.outletName || effectiveOutlet).trim();
        isTw = true;
      }
    }

    const safeUrl = sanitizeExternalUrl(resolvedUrl, null);
    if (!safeUrl || isPaywalledPublisher(effectiveOutlet, safeUrl)) return;
    const dedupKey = safeUrl.includes('x.com/search?')
      ? `${safeUrl}::${String(it.title || it.fullText || '').toLowerCase().slice(0, 48)}`
      : safeUrl;
    if (seenUrls.has(dedupKey)) return;

    const author = effectiveAuthor;
    const outlet = effectiveOutlet;
    const fullTweetClean = isTw
      ? stripEmojisAndUrls(stripRedundantAuthorBoilerplate(it.fullText || it.title || '', author)).replace(/[…]+$/g, '').trim()
      : '';
    const cleanHeadline = !isTw
      ? stripEmojisAndUrls(it.externalTitle || it.title || '').replace(/[…]+$/g, '').trim()
      : '';
    const rawBody = isTw ? fullTweetClean : cleanHeadline;
    if (!rawBody || rawBody.length < 14) return;
    const normTitleKey = rawBody.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 72);
    if (normTitleKey.length >= 24 && seenNormTitles.has(normTitleKey)) return;

    // Limit raw play-count / snap-count list tweets to at most 1 slot so substantive stories aren't crowded out
    const snapCheck = isRawSnapCountThreadFragment(rawBody);
    if (snapCheck.isSnapList) {
      if (snapCheck.isContinuation || snapListCount >= 1) return;
      snapListCount += 1;
    }

    seenUrls.add(dedupKey);
    if (normTitleKey.length >= 24) seenNormTitles.add(normTitleKey);

    const cleanSummary = !isTw && it.summary ? extractCompleteRssSentences(it.summary) : '';
    const displayTitle = rawBody.length > 180 ? `${rawBody.slice(0, 177).replace(/\s+\S*$/, '').trim()}` : rawBody;
    const fullBody = isTw
      ? fullTweetClean.slice(0, 540)
      : cleanSummary
        ? `${cleanHeadline} — ${cleanSummary}`.slice(0, 560)
        : cleanHeadline;
    const storyKey = buildStorySignatureKey(it) || parentStoryKey || '';

    const confirmingUrls = Array.isArray(it.confirmingReports)
      ? it.confirmingReports
          .map(cr => {
            const crTw = cr?.type === 'tweet' || cr?.type === 'social';
            return sanitizeExternalUrl(crTw ? resolveOriginalTweetUrl(cr, prioritized) : cr?.url, null);
          })
          .filter(Boolean)
      : [];

    candidates.push({
      refId: `S${candidates.length + 1}`,
      type: isTw ? 'tweet' : 'article',
      author,
      outlet,
      citeLabel:
        isTw && author && !/beat|wire/i.test(author)
          ? author
          : author && outlet && author.toLowerCase() !== outlet.toLowerCase() && !/staff|webzone|nation/i.test(author)
            ? author
            : outlet,
      title: displayTitle,
      summary: cleanSummary,
      fullBody,
      url: safeUrl,
      publishedAt: it.publishedAt || null,
      ageLabel: formatBriefSourceRelativeAge(it.publishedAt, nowMs),
      category: it.category || 'beat',
      storyKey,
      confirmingUrls
    });
  };

  for (const lead of deduped) {
    if (candidates.length >= maxSources) break;
    const leadKey = buildStorySignatureKey(lead) || '';
    pushCandidate(lead, leadKey);
    // Surface a distinct-format corroborating report on top stories ONLY when it is a direct X status tweet or canonical article (never a Bluesky promo echo)
    if (candidates.length < maxSources && candidates.length <= 8 && Array.isArray(lead.confirmingReports)) {
      const altFmt = lead.confirmingReports.find(cr => {
        if (!cr || cr.videoId || (cr.type === 'tweet') === (lead.type === 'tweet')) return false;
        if (cr.type === 'tweet' || cr.type === 'social') {
          const crResolved = resolveOriginalTweetUrl(cr, prioritized);
          return isDirectXStatusUrl(crResolved);
        }
        return !isBlueskyPostUrl(cr.url || '');
      });
      if (altFmt) pushCandidate(altFmt, leadKey);
    }
  }

  // When not in a post-game cycle and `appData.health.practiceReport` has live current-week practice slots
  // (using the exact game-day practice schedule: Sun -> Wed/Thu/Fri, Thu -> Mon/Tue/Wed, Mon -> Thu/Fri/Sat,
  // Fri/Sat -> Tue/Wed/Thu, Wed -> Sun/Mon/Tue), ensure an authoritative grounded Official Practice & Status
  // Report source is available so the brief never cites older earlier-week articles or wrong weekday names!
  if (!inPostGameBriefWindow && Array.isArray(appData?.health?.practiceReport) && appData.health.practiceReport.length > 0) {
    const prRows = appData.health.practiceReport;
    const hasFri = prRows.some(r => r?.fri && r.fri !== '-');
    const hasThu = prRows.some(r => r?.thu && r.thu !== '-');
    const hasWed = prRows.some(r => r?.wed && r.wed !== '-');
    const prNextGameInfo = resolveNextUpcomingGameForBrief(appData, null);
    const prDayCols = resolvePracticeDayColumnLabels(
      prNextGameInfo?.kickoffIso ||
        appData?.scheduleMatchup?.upcomingMatchup?.kickoffIso ||
        appData?.scheduleMatchup?.upcomingMatchup?.dateIso ||
        ''
    );
    const latestDayLabel = hasFri ? prDayCols.long[2] : hasThu ? prDayCols.long[1] : hasWed ? prDayCols.long[0] : '';
    const pracColsTag = prDayCols.full.join('/');
    const activeTeamPr = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
    const officialInjUrl = activeTeamPr.clubInjuryUrl || 'https://www.49ers.com/team/injury-report/';
    const clubHostLabel = activeTeamPr.clubDomain || '49ers.com';
    if (latestDayLabel && !seenUrls.has(officialInjUrl)) {
      const hasFreshSameDayPracSource = candidates.slice(0, 4).some(c => {
        const pMs = c.publishedAt ? Date.parse(c.publishedAt) : NaN;
        return (
          Number.isFinite(pMs) &&
          nowMs - pMs <= 12 * 3_600_000 &&
          new RegExp(`\\b${latestDayLabel}\\b`, 'i').test(`${c.title || ''} ${c.fullBody || ''}`)
        );
      });
      if (!hasFreshSameDayPracSource && candidates.length < maxSources) {
        const wkNum = appData?.health?.week || appData?.meta?.currentWeek || '';
        const rowSummaries = prRows
          .slice(0, 9)
          .map(r => {
            const latestVal = hasFri ? r.fri : hasThu ? r.thu : r.wed;
            const desig = r.gameStatus ? ` [${r.gameStatus}]` : '';
            return `${r.name} (${r.position}, ${r.injuryType}: ${latestDayLabel}=${latestVal}, ${pracColsTag}=${r.wed}/${r.thu}/${r.fri}${desig})`;
          })
          .join('; ');
        const officialEntry = {
          refId: 'S_OFF_PRAC',
          type: 'article',
          author: `${activeTeamPr.nickname} Communications`,
          outlet: clubHostLabel,
          citeLabel: clubHostLabel,
          title: `Official ${latestDayLabel} Week ${wkNum} ${activeTeamPr.nickname} Injury & Practice Participation Report (${prDayCols.gameWeekdayLong} Game)`,
          summary: rowSummaries,
          fullBody: `Official ${latestDayLabel} Week ${wkNum} ${activeTeamPr.nickname} Practice & Status Report (${prDayCols.gameWeekdayLong} game; ${prDayCols.long.join('/')} practice schedule): ${rowSummaries}.`,
          url: officialInjUrl,
          publishedAt: new Date(nowMs).toISOString(),
          ageLabel: 'Latest',
          category: 'injury',
          storyKey: `official_${activeTeamPr.slug}_prac_wk_${wkNum}_${latestDayLabel.toLowerCase()}`,
          confirmingUrls: []
        };
        seenUrls.add(officialInjUrl);
        candidates.unshift(officialEntry);
        if (candidates.length > maxSources) candidates.pop();
        candidates.forEach((c, idx) => {
          c.refId = `S${idx + 1}`;
        });
      }
    }
  }

  return candidates;
}

/**
 * Evaluates whether salary-cap / contract / front-office transaction news is genuinely active
 * in the current briefing window (vs. routine post-game or mid-week on-field cycles where
 * unprompted cap-rollover boilerplate would be off-focus).
 */
export function hasActiveCapOrTransactionStoryline(appData, sourceCandidates = [], nowMs = Date.now()) {
  const cal = appData?.meta?.calendar || {};
  const sbEndMs = cal.superBowlEnd ? Date.parse(cal.superBowlEnd) : NaN;
  const koStartMs = cal.kickoffStart ? Date.parse(cal.kickoffStart) : NaN;
  const curMonth = new Date(nowMs).getUTCMonth() + 1; // 1..12
  // Offseason (post-Super Bowl Feb through August roster cutdowns): cap, FA & draft naturally lead
  const isOffseason =
    (Number.isFinite(sbEndMs) && nowMs >= sbEndMs) ||
    (Number.isFinite(koStartMs) && nowMs < koStartMs) ||
    (curMonth >= 3 && curMonth <= 8);
  if (isOffseason) return { active: true, isOffseason: true, freshMoves: [] };

  // Check if a 49ers trade was completed within the last 4 days (96h)
  const freshMoves = (appData?.seasonal?.tradeWarRoom?.completed2026Moves || []).filter(mv => {
    const rawDate = String(mv?.timing || '');
    const mDate = rawDate.match(/\(([A-Za-z]+\s+\d+,\s+\d{4})\)/);
    if (!mDate) return false;
    const ts = Date.parse(mDate[1]);
    return Number.isFinite(ts) && nowMs - ts >= -86_400_000 && nowMs - ts <= 4 * 86_400_000;
  });
  if (freshMoves.length > 0) return { active: true, isOffseason: false, freshMoves };

  // Check if any top wire candidate is a genuine fresh cap, contract, signing, or trade story
  const hasFreshCapWire = (sourceCandidates || []).slice(0, 10).some(c => {
    const txt = `${c?.title || ''} ${c?.fullBody || ''}`;
    if (isSalientCapOrContractItem({ title: c?.title || '', summary: c?.fullBody || '', category: c?.category })) {
      return true;
    }
    return /\b(restructur(?:e|ed|es|ing)|cap\s+space|contract\s+extension|re-sign(?:s|ed|ing)?|signed\s+[A-Z]|waived|released|placed\s+on\s+ir|trade\s+deadline|acquired\s+.*\s+from)\b/i.test(
      txt
    );
  });
  return { active: hasFreshCapWire, isOffseason: false, freshMoves: [] };
}

function parseWltRecordTriple(recStr = '') {
  const m = String(recStr || '')
    .trim()
    .match(/^(\d{1,2})-(\d{1,2})(?:-(\d))?$/);
  if (!m) return null;
  const w = Number(m[1]);
  const l = Number(m[2]);
  const t = m[3] != null ? Number(m[3]) : 0;
  if (!Number.isFinite(w) || !Number.isFinite(l) || !Number.isFinite(t)) return null;
  if (w + l + t > 18 || w > 17 || l > 17 || t > 3) return null;
  return { w, l, t, display: t > 0 ? `${w}-${l}-${t}` : `${w}-${l}` };
}

/**
 * Collects authoritative 2026 W-L(-T) records for all 32 NFL clubs from live standings,
 * Monte Carlo simulator inputs, schedule, and team metadata.
 */
export function collectAuthoritative2026TeamRecords(appData = null) {
  const byAbbr = new Map();
  if (!appData || typeof appData !== 'object') return byAbbr;

  const setRec = (rawAbbr, w, l, t = 0) => {
    const ab = String(rawAbbr || '')
      .toUpperCase()
      .trim()
      .replace(/^WSH$/, 'WAS')
      .replace(/^JAC$/, 'JAX');
    if (!ab || ab === 'TBD' || ab === 'BYE') return;
    const nw = Number(w);
    const nl = Number(l);
    const nt = Number(t || 0);
    if (!Number.isFinite(nw) || !Number.isFinite(nl) || nw < 0 || nl < 0 || nw + nl + nt > 18) return;
    byAbbr.set(ab, {
      abbr: ab,
      w: nw,
      l: nl,
      t: nt,
      gamesPlayed: nw + nl + nt,
      display: nt > 0 ? `${nw}-${nl}-${nt}` : `${nw}-${nl}`
    });
  };

  const simIn = appData.seasonal?.playoffPicture?.simulatorInputs || null;
  const confLists = [
    ...(Array.isArray(simIn?.conferenceTeams) ? simIn.conferenceTeams : []),
    ...(Array.isArray(simIn?.nfcTeams) ? simIn.nfcTeams : [])
  ];
  for (const team of confLists) {
    if (team?.abbr && (team.wins != null || team.losses != null)) {
      setRec(team.abbr, team.wins || 0, team.losses || 0, team.ties || 0);
    }
  }
  for (const mapObj of [simIn?.otherConferenceStandings, simIn?.afcStandings]) {
    if (!mapObj || typeof mapObj !== 'object') continue;
    for (const [ab, st] of Object.entries(mapObj)) {
      if (st && (st.wins != null || st.losses != null)) {
        setRec(ab, st.wins || 0, st.losses || 0, st.ties || 0);
      }
    }
  }
  for (const g of appData.scheduleMatchup?.schedule || []) {
    const ab = g?.opponent?.abbr;
    const parsed = parseWltRecordTriple(g?.opponent?.record);
    if (ab && parsed && (!byAbbr.has(ab) || parsed.w + parsed.l + parsed.t > (byAbbr.get(ab)?.gamesPlayed || 0))) {
      setRec(ab, parsed.w, parsed.l, parsed.t);
    }
  }
  const um = appData.scheduleMatchup?.upcomingMatchup;
  if (um?.oppAbbr && um?.oppRecord) {
    const parsed = parseWltRecordTriple(um.oppRecord);
    if (parsed && (!byAbbr.has(um.oppAbbr) || parsed.w + parsed.l + parsed.t >= (byAbbr.get(um.oppAbbr)?.gamesPlayed || 0))) {
      setRec(um.oppAbbr, parsed.w, parsed.l, parsed.t);
    }
  }
  const activeAbbr = resolveTeamConfig(appData.meta?.teamAbbr || getActiveTeamConfig()).abbr;
  const parsedSelf = parseWltRecordTriple(appData.meta?.teamRecord);
  if (activeAbbr && parsedSelf) {
    setRec(activeAbbr, parsedSelf.w, parsedSelf.l, parsedSelf.t);
  }
  // Reconcile active team's record directly from completed regular-season schedule games so
  // lagging ESPN `/standings` (10–45m post-Final lag!) NEVER poisons post-game briefs with pre-game W-L-T!
  const completedRegGames = (appData.scheduleMatchup?.schedule || []).filter(
    g => g && g.completed && String(g.seasonType || 'REG').toUpperCase() === 'REG' && /^(?:W|L|T)$/i.test(String(g.result || '').trim())
  );
  if (activeAbbr && completedRegGames.length > 0) {
    let sw = 0;
    let sl = 0;
    let st = 0;
    for (const g of completedRegGames) {
      const r = String(g.result || '').trim().toUpperCase();
      if (r === 'W') sw += 1;
      else if (r === 'L') sl += 1;
      else if (r === 'T') st += 1;
    }
    const existingSelf = byAbbr.get(activeAbbr);
    if (!existingSelf || completedRegGames.length > existingSelf.gamesPlayed) {
      setRec(activeAbbr, sw, sl, st);
    }
  }
  return byAbbr;
}

const TEAM_RECORD_PATTERNS_CACHE = (() => {
  const escRe = s => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const AMBIGUOUS_CITIES = new Set(['new york', 'los angeles']);
  const EXTRA_ALIASES = {
    SF: ['Niners'],
    TB: ['Bucs'],
    NE: ['Pats'],
    JAX: ['Jags'],
    MIN: ['Vikes'],
    MIA: ['Phins', 'Fins'],
    SEA: ['Hawks'],
    CIN: ['Cincy'],
    IND: ['Indy'],
    PIT: ['Pitt'],
    PHI: ['Philly']
  };
  return (ALL_NFL_TEAMS || []).map(t => {
    const cityClean = String(t.city || '').trim();
    const names = [
      t.fullName,
      t.nickname,
      ...(cityClean && !AMBIGUOUS_CITIES.has(cityClean.toLowerCase()) ? [cityClean] : []),
      ...(EXTRA_ALIASES[t.abbr] || [])
    ].filter(Boolean);
    const pat = names.map(escRe).join('|');
    return {
      abbr: t.abbr,
      prefixRe: new RegExp(
        `(\\b(?:a|an|the|now|at|over|against|versus|vs\\.?|facing|hosting|visiting|beating|defeating|topping|to|with|from)\\s+)(\\d{1,2}-\\d{1,2}(?:-\\d)?)(\\s+(?:${pat})\\b)`,
        'gi'
      ),
      parenRe: new RegExp(`(\\b(?:${pat})\\s*\\()(\\d{1,2}-\\d{1,2}(?:-\\d)?)(\\))`, 'gi'),
      postVerbRe: new RegExp(
        `(\\b(?:${pat})(?:,?\\s+now|\\s+(?:dropped|fell|slid|improved|moved)\\s+to|\\s+sit(?:s|ting)?\\s+at|\\s+are)\\s+)(\\d{1,2}-\\d{1,2}(?:-\\d)?)\\b`,
        'gi'
      )
    };
  });
})();

const GAME_SCORE_AFTER_TEAM_RE =
  /^\s+(?:win|loss|victory|defeat|lead|deficit|halftime|score|shutout|blowout|upset|thriller|shootout|opener|finale|rout|romp|comeback|game|matchup|finish)\b/i;

const GAME_SCORE_BEFORE_REC_RE =
  /\b(?:trailing|leading|down|up|won|lost|fell|beat|topped|defeated|edged|outlasted|score(?:d|s)?|halftime|quarter|q[1-4]|overtime|ot)\s*$/i;

const PRE_GAME_RECORD_FRAMING_RE =
  /\b(?:entering(?:\s+(?:the\s+game|sunday|monday|thursday|saturday|week\s+\d+))?(?:\s+at)?|entered(?:\s+at)?|coming\s+in(?:\s+at)?|came\s+in(?:\s+at)?|prior\s+to|previously|previously\s+at|who\s+entered|who\s+were|formerly)\s*$/i;

const HYPOTHETICAL_OR_SUBRECORD_CONTEXT_RE =
  /\b(?:if\b|had\s+[a-z0-9 .'-]{1,28}\s+(?:beaten|beat|won|lost|defeated|dropped|pulled\s+off)|would|could|might|proj(?:ected|ection)?|finish(?:es|ing)?|win(?:s|ning)?\s+out|lose(?:s|ing)?\s+out|scenario|hypothetical|counterfactual|simulat(?:ed|ion)|tie[-\s]?break(?:er|ing)?|becomes?|reach(?:es|ing)?|end(?:s|ing)?\s+(?:the\s+season\s+)?at|both\s+(?:teams?\s+)?(?:at|finish|sit)|drop(?:s|ping)?\s+to|climb(?:s|ing)?\s+to|fall(?:s|ing)?\s+to|move(?:s|ing)?\s+to|improve(?:s|ing)?\s+to|path\s+to|nfc|afc|conference|division(?:al)?|common\s+(?:games?|opponents?)|home\s+record|road\s+record|away\s+record|last\s+season|prior\s+season|in\s+20(?:1\d|2[0-5])\b|20(?:1\d|2[0-5])\s+season|since\s+20|all[-\s]?time|jerseys?|uniforms?|helmets?|wearing|wore|color\s+rush|throwbacks?|rivalries|primetime|monday\s+night|sunday\s+night|thursday\s+night|overtime|playoffs?|postseason|super\s+bowl)\b/i;

function recordNeedsAnArticle(recDisplay = '') {
  return /^(?:8|11|18)-/.test(String(recDisplay || ''));
}

function fixIndefiniteArticleBeforeRecord(leadStr = '', newRec = '') {
  const needsAn = recordNeedsAnArticle(newRec);
  return String(leadStr || '').replace(/\b(a|an)(\s+)$/i, (m, art, sp) => {
    const isCap = art[0] === art[0].toUpperCase();
    const nextArt = needsAn ? (isCap ? 'An' : 'an') : isCap ? 'A' : 'a';
    return `${nextArt}${sp}`;
  });
}

/**
 * Deterministically repairs impossible prior-season W-L record hallucinations (e.g. "2-10 Giants"
 * from 2024/2025 memory when live 2026 standings have the Giants at 7-4-1) across ALL 32 NFL clubs,
 * AND in post-game briefs normalizes the just-completed opponent's/active team's stale pre-game
 * 1-game delta (e.g. "to a 7-3-1 Giants offense" -> "to a 7-4-1 Giants offense") unless explicitly
 * framed as a pre-game record ("entering at 7-3-1"), while preserving all game scores.
 */
export function repairHallucinatedTeamRecordsInText(text = '', appData = null, options = {}) {
  const raw = String(text || '');
  if (!raw || !appData) return raw;
  const recordsByAbbr = collectAuthoritative2026TeamRecords(appData);
  if (recordsByAbbr.size === 0) return raw;

  const isPostGame = Boolean(options?.isPostGame);
  const strictPostGameAbbrSet = new Set(
    (Array.isArray(options?.strictPostGameAbbrs) ? options.strictPostGameAbbrs : [])
      .map(a => String(a || '').toUpperCase().trim())
      .filter(Boolean)
  );

  let out = raw;
  for (const tp of TEAM_RECORD_PATTERNS_CACHE) {
    const auth = recordsByAbbr.get(tp.abbr);
    if (!auth || auth.gamesPlayed < 2) continue;
    const enforceExactPostGame = isPostGame && strictPostGameAbbrSet.has(tp.abbr);

    const shouldReplace = (citedStr, matchIdx, fullStr) => {
      const parsed = parseWltRecordTriple(citedStr);
      if (!parsed) return false;
      const citedGames = parsed.w + parsed.l + parsed.t;
      // Never corrupt mathematically reachable future/projected current-season records (e.g., 15-2, 16-1, 11-2 from 11-1)
      if (
        citedGames > auth.gamesPlayed &&
        citedGames <= 17 &&
        parsed.w >= auth.w &&
        parsed.l >= auth.l &&
        parsed.t >= auth.t
      ) {
        return false;
      }
      const rawStr = String(fullStr || '');
      const winStart = Math.max(0, matchIdx - 70);
      const winEnd = Math.min(rawStr.length, matchIdx + String(citedStr || '').length + 70);
      const beforeChunk = rawStr.slice(winStart, matchIdx);
      const afterChunk = rawStr.slice(matchIdx + String(citedStr || '').length, winEnd);
      // Clip at sentence/semicolon boundaries so words like "Common Games." or "; he could start 10-12 games" don't leak across clauses
      const sentBefore = beforeChunk.replace(/^[\s\S]*?(?:[.!?;]\s+|\n)/, '');
      const sentAfter = afterChunk.replace(/(?:[.!?;](?:\s|$)|\n)[\s\S]*$/, '');
      const aroundSlice = `${sentBefore}${citedStr}${sentAfter}`;
      const delta = Math.abs(parsed.w - auth.w) + Math.abs(parsed.l - auth.l) + Math.abs(parsed.t - auth.t);
      if (delta >= 2) {
        // Preserve legitimate conference/division/common-game/historical/hypothetical records (e.g. "NFC 8-2", "2025 6-11", "if SF drops to...")
        if (HYPOTHETICAL_OR_SUBRECORD_CONTEXT_RE.test(aroundSlice)) return false;
        return true;
      }
      if (delta === 1 && enforceExactPostGame) {
        const beforeSlice = String(fullStr || '').slice(Math.max(0, matchIdx - 42), matchIdx);
        if (PRE_GAME_RECORD_FRAMING_RE.test(beforeSlice)) return false;
        if (HYPOTHETICAL_OR_SUBRECORD_CONTEXT_RE.test(aroundSlice)) return false;
        // Only promote a 1-game-older pre-game record (fewer games played) to the post-game record
        if (citedGames < auth.gamesPlayed) return true;
      }
      return false;
    };

    out = out.replace(tp.prefixRe, (m, lead, rec, tail, offset, fullStr) => {
      const recIdx = offset + lead.length;
      const afterFullMatch = String(fullStr || '').slice(offset + m.length, offset + m.length + 32);
      const beforeLead = String(fullStr || '').slice(Math.max(0, offset - 32), offset + lead.length);
      // Never overwrite game scores like "a 10-7 Rams loss" or "14-3 Eagles halftime lead"
      if (GAME_SCORE_AFTER_TEAM_RE.test(afterFullMatch) || GAME_SCORE_BEFORE_REC_RE.test(beforeLead)) {
        return m;
      }
      if (!shouldReplace(rec, recIdx, fullStr)) return m;
      return `${fixIndefiniteArticleBeforeRecord(lead, auth.display)}${auth.display}${tail}`;
    });
    out = out.replace(tp.parenRe, (m, lead, rec, tail, offset, fullStr) => {
      const recIdx = offset + lead.length;
      if (!shouldReplace(rec, recIdx, fullStr)) return m;
      return `${lead}${auth.display}${tail}`;
    });
    out = out.replace(tp.postVerbRe, (m, lead, rec, offset, fullStr) => {
      const recIdx = offset + lead.length;
      if (!shouldReplace(rec, recIdx, fullStr)) return m;
      return `${lead}${auth.display}`;
    });
  }
  return out;
}

export function repairDailyTopNewsBriefTeamRecords(brief = null, appData = null) {
  if (!brief || typeof brief !== 'object' || !appData) {
    return { brief, mutated: false };
  }
  const activeAbbr = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig()).abbr;
  const isPostGame = Boolean(brief.isPostGame || /@postgame-/i.test(String(brief.cycleKey || '')));
  const strictPostGameAbbrs = [];
  if (isPostGame) {
    strictPostGameAbbrs.push(activeAbbr);
    const sched = Array.isArray(appData.scheduleMatchup?.schedule) ? appData.scheduleMatchup.schedule : [];
    const targetComp =
      (brief.gameWeek && sched.find(g => g && g.completed && Number(g.week) === Number(brief.gameWeek))) ||
      [...sched]
        .filter(g => g && g.completed && !g.isByeWeek)
        .sort((a, b) => (Date.parse(b.dateIso || '') || 0) - (Date.parse(a.dateIso || '') || 0))[0] ||
      null;
    const compOpp = String(targetComp?.opponent?.abbr || '').toUpperCase().trim();
    if (compOpp) strictPostGameAbbrs.push(compOpp);
  }
  const repairOpts = { isPostGame, strictPostGameAbbrs };

  let mutated = false;
  const nextHeadline = repairHallucinatedTeamRecordsInText(brief.headline || '', appData, repairOpts);
  if (nextHeadline !== (brief.headline || '')) mutated = true;
  const nextSummary = brief.summary ? repairHallucinatedTeamRecordsInText(brief.summary, appData, repairOpts) : brief.summary;
  if (nextSummary !== brief.summary) mutated = true;
  const nextBullets = Array.isArray(brief.bullets)
    ? brief.bullets.map(b => {
        const rep = repairHallucinatedTeamRecordsInText(b, appData, repairOpts);
        if (rep !== b) mutated = true;
        return rep;
      })
    : brief.bullets;
  if (!mutated) return { brief, mutated: false };
  return {
    brief: {
      ...brief,
      headline: nextHeadline,
      ...(brief.summary !== undefined ? { summary: nextSummary } : {}),
      bullets: nextBullets
    },
    mutated: true
  };
}

export function buildDailyTopNewsBriefPrompt(
  appData,
  sourceCandidates = [],
  nowMs = Date.now(),
  options = {}
) {
  const meta = appData?.meta || {};
  const activeTeam = resolveTeamConfig(meta.teamAbbr || meta.teamSlug || getActiveTeamConfig());
  const um = appData?.scheduleMatchup?.upcomingMatchup || {};
  const cycleState = resolveNewsBriefCycleState(nowMs, appData, DAILY_NEWS_BRIEF_PEAK_HOUR_PT);
  const tg = cycleState.isPostGameCycle ? cycleState.targetGame : null;
  const capYr = String(meta.seasonYear || 2026);
  const nextYr = String(Number(capYr) + 1);
  const capStatus = hasActiveCapOrTransactionStoryline(appData, sourceCandidates, nowMs);
  const authRecords2026 = collectAuthoritative2026TeamRecords(appData);

  const playedIdsForPrompt = new Set((appData?._livePlayedPlayerIds || []).map(String));
  const rawPrForPrompt = appData?.health?.practiceReport || [];
  const filteredPrForPrompt = cycleState.isPostGameCycle
    ? rawPrForPrompt.filter(p => {
        if (!p) return false;
        const pid = String(p.playerId || '');
        if (p.sustainedInLastGame || p.isInGameInjury) return true;
        if (pid && playedIdsForPrompt.has(pid)) return false;
        if (/vet\s*rest|not\s+injury\s+related|\bnir\b|coach'?s?\s*decision|healthy\s*scratch/i.test(`${p.injuryType || ''} ${p.gameStatus || ''}`)) {
          return false;
        }
        return /^out$/i.test(String(p.gameStatus || '').trim()) || Number(appData?.health?.week || 0) > Number(tg?.week || 0);
      })
    : rawPrForPrompt;
  const promptNextGame = resolveNextUpcomingGameForBrief(appData, tg);
  const promptDayCols = resolvePracticeDayColumnLabels(
    promptNextGame?.kickoffIso || um?.kickoffIso || um?.dateIso || ''
  );
  const sfPr = filteredPrForPrompt
    .slice(0, 10)
    .map(
      p =>
        `${p.name} (${p.position}, ${p.injuryType}: ${promptDayCols.full[0]}=${p.wed}/${promptDayCols.full[1]}=${p.thu}/${promptDayCols.full[2]}=${p.fri} -> ${
          p.playBadgeLabel || `${p.playProbabilityPct}%`
        })`
    )
    .join('; ');
  const openIrWindows = (appData?.health?.irAndReserveTracker || [])
    .filter(p => p.isPracticeWindowOpen)
    .map(p => `${p.name} (${p.position}: 21-day IR practice window open)`)
    .join('; ');

  const nfcContenders = (appData?.seasonal?.playoffPicture?.baselineSimulation?.allTeamOdds || [])
    .slice(0, 5)
    .map(t => `${t.abbr} (${t.currentRecord || t.record || ''}, #1 Seed ${t.seed1ByePct}%, Div ${t.winDivisionPct}%)`)
    .join(' | ');

  // Authoritative Post-Game Box Score & Recap Dossier when summarizing a completed game
  const completedRecap = appData?.scheduleMatchup?.lastCompletedGameRecap || null;
  let postGameDossierBlock = '';
  if (tg && (tg.completed || /\bfinal\b/i.test(String(tg.statusDetail || '')))) {
    const tgOpp = tg.opponent?.name || tg.opponent?.abbr || 'Opponent';
    const hasScore = tg.sfScore != null && tg.oppScore != null;
    const resStr =
      tg.result ||
      (hasScore
        ? Number(tg.sfScore) > Number(tg.oppScore)
          ? 'W'
          : Number(tg.sfScore) < Number(tg.oppScore)
            ? 'L'
            : 'T'
        : '');
    const recapMatchesTarget =
      completedRecap &&
      (Number(completedRecap.week) === Number(tg.week) ||
        (tg.id && String(completedRecap.gameId) === String(tg.id)));
    const boxscoreText = recapMatchesTarget ? formatCompletedGameRecapForPrompt(completedRecap) : '';

    const nextGamePromptInfo = resolveNextUpcomingGameForBrief(appData, tg);
    const tgOppAbbr = String(tg.opponent?.abbr || '').toUpperCase();
    const tgOppRecAuth = authRecords2026.get(tgOppAbbr)?.display || tg.opponent?.record || '';
    const nextOppRecAuth =
      authRecords2026.get(String(nextGamePromptInfo.oppAbbr || '').toUpperCase())?.display ||
      nextGamePromptInfo.oppRecord ||
      '';
    postGameDossierBlock = [
      `COMPLETED GAME PRIMARY LEAD (GAME IS FINAL — DO NOT WRITE ABOUT ${tgOpp.toUpperCase()} IN FUTURE TENSE):`,
      `Week ${tg.week} Final — ${activeTeam.fullName} ${hasScore ? `${tg.sfScore}, ${tgOpp} ${tg.oppScore}` : `vs. ${tgOpp}`}${resStr ? ` (${resStr})` : ''}, moving ${activeTeam.city} to ${meta.teamRecord || ''}${meta.standingSummary ? ` (${meta.standingSummary})` : ''}${tgOppRecAuth ? ` and ${tgOpp} to ${tgOppRecAuth}` : ''}. Next game: Week ${nextGamePromptInfo.week || meta.currentWeek || ''} ${nextGamePromptInfo.homeAway === 'away' ? 'at' : 'vs.'} ${nextGamePromptInfo.oppName || nextGamePromptInfo.oppAbbr || 'Opponent'}${nextOppRecAuth ? ` (${nextOppRecAuth})` : ''}${nextGamePromptInfo.venue ? ` (${nextGamePromptInfo.venue})` : ''}.`,
      boxscoreText
        ? `AUTHORITATIVE COMPLETED GAME BOX SCORE & RECAP DOSSIER:\n${boxscoreText}`
        : `Verify full-game team & player stats (total yards, QB passing, top scrimmage/TD stars, debuts, defensive yards/takeaways/sacks, penalties, and in-game injuries) via Google Search Grounding so single mid-game tweets never distort the macro game story.`
    ]
      .filter(Boolean)
      .join('\n');
  }

  let capAndTransactionsBlock = '';
  if (capStatus.active) {
    const capGrossM = ((Number(appData?.cap?.years?.[capYr]?.teamCapSpace || 35_164_858)) / 1e6).toFixed(2);
    const capNextRaw = Number(appData?.cap?.years?.[nextYr]?.teamCapSpace ?? -31_540_066);
    const capNextLabel = `${capNextRaw < 0 ? '-' : '+'}$${(Math.abs(capNextRaw) / 1e6).toFixed(2)}M`;
    const moveSummary = capStatus.freshMoves
      .map(m => `${m.player} (${m.position}, from ${m.acquiredFrom} for ${m.costSummary} — ${m.timing})`)
      .join('; ');
    capAndTransactionsBlock = [
      `Cap & Transaction Reference (use ONLY if relevant to today's top stories): $${capGrossM}M in ${capYr} gross cap space vs. ${capNextLabel} projected ${nextYr} balance (CBA Article 13 rollover).`,
      moveSummary ? `Freshly Completed Trade(s): ${moveSummary}` : ''
    ]
      .filter(Boolean)
      .join('\n');
  } else {
    capAndTransactionsBlock =
      'SALARY CAP RESTRAINT: No salary-cap restructure, contract extension, or front-office cap move broke in this news window—do NOT pad any bullet with unprompted salary-cap space or CBA rollover figures.';
  }

  const prevBrief =
    options?.previousBrief &&
    options.previousBrief.headline &&
    options.previousBrief.cycleKey !== cycleState.activeCycleKey
      ? options.previousBrief
      : appData?.news?.dailyTopNewsBrief &&
          appData.news.dailyTopNewsBrief.cycleKey !== cycleState.activeCycleKey
        ? appData.news.dailyTopNewsBrief
        : null;
  const previousBriefLine = prevBrief
    ? `PREVIOUS UPDATE (${formatBriefSourceRelativeAge(prevBrief.generatedAt, nowMs)} — Headline: "${prevBrief.headline}"): Bias decisively toward the FRESHEST news and new developments since this update. Carry forward an earlier story ONLY if there is meaningful new fallout, debut production, or an updated status—never rehash stale background.`
    : '';

  const sourceBlock = sourceCandidates
    .map(
      s =>
        `[${s.refId}] (${s.type === 'tweet' ? 'Tweet' : 'Article'} | ${s.author} • ${s.outlet} | ${s.ageLabel || s.publishedAt || 'Recent'}): ${
          s.fullBody || s.title
        }`
    )
    .join('\n');

  const balancedLeagueBlock = buildBalancedLeagueComparisonBlock(appData, { compact: true });
  const nextGameForOpening = resolveNextUpcomingGameForBrief(appData, tg);
  const openingNextOppLabel = nextGameForOpening?.oppName || nextGameForOpening?.oppAbbr || um.oppName || um.oppAbbr || 'Opponent';
  const openingNextWeek = nextGameForOpening?.week || meta.currentWeek || '';
  const keyRecordAbbrs = Array.from(
    new Set(
      [
        activeTeam.abbr,
        String(tg?.opponent?.abbr || '').toUpperCase(),
        String(nextGameForOpening?.oppAbbr || um?.oppAbbr || '').toUpperCase(),
        ...(activeTeam.divisionRivals || [])
      ].filter(ab => ab && authRecords2026.has(ab))
    )
  );
  const keyRecordsLine = keyRecordAbbrs
    .map(ab => `${ab} ${authRecords2026.get(ab).display}`)
    .join(' | ');

  return [
    `DAILY_TOP_NEWS_BRIEF_JSON — Act as an impartial national NFL Editor-in-Chief for "${activeTeam.brandName}" and synthesize today's ${activeTeam.fullName} (${meta.teamRecord || ''}${meta.standingSummary ? `, ${meta.standingSummary}` : ''}, Week ${openingNextWeek}, next ${nextGameForOpening?.homeAway === 'away' ? '@' : 'vs.'} ${openingNextOppLabel}) Top News Brief.`,
    postGameDossierBlock,
    keyRecordsLine
      ? `AUTHORITATIVE ${capYr} TEAM RECORDS (GROUND TRUTH — NEVER USE 2024/2025 RECORDS FROM MEMORY OR SEARCH): ${keyRecordsLine}`
      : '',
    previousBriefLine,
    nfcContenders ? `${activeTeam.conference} Standings & Seed Context: ${nfcContenders}` : '',
    balancedLeagueBlock ? `LEAGUE-WIDE & MATCHUP BALANCE CONTEXT (USE FOR OBJECTIVE PROPORTION — DO NOT FORCE IRRELEVANT STATS):\n${balancedLeagueBlock}` : '',
    !cycleState.isPostGameCycle
      ? `Active Week ${meta.currentWeek || ''} Practice Report (${promptDayCols.gameWeekdayLong} game — ${promptDayCols.long.join('/')} practice schedule; LATEST OFFICIAL ${promptDayCols.full.join('/')} STATUS SUPERSEDES OLDER ARTICLES; NEVER mislabel ${promptDayCols.long[2]}'s final report as Friday): ${sfPr || 'See verified wire sources below.'}`
      : sfPr
        ? `Current Injury Watchlist: ${sfPr}`
        : '',
    openIrWindows ? `Open 21-Day IR Return Windows: ${openIrWindows}` : '',
    capAndTransactionsBlock,
    `VERIFIED BEAT TWEETS & ARTICLES (ORDERED BY SALIENCE & RECENCY — CITE INLINE USING BARE [S#] MARKERS):`,
    sourceBlock || 'No external sources attached.',
    '',
    'FLUID EDITORIAL JUDGMENT & QUALITY PRINCIPLES (READ CAREFULLY — DO NOT BE FORMULAIC):',
    `1. DYNAMIC FOCUS BASED ON REAL-WORLD IMPORTANCE & FRESHNESS: There is NO fixed template of topics. Determine what a sharp, well-informed ${activeTeam.nickname} fan needs to know most right now based on the calendar moment and what actually broke since the last update:`,
    `   - Post-Game: Lead with the game result, record/${activeTeam.division}/seed impact, and defining macro team performance (e.g., historic yardage, explosive plays). Spotlight the primary ${activeTeam.nickname} stars who drove the outcome plus notable debuts and key role-player scores in proper proportion. Pair offensive/defensive bright spots (run stops, takeaways) with candid tape/box-score concerns (pass-rush drought, passing yards/TDs/4th-downs/4Q points yielded, sacks absorbed, penalty yards, in-game injuries) and immediate next-week travel/matchup or division-rival stakes.`,
    `   - Mid-Week In-Season: Center on fresh ${activeTeam.nickname} & opponent injury/practice shifts (always reporting the latest ${promptDayCols.long[2]}/${promptDayCols.long[1]} status over older earlier-week notes using the exact ${promptDayCols.long.join('/')} practice weekdays for this ${promptDayCols.gameWeekdayLong} game, and distinguishing veteran rest from real injuries), balanced two-sided tactical matchup angles (crediting opponent top units and spread realism), and high-impact ${activeTeam.conference} contender news affecting ${activeTeam.city}'s standings or playoff seed.`,
    '   - Offseason (Feb–Aug): Let salary cap maneuvers, free agency, trades, coaching changes, Combine testing, and Draft buzz lead naturally.',
    '   - Breaking / Non-Standard News Anytime: Whenever a major trade, injury, league ruling, or off-field/ownership story (e.g., a front-office or ownership controversy) breaks, give it immediate prominence proportional to its magnitude—never bury big news behind routine filler.',
    `2. FAIR, BALANCED & LEAGUE-CALIBRATED JOURNALISM (ZERO HOMERISM): Maintain the sober, even-handed tone of independent national NFL journalism—never a cheerleading fan blog or team PR release. Pair ${activeTeam.nickname} strengths with candid league-relative vulnerabilities (e.g., defensive pass-rush drought, secondary injuries, penalty discipline, or kicking issues), credit peer contenders and upcoming opponents' top-ranked units honestly, and calibrate matchup framing strictly to the betting spread (e.g., a 2.5-to-3.5-point line signals a tight, competitive test rather than a comfortable edge).`,
    '3. MACRO BEFORE MICRO (PROPORTIONATE CALLOUTS): Never fixate on minor backups, isolated mid-game tweets, or practice trivia at the expense of the big picture, team-wide performance, star players, or glaring unit flaws.',
    '4. TARGET LENGTH & STRUCTURE (NO REDUNDANT TOP SUMMARY PARAGRAPH): Write ~185–240 visible words total across `headline` + 3 to 5 dynamic `bullets` (choose 3, 4, or 5 bullets organically to fit today\'s distinct high-value angles—e.g., 4–5 tight bullets for a packed game recap, 3–4 bullets on a focused news day). Do NOT include a separate summary paragraph; every bullet must add non-redundant information.',
    '5. COMPLETE JOURNALISTIC PROSE & MINIMAL-DISTRACTION CITATIONS (`[S#]`): Write crisp, complete sentences with exact numbers. Place separate bare `[S1]` `[S2]` markers right before punctuation (NEVER group inside one bracket like `[S1, S2]`, NEVER write reporter/outlet names or "per [S1]" in prose, NEVER use teaser phrases like "latest on..."/"click here", rhetorical questions, emojis, or ellipses "...").',
    `6. SUBTOPIC NAMING: Each bullet object in \`bullets\` MUST have a specific, descriptive 2–4 word \`"subtopic"\` naming that exact angle (e.g., ${activeTeam.abbr === 'SF' ? '"Cowboys Shootout Win", "McCaffrey & Purdy Shine"' : '"Statement Road Win", "Offense Fires on All Cylinders"'}, "Weaponry & Debuts", "Defense (Run Stop vs. Pass)", "Looking Ahead", "Secondary Injury Watch") and \`"body"\` containing the 1–3 sentence analysis with \`[S#]\` citations. NEVER write generic placeholder labels such as \`"Bold Subtopic"\`, \`"Subtopic"\`, or \`"Topic Title"\`.`,
    '7. Output ONLY valid raw JSON matching: {"headline":"Crisp 9-15 word headline","bullets":[{"subtopic":"Specific 2-4 Word Subtopic","body":"Factual sentences with inline [S1] markers."}],"citedSourceIds":["S1","S2"]}.'
  ]
    .filter(Boolean)
    .join('\n');
}

const BRIEF_PLACEHOLDER_SUBTOPIC_RE =
  /^(?:[-•*]\s*|\d+[.)]\s*)?(?:\*\*|\[)?\s*(?:bold\s+subtopic|bold\s+heading|bold\s+title|subtopic(?:\s+title|\s+name)?|topic\s+title|section\s+title|bullet\s*\d+)\s*(?:\*\*|\])?\s*[:—–-]\s*/i;

function stripLiteralBoldSubtopicPrefix(str = '') {
  let out = String(str || '').replace(/^(?:[-•*]\s+|\d+[.)]\s+)/, '').trim();
  let guard = 0;
  while (guard < 4 && BRIEF_PLACEHOLDER_SUBTOPIC_RE.test(out)) {
    out = out.replace(BRIEF_PLACEHOLDER_SUBTOPIC_RE, '').trim();
    guard += 1;
  }
  return out;
}

function expandGroupedSourceBracketRefs(str = '') {
  return String(str || '').replace(
    /\[((?:S\d{1,2})(?:\s*(?:[,;/]|&|\band\b)\s*S\d{1,2})+)\](?!\()/gi,
    (_, inner) => {
      const refs = inner.match(/S\d{1,2}/gi) || [];
      return refs.map(r => `[${r.toUpperCase()}]`).join(' ');
    }
  );
}

function sanitizeBriefInlineLinksAndRoster(
  rawText = '',
  byRefId = new Map(),
  sourceCandidates = [],
  rosterPlayers = [],
  citedRefCollector = new Set(),
  rosterOptions = {}
) {
  let text = stripLiteralBoldSubtopicPrefix(
    String(rawText || '')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
      .replace(/\.{3,}|…+/g, '')
  );
  if (!text) return '';

  // Pre-heal any split inline link tail and expand grouped `[S10, S12]` markers into `[S10] [S12]`
  text = expandGroupedSourceBracketRefs(normalizeMarkdownInlineLinksInText(text));

  const linkPlaceholders = [];

  // 1. Convert bare `[S1]` markers (not followed by `(`) directly into placeholders so URL parentheses
  //    (e.g. `#:~:text=Greenlaw%20(knee)...`) are never re-parsed or truncated by Step 2.
  text = text.replace(/\[(S\d{1,2})\](?!\()/gi, (_, refRaw) => {
    const key = String(refRaw || '').toUpperCase();
    const src = byRefId.get(key);
    if (!src?.url) return '';
    citedRefCollector.add(key);
    const label = src.citeLabel || src.author || src.outlet || 'Source';
    const token = `__BRIEF_SRC_LINK_${linkPlaceholders.length}__`;
    linkPlaceholders.push(`[${label}](${encodeMarkdownLinkUrl(src.url)})`);
    return token;
  });

  // 2. Resolve `[Label](S1)` or `[Label](https://...)` (with balanced-parenthesis URL support)
  const mdLinkRe = new RegExp(MARKDOWN_ANY_INLINE_LINK_SOURCE, 'g');
  text = text.replace(mdLinkRe, (_, rawLabel, rawTarget) => {
    const cleanLabel = String(rawLabel || '')
      .replace(/[\[\]]/g, '')
      .trim();
    const targetTrim = String(rawTarget || '').trim();
    const refKey = targetTrim.replace(/^#/, '').toUpperCase();

    let resolvedUrl = null;
    let tipLabel = cleanLabel;
    if (byRefId.has(refKey)) {
      const src = byRefId.get(refKey);
      resolvedUrl = src.url;
      tipLabel = src.citeLabel || src.author || src.outlet || cleanLabel;
      citedRefCollector.add(refKey);
    } else {
      const candidateSafe = sanitizeExternalUrl(targetTrim, null);
      if (candidateSafe && !isPaywalledPublisher('', candidateSafe)) {
        const canonicalCandidate = decodeMarkdownLinkUrlParens(candidateSafe);
        const matchingSrc = sourceCandidates.find(
          s => s.url === candidateSafe || decodeMarkdownLinkUrlParens(s.url) === canonicalCandidate
        );
        if (matchingSrc) {
          citedRefCollector.add(matchingSrc.refId);
          tipLabel = matchingSrc.citeLabel || matchingSrc.author || matchingSrc.outlet || cleanLabel;
        }
        resolvedUrl = candidateSafe;
      } else {
        const lowerLbl = cleanLabel.toLowerCase();
        const fallbackMatch = sourceCandidates.find(
          s =>
            s.author.toLowerCase() === lowerLbl ||
            s.outlet.toLowerCase() === lowerLbl ||
            s.citeLabel.toLowerCase() === lowerLbl
        );
        if (fallbackMatch) {
          resolvedUrl = fallbackMatch.url;
          tipLabel = fallbackMatch.citeLabel || fallbackMatch.author || fallbackMatch.outlet;
          citedRefCollector.add(fallbackMatch.refId);
        }
      }
    }

    if (!resolvedUrl) {
      // Preserve prose label if the model linked actual prose words instead of a bare citation badge
      const isBareCitationBadge = /^(?:S\d{1,2}|source|link|report|espn|nfl|pfr|49ers\.com|@[\w]+)$/i.test(cleanLabel);
      return !isBareCitationBadge && cleanLabel.includes(' ') ? cleanLabel : '';
    }
    const token = `__BRIEF_SRC_LINK_${linkPlaceholders.length}__`;
    linkPlaceholders.push(`[${tipLabel || 'Source'}](${encodeMarkdownLinkUrl(resolvedUrl)})`);
    return token;
  });

  // Strip wrapping parens or "per / via / according to" around link placeholders so icon badges sit cleanly inline
  text = text
    .replace(/,?\s*\b(?:per|via|according to)\s+\(\s*(__BRIEF_SRC_LINK_\d+__)\s*\)/gi, ' $1')
    .replace(/,?\s*\b(?:per|via|according to)\s+(__BRIEF_SRC_LINK_\d+__)/gi, ' $1')
    .replace(/\(\s*(__BRIEF_SRC_LINK_\d+__)\s*\)/g, '$1');

  // 3. Sanitize prose against hallucinated departed/retired players while keeping link tokens intact
  text = sanitizeHallucinatedRosterText(text, rosterPlayers, rosterOptions);

  // 4. Restore verified `[Label](https://...)` markdown tokens (using a replacer fn so `$` in URLs/labels is never expanded!)
  for (let i = 0; i < linkPlaceholders.length; i++) {
    const replacement = linkPlaceholders[i];
    text = text.replace(`__BRIEF_SRC_LINK_${i}__`, () => replacement);
  }
  return text
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function countVisibleBriefWords(text = '') {
  // Inline `[Label](https://...)` renders as an icon-only link pill (0 visible words)
  const plain = stripMarkdownInlineLinks(String(text || ''), { keepLabel: false }).trim();
  if (!plain) return 0;
  return plain.split(/\s+/).filter(Boolean).length;
}

function trimBulletToMaxWordsPreservingLinks(bullet = '', maxWords = 84) {
  if (countVisibleBriefWords(bullet) <= maxWords) return bullet;
  // Protect inline markdown links, decimals, and abbreviations before splitting at sentence boundaries
  const savedLinks = [];
  const masked = String(bullet)
    .replace(new RegExp(MARKDOWN_HTTPS_INLINE_LINK_SOURCE, 'gi'), m => {
      const tok = `__MDLINK_${savedLinks.length}__`;
      savedLinks.push(m);
      return tok;
    })
    .replace(/(\d)\.(\d)/g, '$1__DECDOT__$2')
    .replace(ABBREV_DOT_PROTECT_RE, '$1__ABBRDOT__');
  const sentences = masked.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [masked];
  const restore = s => {
    let out = s.replace(/__DECDOT__/g, '.').replace(/__ABBRDOT__/g, '.');
    for (let i = 0; i < savedLinks.length; i++) {
      const linkVal = savedLinks[i];
      out = out.replace(`__MDLINK_${i}__`, () => linkVal);
    }
    return out;
  };
  if (sentences.length > 1) {
    let acc = '';
    for (const s of sentences) {
      const next = `${acc}${s}`;
      if (acc && countVisibleBriefWords(restore(next)) > maxWords) break;
      acc = next;
    }
    const restored = restore(acc).trim();
    if (restored.length >= 45 && /[.!?]$/.test(restored)) return restored;
  }
  return bullet;
}

const LAZY_TEASER_OR_TRUNCATED_BRIEF_REGEX =
  /\b(click here|read more|catch up on the latest|powered by cisco)\b|^\s*latest on\b|\.{3}|…/i;

function coerceBriefBulletEntryToString(entry) {
  if (typeof entry === 'string') {
    return stripLiteralBoldSubtopicPrefix(entry);
  }
  if (entry && typeof entry === 'object') {
    const rawSub = stripLiteralBoldSubtopicPrefix(
      String(entry.subtopic || entry.title || entry.heading || entry.label || '')
        .replace(/\*\*/g, '')
        .replace(/\s*:\s*$/, '')
        .trim()
    );
    const cleanSub = /^(?:bold\s+subtopic|subtopic|topic\s+title|section\s+title|bullet\s*\d+|topic|heading)$/i.test(
      rawSub
    )
      ? ''
      : rawSub;
    const rawBody = stripLiteralBoldSubtopicPrefix(
      String(entry.body || entry.text || entry.content || entry.summary || '').trim()
    );
    if (!rawBody) return cleanSub;
    if (!cleanSub) return rawBody;
    // Avoid duplicating subtopic if the model also repeated it at the start of `body`
    if (rawBody.toLowerCase().startsWith(`${cleanSub.toLowerCase()}:`)) {
      return rawBody;
    }
    return `${cleanSub}: ${rawBody}`;
  }
  return '';
}

export function parseAndSanitizeDailyTopNewsBrief(
  rawTextOrObj,
  sourceCandidates = [],
  appData = null,
  meta = {}
) {
  const parsed =
    rawTextOrObj && typeof rawTextOrObj === 'object' && !Array.isArray(rawTextOrObj)
      ? rawTextOrObj
      : extractBalancedJsonObject(rawTextOrObj);
  if (!parsed) return null;

  const activeTeamBrief = resolveTeamConfig(appData?.meta?.teamAbbr || appData?.meta?.teamSlug || getActiveTeamConfig());
  const rosterPlayers = appData?.roster?.players || [];
  const oppCtxBrief = collectOpponentRosterContext(appData?.scheduleMatchup?.upcomingMatchup, appData);
  const rosterOptions = {
    team: activeTeamBrief,
    departedPlayers: appData?.roster?.departedPlayers || [],
    opponentPlayers: oppCtxBrief.opponentPlayers,
    opponentAbbr: oppCtxBrief.opponentAbbr,
    approvedExternalNames: Array.isArray(meta?.approvedExternalNames) ? meta.approvedExternalNames : []
  };
  const isPostGameBrief = Boolean(
    meta?.isPostGame || /@postgame-wk\d+/i.test(String(meta?.cycleKey || ''))
  );
  const strictPostGameAbbrs = [];
  if (isPostGameBrief) {
    if (activeTeamBrief?.abbr) strictPostGameAbbrs.push(activeTeamBrief.abbr);
    const recapOpp = String(appData?.scheduleMatchup?.lastCompletedGameRecap?.oppAbbr || '').toUpperCase();
    if (recapOpp) strictPostGameAbbrs.push(recapOpp);
    const schedGames = appData?.scheduleMatchup?.schedule || [];
    const lastComp = [...schedGames].reverse().find(g => g?.completed && !g?.isByeWeek);
    if (lastComp?.opponent?.abbr) strictPostGameAbbrs.push(String(lastComp.opponent.abbr).toUpperCase());
  }
  const repairOpts = isPostGameBrief ? { isPostGame: true, strictPostGameAbbrs } : {};
  const byRefId = new Map(sourceCandidates.map(s => [String(s.refId).toUpperCase(), s]));
  const citedRefIds = new Set(
    Array.isArray(parsed.citedSourceIds)
      ? parsed.citedSourceIds.map(x => String(x || '').toUpperCase()).filter(k => byRefId.has(k))
      : []
  );

  const rawHeadline = stripMarkdownInlineLinks(
    stripEmojisAndUrls(String(parsed.headline || '')),
    { keepLabel: true }
  )
    .replace(/\*\*/g, '')
    .replace(/\.{3,}|…+/g, '')
    .trim();
  const headline = repairHallucinatedTeamRecordsInText(
    sanitizeHallucinatedRosterText(rawHeadline, rosterPlayers, rosterOptions),
    appData,
    repairOpts
  );
  const hasExplicitSummary = typeof parsed.summary === 'string' && parsed.summary.trim().length > 0;
  const summary = hasExplicitSummary
    ? repairHallucinatedTeamRecordsInText(
        sanitizeBriefInlineLinksAndRoster(
          parsed.summary,
          byRefId,
          sourceCandidates,
          rosterPlayers,
          citedRefIds,
          rosterOptions
        ),
        appData,
        repairOpts
      )
    : '';

  if (!headline || headline.length < 8 || !Array.isArray(parsed.bullets)) {
    return null;
  }

  let bullets = parsed.bullets
    .map(b =>
      trimBulletToMaxWordsPreservingLinks(
        repairHallucinatedTeamRecordsInText(
          sanitizeBriefInlineLinksAndRoster(
            coerceBriefBulletEntryToString(b),
            byRefId,
            sourceCandidates,
            rosterPlayers,
            citedRefIds,
            rosterOptions
          ),
          appData,
          repairOpts
        ),
        86
      )
    )
    .filter(b => b.length >= 26)
    .slice(0, 5);

  if (bullets.length < 2) return null;

  // Reject lazy headline-teaser output if an LLM ever produced "latest on..." or "click here"
  const combinedPlain = stripMarkdownInlineLinks(
    `${headline} ${summary} ${bullets.join(' ')}`,
    { keepLabel: false }
  );
  if (LAZY_TEASER_OR_TRUNCATED_BRIEF_REGEX.test(combinedPlain)) {
    return null;
  }

  // Ensure every bullet (and legacy explicit summary if provided) carries at least one inline source link icon if candidates exist
  const hasInlineLinkRe = new RegExp(MARKDOWN_HTTPS_INLINE_LINK_SOURCE, 'i');
  if (summary && sourceCandidates.length > 0 && !hasInlineLinkRe.test(summary)) {
    const s0 = sourceCandidates[0];
    citedRefIds.add(s0.refId);
    const trimmedSum = summary.replace(/([.!?])\s*$/, '');
    parsed._patchedSummary = `${trimmedSum} [${s0.citeLabel}](${encodeMarkdownLinkUrl(s0.url)}).`;
  }
  const finalSummary = summary ? parsed._patchedSummary || summary : '';

  bullets = bullets.map((b, idx) => {
    if (hasInlineLinkRe.test(b) || sourceCandidates.length === 0) return b;
    const fallbackSrc = sourceCandidates[Math.min(idx, sourceCandidates.length - 1)] || sourceCandidates[0];
    citedRefIds.add(fallbackSrc.refId);
    const cleanNoPeriod = b.replace(/([.!?])\s*$/, '');
    return `${cleanNoPeriod} [${fallbackSrc.citeLabel}](${encodeMarkdownLinkUrl(fallbackSrc.url)}).`;
  });

  // Order expandable bottom `sources`: pre-resolved brief sources (from shared KV `data`) & inline-cited sources first, then remaining top StoryRank candidates (up to 12)
  const orderedSources = [];
  const seenSourceUrls = new Set();
  const activeTeamBeatDefault = `${activeTeamBrief.nickname || '49ers'} Beat`;
  const addSrc = src => {
    const cleanUrl = sanitizeExternalUrl(src?.url || '');
    if (!cleanUrl || isPaywalledPublisher(src?.outlet || '', cleanUrl) || seenSourceUrls.has(cleanUrl) || orderedSources.length >= 12) return;
    seenSourceUrls.add(cleanUrl);
    orderedSources.push({
      ...(src.refId ? { refId: src.refId } : {}),
      type: src.type || 'article',
      author: src.author || activeTeamBeatDefault,
      outlet: src.outlet || activeTeamBeatDefault,
      title: src.title || 'Open Report',
      url: cleanUrl,
      publishedAt: src.publishedAt || null
    });
  };
  if (Array.isArray(parsed.sources)) {
    for (const s of parsed.sources) {
      addSrc(s);
    }
  }
  for (const refId of citedRefIds) {
    if (byRefId.has(refId)) addSrc(byRefId.get(refId));
  }
  for (const cand of sourceCandidates) {
    addSrc(cand);
  }

  const coveredStoryKeys = Array.from(
    new Set([
      ...(Array.isArray(parsed.coveredStoryKeys) ? parsed.coveredStoryKeys : []),
      ...sourceCandidates.slice(0, 14).map(s => s.storyKey)
    ].filter(Boolean))
  );
  const coveredUrls = Array.from(
    new Set([
      ...(Array.isArray(parsed.coveredUrls) ? parsed.coveredUrls : []),
      ...orderedSources.map(s => s.url),
      ...sourceCandidates.slice(0, 14).flatMap(s => [s.url, ...(s.confirmingUrls || [])])
    ])
  ).filter(Boolean);

  const nowIso = meta.generatedAt || new Date().toISOString();
  const effectiveGenMs = Date.parse(nowIso) || Date.now();
  const cycleState = resolveNewsBriefCycleState(
    effectiveGenMs,
    appData,
    DAILY_NEWS_BRIEF_PEAK_HOUR_PT
  );
  const cycleKey = meta.cycleKey || cycleState.activeCycleKey;
  const isPostGame =
    meta.isPostGame !== undefined
      ? Boolean(meta.isPostGame)
      : Boolean(cycleState.isPostGameCycle || /@postgame-/i.test(cycleKey));
  const gameWeek =
    meta.gameWeek !== undefined
      ? meta.gameWeek
      : cycleState.targetGame
        ? Number(cycleState.targetGame.week)
        : Number(appData?.meta?.currentWeek) || null;
  const bulletsWords = bullets.reduce((acc, b) => acc + countVisibleBriefWords(b), 0);
  // Rendered UI displays `headline` + `bullets` (no redundant summary box)
  const wordCount = countVisibleBriefWords(headline) + bulletsWords;

  const resolvedSource = meta.source || 'live-gemini-daily';
  const isDeterministicSource =
    resolvedSource === 'pipeline-grounded' || resolvedSource === 'live-deterministic-fallback';
  const resolvedBriefModel =
    meta.modelUsed || (isDeterministicSource ? 'deterministic-grounded' : PRIMARY_GEMINI_REASONING_MODEL);
  const resolvedThinkingLevel =
    meta.thinkingLevel !== undefined
      ? meta.thinkingLevel
      : isDeterministicSource
        ? 'NONE'
        : resolveGeminiThinkingLevelLabel(resolvedBriefModel);
  const prRowsForCov = Array.isArray(appData?.health?.practiceReport) ? appData.health.practiceReport : [];
  const liveHasThuPractice = prRowsForCov.some(
    r => r && r.thu && r.thu !== '-' && !/^vet\s*rest$/i.test(String(r.thu).trim())
  );
  const liveHasFriPractice = prRowsForCov.some(
    r => r && r.fri && r.fri !== '-' && !/^vet\s*rest$/i.test(String(r.fri).trim())
  );
  const practiceReportCoverage =
    parsed?.practiceReportCoverage && typeof parsed.practiceReportCoverage === 'object'
      ? {
          hasThu: Boolean(parsed.practiceReportCoverage.hasThu),
          hasFri: Boolean(parsed.practiceReportCoverage.hasFri)
        }
      : {
          hasThu: liveHasThuPractice,
          hasFri: liveHasFriPractice
        };

  return {
    id: `daily_brief_${cycleKey.replace(/[^A-Za-z0-9_-]/g, '_')}`,
    cycleKey,
    scheduledHourPt: DAILY_NEWS_BRIEF_PEAK_HOUR_PT,
    isPostGame,
    gameWeek,
    teamRecord: String(appData?.meta?.teamRecord || ''),
    generatedAt: nowIso,
    modelUsed: resolvedBriefModel,
    thinkingLevel: resolvedThinkingLevel,
    source: resolvedSource,
    practiceReportCoverage,
    wordCount,
    headline,
    summary: finalSummary,
    bullets,
    coveredStoryKeys,
    coveredUrls,
    sources: orderedSources
  };
}

/**
 * Fluid, Dynamic Newsroom Recap Builder (~185–240 visible words across 3–5 bullets, zero redundant summary box).
 * Adapts focus to what actually matters most in the active news window:
 * - Post-Game: Full box-score & macro game takeaways (total yards, star QB/scrimmage lines, debuts,
 *   honest two-sided defense & penalty discipline, in-game injuries, and upcoming travel/matchup horizon) — zero cap filler.
 * - Mid-Week: Fresh injury/practice shifts, opponent & scheme keys, NFC contender impacts, and breaking stories.
 * - Offseason / Active Transaction Days: Cap restructures, trades, signings, and draft developments when genuinely newsworthy.
 */
export function buildDeterministicDailyTopNewsBrief(appData, nowMs = Date.now(), meta = {}) {
  const candidates = selectTopNewsBriefSourceCandidates(appData, 18, nowMs, {
    maxPublishedMs: meta.maxPublishedMs ?? null
  });
  const cycleState = resolveNewsBriefCycleState(nowMs, appData, DAILY_NEWS_BRIEF_PEAK_HOUR_PT);
  const m = appData?.meta || {};
  const um = appData?.scheduleMatchup?.upcomingMatchup || {};
  const tgPre = cycleState.isPostGameCycle ? cycleState.targetGame : null;
  const isCompletedPostGamePre =
    Boolean(tgPre) && (Boolean(tgPre.completed) || /\bfinal\b/i.test(String(tgPre.statusDetail || '')));
  const nextMatchupInfo = resolveNextUpcomingGameForBrief(appData, isCompletedPostGamePre ? tgPre : null);
  const oppName = nextMatchupInfo.oppName || um.oppName || um.oppAbbr || 'Opponent';
  const wk = nextMatchupInfo.week || m.currentWeek || um.week || '';
  const rec = m.teamRecord || '—';
  const capYr = String(m.seasonYear || 2026);
  const nextYr = String(Number(capYr) + 1);
  const capStatus = hasActiveCapOrTransactionStoryline(appData, candidates, nowMs);
  const capGrossM = ((Number(appData?.cap?.years?.[capYr]?.teamCapSpace || 35_164_858)) / 1e6).toFixed(2);
  const capNextRaw = Number(appData?.cap?.years?.[nextYr]?.teamCapSpace ?? -31_540_066);
  const capNextLabel = `${capNextRaw < 0 ? '-' : '+'}$${(Math.abs(capNextRaw) / 1e6).toFixed(2)}M`;

  const citedIds = [];
  const usedRefSet = new Set();
  const pickCite = (regexOrFn, fallbackIdx = null, { allowUnmatchedFallback = false } = {}) => {
    const pred =
      typeof regexOrFn === 'function'
        ? regexOrFn
        : c => regexOrFn.test(`${c.title || ''} ${c.fullBody || ''}`);
    let found = candidates.find(c => !usedRefSet.has(c.refId) && pred(c));
    if (!found) found = candidates.find(c => pred(c));
    if (!found && allowUnmatchedFallback && fallbackIdx != null && candidates[fallbackIdx]) {
      found = candidates[fallbackIdx];
    }
    if (!found) return '';
    usedRefSet.add(found.refId);
    if (!citedIds.includes(found.refId)) citedIds.push(found.refId);
    return ` [${found.refId}]`;
  };
  const pickMultiCites = (regexOrFn, maxCount = 2) => {
    const pred =
      typeof regexOrFn === 'function'
        ? regexOrFn
        : c => regexOrFn.test(`${c.title || ''} ${c.fullBody || ''}`);
    const picked = [];
    for (const c of candidates) {
      if (picked.length >= maxCount) break;
      if (!usedRefSet.has(c.refId) && pred(c)) {
        usedRefSet.add(c.refId);
        if (!citedIds.includes(c.refId)) citedIds.push(c.refId);
        picked.push(`[${c.refId}]`);
      }
    }
    if (picked.length === 0) {
      const reused = candidates.find(c => pred(c));
      if (reused) {
        if (!citedIds.includes(reused.refId)) citedIds.push(reused.refId);
        picked.push(`[${reused.refId}]`);
      }
    }
    return picked.length > 0 ? ` ${picked.join(' ')}` : '';
  };

  const joinNamesNatural = list => {
    const arr = (list || []).filter(Boolean);
    if (arr.length === 0) return '';
    if (arr.length === 1) return arr[0];
    if (arr.length === 2) return `${arr[0]} and ${arr[1]}`;
    return `${arr.slice(0, -1).join(', ')}, and ${arr[arr.length - 1]}`;
  };

  // 1. Fresh Roster, Trade & Cap facts (strictly gated by recency!)
  const freshMoves = capStatus.freshMoves || [];
  const topFreshTrade = freshMoves[0] || null;
  const recentDebutTrades = (appData?.seasonal?.tradeWarRoom?.completed2026Moves || []).filter(mv => {
    const rawDate = String(mv?.timing || '');
    const mDate = rawDate.match(/\(([A-Za-z]+\s+\d+,\s+\d{4})\)/);
    if (!mDate) return false;
    const ts = Date.parse(mDate[1]);
    return Number.isFinite(ts) && nowMs - ts <= 10 * 86_400_000;
  });

  const BRIEF_POS_UPPER_SRC = '(?:QB|RB|FB|WR|TE|OL|OT|OG|G|C|T|DL|DE|DT|NT|EDGE|LB|ILB|OLB|MLB|DB|CB|S|FS|SS|K|P|LS)';
  let restructureFact = null;
  for (const c of candidates) {
    const txt = `${c.title || ''} ${c.fullBody || ''}`;
    const rm = txt.match(
      new RegExp(
        `[Rr]estructured\\s+(?:(${BRIEF_POS_UPPER_SRC})\\s+)?([A-Z][A-Za-z'’.-]+(?:\\s+[A-Z][A-Za-z'’.-]+)+)[\\s\\S]{0,45}?\\$(\\d+(?:\\.\\d+)?)\\s*[Mm]`
      )
    );
    if (rm) {
      restructureFact = {
        pos: rm[1] ? rm[1].toUpperCase() : '',
        player: rm[2].replace(/\s+(?:For|In|To)$/i, '').trim(),
        millions: rm[3],
        cand: c
      };
      break;
    }
    const convM = txt.match(
      new RegExp(
        `[Cc]onverted\\s+\\$[\\d.]+\\s*[Mm]\\s+of\\s+(?:(${BRIEF_POS_UPPER_SRC})\\s+)?([A-Z][A-Za-z'’.-]+(?:\\s+[A-Z][A-Za-z'’.-]+)+)['’]s[\\s\\S]{0,80}?(?:creating|opening|clearing)\\s+\\$(\\d+(?:\\.\\d+)?)\\s*[Mm]`
      )
    );
    if (convM) {
      restructureFact = {
        pos: convM[1] ? convM[1].toUpperCase() : '',
        player: convM[2].trim(),
        millions: convM[3],
        cand: c
      };
      break;
    }
  }

  let signingFact = null;
  for (const c of candidates) {
    const txt = c.fullBody || c.title || '';
    const sm = txt.match(
      new RegExp(
        `\\b[Ss]igned\\s+(${BRIEF_POS_UPPER_SRC}\\s+[A-Z][A-Za-z'’.-]+(?:\\s+[A-Z][A-Za-z'’.-]+)+)\\s+to\\s+(?:the\\s+)?(?:team['’]?s\\s+)?(practice\\s+squad|active\\s+roster|\\d+-year\\s+deal)`
      )
    );
    if (sm) {
      signingFact = { who: sm[1].trim(), bucket: sm[2].toLowerCase(), cand: c };
      break;
    }
  }

  // 2. Practice Participation & IR Return Window facts (kickoff-day-aware: Sun -> Wed/Thu/Fri, Thu -> Mon/Tue/Wed, Mon -> Thu/Fri/Sat, Fri/Sat -> Tue/Wed/Thu, Wed -> Sun/Mon/Tue)
  const prList = Array.isArray(appData?.health?.practiceReport) ? appData.health.practiceReport : [];
  const irOpenList = (appData?.health?.irAndReserveTracker || []).filter(p => p.isPracticeWindowOpen);
  const detDayCols = resolvePracticeDayColumnLabels(
    nextMatchupInfo.kickoffIso || um.kickoffIso || um.dateIso || ''
  );
  const latestDayInfo = prList.some(p => p.fri && p.fri !== '-')
    ? { key: 'fri', label: detDayCols.long[2] }
    : prList.some(p => p.thu && p.thu !== '-')
      ? { key: 'thu', label: detDayCols.long[1] }
      : prList.some(p => p.wed && p.wed !== '-')
        ? { key: 'wed', label: detDayCols.long[0] }
        : { key: null, label: 'this week' };

  const TEAM_CITY_BY_ABBR = {
    ARI: 'Arizona', ATL: 'Atlanta', BAL: 'Baltimore', BUF: 'Buffalo', CAR: 'Carolina',
    CHI: 'Chicago', CIN: 'Cincinnati', CLE: 'Cleveland', DAL: 'Dallas', DEN: 'Denver',
    DET: 'Detroit', GB: 'Green Bay', HOU: 'Houston', IND: 'Indianapolis', JAX: 'Jacksonville',
    KC: 'Kansas City', LAC: 'LA Chargers', LAR: 'LA Rams', LV: 'Las Vegas', MIA: 'Miami',
    MIN: 'Minnesota', NE: 'New England', NO: 'New Orleans', NYG: 'NY Giants', NYJ: 'NY Jets',
    PHI: 'Philadelphia', PIT: 'Pittsburgh', SEA: 'Seattle', SF: 'San Francisco', TB: 'Tampa Bay',
    TEN: 'Tennessee', WAS: 'Washington', WSH: 'Washington'
  };
  const fmtFromTeam = abbr => TEAM_CITY_BY_ABBR[String(abbr || '').toUpperCase()] || abbr || 'trade partner';
  const fmtInjLabel = raw =>
    String(raw || '')
      .replace(/^NIR\s*-\s*/i, '')
      .toLowerCase()
      .replace(/\bachilles\b/gi, 'Achilles')
      .replace(/\bacl\b/gi, 'ACL')
      .replace(/\bmcl\b/gi, 'MCL');

  const fmtPlayerInj = p => {
    const cleanInj = fmtInjLabel(p.injuryType || p.injury || '');
    return cleanInj && cleanInj !== 'rest' ? `${p.position} ${p.name} (${cleanInj})` : `${p.position} ${p.name}`;
  };

  const dnpPlayers = latestDayInfo.key
    ? prList.filter(
        p =>
          String(p[latestDayInfo.key] || '').toUpperCase() === 'DNP' &&
          !/rest/i.test(p.injuryType || '')
      )
    : prList.filter(p => (p.playProbabilityPct ?? 100) <= 45 && !/rest/i.test(p.injuryType || ''));
  const lpPlayers = latestDayInfo.key
    ? prList.filter(p => String(p[latestDayInfo.key] || '').toUpperCase() === 'LP')
    : prList.filter(p => (p.playProbabilityPct ?? 100) > 45 && (p.playProbabilityPct ?? 100) <= 82);
  const fpPlayers = latestDayInfo.key
    ? prList.filter(
        p => String(p[latestDayInfo.key] || '').toUpperCase() === 'FP' && !/rest/i.test(p.injuryType || '')
      )
    : [];
  const vetRestPlayers = latestDayInfo.key
    ? prList.filter(p => /rest/i.test(`${p[latestDayInfo.key] || ''} ${p.injuryType || ''}`))
    : [];

  const activeTeamBrief = resolveTeamConfig(m.teamAbbr || m.teamSlug || getActiveTeamConfig());
  const briefCoaches = getTeamCoaches(activeTeamBrief, m.coaches);
  const briefTeamNick = activeTeamBrief.nickname || '49ers';
  const briefTeamCity = activeTeamBrief.city || 'San Francisco';
  const briefTeamDiv = activeTeamBrief.division || 'NFC West';
  const briefTeamIsSf = activeTeamBrief.abbr === 'SF';
  const briefTeamNickEsc = briefTeamNick.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const briefStarterQb = (appData?.roster?.players || []).find(
    p => p?.position === 'QB' && (p.rosterBucket === 'active' || p.isStarter)
  );
  const briefStarterRb = (appData?.roster?.players || []).find(
    p => p?.position === 'RB' && (p.rosterBucket === 'active' || p.isStarter)
  );

  const tg = cycleState.isPostGameCycle ? cycleState.targetGame : null;
  const isCompletedPostGame =
    Boolean(tg) && (Boolean(tg.completed) || /\bfinal\b/i.test(String(tg.statusDetail || '')));

  let headline = '';
  const dynamicBullets = [];

  if (isCompletedPostGame) {
    const tgOpp = tg.opponent?.name || tg.opponent?.abbr || 'Opponent';
    const tgOppLast = tgOpp.split(' ').pop();
    const tgCity = TEAM_CITY_BY_ABBR[String(tg.opponent?.abbr || '').toUpperCase()] || tgOppLast;
    const tgWk = tg.week || wk;
    const hasScore = tg.sfScore != null && tg.oppScore != null;
    const scoreStr = hasScore ? `${tg.sfScore}–${tg.oppScore}` : '';
    const isWin = tg.result === 'W' || (hasScore && Number(tg.sfScore) > Number(tg.oppScore));
    const isLoss = tg.result === 'L' || (hasScore && Number(tg.sfScore) < Number(tg.oppScore));
    const recap = appData?.scheduleMatchup?.lastCompletedGameRecap || null;
    const hasMatchingBox =
      recap &&
      (Number(recap.week) === Number(tg.week) || (tg.id && String(recap.gameId) === String(tg.id))) &&
      recap.sfTeamStats?.totalYards > 0;

    if (hasMatchingBox) {
      const sTeam = recap.sfTeamStats;
      const oTeam = recap.oppTeamStats || {};
      const qb = recap.sfPassing?.[0] || null;
      const scrim = recap.sfScrimmageLeaders || [];
      const star1 = scrim[0] || null;
      const standingShort = (m.standingSummary || briefTeamDiv).split('•')[0].trim();
      const locWord = (recap.homeAway || tg.homeAway) === 'away' ? 'road ' : 'home ';

      const marginAbs = hasScore ? Math.abs(Number(tg.sfScore) - Number(tg.oppScore)) : 0;
      headline = isWin
        ? sTeam.totalYards >= 420
          ? `Offense Erupts for ${sTeam.totalYards} Yards as ${briefTeamNick} Outlast ${tgOppLast} ${scoreStr} to Reach ${rec}`
          : `${briefTeamNick} (${rec}) ${marginAbs <= 7 ? 'Outlast' : 'Top'} ${tgOppLast} ${scoreStr} Heading Into Week ${wk}`
        : `${briefTeamNick} (${rec}) Fall ${scoreStr} to ${tgOppLast} Despite ${sTeam.totalYards}-Yard Offensive Outing`;

      // Bullet 1: Macro Game Outcome & Historic/Team Offense
      const gameCite = pickCite(new RegExp(`total yards|records falling|${tgOppLast}`, 'i'), 0);
      const histCite = pickCite(/franchise|history|greatest show/i);
      const histNote =
        sTeam.totalYards >= 550
          ? `—one of the most prolific yardage totals in franchise history${histCite || ''}`
          : ` (${sTeam.yardsPerPlay} yards per play)`;
      const offVerb = sTeam.totalYards >= 420 ? 'erupted for' : 'totaled';
      dynamicBullets.push(
        `${tgOppLast} ${Number(tg.sfScore) + Number(tg.oppScore) >= 70 ? 'Shootout ' : ''}${isWin ? 'Win' : 'Final'}: ${briefTeamCity} moved to ${rec} (${standingShort}) with a ${scoreStr} ${locWord}${isWin ? 'victory over' : 'finish against'} ${tgCity}${gameCite}. The offense ${offVerb} ${sTeam.totalYards} total yards${histNote}.`
      );

      // Bullet 2: Primary Offensive Engines (Top Scrimmage Star + QB)
      if (star1 && qb) {
        const star1Last = star1.name.replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV)$/i, '').split(' ').pop();
        const qbLast = qb.name.split(' ').pop();
        const starCite = pickCite(new RegExp(`${star1Last}|${qbLast}|mvp`, 'i'), 1);
        const recHighlight =
          star1.recYards >= 100
            ? `, including ${star1.recYards} receiving yards${star1.recTds ? ` and ${star1.recTds} receiving scores` : ''}${star1.recLong >= 50 ? ` (long of ${star1.recLong})` : ''}`
            : star1.rushYards >= 100
              ? `, highlighted by ${star1.rushYards} rushing yards`
              : '';
        const sackClause = qb.sacksTaken >= 3 ? ` despite absorbing ${qb.sacksTaken} sacks` : '';
        dynamicBullets.push(
          `${star1Last} & ${qbLast} Shine: ${star1.name} totaled ${star1.scrimmageYards} scrimmage yards and ${star1.totalTds} touchdown${star1.totalTds === 1 ? '' : 's'}${recHighlight}. ${qb.name} threw for ${qb.yards} yards, ${qb.tds} TD${qb.tds === 1 ? '' : 's'}, and ${qb.ints} interception${qb.ints === 1 ? '' : 's'} (${qb.rating} rating)${sackClause}${starCite}.`
        );
      }

      // Bullet 3: Secondary Weapons, Returning Stars & Debuts
      const debutByName = new Map(
        recentDebutTrades.map(mv => [String(mv.player || '').toLowerCase(), mv])
      );
      const supporting = scrim
        .slice(1, 6)
        .slice()
        .sort((a, b) => {
          const aScore =
            a.totalTds * 55 +
            a.scrimmageYards +
            (debutByName.has(a.name.toLowerCase()) ? 48 : 0);
          const bScore =
            b.totalTds * 55 +
            b.scrimmageYards +
            (debutByName.has(b.name.toLowerCase()) ? 48 : 0);
          return bScore - aScore;
        });
      if (supporting.length > 0) {
        const suppClauses = [];
        for (const sp of supporting) {
          const debutMv = debutByName.get(sp.name.toLowerCase()) || null;
          if (debutMv && sp.receptions > 0) {
            suppClauses.push(
              `debuting ${debutMv.position || 'WR'} ${sp.name} caught ${sp.receptions} passes for ${sp.recYards} yards`
            );
          } else if (sp.totalTds >= 2) {
            suppClauses.push(
              `${sp.name} posted ${sp.scrimmageYards} scrimmage yards and ${sp.totalTds} TDs${sp.rushLong >= 40 ? ` (highlighted by a ${sp.rushLong}-yard run)` : ''}`
            );
          } else if (sp.totalTds === 1) {
            suppClauses.push(
              `${sp.name} added ${sp.rushTds ? `a ${sp.rushLong || sp.rushYards}-yard rushing score` : `a ${sp.recLong || sp.recYards}-yard TD catch`}`
            );
          } else if (sp.receptions >= 5 && sp.recYards >= 60 && suppClauses.length < 3) {
            suppClauses.push(`${sp.name} hauled in ${sp.receptions} catches for ${sp.recYards} yards`);
          }
          if (suppClauses.length >= 3) break;
        }
        if (suppClauses.length > 0) {
          const weapCite = pickCite(/deebo|samuel|keenan allen|kittle|black/i, 2);
          const capFirst = `${suppClauses[0].charAt(0).toUpperCase()}${suppClauses[0].slice(1)}`;
          const rest = suppClauses.slice(1);
          const sentence =
            rest.length === 0
              ? `${capFirst}${weapCite}.`
              : rest.length === 1
                ? `${capFirst}, while ${rest[0]}${weapCite}.`
                : `${capFirst}; ${rest[0]}, and ${rest[1]}${weapCite}.`;
          dynamicBullets.push(`Weaponry & Debuts: ${sentence}`);
        }
      }

      // Bullet 4: Honest Two-Sided Defense & Penalty Discipline
      const def = recap.sfDefense || {};
      const defCite = pickCite(/pass rush|pff|defense|mustapha|lenoir|green/i, 3);
      const takeawayMakers = [
        ...(def.interceptions || []).map(i => `${i.name}'s interception`),
        ...(def.fumbleRecoveries || []).map(f => `${f.name}'s fumble recovery`)
      ];
      const brightSpots = [];
      if ((oTeam.totalYards || 0) > 0 && (oTeam.totalYards || 0) <= 325) {
        brightSpots.push(
          `held ${tgCity} to ${oTeam.totalYards} total yards${(def.sacksRecorded || 0) >= 2 ? ` while recording ${def.sacksRecorded} sacks` : ''}`
        );
      } else if ((oTeam.rushingYards || 0) <= 105) {
        brightSpots.push(
          `bottled up ${tgCity}'s ground game (${oTeam.rushingYards} yards, ${oTeam.rushingTds ?? 0} TDs)`
        );
      }
      if ((def.takeawaysForced || 0) > 0) {
        brightSpots.push(
          `forced ${def.takeawaysForced} takeaway${def.takeawaysForced === 1 ? '' : 's'}${takeawayMakers.length ? ` (${takeawayMakers.slice(0, 2).join(' and ')})` : ''}`
        );
      }
      const yieldedBits = [];
      if ((oTeam.netPassingYards || 0) >= 280) {
        yieldedBits.push(
          `${oTeam.netPassingYards} passing yards${oTeam.passingTds ? `, ${oTeam.passingTds} TDs` : ''}`
        );
      }
      const fourthDownM = String(oTeam.fourthDownEff || '').match(/^(\d+)-(\d+)$/);
      if (fourthDownM) {
        const fdMade = Number(fourthDownM[1]);
        const fdAtt = Number(fourthDownM[2]);
        if (fdMade >= 2 && fdAtt >= 2 && fdMade / fdAtt >= 0.5) {
          yieldedBits.push(`${fdMade}-of-${fdAtt} fourth-down conversions`);
        }
      }
      if ((recap.oppFourthQuarterPts || 0) >= 14) {
        yieldedBits.push(`${recap.oppFourthQuarterPts} fourth-quarter points`);
      }
      const lowPassRushPrefix =
        (def.sacksRecorded ?? 9) <= 1
          ? `generated just ${def.sacksRecorded ?? 0} sack${def.sacksRecorded === 1 ? '' : 's'} while yielding `
          : 'yielded ';
      const penTail =
        (sTeam.penaltyYards || 0) >= 80
          ? ` alongside ${sTeam.penaltyYards} team penalty yards`
          : '';
      const inGameExitM = String(recap.inGameInjuryNotes || '').match(
        new RegExp(`${briefTeamNickEsc}:\\s*([A-Z]{1,3}\\s+[A-Z][A-Za-z'.-]+(?:\\s+[A-Z][A-Za-z'.-]+)*)[^.]*?\\b(back|ankle|knee|hamstring|shoulder|concussion|groin)[^.]*?exited`, 'i')
      );
      const injLeadIn = inGameExitM
        ? `Hampered after ${inGameExitM[1]} (${inGameExitM[2].toLowerCase()}) exited, the unit ${lowPassRushPrefix}`
        : `However, the unit ${lowPassRushPrefix}`;
      const defSentence1 =
        brightSpots.length > 0
          ? `The defense ${brightSpots.join(' and ')}. `
          : '';
      const defSentence2 =
        yieldedBits.length > 0
          ? `${injLeadIn}${joinNamesNatural(yieldedBits)}${penTail}${defCite}.`
          : `${briefCoaches.dc}'s unit closed out the final possessions${defCite}.`;
      dynamicBullets.push(`Defense & Trench Tape: ${defSentence1}${defSentence2}`);

      // Bullet 5: Post-Game Health & Next-Week Horizon
      const nextCite = pickCite(
        new RegExp(`${nextMatchupInfo.isMexicoCity ? 'sea level|altitude|mexico|' : ''}${oppName.split(' ').pop()}`, 'i'),
        4
      );
      const nextVenueStr = nextMatchupInfo.isMexicoCity
        ? `high-altitude preparations ahead of ${detDayCols.gameWeekdayLong}'s Week ${wk} matchup with the ${oppName} in Mexico City`
        : `Week ${wk} preparations against the ${oppName}`;
      const watchAreas = [];
      if ((qb?.sacksTaken || 0) >= 4) watchAreas.push('interior pass protection');
      if ((def.sacksRecorded ?? 9) <= 1) watchAreas.push('four-man pass rush');
      if (inGameExitM) watchAreas.push('postgame injury recovery');
      const watchLead =
        watchAreas.length > 0
          ? `${joinNamesNatural(watchAreas).replace(/^./, ch => ch.toUpperCase())} headline early-week focus`
          : 'Recovery and game-plan install headline the week';
      const postOdds =
        appData?.seasonal?.playoffPicture?.baselineSimulation?.teamOdds ||
        appData?.seasonal?.playoffPicture?.baselineSimulation?.sfOdds ||
        {};
      const nextKickStr = nextMatchupInfo.kickoffDisplay ? ` on ${nextMatchupInfo.kickoffDisplay}` : '';
      const nextVenueLoc = formatBriefVenueString(nextMatchupInfo.venue);
      const nextVenueBit = nextVenueLoc && !nextMatchupInfo.isMexicoCity ? ` at ${nextVenueLoc}` : '';
      const oddsBit =
        postOdds.makePlayoffsPct != null
          ? ` with ${postOdds.makePlayoffsPct}% postseason odds and ${postOdds.winDivisionPct ?? 0}% ${briefTeamDiv} title equity`
          : '';
      dynamicBullets.push(
        `Looking Ahead: ${watchLead} as ${briefTeamCity} turns to ${nextVenueStr}${nextVenueBit}${nextKickStr}${oddsBit}${nextCite}.`
      );
    } else {
      // Fallback Post-Game when ESPN boxscore JSON is unavailable — NEVER fabricate offensive star credits or reuse pre-game injury rows!
      headline = isWin
        ? `${briefTeamNick} (${rec}) Outlast ${tgOpp} ${scoreStr ? `${scoreStr} ` : ''}Heading Into Week ${wk}`
        : isLoss
          ? `${briefTeamNick} (${rec}) Drop Week ${tgWk} Matchup Against ${tgOpp}, Reset for ${oppName}`
          : `${briefTeamNick} (${rec}) Complete Week ${tgWk} vs. ${tgOpp}, Turn to Week ${wk}`;

      const tgKoMs = tg.dateIso ? Date.parse(tg.dateIso) : NaN;
      const postGameCandidates = Number.isFinite(tgKoMs)
        ? candidates.filter(c => {
            const pMs = c?.publishedAt ? Date.parse(c.publishedAt) : NaN;
            return Number.isFinite(pMs) && pMs >= tgKoMs + 2 * 3_600_000;
          })
        : [];
      const pickPostGameCite = (re, fallback = null) => {
        const pgMatch = postGameCandidates.find(c => !usedRefSet.has(c.refId) && re.test(`${c.title || ''} ${c.fullBody || ''}`))
          || postGameCandidates.find(c => re.test(`${c.title || ''} ${c.fullBody || ''}`));
        if (pgMatch) {
          usedRefSet.add(pgMatch.refId);
          if (!citedIds.includes(pgMatch.refId)) citedIds.push(pgMatch.refId);
          return ` [${pgMatch.refId}]`;
        }
        return fallback ? pickCite(fallback) : '';
      };

      const gameLeadCite = pickPostGameCite(new RegExp(`${tgOppLast}|final|win|victory|defeat|over`, 'i'), new RegExp(tgOppLast, 'i'));
      const oppShortForCite = String(oppName || '').split(/\s+/).pop() || '';
      const defCite = pickPostGameCite(/defense|sack|interception|turnover|takeaway|pass rush|coverage|tackle/i);
      const healthPostCite = pickPostGameCite(/injury|ankle|knee|shoulder|groin|achilles|hamstring|status|exited|postgame/i);

      dynamicBullets.push(
        `Week ${tgWk} Result & Standings: ${briefTeamCity} (${rec}) ${isWin ? `closed out a ${scoreStr ? `${scoreStr} ` : ''}win over` : isLoss ? `fell ${scoreStr ? `${scoreStr} ` : ''}to` : 'wrapped up action against'} the ${tgOpp}${gameLeadCite}, ${isWin ? `holding ${m.standingSummary || `its ${briefTeamDiv} pace`}` : 'shifting immediate focus'} entering Week ${wk} against the ${oppName}.`
      );

      // Extract grounded post-game takeaway strictly from verified post-game wire items (zero hardcoded star names!)
      const postGameTakeawayCand = postGameCandidates.find(c => {
        const txt = String(c.summary || c.title || '').trim();
        if (txt.length < 40 || /\?/.test(txt)) return false;
        return new RegExp(`\\b(${tgOppLast}|win|victory|touchdown|td|yards|start|defense|interception|sack|final)\\b`, 'i').test(txt);
      });
      if (postGameTakeawayCand) {
        const rawTakeaway = String(
          postGameTakeawayCand.summary && postGameTakeawayCand.summary.length >= 45
            ? postGameTakeawayCand.summary
            : postGameTakeawayCand.title || ''
        )
          .replace(/\s+/g, ' ')
          .trim();
        const protectedTxt = rawTakeaway
          .replace(/(\d)\.(\d)/g, '$1__DECDOT__$2')
          .replace(ABBREV_DOT_PROTECT_RE, '$1__ABBRDOT__');
        const firstSentence = (protectedTxt.match(/^[^.!?]+[.!?]?/) || [protectedTxt])[0]
          .replace(/__DECDOT__/g, '.')
          .replace(/__ABBRDOT__/g, '.')
          .trim()
          .replace(/[.!?]+$/, '');
        usedRefSet.add(postGameTakeawayCand.refId);
        if (!citedIds.includes(postGameTakeawayCand.refId)) citedIds.push(postGameTakeawayCand.refId);
        dynamicBullets.push(
          `Postgame Takeaways: ${firstSentence} [${postGameTakeawayCand.refId}], while ${briefCoaches.hc} and ${briefCoaches.dc} evaluate pass-rush pressure and coverage discipline on tape${defCite}.`
        );
      } else {
        dynamicBullets.push(
          `Postgame Film Review: ${briefCoaches.hc} and DC ${briefCoaches.dc} turn immediately to All-22 evaluation of offensive execution, pass-rush pressure, and coverage discipline from Week ${tgWk} against ${tgCity} before opening Week ${wk} install${defCite}.`
        );
      }

      // Post-game health: ONLY cite players who sustained in-game Week `tgWk` injuries OR actually missed Week `tgWk`
      // with a verified medical injury (NEVER dump stale pre-game Week 11/12 practice lists of players who played!).
      const playedIdsPost = new Set((appData?._livePlayedPlayerIds || []).map(String));
      const dnpIdsPost = new Set((appData?._liveDnpPlayerIds || []).map(String));
      const healthAlreadyRolledToNextWk = Number(appData?.health?.week || 0) > Number(tgWk || 0);
      const isNonMedicalOrRest = p =>
        !p?.injuryType ||
        /vet\s*rest|not\s+injury\s+related|\bnir\b|coach'?s?\s*decision|healthy\s*scratch|personal|undisclosed/i.test(
          `${p.injuryType || ''} ${p.gameStatus || ''}`
        );
      const verifiedPostGameHealth = prList.filter(p => {
        if (!p || isNonMedicalOrRest(p)) return false;
        const pid = String(p.playerId || '');
        if (p.sustainedInLastGame || p.isInGameInjury) return true;
        if (pid && playedIdsPost.has(pid)) return false;
        if (pid && dnpIdsPost.has(pid)) return true;
        if (healthAlreadyRolledToNextWk && !latestDayInfo.key) {
          // Rolled-over Week N+1 rows with blank W/T/F (already filtered against played IDs)
          return true;
        }
        // If static pre-game Week tgWk report hasn't rolled yet, only include explicit medical Outs (never Questionables who played!)
        return /^out$/i.test(String(p.gameStatus || '').trim());
      });
      const recoveryNames = joinNamesNatural(verifiedPostGameHealth.slice(0, 3).map(fmtPlayerInj));
      dynamicBullets.push(
        recoveryNames
          ? `Postgame Health & Week ${wk} Horizon: Medical staff evaluate ${recoveryNames} coming out of Week ${tgWk} ahead of ${detDayCols.long[0]}'s initial Week ${wk} practice report for the ${oppName}${healthPostCite}.`
          : `Postgame Health & Week ${wk} Horizon: ${briefTeamCity} monitors postgame recovery across the active 53-man roster ahead of ${detDayCols.long[0]}'s initial Week ${wk} practice report for the ${oppName}${healthPostCite}.`
      );
    }
  } else {
    // Mid-Week / Monday-Presser / Breaking News / Offseason Dynamic Selection (Zero Canned Boilerplate & Zero Forced Cap Filler!)
    const oppShortToken = String(oppName || '').split(/\s+/).pop() || '';
    const activeEvalPlayers = prList.filter(p => !p.isIrReturnWindow && !/rest/i.test(p.injuryType || ''));
    const schedList = Array.isArray(appData?.scheduleMatchup?.schedule)
      ? appData.scheduleMatchup.schedule
      : [];
    const latestDoneGame = [...schedList].reverse().find(g => g?.completed && !g?.isByeWeek) || null;
    const latestDoneKickMs =
      latestDoneGame?.dateIso || latestDoneGame?.date
        ? Date.parse(latestDoneGame.dateIso || latestDoneGame.date)
        : NaN;
    const isFreshRecentGameFallout =
      Boolean(latestDoneGame) &&
      Number.isFinite(latestDoneKickMs) &&
      nowMs - latestDoneKickMs >= 0 &&
      nowMs - latestDoneKickMs <= 60 * 3_600_000;
    const recentRecap = appData?.scheduleMatchup?.lastCompletedGameRecap || null;
    const hasRecentBox =
      isFreshRecentGameFallout &&
      recentRecap &&
      (Number(recentRecap.week) === Number(latestDoneGame.week) ||
        (latestDoneGame.id && String(recentRecap.gameId) === String(latestDoneGame.id))) &&
      Number(recentRecap.sfTeamStats?.totalYards || 0) > 0;

    const passRushRe =
      /\b(pass[- ]?rush|sack drought|not getting (?:many\/any )?sacks|fourth[- ]quarter|defensive[- ]line fatigue|bosa|buckner)\b/i;
    const hasPassRushStory = candidates.some(c => passRushRe.test(`${c.title || ''} ${c.fullBody || ''}`));
    const hasHealthHeadlineFocus =
      dnpPlayers.length > 0 || activeEvalPlayers.length > 0 || irOpenList.length > 0;

    const stripNameSuffixForSurname = nm =>
      String(nm || '')
        .replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)(?=$|[^A-Za-z])/gi, '')
        .trim()
        .split(/\s+/)
        .pop() || '';
    const headlineTopics = [];
    if (topFreshTrade?.player) headlineTopics.push(`${topFreshTrade.player} Trade`);
    if (restructureFact?.player) headlineTopics.push(`${stripNameSuffixForSurname(restructureFact.player)} Restructure`);
    if (hasPassRushStory) headlineTopics.push('Pass-Rush Review');
    if (latestDayInfo.key) {
      headlineTopics.push(`${latestDayInfo.label} Injury Report`);
    } else if (hasHealthHeadlineFocus) {
      headlineTopics.push('Injury Updates');
    } else if (hasRecentBox && latestDoneGame?.opponent?.name) {
      headlineTopics.push(`${latestDoneGame.opponent.name.split(' ').pop()} Fallout`);
    }
    const cleanOppTail =
      oppShortToken && !/^(opponent|tbd|bye)$/i.test(oppShortToken)
        ? ` Ahead of ${oppShortToken}`
        : '';
    if (headlineTopics.length === 0) {
      headlineTopics.push(oppShortToken ? `${oppShortToken} Preparation` : 'Weekly Update');
      headline = `${briefTeamNick} (${rec}) Week ${wk} Briefing: ${headlineTopics[0]}`;
    } else {
      headline = `${briefTeamNick} (${rec}) Week ${wk} Briefing: ${headlineTopics.slice(0, 2).join(' & ')}${cleanOppTail}`;
    }

    // Optional Bullet A: Fresh Trade, Signing, or Cap Restructure (ONLY if genuinely active!)
    if (topFreshTrade || signingFact || restructureFact || capStatus.isOffseason) {
      const rosterSentences = [];
      if (topFreshTrade?.player) {
        const cleanCost = String(topFreshTrade.costSummary || 'Day 3 draft capital')
          .replace(/\s*\(via [^)]+\)/i, '')
          .toLowerCase();
        const officialTradeCite = pickCite(
          c =>
            /acquire|trade/i.test(c.title) &&
            new RegExp(stripNameSuffixForSurname(topFreshTrade.player).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(c.title)
        );
        const psClause = signingFact ? ` and signed ${signingFact.who} to the ${signingFact.bucket}` : '';
        rosterSentences.push(
          `${briefCoaches.gm} acquired ${topFreshTrade.position} ${topFreshTrade.player} from ${fmtFromTeam(topFreshTrade.acquiredFrom)} for a ${cleanCost}${psClause}${officialTradeCite}.`
        );
      } else if (signingFact) {
        rosterSentences.push(
          `${briefTeamCity} signed ${signingFact.who} to the ${signingFact.bucket}${pickCite(/signed|roster|practice squad/i)}.`
        );
      }
      if (restructureFact) {
        const rCite = pickCite(/restructur|cap space/i);
        const capExecName = briefTeamIsSf ? 'Paraag Marathe' : `${briefTeamCity}'s front office`;
        rosterSentences.push(
          `${capExecName} converted base salary on ${restructureFact.pos ? `${restructureFact.pos} ` : ''}${restructureFact.player} to clear $${restructureFact.millions}M${rCite}, setting ${capYr} room at $${capGrossM}M toward ${nextYr}'s ${capNextLabel} cap horizon.`
        );
      } else if (capStatus.isOffseason) {
        rosterSentences.push(
          `${briefTeamCity} manages $${capGrossM}M in ${capYr} cap space alongside ${nextYr}'s ${capNextLabel} projection${pickCite(/cap|contract|draft|free agen/i)}.`
        );
      }
      if (rosterSentences.length > 0) {
        dynamicBullets.push(`Roster & Front Office: ${rosterSentences.join(' ')}`);
      }
    }

    // Bullet B (Monday/Early-Week Presser Cycle): Grounded Recent-Game Offensive & Defensive Fallout
    if (hasRecentBox) {
      const rOpp = latestDoneGame.opponent?.name || latestDoneGame.opponent?.abbr || 'Opponent';
      const rOppLast = rOpp.split(' ').pop();
      const rCity = TEAM_CITY_BY_ABBR[String(latestDoneGame.opponent?.abbr || '').toUpperCase()] || rOppLast;
      const rScore =
        latestDoneGame.sfScore != null && latestDoneGame.oppScore != null
          ? `${latestDoneGame.sfScore}–${latestDoneGame.oppScore}`
          : '';
      const rWin =
        latestDoneGame.result === 'W' ||
        (latestDoneGame.sfScore != null && Number(latestDoneGame.sfScore) > Number(latestDoneGame.oppScore));
      const sTeam = recentRecap.sfTeamStats;
      const qb = recentRecap.sfPassing?.[0] || null;
      const star1 = recentRecap.sfScrimmageLeaders?.[0] || null;
      const standingShort = (m.standingSummary || briefTeamDiv).split('•')[0].trim();
      const offNoiseRe = /\b(defensive struggles|fumble call|challenged|pass[- ]?rush|ticket prices|achilles|tendinitis|injury)\b/i;
      const offCites = pickMultiCites(
        c => {
          const txt = `${c.title || ''} ${c.fullBody || ''}`;
          if (offNoiseRe.test(txt)) return false;
          return new RegExp(`584|records|offense|mccaffrey|purdy|deebo|keenan allen|${rOppLast.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(txt);
        },
        2
      );
      const starTail =
        star1 && qb
          ? ` ${star1.name} totaled ${star1.scrimmageYards} scrimmage yards and ${star1.totalTds} touchdown${star1.totalTds === 1 ? '' : 's'} while ${qb.name} threw for ${qb.yards} yards and ${qb.tds} TDs in ${briefCoaches.hc}'s attack${pickCite(c => !offNoiseRe.test(`${c.title} ${c.fullBody}`) && new RegExp(`${star1.name.split(' ').pop()}|${qb.name.split(' ').pop()}|offense|deebo|keenan allen`, 'i').test(`${c.title} ${c.fullBody}`))}.`
          : '';
      dynamicBullets.push(
        `${rOppLast} Offensive Surge: Fresh off moving to ${rec} (${standingShort}) with a ${rScore ? `${rScore} ` : ''}${rWin ? 'win over' : 'result against'} ${rCity}, ${briefTeamCity} piled up ${sTeam.totalYards} total yards${offCites}.${starTail}`
      );

      if (hasPassRushStory) {
        const def = recentRecap.sfDefense || {};
        const prCites = pickMultiCites(passRushRe, 2);
        const mentionsBosaBuckner = briefTeamIsSf && candidates.some(
          c => /\bbosa\b/i.test(`${c.title} ${c.fullBody}`) && /\bbuckner\b/i.test(`${c.title} ${c.fullBody}`)
        );
        const frontLead = mentionsBosaBuckner
          ? 'Even with Nick Bosa and DeForest Buckner anchoring the front, San Francisco'
          : briefTeamCity;
        const sackPhrase =
          def.sacksRecorded != null && def.sacksRecorded <= 1
            ? `generated just ${def.sacksRecorded} sack${def.sacksRecorded === 1 ? '' : 's'}`
            : 'faced late-game pressure questions';
        dynamicBullets.push(
          `Pass-Rush & Front Review: ${frontLead} ${sackPhrase} against ${rCity}, with ${briefCoaches.hc} pointing to fourth-quarter defensive-line fatigue after the front graded solidly early${prCites}.`
        );
      }
    }

    // Bullet C: Fresh Team Injury / Practice & 21-Day IR Return Window Updates (distinct topic-matched cites)
    const healthSentences = [];
    if (!latestDayInfo.key) {
      if (activeEvalPlayers.length > 0) {
        const evalSurnameRe = new RegExp(
          `\\b(${activeEvalPlayers
            .slice(0, 4)
            .map(p => stripNameSuffixForSurname(p.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .filter(Boolean)
            .join('|')})\\b`,
          'i'
        );
        const injuryCtxRe =
          /\b(injur(?:y|ies|ed)|achilles|tendinitis|day[- ]to[- ]day|practice|status|sideline|back\s+(?:injury|tightness|issue)|cornerbacks?)\b/i;
        const evalCites = pickMultiCites(
          c => {
            const txt = `${c.title || ''} ${c.fullBody || ''}`;
            return injuryCtxRe.test(txt) && (evalSurnameRe.test(txt) || /\binjury\s+updates\b/i.test(txt));
          },
          2
        );
        healthSentences.push(
          `Entering Week ${wk} preparation, head coach ${briefCoaches.hc} and the medical staff evaluate ${joinNamesNatural(activeEvalPlayers.slice(0, 4).map(fmtPlayerInj))} ahead of ${detDayCols.long[0]}'s initial participation report${evalCites}.`
        );
      }
      if (irOpenList.length > 0) {
        const irNamesRe = new RegExp(
          irOpenList
            .slice(0, 3)
            .map(p => stripNameSuffixForSurname(p.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
            .filter(Boolean)
            .join('|') + '|21-day|injured reserve|injury updates|return to practice',
          'i'
        );
        const irCite = pickCite(irNamesRe);
        healthSentences.push(
          `${joinNamesNatural(irOpenList.slice(0, 3).map(fmtPlayerInj))} continue ramping inside active 21-day Injured Reserve practice windows toward potential 53-man roster activation${irCite}.`
        );
      }
    } else {
      if (irOpenList.length > 0) {
        const irCite = pickCite(
          new RegExp(stripNameSuffixForSurname(irOpenList[0].name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
        );
        const nonIrLp = lpPlayers.filter(lp => !irOpenList.some(ir => ir.name === lp.name));
        const lpPart =
          nonIrLp.length > 0
            ? ` alongside limited work for ${joinNamesNatural(nonIrLp.slice(0, 3).map(fmtPlayerInj))}`
            : '';
        healthSentences.push(
          `${briefTeamCity} opened ${irOpenList[0].position} ${irOpenList[0].name}'s 21-day IR practice window${lpPart}${irCite}.`
        );
      } else if (lpPlayers.length > 0) {
        healthSentences.push(
          `${joinNamesNatural(lpPlayers.slice(0, 3).map(fmtPlayerInj))} logged limited practice reps ${latestDayInfo.label}${pickCite(/injury|practice|limited/i)}.`
        );
      }
      if (dnpPlayers.length > 0) {
        const injRepCite = pickCite(/injury report|miss practice|no practice|did not practice/i);
        const fpTail =
          fpPlayers.length > 0
            ? `, while ${joinNamesNatural(fpPlayers.slice(0, 2).map(fmtPlayerInj))} practiced in full`
            : vetRestPlayers.length > 0
              ? `, with ${joinNamesNatural(vetRestPlayers.slice(0, 2).map(p => p.name))} taking veteran rest`
              : '';
        healthSentences.push(
          `${joinNamesNatural(dnpPlayers.slice(0, 4).map(fmtPlayerInj))} did not practice ${latestDayInfo.label}${fpTail}${injRepCite}.`
        );
      }
    }
    if (healthSentences.length === 0) {
      healthSentences.push(
        `Core starters enter ${latestDayInfo.label} on track as medical staff monitor routine recovery ahead of the ${oppName}${pickCite(/health|injury|practice/i)}.`
      );
    }
    dynamicBullets.push(`Injury & Practice Status: ${healthSentences.join(' ')}`);

    // Bullet D: Grounded Upcoming Opponent & Conference Playoff Horizon (zero canned tactical filler!)
    const briefStaffLead = `${briefCoaches.hc} and DC ${briefCoaches.dc}`;
    const nextOppAbbrUpper = String(nextMatchupInfo.oppAbbr || um.oppAbbr || '').toUpperCase();
    const umMatchesNext =
      Boolean(nextOppAbbrUpper) &&
      String(um.oppAbbr || '').toUpperCase() === nextOppAbbrUpper &&
      !um.completed &&
      !/\bfinal\b/i.test(String(um.statusDetail || ''));
    const rawCoachHead = umMatchesNext
      ? String(um?.coachingMatchup?.headline || '')
          .replace(/^Kyle Shanahan\s*&\s*DC\s*Raheem Morris\s*vs\.?\s*/i, '')
          .replace(new RegExp(`^${briefCoaches.hc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s*&\\s*DC\\s*${briefCoaches.dc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})?\\s*vs\\.?\\s*`, 'i'), '')
          .trim()
      : '';
    const coachHeadline = rawCoachHead
      .replace(new RegExp(`^(?:the\\s+)?(?:${oppName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}|${oppShortToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\s+`, 'i'), '')
      .trim();
    const sfOdds =
      appData?.seasonal?.playoffPicture?.baselineSimulation?.teamOdds ||
      appData?.seasonal?.playoffPicture?.baselineSimulation?.sfOdds ||
      {};
    const authRecMapDet = collectAuthoritative2026TeamRecords(appData);
    const nextOppRecordClean =
      authRecMapDet.get(nextOppAbbrUpper)?.display ||
      nextMatchupInfo.oppRecord ||
      (umMatchesNext ? um.oppRecord : '') ||
      'NFL';
    const spreadNote = umMatchesNext && um.betting?.spread ? `, ${um.betting.spread}` : '';
    const oppContext = coachHeadline
      ? `${oppName} (${nextOppRecordClean}${spreadNote}, ${coachHeadline})`
      : `${oppName} (${nextOppRecordClean}${spreadNote})`;
    const oppRe = new RegExp(
      `${oppShortToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${nextMatchupInfo.isMexicoCity ? '|altitude|mexico city' : ''}|power rankings`,
      'i'
    );
    const tvGuideNoiseRe = /\b(how to watch|watch,\s*stream|tv channel|live stream|plus odds)\b/i;
    const matchupCites = pickMultiCites(
      c => {
        const txt = `${c.title || ''} ${c.fullBody || ''}`;
        return oppRe.test(txt) && !tvGuideNoiseRe.test(txt);
      },
      2
    );
    const playoffCite = pickCite(/playoff|seed|nfc|afc|standings|division|power rankings/i);
    const venueClause = nextMatchupInfo.isMexicoCity ? ' at high altitude in Mexico City' : '';
    const oppAbbrClean = String(nextMatchupInfo.oppAbbr || um.oppAbbr || '').toUpperCase();
    let oppStrengthClause = '';
    if (oppAbbrClean && oppAbbrClean !== 'TBD' && oppAbbrClean !== 'BYE') {
      const oppTopMetric = (appData?.scheduleMatchup?.teamStats?.units || [])
        .flatMap(u => u.coreRows || [])
        .map(r => {
          const op = (r.leaderboard || []).find(x => x.team === oppAbbrClean);
          return op && Number(op.rank) <= 5 ? { label: r.label, rank: Number(op.rank), disp: op.disp } : null;
        })
        .filter(Boolean)
        .sort((a, b) => a.rank - b.rank)[0];
      if (oppTopMetric) {
        oppStrengthClause = `—a unit ranked #${oppTopMetric.rank} in ${oppTopMetric.label} (${oppTopMetric.disp})`;
      }
    }

    const teamConf = activeTeamBrief.conference || 'NFC';
    const teamDiv = activeTeamBrief.division || 'NFC West';
    const teamCity = activeTeamBrief.city || 'San Francisco';
    if (dynamicBullets.length >= 3) {
      // Combine upcoming matchup + opponent strength + conference playoff position cleanly in one tight bullet (~50 words)
      dynamicBullets.push(
        `Week ${wk} ${oppShortToken || 'Matchup'} & ${teamConf} Standing: Turning to the ${oppContext}${venueClause}${oppStrengthClause}${matchupCites}, ${teamCity} (${rec}, ${m.standingSummary || teamDiv}) holds a ${sfOdds.makePlayoffsPct ?? 50}% postseason projection, ${sfOdds.winDivisionPct ?? 25}% ${teamDiv} title mark, and ${sfOdds.seed1ByePct ?? 10}% #1 Seed Bye equity${playoffCite}.`
      );
    } else {
      const dnpCbPlayers = dnpPlayers.filter(p => /CB|DB/i.test(p.position));
      const cbStoryCite = pickCite(/corner|secondary/i);
      if (dnpCbPlayers.length >= 2 && cbStoryCite) {
        dynamicBullets.push(
          `Week ${wk} Matchup & Secondary Watch: With cornerbacks ${joinNamesNatural(dnpCbPlayers.map(p => p.name))} sidelined ${latestDayInfo.label}${cbStoryCite}, ${briefStaffLead} turn focus to the ${oppContext}${venueClause}${oppStrengthClause}${matchupCites}.`
        );
      } else {
        const oppTeamEntry = ALL_NFL_TEAMS.find(
          t => String(t.abbr || '').toUpperCase() === nextOppAbbrUpper
        );
        const matchupScopeLabel =
          oppTeamEntry?.conference && oppTeamEntry.conference !== teamConf
            ? 'interconference matchup'
            : `${teamConf} matchup`;
        dynamicBullets.push(
          `Week ${wk} ${oppShortToken || 'Opponent'} Outlook: ${briefStaffLead} open installation for the ${oppContext}${venueClause}${oppStrengthClause} as ${teamCity} prepares for a pivotal ${matchupScopeLabel}${matchupCites}.`
        );
      }
      dynamicBullets.push(
        `${teamConf} Playoff Trajectory: Entering Week ${wk} at ${rec} (${m.standingSummary || teamDiv}), ${teamCity} carries a ${sfOdds.makePlayoffsPct ?? 50}% postseason projection, ${sfOdds.winDivisionPct ?? 25}% ${teamDiv} division title mark, and ${sfOdds.seed1ByePct ?? 10}% #1 Seed Bye equity into the conference stretch${playoffCite}.`
      );
    }

    // Bullet E: Fresh Beat Wire Storyline ONLY when we have <4 bullets, with abbreviation-safe complete sentence & dangling-tail guard
    if (dynamicBullets.length < 4) {
      const DANGLING_TAIL_RE = /\b(vs|versus|for|with|in|at|to|of|from|after|against|over|and|or|the|a|an)$/i;
      const oppAbbrForLead = String(nextMatchupInfo.oppAbbr || um.oppAbbr || '').toUpperCase();
      const unusedLead = candidates.find(c => {
        if (usedRefSet.has(c.refId)) return false;
        const txt = `${c.title || ''} ${c.summary || ''} ${c.fullBody || ''}`;
        if (/\?|latest on|click here|morning report/i.test(txt)) return false;
        const candidateText = c.summary?.length >= 45 ? c.summary : c.title?.length >= 42 ? c.title : c.fullBody || '';
        if (candidateText.length < 42) return false;
        if (!briefTeamIsSf && oppAbbrForLead !== 'SF' && hasCrossTeam49ersLeak(candidateText, activeTeamBrief, oppAbbrForLead)) {
          return false;
        }
        return true;
      });
      if (unusedLead) {
        const rawLeadTxt =
          unusedLead.summary && unusedLead.summary.length >= 45
            ? unusedLead.summary
            : unusedLead.title && unusedLead.title.length >= 42
              ? unusedLead.title
              : unusedLead.fullBody || unusedLead.title;
        const protectedLead = String(rawLeadTxt || '')
          .replace(/(\d)\.(\d)/g, '$1__DECDOT__$2')
          .replace(ABBREV_DOT_PROTECT_RE, '$1__ABBRDOT__');
        let firstSent = (protectedLead.match(/^[^.!?]+[.!?]?/) || [protectedLead])[0]
          .replace(/__DECDOT__/g, '.')
          .replace(/__ABBRDOT__/g, '.')
          .replace(/^\s*(49ers|Niners)\s+\1\b/i, '$1')
          .trim()
          .replace(/[.!?]+$/, '');
        const quoteCount = (firstSent.match(/"/g) || []).length;
        if (quoteCount % 2 === 1) firstSent = `${firstSent}"`;
        if (firstSent.length >= 36 && !DANGLING_TAIL_RE.test(firstSent)) {
          usedRefSet.add(unusedLead.refId);
          citedIds.push(unusedLead.refId);
          const subLabel = /nfc|afc|division|rival|playoff|seed|wild\s*card/i.test(rawLeadTxt)
            ? `${teamConf || 'Conference'} & Opponent Watch`
            : 'Around the Beat';
          dynamicBullets.push(`${subLabel}: ${firstSent} [${unusedLead.refId}].`);
        }
      }
    }
  }

  // Ensure deterministic fallback stays cleanly inside the ~2/3 Coaching Matchup target band (170–255 words)
  // across all 32 teams without injecting canned cap filler.
  const countPlainWords = arr =>
    arr
      .join(' ')
      .replace(/\[S\d+\]/gi, ' ')
      .replace(/^[A-Za-z0-9 &/'-]+:\s*/gm, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
  if (countPlainWords([headline, ...dynamicBullets]) < 168 && dynamicBullets.length < 5) {
    const unitRanks = Array.isArray(appData?.scheduleMatchup?.teamStatRankings)
      ? appData.scheduleMatchup.teamStatRankings
      : [];
    const topRanked = unitRanks
      .filter(r => r && r.label && Number.isFinite(Number(r.rank)) && Number(r.rank) > 0)
      .slice(0, 4);
    const rankCite = pickCite(/offense|defense|yards|epa|points|rankings|matchup/i);
    const nextKickoffStr = nextMatchupInfo.kickoffDisplay || '';
    const nextVenueClean = formatBriefVenueString(nextMatchupInfo.venue);
    if (topRanked.length >= 2) {
      const rankList = topRanked
        .slice(0, 3)
        .map(r => `#${r.rank} in ${r.label}${r.displayValue ? ` (${r.displayValue})` : ''}`)
        .join(', ');
      const kickoffBit = nextKickoffStr ? ` ahead of ${nextKickoffStr}` : '';
      const venueBit = nextVenueClean ? ` at ${nextVenueClean}` : '';
      dynamicBullets.push(
        `Statistical Profile & Matchup Edge: Through Week ${Math.max(1, Number(wk) - 1 || 1)}, ${briefTeamCity} ranks ${rankList}, giving ${briefCoaches.hc} and ${briefCoaches.dc} a clear benchmark${kickoffBit}${venueBit} against the ${oppName}${rankCite}.`
      );
    } else {
      const kickoffBit = nextKickoffStr ? ` (${nextKickoffStr})` : '';
      const venueBit = nextVenueClean ? ` at ${nextVenueClean}` : '';
      dynamicBullets.push(
        `Matchup Preparation & Unit Focus: ${briefCoaches.hc} and DC ${briefCoaches.dc} finalize offensive and defensive game-plan installs${venueBit}${kickoffBit} as ${briefTeamCity} (${rec}) aligns its active 53-man rotation against the ${oppName}${rankCite}.`
      );
    }
  }

  const effectiveCycleKey = meta.cycleKey || cycleState.activeCycleKey;
  const effectiveIsPostGame =
    meta.isPostGame !== undefined ? Boolean(meta.isPostGame) : Boolean(cycleState.isPostGameCycle);
  const effectiveGameWeek =
    meta.gameWeek !== undefined
      ? meta.gameWeek
      : cycleState.targetGame
        ? Number(cycleState.targetGame.week)
        : Number(wk) || null;
  const deterministicSource = meta.source || 'pipeline-grounded';

  // Never stamp a multi-day-old `meta.updatedAt` onto a freshly synthesized deterministic brief
  const resolveDeterministicGeneratedAtIso = () => {
    if (meta.generatedAt) return meta.generatedAt;
    const candTimes = candidates
      .map(c => (c?.publishedAt ? Date.parse(c.publishedAt) : NaN))
      .filter(t => Number.isFinite(t) && t <= nowMs);
    const newestCandMs = candTimes.length > 0 ? Math.max(...candTimes) : NaN;
    if (Number.isFinite(meta.maxPublishedMs)) {
      const boundedMs = Number.isFinite(newestCandMs)
        ? Math.min(nowMs, meta.maxPublishedMs, newestCandMs)
        : Math.min(nowMs, meta.maxPublishedMs);
      return new Date(boundedMs).toISOString();
    }
    const metaUpdMs = m.updatedAt ? Date.parse(m.updatedAt) : NaN;
    if (
      Number.isFinite(metaUpdMs) &&
      Math.abs(nowMs - metaUpdMs) <= 12 * 3_600_000 &&
      (!Number.isFinite(newestCandMs) || newestCandMs - metaUpdMs <= 4 * 3_600_000)
    ) {
      return m.updatedAt;
    }
    return new Date(nowMs).toISOString();
  };
  const resolvedGeneratedAt = resolveDeterministicGeneratedAtIso();

  const built = parseAndSanitizeDailyTopNewsBrief(
    {
      headline,
      summary: '',
      bullets: dynamicBullets,
      citedSourceIds: citedIds
    },
    candidates,
    appData,
    {
      generatedAt: resolvedGeneratedAt,
      cycleKey: effectiveCycleKey,
      isPostGame: effectiveIsPostGame,
      gameWeek: effectiveGameWeek,
      modelUsed: meta.modelUsed || 'deterministic-grounded',
      thinkingLevel: meta.thinkingLevel ?? 'NONE',
      source: deterministicSource
    }
  );

  return (
    built || {
      id: `daily_brief_${effectiveCycleKey.replace(/[^A-Za-z0-9_-]/g, '_')}`,
      cycleKey: effectiveCycleKey,
      scheduledHourPt: DAILY_NEWS_BRIEF_PEAK_HOUR_PT,
      isPostGame: effectiveIsPostGame,
      gameWeek: effectiveGameWeek,
      teamRecord: rec,
      generatedAt: resolvedGeneratedAt,
      modelUsed: meta.modelUsed || 'deterministic-grounded',
      thinkingLevel: meta.thinkingLevel ?? 'NONE',
      source: deterministicSource,
      wordCount: 205,
      headline,
      summary: '',
      bullets: dynamicBullets,
      coveredStoryKeys: [],
      coveredUrls: candidates.map(c => c.url),
      sources: candidates.slice(0, 10).map(c => ({
        type: c.type,
        author: c.author,
        outlet: c.outlet,
        title: c.title,
        url: c.url,
        publishedAt: c.publishedAt
      }))
    }
  );
}

export function repairDailyTopNewsBriefLinks(brief) {
  if (!brief || typeof brief !== 'object') return { brief, mutated: false };
  let mutated = false;
  const sourcesArr = Array.isArray(brief.sources) ? brief.sources : [];

  const repairProseLine = (str, isBullet = false) => {
    let cur = String(str || '');
    if (isBullet) {
      cur = stripLiteralBoldSubtopicPrefix(cur);
    }
    cur = expandGroupedSourceBracketRefs(normalizeMarkdownInlineLinksInText(cur));
    cur = cur.replace(/\[(S(\d{1,2}))\](?!\()/gi, (_, fullRef, numStr) => {
      const refKey = String(fullRef || '').toUpperCase();
      const idx = parseInt(numStr, 10) - 1;
      const src =
        sourcesArr.find(s => String(s?.refId || '').toUpperCase() === refKey) ||
        (idx >= 0 && idx < sourcesArr.length ? sourcesArr[idx] : null);
      if (!src?.url) return '';
      const label = src.author || src.outlet || 'Source';
      return `[${label}](${encodeMarkdownLinkUrl(src.url)})`;
    });
    return cur
      .replace(/\s+([,.;:!?])/g, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim();
  };

  let nextSummary = brief.summary;
  if (typeof brief.summary === 'string') {
    const norm = repairProseLine(brief.summary, false);
    if (norm !== brief.summary) {
      nextSummary = norm;
      mutated = true;
    }
  }
  let nextBullets = brief.bullets;
  if (Array.isArray(brief.bullets)) {
    const mapped = brief.bullets.map(b => (typeof b === 'string' ? repairProseLine(b, true) : b));
    if (mapped.some((b, idx) => b !== brief.bullets[idx])) {
      nextBullets = mapped;
      mutated = true;
    }
  }
  if (!mutated) return { brief, mutated: false };
  return {
    brief: {
      ...brief,
      summary: nextSummary,
      bullets: nextBullets
    },
    mutated: true
  };
}

function safeDeleteLocalKey(key) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage restrictions
  }
}

function isAiDailyBriefSource(brief) {
  return brief?.source === 'live-gemini-daily' || brief?.source === 'pipeline-gemini-daily';
}

function normalizeWorkerReturnedCycleKey(rawKey = '') {
  return String(rawKey || '').trim().replace(/-v\d+$/i, '');
}

function parseCycleDateOrderKey(cycleKey = '') {
  const m = String(cycleKey || '').match(/^(\d{4}-\d{2}-\d{2})@(.+)$/);
  if (!m) return null;
  const datePart = m[1];
  const suffix = m[2].toLowerCase();
  // Post-game cycle on Day D is chronologically AFTER the regular 5 PM cycle on Day D-1 and at/after Day D's daily cycle
  const rank = suffix.startsWith('postgame') ? 2 : 1;
  return `${datePart}#${rank}`;
}

/**
 * Resolves which Daily Top-News Brief to retain when a background upstream bundle refresh
 * (`fetchFresherUpstreamData` / `loadAll49ersData`) arrives while the browser already holds a
 * live hydrated or Shared-KV brief. Guarantees an older-cycle static JSON bundle can NEVER
 * overwrite a newer, non-stale AI or live brief!
 */
export function mergeDailyTopNewsBriefOnUpstreamRefresh(
  prevBrief,
  nextBrief,
  nextData,
  nowMs = Date.now()
) {
  if (!prevBrief || typeof prevBrief !== 'object' || !Array.isArray(prevBrief.bullets) || prevBrief.bullets.length < 2) {
    return nextBrief || null;
  }
  const hasValidNext = Boolean(
    nextBrief && typeof nextBrief === 'object' && Array.isArray(nextBrief.bullets) && nextBrief.bullets.length >= 2
  );
  const prevNonStale = !isDailyBriefStaleForLiveState(prevBrief, nextData, nowMs);
  if (!prevNonStale) {
    return hasValidNext ? nextBrief : prevBrief;
  }
  if (!hasValidNext) {
    return prevBrief;
  }

  const nextNonStale = !isDailyBriefStaleForLiveState(nextBrief, nextData, nowMs);
  if (!nextNonStale) {
    return prevBrief;
  }

  const cycleState = resolveNewsBriefCycleState(nowMs, nextData, DAILY_NEWS_BRIEF_PEAK_HOUR_PT);
  const activeCycle = cycleState.activeCycleKey;
  const prevIsAi = isAiDailyBriefSource(prevBrief);
  const nextIsAi = isAiDailyBriefSource(nextBrief);
  const nextIsCanonicalActive =
    nextBrief.cycleKey === activeCycle && nextBrief.source === 'pipeline-gemini-daily';
  if (nextIsCanonicalActive) {
    return nextBrief;
  }

  const prevMs = Date.parse(prevBrief.generatedAt || '') || 0;
  const nextMs = Date.parse(nextBrief.generatedAt || '') || 0;

  // Same cycle: preserve live/cached AI over deterministic fallback, or newer AI over older AI
  if (prevBrief.cycleKey && prevBrief.cycleKey === nextBrief.cycleKey) {
    if (prevIsAi && (!nextIsAi || prevMs >= nextMs)) {
      return prevBrief;
    }
    if (!nextIsAi && prevMs > nextMs) {
      return prevBrief;
    }
    return nextBrief;
  }

  // Different cycles: NEVER let an older-cycle upstream brief clobber a newer-cycle prevBrief!
  if (prevBrief.cycleKey === activeCycle && nextBrief.cycleKey !== activeCycle) {
    return prevBrief;
  }
  if (nextBrief.cycleKey === activeCycle && prevBrief.cycleKey !== activeCycle) {
    return nextBrief;
  }

  const prevOrd = parseCycleDateOrderKey(prevBrief.cycleKey);
  const nextOrd = parseCycleDateOrderKey(nextBrief.cycleKey);
  if (prevOrd && nextOrd && prevOrd !== nextOrd) {
    return prevOrd > nextOrd ? prevBrief : nextBrief;
  }
  if (prevMs > nextMs) {
    return prevBrief;
  }
  return nextBrief;
}

export function hydrateCachedDailyTopNewsBrief(appData, nowMs = Date.now()) {
  if (!appData?.news) return false;
  if (appData.news.dailyTopNewsBrief) {
    const linkRepUp = repairDailyTopNewsBriefLinks(appData.news.dailyTopNewsBrief).brief;
    appData.news.dailyTopNewsBrief = repairDailyTopNewsBriefTeamRecords(linkRepUp, appData).brief;
  }

  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const briefCacheKey = getDailyNewsBriefCacheKey(activeTeam);
  const briefAttemptKey = getDailyNewsBriefAttemptKey(activeTeam);

  const cycleState = resolveNewsBriefCycleState(nowMs, appData, DAILY_NEWS_BRIEF_PEAK_HOUR_PT);
  const activeCycle = cycleState.activeCycleKey;
  const upstream = appData.news.dailyTopNewsBrief || null;

  const rawCached = safeReadLocalJson(briefCacheKey);
  let { brief: cached, mutated: cacheMutated } = repairDailyTopNewsBriefLinks(rawCached);
  let recordRepairedInMemory = false;
  if (cached) {
    const recRep = repairDailyTopNewsBriefTeamRecords(cached, appData);
    cached = recRep.brief;
    if (recRep.mutated) {
      recordRepairedInMemory = true;
      // Only persist record repairs back to localStorage once live ESPN standings have hydrated
      // so stale pre-game static standings (e.g. NYG 7-3-1) NEVER overwrite a brief in localStorage!
      if (appData._liveStandingsHydrated) {
        cacheMutated = true;
      }
    }
  }
  if (cacheMutated && cached) {
    safeWriteLocalJson(briefCacheKey, cached);
  }

  const cachedStale = cached ? isDailyBriefStaleForLiveState(cached, appData, nowMs) : true;
  if (cached && cachedStale && !cycleState.isGameDayHold) {
    safeDeleteLocalKey(briefCacheKey);
    const attempt = safeReadLocalJson(briefAttemptKey);
    if (attempt && (attempt.cycleKey === cached.cycleKey || attempt.cycleKey === activeCycle)) {
      safeDeleteLocalKey(briefAttemptKey);
    }
    cached = null;
  }

  // Seamlessly migrate a valid legacy post-game AI brief (e.g. `YYYY-MM-DD@17PT` generated post-game) onto `@postgame-wk{N}`
  if (
    cycleState.isPostGameCycle &&
    cycleState.targetGame &&
    cached &&
    !cachedStale &&
    cached.cycleKey !== activeCycle &&
    isPostGameBriefFormedForGame(cached, cycleState.targetGame, appData, nowMs)
  ) {
    cached = {
      ...cached,
      id: `daily_brief_${activeCycle.replace(/[^A-Za-z0-9_-]/g, '_')}`,
      cycleKey: activeCycle,
      isPostGame: true,
      gameWeek: Number(cycleState.targetGame.week)
    };
    safeWriteLocalJson(briefCacheKey, cached);
  }

  // During Game-Day Hold ([T-90m, Final + buffer)), preserve the active pre-game brief so new game-day news stacks cleanly above it —
  // NEVER stay trapped on a multi-day-old static `data/news.json` brief when a fresher cached brief or pre-game wire exists!
  if (cycleState.isGameDayHold) {
    const cachedHasBullets = Boolean(cached && Array.isArray(cached.bullets) && cached.bullets.length >= 2);
    const cachedIsAi = isAiDailyBriefSource(cached);
    const upstreamIsCanonicalAi =
      upstream?.cycleKey === activeCycle && upstream?.source === 'pipeline-gemini-daily';
    const upstreamGenMs = Date.parse(upstream?.generatedAt || '') || 0;
    const cachedGenMs = Date.parse(cached?.generatedAt || '') || 0;
    const cachedNewerThanUpstream = cachedGenMs >= upstreamGenMs;
    const cachedOrd = parseCycleDateOrderKey(cached?.cycleKey);
    const upstreamOrd = parseCycleDateOrderKey(upstream?.cycleKey);
    const cachedCycleNewer = Boolean(cachedOrd && (!upstreamOrd || cachedOrd > upstreamOrd));

    if (
      cachedHasBullets &&
      !cachedStale &&
      !upstreamIsCanonicalAi &&
      (cached.cycleKey === activeCycle ||
        (cachedIsAi && cachedNewerThanUpstream) ||
        (cachedCycleNewer && cachedGenMs > upstreamGenMs))
    ) {
      const changed =
        appData.news.dailyTopNewsBrief?.id !== cached.id ||
        appData.news.dailyTopNewsBrief?.generatedAt !== cached.generatedAt;
      appData.news.dailyTopNewsBrief = cached;
      return changed;
    }

    const preGameCutoffMs = Number.isFinite(cycleState.targetKickoffMs)
      ? cycleState.targetKickoffMs - 90 * 60_000
      : nowMs;
    const upstreamStaleHold = upstream ? isDailyBriefStaleForLiveState(upstream, appData, nowMs) : true;
    const upstreamBehindActiveCycle = Boolean(
      upstream &&
        upstream.cycleKey !== activeCycle &&
        (upstreamStaleHold || (upstreamGenMs > 0 && preGameCutoffMs - upstreamGenMs >= 30 * 3_600_000))
    );

    if (!upstream || upstreamBehindActiveCycle) {
      const rawStream = Array.isArray(appData.news.rawStream) ? appData.news.rawStream : [];
      const preGameFresherCount = rawStream.filter(it => {
        if (!it || it.type === 'video' || Boolean(it.videoId) || it.isClickbait) return false;
        const pMs = it.publishedAt ? Date.parse(it.publishedAt) : NaN;
        if (!Number.isFinite(pMs) || pMs > preGameCutoffMs) return false;
        if (preGameCutoffMs - pMs > 42 * 3_600_000) return false;
        return !upstreamGenMs || pMs >= upstreamGenMs + 6 * 3_600_000;
      }).length;

      // Rebuild strictly from verified pre-game sources (< T-90m) when upstream is missing or days behind activeCycle
      // and genuine newer pre-game wire items exist (never fabricate a fresh timestamp from stale static articles!)
      if (!upstream || preGameFresherCount >= 2) {
        const prevId = appData.news.dailyTopNewsBrief?.id || '';
        const prevGen = appData.news.dailyTopNewsBrief?.generatedAt || '';
        const rebuiltHold = buildDeterministicDailyTopNewsBrief(appData, nowMs, {
          cycleKey: activeCycle,
          isPostGame: false,
          maxPublishedMs: preGameCutoffMs,
          source: 'live-deterministic-fallback'
        });
        if (rebuiltHold && Array.isArray(rebuiltHold.bullets) && rebuiltHold.bullets.length >= 2) {
          appData.news.dailyTopNewsBrief = rebuiltHold;
          return rebuiltHold.id !== prevId || rebuiltHold.generatedAt !== prevGen;
        }
      }
    }
    return false;
  }

  const upstreamStale = upstream ? isDailyBriefStaleForLiveState(upstream, appData, nowMs) : true;
  const upstreamValid = Boolean(
    upstream &&
      !upstreamStale &&
      upstream.cycleKey === activeCycle &&
      upstream.headline &&
      Array.isArray(upstream.bullets) &&
      upstream.bullets.length >= 2
  );
  const cachedValid = Boolean(
    cached &&
      !cachedStale &&
      cached.cycleKey === activeCycle &&
      cached.headline &&
      Array.isArray(cached.bullets) &&
      cached.bullets.length >= 2
  );

  // 1. Canonical repo `pipeline-gemini-daily` brief for `activeCycle` guarantees 100% Phone & Web parity
  if (upstreamValid && upstream.source === 'pipeline-gemini-daily') {
    appData.news.dailyTopNewsBrief = upstream;
    return true;
  }

  // 2. Valid cached AI brief (`live-gemini-daily` or `pipeline-gemini-daily`)
  if (
    cachedValid &&
    (cached.source === 'live-gemini-daily' || cached.source === 'pipeline-gemini-daily')
  ) {
    appData.news.dailyTopNewsBrief = cached;
    return true;
  }

  // 3. Valid non-stale upstream brief (e.g. `pipeline-grounded` for `activeCycle`) —
  //    auto-upgrade legacy degraded fallbacks (duplicate Week headline, canned filler, or mid-phrase `vs` truncation)
  const upstreamBulletsJoined = Array.isArray(upstream?.bullets) ? upstream.bullets.join(' ') : '';
  const upstreamIsDegradedLegacyFallback =
    upstream?.source === 'pipeline-grounded' &&
    (/\bWeek\s+\d+\s+Briefing:\s*Week\s+\d+/i.test(String(upstream?.headline || '')) ||
      /condensed split motion,\s*four-man pass-rush integrity/i.test(upstreamBulletsJoined) ||
      /\bwin\s+vs\s+\[/i.test(upstreamBulletsJoined));
  if (upstreamValid && !upstreamIsDegradedLegacyFallback) {
    appData.news.dailyTopNewsBrief = upstream;
    return false;
  }

  // 4. Valid non-stale cached brief for activeCycle
  if (cachedValid) {
    appData.news.dailyTopNewsBrief = cached;
    return true;
  }

  // 4.5. Never fall back to a multi-day-old static `data/news.json` brief when `localStorage` holds a
  //      fresher, non-stale AI or live brief from the immediately preceding cycle (e.g. yesterday's 5 PM PT
  //      or post-game brief while today's new cycle is still syncing from Shared KV / Gemini).
  if (
    cached &&
    !cachedStale &&
    cached.headline &&
    Array.isArray(cached.bullets) &&
    cached.bullets.length >= 2
  ) {
    const cachedGenMs = Date.parse(cached.generatedAt || '') || 0;
    const upstreamGenMs = Date.parse(upstream?.generatedAt || '') || 0;
    const cachedOrd = parseCycleDateOrderKey(cached.cycleKey);
    const upstreamOrd = parseCycleDateOrderKey(upstream?.cycleKey);
    const cachedWithin72h = cachedGenMs > 0 && nowMs - cachedGenMs <= 72 * 3_600_000;
    const cachedFresherThanUpstream =
      !upstream ||
      upstreamStale ||
      (cachedOrd && (!upstreamOrd || cachedOrd > upstreamOrd)) ||
      (cachedGenMs > 0 && (!upstreamGenMs || cachedGenMs > upstreamGenMs + 60_000)) ||
      (isAiDailyBriefSource(cached) && !isAiDailyBriefSource(upstream) && cachedGenMs >= upstreamGenMs - 2 * 3_600_000);
    if (cachedWithin72h && cachedFresherThanUpstream) {
      const changed =
        appData.news.dailyTopNewsBrief?.id !== cached.id ||
        appData.news.dailyTopNewsBrief?.generatedAt !== cached.generatedAt;
      appData.news.dailyTopNewsBrief = cached;
      return changed;
    }
  }

  // 5. Upstream & cache are missing, stale, or legacy-degraded for `activeCycle`: rebuild immediately from live hydrated `appData`
  //    (unless `appData` is still a cold unhydrated pre-game snapshot, in which case keep non-null fallback until hydration settles)
  if (!upstream || upstreamIsDegradedLegacyFallback || !isAppDataAwaitingLivePostGameHydration(appData, nowMs)) {
    const prevId = appData.news.dailyTopNewsBrief?.id || '';
    const prevHeadline = appData.news.dailyTopNewsBrief?.headline || '';
    const freshFallback = buildDeterministicDailyTopNewsBrief(appData, nowMs, {
      generatedAt: upstreamIsDegradedLegacyFallback && upstream?.generatedAt
        ? upstream.generatedAt
        : new Date(nowMs).toISOString(),
      cycleKey: activeCycle,
      isPostGame: cycleState.isPostGameCycle,
      gameWeek: cycleState.targetGame ? Number(cycleState.targetGame.week) : null,
      source: 'live-deterministic-fallback'
    });
    appData.news.dailyTopNewsBrief = freshFallback;
    return freshFallback?.id !== prevId || freshFallback?.headline !== prevHeadline;
  }

  return false;
}

/**
 * Checks whether `News & Film -> All` should wait for a pending post-game AI brief before exiting
 * Game-Day `T-90m` -> post-game all-news-above-brief mode.
 */
export function hasPendingPostGameAiBriefAttempt(appData, prefs = {}, nowMs = Date.now()) {
  const effectiveKey = String(prefs?.geminiNewsApiKey || prefs?.geminiApiKey || '').trim();
  const baseUrl = resolveReadOnlyPlatformApiBase(prefs);
  if (!effectiveKey && !baseUrl) return false;

  const gdWin = evaluateGameDayAboveBriefWindow(
    appData,
    appData?.news?.dailyTopNewsBrief,
    nowMs,
    { requireAiSource: true }
  );
  if (!gdWin.active) return false;
  if (SHARED_AI_SINGLETON.inFlightDailyNewsBriefPromise) return true;

  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const attempt = safeReadLocalJson(getDailyNewsBriefAttemptKey(activeTeam));
  if (
    attempt &&
    attempt.cycleKey === gdWin.expectedPostGameCycleKey &&
    attempt.completedWithoutAi === true
  ) {
    return false;
  }
  return true;
}

const DAILY_NEWS_BRIEF_RETRY_COOLDOWN_MS = 15 * 60_000;
const DAILY_NEWS_BRIEF_LONG_COOLDOWN_MS = 60 * 60_000;
const DAILY_NEWS_BRIEF_INTERRUPTED_COOLDOWN_MS = 2 * 60_000;
const DAILY_NEWS_BRIEF_KV_RECHECK_MS = 3 * 60_000;
const DAILY_NEWS_BRIEF_MAX_RETRIES_PER_CYCLE = 4;

function isDailyBriefSynthesisCoolingDown(attempt, activeCycle, nowMs = Date.now()) {
  if (!attempt || attempt.cycleKey !== activeCycle) return false;
  if (attempt.succeeded === true) return true;
  const attemptedMs = Date.parse(attempt.attemptedAt || '');
  if (!Number.isFinite(attemptedMs)) return false;
  if (attempt.completedWithoutAi === false) {
    // Tab/device closed mid-flight without finishing: short cooldown before retry
    return nowMs - attemptedMs < DAILY_NEWS_BRIEF_INTERRUPTED_COOLDOWN_MS;
  }
  const failCount = Math.max(1, Number(attempt.failCount) || 1);
  if (failCount >= DAILY_NEWS_BRIEF_MAX_RETRIES_PER_CYCLE) return true;
  const cooldownMs =
    failCount >= 3 ? DAILY_NEWS_BRIEF_LONG_COOLDOWN_MS : DAILY_NEWS_BRIEF_RETRY_COOLDOWN_MS;
  return nowMs - attemptedMs < cooldownMs;
}

export function clearDailyNewsBriefAttemptLock(teamInput = null) {
  safeDeleteLocalKey(getDailyNewsBriefAttemptKey(teamInput || getActiveTeamConfig()));
}

export function clearDailyMatchupIntelAttemptLock(teamInput = null) {
  const target = teamInput || getActiveTeamConfig();
  safeDeleteLocalKey(getDailyMatchupAttemptKey(target));
  clearLegacyDailyMatchupAttemptKey(target);
}

/**
 * Fast, 0-credit read-only lookup against Shared Worker KV (`/api/daily-news-brief?allowLatest=1`)
 * that runs immediately on boot, game-day hold, and visibility resume WITHOUT waiting for
 * `initialLiveHydrationPromise` or `triggerDailyMatchupIntelSync()`.
 */
export async function hydrateDailyTopNewsBriefFromSharedKv({
  appData,
  prefs = {},
  nowMs = Date.now(),
  force = false
} = {}) {
  if (!appData?.news) {
    return { updated: false, reason: 'no_news_state' };
  }
  const baseUrl = resolveReadOnlyPlatformApiBase(prefs);
  if (!baseUrl) {
    return { updated: false, reason: 'no_worker_base' };
  }

  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const briefCacheKey = getDailyNewsBriefCacheKey(activeTeam);
  const briefAttemptKey = getDailyNewsBriefAttemptKey(activeTeam);
  const cycleState = resolveNewsBriefCycleState(nowMs, appData, DAILY_NEWS_BRIEF_PEAK_HOUR_PT);
  const activeCycle = cycleState.activeCycleKey;
  const existing = appData.news.dailyTopNewsBrief;

  if (
    !force &&
    existing &&
    existing.cycleKey === activeCycle &&
    isAiDailyBriefSource(existing) &&
    Array.isArray(existing.bullets) &&
    existing.bullets.length >= 2 &&
    !isDailyBriefStaleForLiveState(existing, appData, nowMs)
  ) {
    return { updated: false, fromCache: true, cycleKey: activeCycle };
  }

  const throttleKey = `${activeTeam.abbr}:${activeCycle}`;
  const lastCheckMs = SHARED_AI_SINGLETON.lastDailyNewsBriefKvCheckMsByKey.get(throttleKey) || 0;
  if (!force && lastCheckMs > 0 && nowMs - lastCheckMs < DAILY_NEWS_BRIEF_KV_RECHECK_MS) {
    return { updated: false, throttled: true, cycleKey: activeCycle };
  }

  if (SHARED_AI_SINGLETON.inFlightDailyNewsBriefKvByKey.has(throttleKey)) {
    return SHARED_AI_SINGLETON.inFlightDailyNewsBriefKvByKey.get(throttleKey);
  }

  SHARED_AI_SINGLETON.lastDailyNewsBriefKvCheckMsByKey.set(throttleKey, nowMs);
  const kvPromise = (async () => {
    try {
      const workerCycleKey = `${activeCycle}-v5`;
      const briefOppAbbr = String(
        cycleState.targetGame?.opponent?.abbr || appData?.scheduleMatchup?.upcomingMatchup?.oppAbbr || ''
      )
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase();
      const kvGetRes = await fetchWithTimeout(
        `${baseUrl}/api/daily-news-brief?team=${encodeURIComponent(activeTeam.abbr)}&cycleKey=${encodeURIComponent(workerCycleKey)}&allowLatest=1${briefOppAbbr ? `&oppAbbr=${encodeURIComponent(briefOppAbbr)}` : ''}`,
        {
          method: 'GET',
          cache: 'no-store',
          headers: {
            'X-Group-Passcode': prefs?.groupPasscode || ''
          }
        },
        5500
      );
      if (!kvGetRes.ok) {
        return { updated: false, reason: 'kv_http_error', status: kvGetRes.status, cycleKey: activeCycle };
      }
      const kvJson = await kvGetRes.json();
      if (!kvJson?.cached || (!kvJson.data && !kvJson.rawText)) {
        return { updated: false, reason: 'kv_miss', cycleKey: activeCycle };
      }

      const isLatestFallback = Boolean(kvJson.latestFallback);
      const returnedCycle = normalizeWorkerReturnedCycleKey(
        kvJson.cycleKey || kvJson.data?.cycleKey || activeCycle
      );
      const resolvedCycleKey = isLatestFallback && returnedCycle ? returnedCycle : activeCycle;
      const preGameCutoffMs = Number.isFinite(cycleState.targetKickoffMs)
        ? cycleState.targetKickoffMs - 90 * 60_000
        : nowMs;

      const streamCandidates = selectTopNewsBriefSourceCandidates(appData, 18, nowMs, {
        maxPublishedMs: cycleState.isGameDayHold ? preGameCutoffMs : null
      });
      const kvSourceCandidates =
        streamCandidates.length > 0
          ? streamCandidates
          : Array.isArray(kvJson.data?.sources)
            ? kvJson.data.sources.map((s, idx) => ({ ...s, refId: `S${idx + 1}` }))
            : [];

      const fromKv = parseAndSanitizeDailyTopNewsBrief(
        kvJson.data || kvJson.rawText,
        kvSourceCandidates,
        appData,
        {
          cycleKey: resolvedCycleKey,
          isPostGame: isLatestFallback
            ? Boolean(kvJson.data?.isPostGame || /@postgame-/i.test(resolvedCycleKey))
            : cycleState.isPostGameCycle,
          gameWeek: isLatestFallback
            ? kvJson.data?.gameWeek
            : cycleState.targetGame
              ? Number(cycleState.targetGame.week)
              : undefined,
          generatedAt: kvJson.generatedAt || kvJson.data?.generatedAt || new Date(nowMs).toISOString(),
          modelUsed: kvJson.modelUsed || kvJson.data?.modelUsed || PRIMARY_GEMINI_REASONING_MODEL,
          source: 'live-gemini-daily',
          approvedExternalNames: kvJson.groundingAudit?.approvedExternalNames || []
        }
      );

      if (!fromKv || isDailyBriefStaleForLiveState(fromKv, appData, nowMs)) {
        return { updated: false, reason: 'kv_stale_or_invalid', cycleKey: activeCycle };
      }

      const kvGenMs = Date.parse(fromKv.generatedAt || '') || 0;
      if (isLatestFallback) {
        // Reject stale latest fallback (>60h old) or any brief generated after T-90m during pre-game hold
        if (!kvGenMs || nowMs - kvGenMs > 60 * 3_600_000) {
          return { updated: false, reason: 'kv_latest_too_old', cycleKey: activeCycle };
        }
        if (cycleState.isGameDayHold && kvGenMs > preGameCutoffMs + 5 * 60_000) {
          return { updated: false, reason: 'kv_latest_after_gameday_cutoff', cycleKey: activeCycle };
        }
        const existingCur = appData.news.dailyTopNewsBrief;
        const existingGenMs = Date.parse(existingCur?.generatedAt || '') || 0;
        const existingValidNonStale = Boolean(
          existingCur &&
            Array.isArray(existingCur.bullets) &&
            existingCur.bullets.length >= 2 &&
            !isDailyBriefStaleForLiveState(existingCur, appData, nowMs)
        );
        if (
          existingValidNonStale &&
          isAiDailyBriefSource(existingCur) &&
          (existingCur.cycleKey === activeCycle || existingGenMs >= kvGenMs)
        ) {
          return { updated: false, fromCache: true, cycleKey: activeCycle };
        }
        if (existingValidNonStale && existingCur.cycleKey === activeCycle && existingGenMs >= kvGenMs) {
          return { updated: false, fromCache: true, cycleKey: activeCycle };
        }
      } else {
        safeDeleteLocalKey(briefAttemptKey);
      }

      safeWriteLocalJson(briefCacheKey, fromKv);
      appData.news.dailyTopNewsBrief = fromKv;
      return {
        updated: true,
        fromSharedWorkerCache: true,
        latestFallback: isLatestFallback,
        modelUsed: fromKv.modelUsed,
        cycleKey: resolvedCycleKey
      };
    } catch {
      return { updated: false, reason: 'kv_fetch_error', cycleKey: activeCycle };
    } finally {
      if (SHARED_AI_SINGLETON.inFlightDailyNewsBriefKvByKey.get(throttleKey) === kvPromise) {
        SHARED_AI_SINGLETON.inFlightDailyNewsBriefKvByKey.delete(throttleKey);
      }
    }
  })();

  SHARED_AI_SINGLETON.inFlightDailyNewsBriefKvByKey.set(throttleKey, kvPromise);
  return kvPromise;
}

/**
 * Lightweight synchronous check used by background wire polling & visibility resume to detect when
 * a new daily or post-game AI Top-News Brief cycle has just become ready to synthesize (or when
 * Shared Worker KV should be polled for 0 credits during a Game-Day Hold).
 */
export function shouldTriggerDailyTopNewsBriefRefresh(appData, prefs = {}, nowMs = Date.now()) {
  if (!appData?.news) return false;
  const effectiveKey = String(prefs?.geminiNewsApiKey || prefs?.geminiApiKey || '').trim();
  const baseUrl = resolveReadOnlyPlatformApiBase(prefs);
  if (!effectiveKey && !baseUrl) return false;

  const cycleState = resolveNewsBriefCycleState(nowMs, appData, DAILY_NEWS_BRIEF_PEAK_HOUR_PT);
  const activeCycle = cycleState.activeCycleKey;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const teamCycleKey = `${activeTeam.abbr}:${activeCycle}`;
  if (SHARED_AI_SINGLETON.inFlightDailyNewsBriefByKey.has(teamCycleKey)) return false;

  const existing = appData.news.dailyTopNewsBrief;
  const existingIsValidActiveAi = Boolean(
    existing &&
      existing.cycleKey === activeCycle &&
      isAiDailyBriefSource(existing) &&
      !isDailyBriefStaleForLiveState(existing, appData, nowMs)
  );
  if (existingIsValidActiveAi) {
    return false;
  }

  // During Game-Day Hold, NEVER spend a Gemini POST credit, but DO allow a 0-credit Shared KV GET
  // whenever we don't yet hold the active pre-game cycle's AI brief!
  if (cycleState.isGameDayHold) {
    if (!baseUrl || SHARED_AI_SINGLETON.inFlightDailyNewsBriefKvByKey.has(teamCycleKey)) return false;
    const lastKvMs = SHARED_AI_SINGLETON.lastDailyNewsBriefKvCheckMsByKey.get(teamCycleKey) || 0;
    return !lastKvMs || nowMs - lastKvMs >= DAILY_NEWS_BRIEF_KV_RECHECK_MS;
  }

  if (
    appData?._awaitingInitialLiveWireSync === true &&
    (typeof navigator === 'undefined' || navigator.onLine !== false)
  ) {
    return false;
  }
  if (isAppDataAwaitingLivePostGameHydration(appData, nowMs)) return false;

  const attempt = safeReadLocalJson(getDailyNewsBriefAttemptKey(activeTeam));
  if (isDailyBriefSynthesisCoolingDown(attempt, activeCycle, nowMs)) {
    if (!baseUrl) return false;
    const lastKvMs = Date.parse(attempt?.lastKvCheckAt || attempt?.attemptedAt || '');
    if (Number.isFinite(lastKvMs) && nowMs - lastKvMs < DAILY_NEWS_BRIEF_KV_RECHECK_MS) {
      return false;
    }
  }

  return true;
}

/**
 * Generates or refreshes the Daily Gemini 4 Hydrogen (XHIGH) Top-News Brief once per schedule-aware
 * cycle (5:00 PM PT on non-game days; after Final + podium buffer on game days) using shared Worker KV
 * or the user's AI Studio token (`<= 1` RPD credit per cycle).
 */
export async function refreshDailyTopNewsBriefIfDue({
  appData,
  prefs = {},
  force = false,
  nowMs = Date.now()
} = {}) {
  if (!appData?.news) {
    return { updated: false, reason: 'no_news_state' };
  }

  const preHydrateBrief = appData.news.dailyTopNewsBrief || null;
  hydrateCachedDailyTopNewsBrief(appData, nowMs);

  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const briefCacheKey = getDailyNewsBriefCacheKey(activeTeam);
  const briefAttemptKey = getDailyNewsBriefAttemptKey(activeTeam);
  const effectiveKey = String(prefs?.geminiNewsApiKey || prefs?.geminiApiKey || '').trim();
  const baseUrl = resolveReadOnlyPlatformApiBase(prefs);
  if (!effectiveKey && !baseUrl) {
    return { updated: false, reason: 'no_ai_connection' };
  }

  const cycleState = resolveNewsBriefCycleState(nowMs, appData, DAILY_NEWS_BRIEF_PEAK_HOUR_PT);
  const activeCycle = cycleState.activeCycleKey;
  const existing = appData.news.dailyTopNewsBrief;

  if (
    !force &&
    appData?._awaitingInitialLiveWireSync === true &&
    !cycleState.isGameDayHold &&
    (typeof navigator === 'undefined' || navigator.onLine !== false)
  ) {
    return { updated: false, reason: 'awaiting_initial_live_wire_sync' };
  }

  if (!force && isAppDataAwaitingLivePostGameHydration(appData, nowMs)) {
    return { updated: false, reason: 'awaiting_live_postgame_hydration' };
  }

  // During Game-Day Hold (`[T-90m, Final + buffer)`), NEVER spend a Gemini POST credit (save it for post-game),
  // but ALWAYS check Shared Worker KV (0 credits!) first if we don't already have the active pre-game AI brief!
  if (!force && cycleState.isGameDayHold) {
    const hasActiveAi = Boolean(
      existing &&
        existing.cycleKey === activeCycle &&
        isAiDailyBriefSource(existing) &&
        Array.isArray(existing.bullets) &&
        existing.bullets.length >= 2 &&
        !isDailyBriefStaleForLiveState(existing, appData, nowMs)
    );
    if (!hasActiveAi && baseUrl) {
      const kvRes = await hydrateDailyTopNewsBriefFromSharedKv({ appData, prefs, nowMs, force: false });
      if (kvRes?.updated) {
        return kvRes;
      }
    }
    const postKvExisting = appData.news.dailyTopNewsBrief;
    if (postKvExisting && Array.isArray(postKvExisting.bullets) && postKvExisting.bullets.length >= 2) {
      return { updated: false, reason: 'holding_for_postgame_completion', cycleKey: activeCycle };
    }
  }

  const priorAttempt = safeReadLocalJson(briefAttemptKey);
  const synthesisCoolingDown = !force && isDailyBriefSynthesisCoolingDown(priorAttempt, activeCycle, nowMs);

  if (!force) {
    if (
      existing &&
      existing.cycleKey === activeCycle &&
      isAiDailyBriefSource(existing) &&
      Array.isArray(existing.bullets) &&
      existing.bullets.length >= 2 &&
      !isDailyBriefStaleForLiveState(existing, appData, nowMs)
    ) {
      return { updated: false, fromCache: true, cycleKey: activeCycle };
    }
    const { brief: cached } = repairDailyTopNewsBriefLinks(safeReadLocalJson(briefCacheKey));
    if (
      cached &&
      cached.cycleKey === activeCycle &&
      cached.source === 'live-gemini-daily' &&
      !isDailyBriefStaleForLiveState(cached, appData, nowMs)
    ) {
      appData.news.dailyTopNewsBrief = cached;
      return { updated: false, fromCache: true, cycleKey: activeCycle };
    }
    // If no shared Worker is configured and local synthesis is cooling down after a recent failure, skip cleanly
    if (synthesisCoolingDown && !baseUrl) {
      return { updated: false, alreadyAttemptedThisCycle: true, coolingDown: true, cycleKey: activeCycle };
    }
  }

  const briefInFlightKey = `${activeTeam.abbr}:${activeCycle}`;
  if (SHARED_AI_SINGLETON.inFlightDailyNewsBriefByKey.has(briefInFlightKey)) {
    return SHARED_AI_SINGLETON.inFlightDailyNewsBriefByKey.get(briefInFlightKey);
  }

  const briefPromise = (async () => {
    try {
      const sourceCandidates = selectTopNewsBriefSourceCandidates(appData, 18, nowMs);
      if (sourceCandidates.length === 0) {
        return { updated: false, reason: 'no_source_candidates' };
      }
    const workerCycleKey = `${activeCycle}-v5`;
    const briefOppAbbr = String(
      cycleState.targetGame?.opponent?.abbr || appData?.scheduleMatchup?.upcomingMatchup?.oppAbbr || ''
    )
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase();
    let staleKvInvalidated = false;

    // 1. ALWAYS check Shared Worker KV first whenever `workerBaseUrl` is configured (even if a local
    //    `geminiApiKey` is set or a prior direct synthesis attempt is cooling down!) — 0 Gemini credits spent
    //    so Phone and Laptop immediately converge on the exact same brief.
    if (baseUrl && !force) {
      try {
        const kvGetRes = await fetchWithTimeout(
          `${baseUrl}/api/daily-news-brief?team=${encodeURIComponent(activeTeam.abbr)}&cycleKey=${encodeURIComponent(workerCycleKey)}${briefOppAbbr ? `&oppAbbr=${encodeURIComponent(briefOppAbbr)}` : ''}`,
          {
            method: 'GET',
            cache: 'no-store',
            headers: {
              'X-Group-Passcode': prefs?.groupPasscode || ''
            }
          },
          6500
        );
        if (kvGetRes.ok) {
          const kvJson = await kvGetRes.json();
          if (kvJson?.cached && (kvJson.data || kvJson.rawText)) {
            const fromKv = parseAndSanitizeDailyTopNewsBrief(
              kvJson.data || kvJson.rawText,
              sourceCandidates,
              appData,
              {
                cycleKey: activeCycle,
                isPostGame: cycleState.isPostGameCycle,
                gameWeek: cycleState.targetGame ? Number(cycleState.targetGame.week) : undefined,
                generatedAt: kvJson.generatedAt || new Date(nowMs).toISOString(),
                modelUsed: kvJson.modelUsed || PRIMARY_GEMINI_REASONING_MODEL,
                source: 'live-gemini-daily',
                approvedExternalNames: kvJson.groundingAudit?.approvedExternalNames || []
              }
            );
            if (fromKv && !isDailyBriefStaleForLiveState(fromKv, appData, nowMs)) {
              safeDeleteLocalKey(briefAttemptKey);
              safeWriteLocalJson(briefCacheKey, fromKv);
              appData.news.dailyTopNewsBrief = fromKv;
              return {
                updated: true,
                fromSharedWorkerCache: true,
                modelUsed: fromKv.modelUsed,
                cycleKey: activeCycle
              };
            }
            if (fromKv) {
              // KV returned an entry for this cycleKey that failed live-state freshness (e.g. practice report
              // arrived after 5pm brief): signal `forceRefresh: true` on POST so Worker regenerates instead of looping!
              staleKvInvalidated = true;
            }
          }
        }
      } catch {
        // Proceed cleanly to synthesis if shared Worker check is unreachable
      }
    }

    if (synthesisCoolingDown) {
      if (priorAttempt && priorAttempt.cycleKey === activeCycle) {
        safeWriteLocalJson(briefAttemptKey, {
          ...priorAttempt,
          lastKvCheckAt: new Date(nowMs).toISOString()
        });
      }
      return { updated: false, alreadyAttemptedThisCycle: true, coolingDown: true, cycleKey: activeCycle };
    }

    const prevFailCount =
      priorAttempt && priorAttempt.cycleKey === activeCycle && priorAttempt.completedWithoutAi === true
        ? Math.max(0, Number(priorAttempt.failCount) || 1)
        : 0;

    safeWriteLocalJson(briefAttemptKey, {
      cycleKey: activeCycle,
      attemptedAt: new Date(nowMs).toISOString(),
      completedWithoutAi: false,
      failCount: prevFailCount
    });

    const priorBriefCandidate =
      preHydrateBrief && preHydrateBrief.cycleKey !== activeCycle ? preHydrateBrief : null;
    const promptText = buildDailyTopNewsBriefPrompt(appData, sourceCandidates, nowMs, {
      previousBrief: priorBriefCandidate
    });
    const systemPrompt = buildLiveGroundingSystemPrompt(appData);

    try {
      let normalized = null;
      let rawSynthesizedText = '';
      let modelUsed = PRIMARY_GEMINI_REASONING_MODEL;
      const generatedAt = new Date(nowMs).toISOString();

      if (baseUrl) {
        try {
          const res = await fetchWithTimeout(
            `${baseUrl}/api/daily-news-brief?team=${encodeURIComponent(activeTeam.abbr)}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Group-Passcode': prefs?.groupPasscode || ''
              },
              body: JSON.stringify({
                teamAbbr: activeTeam.abbr,
                ...(briefOppAbbr ? { oppAbbr: briefOppAbbr } : {}),
                cycleKey: workerCycleKey,
                forceRefresh: Boolean(force || staleKvInvalidated),
                prompt: promptText,
                systemPrompt,
                groundingContext: buildCompactGroundingContextPayload(appData)
              })
            },
            55000
          );
          if (res.status === 202) {
            // Another visitor is actively generating this cycle's shared brief; do NOT enter failure cooldown.
            safeDeleteLocalKey(briefAttemptKey);
            return { updated: false, inFlight: true, cycleKey: activeCycle };
          }
          if (res.ok) {
            const json = await parseJsonResponseOrThrow(res);
            modelUsed = json?.modelUsed || modelUsed;
            rawSynthesizedText = String(json?.rawText || '');
            const candidate = parseAndSanitizeDailyTopNewsBrief(
              json?.data || json?.rawText,
              sourceCandidates,
              appData,
              {
                cycleKey: activeCycle,
                isPostGame: cycleState.isPostGameCycle,
                gameWeek: cycleState.targetGame ? Number(cycleState.targetGame.week) : undefined,
                generatedAt: json?.generatedAt || generatedAt,
                modelUsed,
                source: 'live-gemini-daily',
                approvedExternalNames: json?.groundingAudit?.approvedExternalNames || []
              }
            );
            // Never persist a Worker `cached: true` brief back into localStorage if it still fails live-state freshness
            if (candidate && (!json?.cached || !isDailyBriefStaleForLiveState(candidate, appData, nowMs))) {
              normalized = candidate;
            }
          }
        } catch {
          // Fall through to direct browser key if Worker is unreachable and `effectiveKey` is configured
        }
      }

      if (!normalized && effectiveKey) {
        const keyPrefs =
          prefs?.geminiNewsApiKey && prefs.geminiNewsApiKey !== prefs.geminiApiKey
            ? { ...prefs, geminiApiKey: effectiveKey }
            : prefs;
        const conn = await resolveDirectGeminiCascades(keyPrefs);
        const hydrogenFirstCascade =
          Array.isArray(conn.cascade) && conn.cascade.length > 0
            ? conn.cascade
            : [...DEFAULT_BEST_REASONING_CASCADE];
        // Non-time-sensitive 1/day Top-News Brief keeps Gemini 4 Hydrogen `XHIGH`
        const gen = await callGeminiDirectWithCascade({
          apiBase: conn.apiBase,
          key: effectiveKey,
          cascade: hydrogenFirstCascade,
          systemInstructionText: systemPrompt,
          userText: promptText,
          useGoogleSearch: true,
          temperature: 0.16,
          perAttemptTimeoutMs: 45000,
          preferredThinkingLevel: 'XHIGH'
        });
        modelUsed = gen.modelUsed || modelUsed;
        const oppCtxBriefDirect = collectOpponentRosterContext(appData?.scheduleMatchup?.upcomingMatchup, appData);
        const briefGateRes = await runConditionalFlashLiteGroundingGate({
          kind: 'daily_news_brief',
          rawText: gen.text,
          rosterPlayers: appData?.roster?.players || [],
          team: activeTeam,
          departedPlayers: appData?.roster?.departedPlayers || [],
          opponentPlayers: oppCtxBriefDirect.opponentPlayers,
          opponentAbbr: briefOppAbbr || oppCtxBriefDirect.opponentAbbr,
          coaches: appData?.meta?.coaches,
          invokeLiteModel: args =>
            invokeDirectFlashLiteJson({
              apiBase: conn.apiBase,
              key: effectiveKey,
              ...args
            })
        });
        rawSynthesizedText = String(briefGateRes.ok && briefGateRes.rawText ? briefGateRes.rawText : gen.text || '');
        normalized = parseAndSanitizeDailyTopNewsBrief(rawSynthesizedText, sourceCandidates, appData, {
          cycleKey: activeCycle,
          isPostGame: cycleState.isPostGameCycle,
          gameWeek: cycleState.targetGame ? Number(cycleState.targetGame.week) : undefined,
          generatedAt,
          modelUsed,
          source: 'live-gemini-daily',
          approvedExternalNames: briefGateRes.approvedExternalNames || []
        });

        // Seed Shared Worker KV if `baseUrl` is set so other devices immediately adopt the identical brief
        if (normalized && baseUrl && rawSynthesizedText) {
          await fetchWithTimeout(
            `${baseUrl}/api/daily-news-brief?team=${encodeURIComponent(activeTeam.abbr)}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Group-Passcode': prefs?.groupPasscode || ''
              },
              body: JSON.stringify({
                teamAbbr: activeTeam.abbr,
                ...(briefOppAbbr ? { oppAbbr: briefOppAbbr } : {}),
                cycleKey: workerCycleKey,
                seedRawText: rawSynthesizedText,
                seedData: normalized,
                modelUsed,
                generatedAt
              })
            },
            2500
          ).catch(() => {});
        }
      }

      if (!normalized) {
        safeWriteLocalJson(briefAttemptKey, {
          cycleKey: activeCycle,
          attemptedAt: new Date(nowMs).toISOString(),
          lastKvCheckAt: new Date(nowMs).toISOString(),
          completedWithoutAi: true,
          failCount: prevFailCount + 1
        });
        return { updated: false, reason: 'invalid_or_empty_payload' };
      }

      safeDeleteLocalKey(briefAttemptKey);
      safeWriteLocalJson(briefCacheKey, normalized);
      appData.news.dailyTopNewsBrief = normalized;
      return { updated: true, modelUsed, cycleKey: activeCycle };
    } catch {
      safeWriteLocalJson(briefAttemptKey, {
        cycleKey: activeCycle,
        attemptedAt: new Date(nowMs).toISOString(),
        lastKvCheckAt: new Date(nowMs).toISOString(),
        completedWithoutAi: true,
        failCount: prevFailCount + 1
      });
      return { updated: false, reason: 'request_failed_graceful_fallback' };
    }
    } finally {
      if (SHARED_AI_SINGLETON.inFlightDailyNewsBriefByKey.get(briefInFlightKey) === briefPromise) {
        SHARED_AI_SINGLETON.inFlightDailyNewsBriefByKey.delete(briefInFlightKey);
      }
    }
  })();

  SHARED_AI_SINGLETON.inFlightDailyNewsBriefByKey.set(briefInFlightKey, briefPromise);
  return briefPromise;
}

const GAMEDAY_INACTIVES_AI_CACHE_KEY = 'faithful_gameday_inactives_ai_v1';
const GAMEDAY_INACTIVES_AI_ATTEMPT_KEY = 'faithful_gameday_inactives_ai_attempt_v1';

function getGameDayInactivesAiCacheKey(teamInput = null) {
  const team = resolveTeamConfig(teamInput || getActiveTeamConfig());
  return team.abbr === 'SF'
    ? GAMEDAY_INACTIVES_AI_CACHE_KEY
    : `faithful_${team.slug}_gameday_inactives_ai_v1`;
}

function getGameDayInactivesAiAttemptKey(teamInput = null) {
  const team = resolveTeamConfig(teamInput || getActiveTeamConfig());
  return team.abbr === 'SF'
    ? GAMEDAY_INACTIVES_AI_ATTEMPT_KEY
    : `faithful_${team.slug}_gameday_inactives_ai_attempt_v1`;
}

function normInactivesKey(s = '') {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Lightweight Google Search Grounding fallback for official 90-minute NFL game-day inactives
 * when structured feeds (`rotowire.com`, club `/rss/news`, ESPN, Sleeper) have not yet resolved.
 *
 * Uses **Top-Tier Free Model Minus 1** (`rankSecondTierGeminiFlashModels`, e.g. `gemini-3.8-flash`
 * instead of `gemini-4-hydrogen`, auto-incrementing as new models release in `/v1beta/models`)
 * at `thinkingLevel: "LOW"`, strictly cached per week/matchup with a 6-minute retry cooldown.
 */
export async function fetchGeminiFallbackGameDayInactives({
  prefs = {},
  seasonYear = 2026,
  week = 1,
  teamAbbr = '',
  oppAbbr = 'OPP',
  oppName = 'Opponent',
  kickoffIso = '',
  needSf = true,
  needOpp = true,
  sfCandidatePlayers = [],
  oppCandidatePlayers = [],
  nowMs = Date.now()
} = {}) {
  const activeTeamInact = resolveTeamConfig(teamAbbr || getActiveTeamConfig());
  const gdAiCacheKey = getGameDayInactivesAiCacheKey(activeTeamInact);
  const gdAiAttemptKey = getGameDayInactivesAiAttemptKey(activeTeamInact);
  const effectiveKey = String(prefs?.geminiNewsApiKey || prefs?.geminiApiKey || '').trim();
  const baseUrl = resolveReadOnlyPlatformApiBase(prefs);
  if (!effectiveKey && !baseUrl) return null;

  const gameCacheId = `${seasonYear}:wk${week}:${activeTeamInact.abbr}-${String(oppAbbr || 'OPP').toUpperCase()}`;
  const cached = safeReadLocalJson(gdAiCacheKey);
  if (
    cached &&
    cached.gameCacheId === gameCacheId &&
    (!needSf || (Array.isArray(cached.sfInactives) && cached.sfInactives.length >= 3)) &&
    (!needOpp || (Array.isArray(cached.oppInactives) && cached.oppInactives.length >= 3))
  ) {
    return cached;
  }

  const lastAttempt = safeReadLocalJson(gdAiAttemptKey);
  if (
    lastAttempt &&
    lastAttempt.gameCacheId === gameCacheId &&
    Number.isFinite(lastAttempt.attemptedAtMs) &&
    nowMs - lastAttempt.attemptedAtMs < 6 * 60_000
  ) {
    return cached?.gameCacheId === gameCacheId ? cached : null;
  }

  if (SHARED_AI_SINGLETON.inFlightGameDayInactivesAiPromise) {
    return SHARED_AI_SINGLETON.inFlightGameDayInactivesAiPromise;
  }

  SHARED_AI_SINGLETON.inFlightGameDayInactivesAiPromise = (async () => {
    try {
      safeWriteLocalJson(gdAiAttemptKey, {
        gameCacheId,
        attemptedAtMs: nowMs
      });

      if (baseUrl) {
        const q = new URLSearchParams({
          team: activeTeamInact.abbr,
          teams: `${activeTeamInact.abbr},${String(oppAbbr || '').toUpperCase()}`,
          seasonYear: String(seasonYear),
          week: String(week),
          oppName: String(oppName || oppAbbr || ''),
          aiFallback: '1'
        });
        const res = await fetchWithTimeout(
          `${baseUrl}/api/gameday-inactives?${q.toString()}`,
          { cache: 'no-store' },
          18000
        );
        if (res.ok) {
          const json = await parseJsonResponseOrThrow(res);
          if (json?.sf || json?.opp) {
            const out = {
              gameCacheId,
              sfInactives: Array.isArray(json.sf?.inactives) ? json.sf.inactives : [],
              oppInactives: Array.isArray(json.opp?.inactives) ? json.opp.inactives : [],
              sfActives: Array.isArray(json.sf?.activeNames) ? json.sf.activeNames : [],
              oppActives: Array.isArray(json.opp?.activeNames) ? json.opp.activeNames : [],
              modelUsed: json.modelUsed || 'worker-gameday',
              fetchedAt: new Date(nowMs).toISOString()
            };
            safeWriteLocalJson(gdAiCacheKey, out);
            return out;
          }
        }
      }

      if (!effectiveKey) return null;

      const keyPrefs =
        prefs?.geminiNewsApiKey && prefs.geminiNewsApiKey !== prefs.geminiApiKey
          ? { ...prefs, geminiApiKey: effectiveKey }
          : prefs;
      const conn = await resolveDirectGeminiCascades(keyPrefs);
      const baseCascade =
        Array.isArray(conn.cascade) && conn.cascade.length > 0
          ? conn.cascade
          : [...DEFAULT_BEST_REASONING_CASCADE];
      const minusOneCascade = rankSecondTierGeminiFlashModels(baseCascade);

      const sfRosterNames = sfCandidatePlayers.map(p => `${p.name} (${p.position})`).slice(0, 62).join(', ');
      const oppRosterNames = oppCandidatePlayers.map(p => `${p.name} (${p.position})`).slice(0, 62).join(', ');
      const dateStr = kickoffIso ? kickoffIso.slice(0, 10) : new Date(nowMs).toISOString().slice(0, 10);

      const sysPrompt =
        'You extract verified official 90-minute pre-kickoff NFL game-day inactive lists using live Google Search. Return STRICT JSON only with zero markdown fences or commentary. Never guess: only list players explicitly announced as game-day INACTIVE for this exact game (exclude Injured Reserve players).';
      const userPrompt = `Find the official Week ${week} (${seasonYear} NFL season, game date ${dateStr}) game-day INACTIVES for ${activeTeamInact.fullName} vs. ${oppName} (${oppAbbr}).
Valid ${activeTeamInact.nickname} active-roster candidates: ${sfRosterNames}
Valid ${oppName} active-roster candidates: ${oppRosterNames}

Return ONLY valid JSON matching this schema:
{"sfInactives":[{"name":"Full Name","position":"POS","reason":"Injury or Healthy Scratch"}],"oppInactives":[{"name":"Full Name","position":"POS","reason":"Injury or Healthy Scratch"}],"sfConfirmedActives":["Full Name"],"oppConfirmedActives":["Full Name"]}`;

      const gen = await callGeminiDirectWithCascade({
        apiBase: conn.apiBase,
        key: effectiveKey,
        cascade: minusOneCascade,
        systemInstructionText: sysPrompt,
        userText: userPrompt,
        useGoogleSearch: true,
        temperature: 0.05,
        perAttemptTimeoutMs: 22000,
        preferredThinkingLevel: 'LOW'
      });

      const rawText = String(gen?.text || '').trim();
      const parsed = extractBalancedJsonObject(rawText);
      if (!parsed) return null;

      const sfValidMap = new Map(sfCandidatePlayers.map(p => [normInactivesKey(p.name), p]));
      const oppValidMap = new Map(oppCandidatePlayers.map(p => [normInactivesKey(p.name), p]));

      const filterVerified = (arr, validMap) => {
        const list = [];
        for (const entry of Array.isArray(arr) ? arr : []) {
          const nm = typeof entry === 'string' ? entry : entry?.name || '';
          const match = validMap.get(normInactivesKey(nm));
          if (!match) continue;
          list.push({
            name: match.name,
            position: match.position || entry?.position || 'ATH',
            jersey: match.jersey ?? null,
            reason: typeof entry === 'object' ? String(entry?.reason || '') : ''
          });
        }
        return list;
      };

      const sfInactives = filterVerified(parsed.sfInactives, sfValidMap);
      const oppInactives = filterVerified(parsed.oppInactives, oppValidMap);
      const sfActives = (Array.isArray(parsed.sfConfirmedActives) ? parsed.sfConfirmedActives : [])
        .map(nm => sfValidMap.get(normInactivesKey(nm))?.name)
        .filter(Boolean);
      const oppActives = (Array.isArray(parsed.oppConfirmedActives) ? parsed.oppConfirmedActives : [])
        .map(nm => oppValidMap.get(normInactivesKey(nm))?.name)
        .filter(Boolean);

      const out = {
        gameCacheId,
        sfInactives: sfInactives.length >= 3 ? sfInactives : cached?.sfInactives || [],
        oppInactives: oppInactives.length >= 3 ? oppInactives : cached?.oppInactives || [],
        sfActives,
        oppActives,
        modelUsed: gen.modelUsed || minusOneCascade[0],
        fetchedAt: new Date(nowMs).toISOString()
      };
      if (out.sfInactives.length >= 3 || out.oppInactives.length >= 3) {
        safeWriteLocalJson(gdAiCacheKey, out);
      }
      return out;
    } catch {
      return null;
    } finally {
      SHARED_AI_SINGLETON.inFlightGameDayInactivesAiPromise = null;
    }
  })();

  return SHARED_AI_SINGLETON.inFlightGameDayInactivesAiPromise;
}
