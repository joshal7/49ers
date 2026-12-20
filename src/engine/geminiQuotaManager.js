/**
 * Unified Adaptive Two-Pool Gemini Model Discovery & Quota Manager
 *
 * Shared pure ES module used identically by:
 *   - Node.js 32-Team Data Pipeline (`scripts/lib/aiSynthesisEngine.mjs`, `scripts/fetch-live-data.mjs`)
 *   - Cloudflare Edge Worker (`worker/nfl-teams-worker.js` — all 32 `<team>.joshal.com` + `nfl.joshal.com`)
 *   - Browser BYOK Client (`src/services/aiWorkerClient.js`)
 *
 * Design Guarantees (Zero Hard-Coded Static Trees, Zero RPM/TPM/RPD/TPD Redlining):
 * 1. Periodic Live Catalog & Quota Polling (`GET /v1beta/models` daily + live limit probing weekly/on-new-model):
 *    Automatically detects newly released models (including versionless element models such as
 *    `gemini-helium`, periodic successors like `gemini-lithium`, distilled frontier releases, and
 *    future Flash/Flash-Lite variants), discovers active free-tier vs 0-quota models, and prunes
 *    deprecated / `HTTP 404` models automatically without hardcoding model IDs.
 * 2. Live RPM / TPM / RPD / TPD Limit Discovery & Weekly Re-Validation:
 *    Parses Google API `429 RESOURCE_EXHAUSTED` `QuotaFailure` details (`quotaId`, `quotaMetric`,
 *    `quotaValue`, `RetryInfo.retryDelay`) and rate-limit HTTP headers to distinguish transient
 *    per-minute RPM/TPM throttling (short cooldown, never kills daily quota) from true daily RPD
 *    exhaustion and `limit: 0` paid-only tiers, re-validating discovered limits every 7 days.
 * 3. Two-Pool Architecture:
 *    - Pool 1 (`premier`): High-reasoning editorial models dynamically ranked from the live catalog
 *      (e.g. `gemini-helium` -> `gemini-4-hydrogen` -> `gemini-3.8-flash` -> ...) reserved strictly
 *      for Daily Top News Briefs and Daily Matchup Intel.
 *    - Pool 2 (`lite`): High-volume utility models (`flash-lite` / `lite`, 500 RPD / 15 RPM default)
 *      for lightweight tasks (2-sentence Cap Notes, structured extraction, etc.).
 * 4. SF-First Early-Degradation Reserve (Adaptive, Not Hard-Coded):
 *    49ers (`SF`) runs first and reserves `sfPremierReservedCalls` (default 6 on Pool 1 #1, 3 on Pool 1 #2,
 *    scaled dynamically to each model's RPD cap). Non-SF clubs automatically degrade early to the next
 *    best model once `usedRpd >= safeRpd - reserved`, guaranteeing SF always retains top-tier tokens
 *    for later-day post-game briefs and matchup intel.
 * 5. 4-Gate Rate-Limit Protection & Automatic Search-Grounding 429 Circuit-Breaker:
 *    Enforces sliding 60s RPM staggering (`<=80%` RPM), sliding 60s TPM (`<=80%` TPM), daily
 *    PT-midnight RPD safety ceilings, daily TPD soft caps, per-model RPM cooldowns, and daily
 *    search-grounding 429 circuit breaking.
 */

export const GEMINI_CATALOG_SCHEMA_VERSION = 3;

export const DEFAULT_GEMINI_QUOTA_CONFIG = Object.freeze({
  catalogRefreshIntervalHours: 24,
  limitProbeIntervalHours: 168, // Weekly live limit & free-tier re-probe (7 days)
  limitRevalidationIntervalHours: 168, // Re-validate learned RPM/RPD caps every 7 days
  deprecatedQuarantineDays: 7,
  zeroQuotaQuarantineDays: 7,
  maxLiveProbesPerRefresh: 2,
  sfPremierReservedCalls: 6,
  sfSecondaryReservedCalls: 3,
  sfLiteReservedCalls: 20,
  rpmSafetyRatio: 0.8,
  tpmSafetyRatio: 0.8,
  premierRpdBuffer: 1,
  liteRpdBuffer: 10,
  tierLimits: Object.freeze({
    premier: Object.freeze({
      rpmLimit: 5,
      tpmLimit: 250_000,
      rpdLimit: 20,
      tpdLimit: 450_000
    }),
    liteHighQuota: Object.freeze({
      rpmLimit: 15,
      tpmLimit: 250_000,
      rpdLimit: 500,
      tpdLimit: 4_000_000
    }),
    liteLegacy: Object.freeze({
      rpmLimit: 10,
      tpmLimit: 250_000,
      rpdLimit: 20,
      tpdLimit: 450_000
    })
  }),
  modelOverrides: Object.freeze({})
});

/**
 * Bootstrap-only fallback seeds used strictly when no live `/v1beta/models` catalog has been
 * fetched yet (offline / unauthenticated cold start). Always superseded by dynamic catalog discovery.
 */
export const DEFAULT_PREMIER_FALLBACK_MODELS = Object.freeze([
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3-flash-preview'
]);

export const DEFAULT_LITE_FALLBACK_MODELS = Object.freeze([
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite'
]);

/**
 * Periodic-table element progression used by Google's Gemini 4+ efficiency/frontier line
 * (Hydrogen -> Helium -> Lithium -> Beryllium -> Boron -> Nitrogen -> Oxygen -> Fluorine).
 * Paid-only heavy/noble flagship codenames (`carbon`, `neon`, `argon`) are tracked separately.
 */
export const PERIODIC_ELEMENT_MODEL_VERSIONS = Object.freeze({
  hydrogen: 4.0,
  helium: 4.1,
  lithium: 4.2,
  beryllium: 4.3,
  boron: 4.4,
  nitrogen: 4.5,
  oxygen: 4.6,
  fluorine: 4.7
});

const ELEMENT_PREMIER_TOKEN_RE = new RegExp(
  `\\b(${Object.keys(PERIODIC_ELEMENT_MODEL_VERSIONS).join('|')})\\b`,
  'i'
);

const EXCLUDED_NON_TEXT_MODEL_RE =
  /\b(tts|audio|imagen|image|veo|video|embedding|aqa|vision|robotics|computer-use|learnlm|gemma|nano|customtools|thinking|live|omni|transcribe|translate|decision|lyria|genie|antigravity|deep-research)\b/i;

const ZERO_QUOTA_PAID_ONLY_MODEL_RE =
  /\b(carbon|argon|neon|ultra)\b|^gemini-3\.1-pro|^gemini-3-pro|^gemini-2\.5-pro|^gemini-2\.5-flash-preview-\d|^gemini-2\.0-|^gemini-2-flash|^gemini-1(?:\.\d+)?-|^gemini-(?:pro|ultra)(?:-|$)/i;

const PAID_OVERFLOW_BLOCKED_MODEL_RE =
  /\b(pro|carbon|argon|neon|imagen|veo|lyria|genie|deep-research|robotics|computer-use|ultra|tts|audio|video|embedding|aqa|vision|live)\b/i;

export function getQuotaPacificDateKey(nowMs = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date(nowMs));
  const get = type => parts.find(p => p.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function estimateGeminiCallTokens(promptText = '', systemPrompt = '', maxOutputTokens = 2048) {
  const inputChars = String(promptText || '').length + String(systemPrompt || '').length;
  const estInput = Math.max(64, Math.ceil(inputChars / 3.8));
  const estOutput = Math.max(128, Number(maxOutputTokens) || 2048);
  return estInput + estOutput;
}

export function isModernFrontierElementModel(modelId = '') {
  const id = String(modelId || '').replace(/^models\//i, '').trim().toLowerCase();
  return ELEMENT_PREMIER_TOKEN_RE.test(id);
}

/**
 * Extracts a numeric generation/version rank for ANY Gemini model ID or `/v1beta/models` catalog object:
 * - Explicit numeric version (`gemini-3.8-flash` -> 3.8, `gemini-4-hydrogen` -> 4.0, `gemini-4.5-distilled` -> 4.5)
 * - Periodic-table efficiency progression (`gemini-helium` -> 4.1, `gemini-lithium` -> 4.2, etc.)
 *   combined monotonically with explicit major versions (`gemini-5-helium` -> 5.1)
 * - Catalog metadata (`entry.version`, `entry.displayName`, `entry.inputTokenLimit >= 500_000`, `entry.thinking`)
 *   so brand-new versionless codenames auto-discover cleanly without hardcoding!
 */
export function parseGeminiModelVersion(modelEntryOrId = '') {
  const isObj = typeof modelEntryOrId === 'object' && modelEntryOrId !== null;
  const rawName = isObj ? String(modelEntryOrId.name || modelEntryOrId.id || '') : String(modelEntryOrId || '');
  const id = rawName.replace(/^models\//i, '').trim().toLowerCase();
  if (!id.startsWith('gemini-')) return 0;

  const verMatch = id.match(/^gemini-(\d+(?:\.\d+)?)/);
  const explicitVer = verMatch ? parseFloat(verMatch[1]) : 0;

  const elemMatch = id.match(ELEMENT_PREMIER_TOKEN_RE);
  const elemVer = elemMatch ? PERIODIC_ELEMENT_MODEL_VERSIONS[elemMatch[1].toLowerCase()] || 0 : 0;

  if (explicitVer > 0 && elemVer > 0) {
    // Preserve monotonic progression when a future numeric generation also uses an element suffix (e.g. gemini-5-helium -> 5.1)
    const elemMinor = Math.max(0, Number((elemVer - 4.0).toFixed(2)));
    return explicitVer >= 4.0 ? Number((explicitVer + (explicitVer % 1 === 0 ? elemMinor : 0)).toFixed(2)) : explicitVer;
  }
  if (explicitVer > 0) return explicitVer;
  if (elemVer > 0) return elemVer;

  // Paid-only Gemini 4 codenames (`gemini-carbon`, `gemini-argon`, `gemini-neon`) without numeric prefix
  if (/\b(carbon|argon|neon)\b/.test(id)) return 4.0;

  // Metadata-driven version extraction for brand-new unknown versionless Gemini codenames
  if (isObj) {
    const metaVerMatch = String(modelEntryOrId.version || '').match(/^(\d+(?:\.\d+)?)/);
    if (metaVerMatch) {
      const mv = parseFloat(metaVerMatch[1]);
      if (Number.isFinite(mv) && mv >= 2.5) return mv;
    }
    const dispVerMatch = String(modelEntryOrId.displayName || '').match(/\bgemini\s+(\d+(?:\.\d+)?)\b/i);
    if (dispVerMatch) {
      const dv = parseFloat(dispVerMatch[1]);
      if (Number.isFinite(dv) && dv >= 2.5) return dv;
    }
    const inLim = Number(modelEntryOrId.inputTokenLimit || 0);
    const outLim = Number(modelEntryOrId.outputTokenLimit || 0);
    if (
      !ZERO_QUOTA_PAID_ONLY_MODEL_RE.test(id) &&
      !EXCLUDED_NON_TEXT_MODEL_RE.test(id) &&
      (inLim >= 500_000 || outLim >= 32_768 || modelEntryOrId.thinking === true)
    ) {
      // Unknown modern large-context/thinking Gemini codename -> infer post-Helium generation so live probe evaluates it!
      return 4.15;
    }
  }

  return 0;
}

export function isLiteGeminiModel(modelId = '') {
  const id = String(modelId || '').replace(/^models\//i, '').trim().toLowerCase();
  return /\b(?:flash-lite|lite|8b)\b/.test(id);
}

/**
 * Shared cost-safety allowlist for Paid Tier 1 overflow (allows Helium, Hydrogen, Flash, Flash-Lite,
 * Distilled, and future periodic efficiency models; strictly blocks expensive Pro/Carbon/Argon/Neon/Ultra).
 */
export function isModelEligibleForFreeOverflow(modelId = '') {
  const id = String(modelId || '').replace(/^models\//i, '').trim().toLowerCase();
  if (!id || !id.startsWith('gemini-') || PAID_OVERFLOW_BLOCKED_MODEL_RE.test(id)) return false;
  if (isModernFrontierElementModel(id)) return true;
  if (/\b(flash|flash-lite|lite|distill)\b/i.test(id)) {
    const v = parseGeminiModelVersion(id);
    return v >= 2.5 || v === 0;
  }
  return false;
}

/**
 * Dynamically returns the currently ranked #1 premier model from quota/catalog state
 * (never hardcoding a static model string at call sites).
 */
export function getActivePremierModel(state = null, fallback = DEFAULT_PREMIER_FALLBACK_MODELS[0]) {
  const liveTop = Array.isArray(state?.pools?.premier) ? state.pools.premier[0] : '';
  return String(liveTop || fallback || DEFAULT_PREMIER_FALLBACK_MODELS[0]).trim();
}

/**
 * Dynamically classifies and scores ANY Gemini catalog entry into Pool 1 (`premier`)
 * or Pool 2 (`lite`) so newly added frontier, versionless element (`gemini-helium`), distilled,
 * or flash-lite models automatically slot into the right logical tree without hardcoding model names.
 */
export function classifyAndScoreCatalogModel(modelEntryOrId) {
  const isObj = typeof modelEntryOrId === 'object' && modelEntryOrId !== null;
  const rawName = isObj ? String(modelEntryOrId.name || modelEntryOrId.id || '') : String(modelEntryOrId || '');
  const id = rawName.replace(/^models\//i, '').trim().toLowerCase();
  if (!id.startsWith('gemini-')) return null;
  if (EXCLUDED_NON_TEXT_MODEL_RE.test(id)) return null;
  if (ZERO_QUOTA_PAID_ONLY_MODEL_RE.test(id)) return null;
  if (/-latest$/i.test(id)) return null;

  if (
    isObj &&
    Array.isArray(modelEntryOrId.supportedGenerationMethods) &&
    !modelEntryOrId.supportedGenerationMethods.includes('generateContent')
  ) {
    return null;
  }

  const versionNum = parseGeminiModelVersion(modelEntryOrId);
  if (!Number.isFinite(versionNum) || versionNum < 2.5) return null;

  const isLite = isLiteGeminiModel(id);
  const isElementPremier = isModernFrontierElementModel(id);
  const isDistilled = /\bdistill/.test(id);
  const isFlash = /\bflash\b/.test(id);
  const isPro = /\bpro\b/.test(id);
  const isUnknownModernCodename =
    !isElementPremier &&
    !isDistilled &&
    !isFlash &&
    !isPro &&
    !isLite &&
    isObj &&
    (Number(modelEntryOrId.inputTokenLimit || 0) >= 500_000 ||
      Number(modelEntryOrId.outputTokenLimit || 0) >= 32_768 ||
      modelEntryOrId.thinking === true);

  const isPreviewOrExp = /\b(preview|exp)\b/.test(id);
  const stabilityBonus = id.includes('exp') ? -18 : isPreviewOrExp ? -6 : 10;

  if (isLite) {
    // Pool 2: Flash-Lite models (`gemini-helium-flash-lite` > `gemini-4-hydrogen-flash-lite` > `3.5-flash-lite` > `3.1-flash-lite`)
    const familyBonus = isElementPremier ? 120 : isDistilled ? 80 : 40;
    const score = Math.round(versionNum * 100) + familyBonus + stabilityBonus;
    return { id, pool: 'lite', versionNum, score };
  }

  if (!isElementPremier && !isDistilled && !isFlash && !(isPro && versionNum >= 3.8) && !isUnknownModernCodename) {
    return null;
  }

  // Pool 1: Premier high-reasoning editorial models
  // Example scores:
  //   gemini-5-hydrogen (5.0): 870 | gemini-4.5-distilled (4.5): 800 | gemini-lithium (4.2): 790
  //   gemini-helium (4.1): 780     | gemini-4-hydrogen (4.0): 770    | gemini-3.8-flash (3.8): 675
  const familyBonus = isElementPremier
    ? 360
    : isUnknownModernCodename
      ? 355
      : isDistilled
        ? 340
        : isFlash
          ? 285
          : 270;
  const score = Math.round(versionNum * 100) + familyBonus + stabilityBonus;
  return { id, pool: 'premier', versionNum, score };
}

/**
 * Extracts structured rate-limit & quota diagnostics from Google Gemini API responses/errors:
 * - HTTP rate-limit headers (`x-ratelimit-limit-requests`, `x-ratelimit-limit-tokens`, `retry-after`)
 * - `google.rpc.QuotaFailure` violations (`quotaId`, `quotaMetric`, `quotaValue`, `quotaDimensions`)
 * - `google.rpc.RetryInfo` (`retryDelay`)
 * - Plain-text fallback patterns (`limit: 0`, `limit: 20`, `PerDay`, `PerMinute`, `retry in 14s`)
 */
export function parseGeminiQuotaErrorDetails(status = 0, errorBodyOrJson = '', headers = null) {
  const details = {
    status: Number(status) || 0,
    isZeroQuota: false,
    isPerMinute: false,
    isPerDay: false,
    isSearchQuota: false,
    rpmLimit: null,
    tpmLimit: null,
    rpdLimit: null,
    tpdLimit: null,
    retryAfterMs: 0,
    quotaIds: []
  };

  // 1. Inspect standard rate-limit response headers when present (works on both 200 and 429!)
  const getHeader = name => {
    if (!headers) return '';
    if (typeof headers.get === 'function') return String(headers.get(name) || '').trim();
    const key = Object.keys(headers).find(k => k.toLowerCase() === name.toLowerCase());
    return key ? String(headers[key] || '').trim() : '';
  };

  const hdrRpm = Number(getHeader('x-ratelimit-limit-requests') || getHeader('x-ratelimit-limit-rpm'));
  if (Number.isFinite(hdrRpm) && hdrRpm > 0) details.rpmLimit = Math.floor(hdrRpm);
  const hdrTpm = Number(getHeader('x-ratelimit-limit-tokens') || getHeader('x-ratelimit-limit-tpm'));
  if (Number.isFinite(hdrTpm) && hdrTpm > 0) details.tpmLimit = Math.floor(hdrTpm);
  const hdrRpd = Number(getHeader('x-ratelimit-limit-requests-day') || getHeader('x-ratelimit-limit-rpd'));
  if (Number.isFinite(hdrRpd) && hdrRpd > 0) details.rpdLimit = Math.floor(hdrRpd);
  const hdrRetry = getHeader('retry-after');
  if (hdrRetry) {
    const sec = Number(hdrRetry);
    if (Number.isFinite(sec) && sec > 0) details.retryAfterMs = Math.max(details.retryAfterMs, Math.ceil(sec * 1000));
  }

  // 2. Parse Google RPC error JSON payload if provided
  let parsed = null;
  let text = '';
  if (errorBodyOrJson && typeof errorBodyOrJson === 'object') {
    parsed = errorBodyOrJson;
    text = String(errorBodyOrJson?.error?.message || JSON.stringify(errorBodyOrJson));
  } else if (typeof errorBodyOrJson === 'string' && errorBodyOrJson.trim()) {
    text = errorBodyOrJson.trim();
    if (text.startsWith('{')) {
      try {
        parsed = JSON.parse(text);
      } catch {}
    }
  }

  const rpcDetails = Array.isArray(parsed?.error?.details) ? parsed.error.details : [];
  for (const d of rpcDetails) {
    const typeStr = String(d?.['@type'] || '');
    if (typeStr.includes('RetryInfo') && d?.retryDelay) {
      const m = String(d.retryDelay).match(/^(\d+(?:\.\d+)?)s$/i);
      if (m) details.retryAfterMs = Math.max(details.retryAfterMs, Math.ceil(parseFloat(m[1]) * 1000));
    }
    if (typeStr.includes('QuotaFailure') && Array.isArray(d?.violations)) {
      for (const v of d.violations) {
        const qid = String(v?.quotaId || '');
        const metric = String(v?.quotaMetric || '');
        const combined = `${qid} ${metric}`;
        if (qid) details.quotaIds.push(qid);

        const rawVal = v?.quotaValue;
        const numVal = rawVal !== undefined && rawVal !== null && rawVal !== '' ? Number(rawVal) : NaN;
        const isSearch = /search|grounding/i.test(combined);
        const isDay = /perday|per_day|daily/i.test(combined);
        const isMin = /perminute|per_minute|minute/i.test(combined);
        const isToken = /token/i.test(combined);
        const isReq = /request/i.test(combined) || !isToken;

        if (isSearch) {
          details.isSearchQuota = true;
          continue;
        }
        if (Number.isFinite(numVal) && numVal === 0) {
          details.isZeroQuota = true;
        }
        if (isDay) {
          details.isPerDay = true;
          if (Number.isFinite(numVal) && numVal >= 0) {
            if (isToken) details.tpdLimit = Math.floor(numVal);
            else if (isReq) details.rpdLimit = Math.floor(numVal);
          }
        } else if (isMin) {
          details.isPerMinute = true;
          if (Number.isFinite(numVal) && numVal >= 0) {
            if (isToken) details.tpmLimit = Math.floor(numVal);
            else if (isReq) details.rpmLimit = Math.floor(numVal);
          }
        }
      }
    }
  }

  // 3. Fallback plain-text parsing for truncated error snippets or non-RPC messages
  if (text) {
    if (/\b(?:google_search|search[\s_-]*grounding)\b/i.test(text) && details.status === 429) {
      details.isSearchQuota = true;
    }
    if (/\blimit:\s*0\b/i.test(text) && !details.isSearchQuota) {
      details.isZeroQuota = true;
    }
    const retryTextMatch = text.match(/retry\s+in\s+(\d+(?:\.\d+)?)\s*s/i);
    if (retryTextMatch) {
      details.retryAfterMs = Math.max(details.retryAfterMs, Math.ceil(parseFloat(retryTextMatch[1]) * 1000));
    }
    const limitMatch = text.match(/\blimit:\s*(\d+)\b/i);
    const parsedLimit = limitMatch ? Number(limitMatch[1]) : NaN;
    if (/requests[\s_-]*per[\s_-]*day|perday|daily\s+limit/i.test(text) && !details.isSearchQuota) {
      details.isPerDay = true;
      if (Number.isFinite(parsedLimit) && details.rpdLimit === null) details.rpdLimit = parsedLimit;
    } else if (/requests[\s_-]*per[\s_-]*minute|perminute|rpm\b/i.test(text) && !details.isSearchQuota) {
      details.isPerMinute = true;
      if (Number.isFinite(parsedLimit) && details.rpmLimit === null) details.rpmLimit = parsedLimit;
    } else if (/tokens[\s_-]*per[\s_-]*minute|tpm\b/i.test(text) && !details.isSearchQuota) {
      details.isPerMinute = true;
      if (Number.isFinite(parsedLimit) && details.tpmLimit === null) details.tpmLimit = parsedLimit;
    }
    if (details.status === 403 && /free\s+tier|not\s+available\s+in\s+your|billing/i.test(text)) {
      details.isZeroQuota = true;
    }
  }

  return details;
}

/**
 * Decides whether a failed `google_search` call on `model` should retry immediately
 * without search (`withSearch: false`) on the EXACT SAME model, vs. breaking out to
 * the next model in the cascade.
 *
 * Critical anti-redline invariant:
 * - If Google returns HTTP `429` for a model-level RPD/RPM/zero-quota limit (NOT a
 *   search-grounding quota error), NEVER fire a second request at the same exhausted
 *   model — breaking immediately prevents 2x–3x rejected `429` spikes on AI Studio.
 * - Retries without search ONLY when:
 *   1. `429` is explicitly a search-grounding quota error (`details.isSearchQuota`), OR
 *   2. `400` (tool/search unsupported for model/mode), OR
 *   3. `403` when NOT a model-level zero-quota/billing block (`!details.isZeroQuota`), OR
 *   4. `>= 500` transient upstream error when `allowTransientServerFallback` is enabled.
 */
export function shouldRetryWithoutSearchAfterError(
  status = 0,
  errorBodyOrJson = '',
  headers = null,
  { allowTransientServerFallback = true } = {}
) {
  const code = Number(status) || 0;
  if (code === 400) return true;
  if (allowTransientServerFallback && code >= 500) return true;
  const details = parseGeminiQuotaErrorDetails(code, errorBodyOrJson, headers);
  if (code === 403) return !details.isZeroQuota;
  if (code === 429) return Boolean(details.isSearchQuota);
  return false;
}

/**
 * Monotonically merges two Gemini quota/catalog states (e.g., Cloudflare Worker KV +
 * GitHub Actions runner) for the same PT day so distributed callers share exact RPD/TPM
 * counters, 24h catalog snapshots, 7-day probe timestamps, and exhaustion flags without
 * blind `429` collisions or counter regressions.
 */
export function mergeGeminiQuotaStates(
  baseRaw,
  incomingRaw,
  nowMs = Date.now(),
  config = DEFAULT_GEMINI_QUOTA_CONFIG
) {
  const a = normalizeGeminiQuotaState(baseRaw, nowMs, config);
  const b = normalizeGeminiQuotaState(incomingRaw, nowMs, config);
  const datePt = getQuotaPacificDateKey(nowMs);

  const pickNewerCatalog =
    b.catalogSchemaVersion > a.catalogSchemaVersion ||
    (b.catalogSchemaVersion === a.catalogSchemaVersion && b.catalogUpdatedAtMs > a.catalogUpdatedAtMs);
  const catSrc = pickNewerCatalog ? b : a;
  const catAlt = pickNewerCatalog ? a : b;

  const mergeMaxExpiryMap = (m1 = {}, m2 = {}) => {
    const out = {};
    for (const k of new Set([...Object.keys(m1 || {}), ...Object.keys(m2 || {})])) {
      const v = Math.max(Number(m1?.[k] || 0), Number(m2?.[k] || 0));
      if (v > nowMs) out[k] = v;
    }
    return out;
  };

  const mergeTimestampedObjMap = (m1 = {}, m2 = {}, tsKey = 'updatedAtMs') => {
    const out = {};
    for (const k of new Set([...Object.keys(m1 || {}), ...Object.keys(m2 || {})])) {
      const v1 = m1?.[k];
      const v2 = m2?.[k];
      if (!v1) out[k] = { ...v2 };
      else if (!v2) out[k] = { ...v1 };
      else out[k] = Number(v2[tsKey] || 0) >= Number(v1[tsKey] || 0) ? { ...v1, ...v2 } : { ...v2, ...v1 };
    }
    return out;
  };

  const dailyUsage = {};
  const usageKeys = new Set([
    ...Object.keys(a.datePt === datePt ? a.dailyUsage || {} : {}),
    ...Object.keys(b.datePt === datePt ? b.dailyUsage || {} : {})
  ]);
  for (const m of usageKeys) {
    const ua = a.datePt === datePt ? a.dailyUsage?.[m] : null;
    const ub = b.datePt === datePt ? b.dailyUsage?.[m] : null;
    dailyUsage[m] = {
      requests: Math.max(Number(ua?.requests || 0), Number(ub?.requests || 0)),
      tokens: Math.max(Number(ua?.tokens || 0), Number(ub?.tokens || 0)),
      exhausted: Boolean(ua?.exhausted || ub?.exhausted),
      sfRequests: Math.max(Number(ua?.sfRequests || 0), Number(ub?.sfRequests || 0))
    };
  }

  const learnedRpdCaps = {};
  const learnedRpdCapsUpdatedAtMs = {};
  for (const k of new Set([
    ...Object.keys(a.learnedRpdCaps || {}),
    ...Object.keys(b.learnedRpdCaps || {})
  ])) {
    const tsA = Number(a.learnedRpdCapsUpdatedAtMs?.[k] || 0);
    const tsB = Number(b.learnedRpdCapsUpdatedAtMs?.[k] || 0);
    const valA = Number(a.learnedRpdCaps?.[k] || 0);
    const valB = Number(b.learnedRpdCaps?.[k] || 0);
    if (tsB > tsA && valB > 0) {
      learnedRpdCaps[k] = valB;
      learnedRpdCapsUpdatedAtMs[k] = tsB;
    } else if (valA > 0) {
      learnedRpdCaps[k] = valA;
      if (tsA > 0) learnedRpdCapsUpdatedAtMs[k] = tsA;
    } else if (valB > 0) {
      learnedRpdCaps[k] = valB;
      if (tsB > 0) learnedRpdCapsUpdatedAtMs[k] = tsB;
    }
  }

  const windowCutoff = nowMs - 65_000;
  const recentSeen = new Set();
  const recentWindow = [];
  for (const entry of [...(a.recentWindow || []), ...(b.recentWindow || [])]) {
    if (!entry || !entry.model || Number(entry.ts) < windowCutoff) continue;
    const key = entry.reservationId
      ? `r:${entry.reservationId}`
      : `m:${entry.model}:${Math.floor(Number(entry.ts) / 250)}:${Number(entry.tokens || 0)}`;
    if (recentSeen.has(key)) continue;
    recentSeen.add(key);
    recentWindow.push(entry);
  }
  recentWindow.sort((x, y) => Number(x.ts) - Number(y.ts));

  return normalizeGeminiQuotaState(
    {
      version: 3,
      catalogSchemaVersion: Math.max(a.catalogSchemaVersion || 0, b.catalogSchemaVersion || 0),
      datePt,
      catalogUpdatedAtMs: Math.max(a.catalogUpdatedAtMs || 0, b.catalogUpdatedAtMs || 0),
      limitProbeUpdatedAtMs: Math.max(a.limitProbeUpdatedAtMs || 0, b.limitProbeUpdatedAtMs || 0),
      limitRevalidatedAtMs: Math.max(a.limitRevalidatedAtMs || 0, b.limitRevalidatedAtMs || 0),
      pools: {
        premier:
          Array.isArray(catSrc.pools?.premier) && catSrc.pools.premier.length > 0
            ? [...catSrc.pools.premier]
            : [...(catAlt.pools?.premier || DEFAULT_PREMIER_FALLBACK_MODELS)],
        lite:
          Array.isArray(catSrc.pools?.lite) && catSrc.pools.lite.length > 0
            ? [...catSrc.pools.lite]
            : [...(catAlt.pools?.lite || DEFAULT_LITE_FALLBACK_MODELS)]
      },
      modelCatalogMeta: { ...(catAlt.modelCatalogMeta || {}), ...(catSrc.modelCatalogMeta || {}) },
      deprecatedModels: mergeMaxExpiryMap(a.deprecatedModels, b.deprecatedModels),
      zeroQuotaModels: mergeMaxExpiryMap(a.zeroQuotaModels, b.zeroQuotaModels),
      rpmCooldownUntilMs: mergeMaxExpiryMap(a.rpmCooldownUntilMs, b.rpmCooldownUntilMs),
      discoveredLimits: mergeTimestampedObjMap(a.discoveredLimits, b.discoveredLimits, 'updatedAtMs'),
      probedModels: mergeTimestampedObjMap(a.probedModels, b.probedModels, 'probedAtMs'),
      learnedRpdCaps,
      learnedRpdCapsUpdatedAtMs,
      searchGroundingDisabledDatePt:
        a.searchGroundingDisabledDatePt === datePt || b.searchGroundingDisabledDatePt === datePt
          ? datePt
          : '',
      dailyUsage,
      recentWindow
    },
    nowMs,
    config
  );
}

/**
 * Rebuilds Pool 1 (`premier`) and Pool 2 (`lite`) ranked model lists from a live `/v1beta/models`
 * catalog, automatically pruning quarantined/deprecated (`HTTP 404`) and zero-quota (`limit: 0`) models.
 */
export function buildDynamicGeminiPoolsFromCatalog(
  catalogModels = [],
  { state = null, nowMs = Date.now(), config = DEFAULT_GEMINI_QUOTA_CONFIG } = {}
) {
  const deprecated = state?.deprecatedModels || {};
  const zeroQuota = state?.zeroQuotaModels || {};
  const isDeprecated = id => Number(deprecated[id] || 0) > nowMs;
  const isZeroQuota = id => Number(zeroQuota[id] || 0) > nowMs;

  const premierScored = new Map();
  const liteScored = new Map();

  const ingest = entry => {
    const cls = classifyAndScoreCatalogModel(entry);
    if (!cls || isDeprecated(cls.id) || isZeroQuota(cls.id)) return;
    const target = cls.pool === 'lite' ? liteScored : premierScored;
    target.set(cls.id, Math.max(target.get(cls.id) || 0, cls.score));
  };

  const hasLiveCatalog = Array.isArray(catalogModels) && catalogModels.length > 0;
  if (hasLiveCatalog) {
    for (const entry of catalogModels) ingest(entry);
  } else {
    for (const id of DEFAULT_PREMIER_FALLBACK_MODELS) ingest(id);
    for (const id of DEFAULT_LITE_FALLBACK_MODELS) ingest(id);
  }

  // Ensure non-empty fallback safety if live catalog returned empty/filtered everything
  if (premierScored.size === 0) {
    for (const id of DEFAULT_PREMIER_FALLBACK_MODELS) {
      if (!isDeprecated(id) && !isZeroQuota(id)) {
        const cls = classifyAndScoreCatalogModel(id);
        if (cls) premierScored.set(cls.id, cls.score);
      }
    }
  }
  if (liteScored.size === 0) {
    for (const id of DEFAULT_LITE_FALLBACK_MODELS) {
      if (!isDeprecated(id) && !isZeroQuota(id)) {
        const cls = classifyAndScoreCatalogModel(id);
        if (cls) liteScored.set(cls.id, cls.score);
      }
    }
  }

  // Exclude models explicitly disabled via config.modelOverrides[id].rpdLimit === 0
  // or dynamically discovered as 0-quota (rpdLimit === 0) within the revalidation window.
  const overrides = config?.modelOverrides || {};
  const discovered = state?.discoveredLimits || {};
  const revalMs =
    Math.max(24, Number(config?.limitRevalidationIntervalHours) || 168) * 3_600_000;
  const isDiscoveredZero = id => {
    const dl = discovered[id];
    if (!dl || typeof dl !== 'object') return false;
    if (dl.updatedAtMs && nowMs - Number(dl.updatedAtMs) >= revalMs) return false;
    return dl.rpdLimit === 0 || dl.rpmLimit === 0;
  };

  const sortEntries = map =>
    [...map.entries()]
      .filter(([id]) => overrides[id]?.rpdLimit !== 0 && !isDiscoveredZero(id))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([id]) => id);

  return {
    premier: sortEntries(premierScored),
    lite: sortEntries(liteScored),
    fromLiveCatalog: hasLiveCatalog
  };
}

/**
 * Resolves adaptable per-model RPM/TPM/RPD/TPD limits dynamically from:
 *   1. Explicit config overrides (`config.modelOverrides[id]`)
 *   2. Fresh API-discovered limits (`state.discoveredLimits[id]`, re-validated weekly)
 *   3. Empirical 429-learned caps (`state.learnedRpdCaps[id]`, re-validated weekly)
 *   4. Tier defaults (`premier` / `liteHighQuota` / `liteLegacy`)
 * Zero hardcoded per-model caps!
 */
export function resolveModelLimits(
  modelId = '',
  { config = DEFAULT_GEMINI_QUOTA_CONFIG, state = null, nowMs = Date.now() } = {}
) {
  const id = String(modelId || '').replace(/^models\//i, '').trim().toLowerCase();
  const isLite = isLiteGeminiModel(id);
  const ver = parseGeminiModelVersion(id);
  const tierKey = isLite ? (ver >= 3.1 ? 'liteHighQuota' : 'liteLegacy') : 'premier';
  const base = config?.tierLimits?.[tierKey] || DEFAULT_GEMINI_QUOTA_CONFIG.tierLimits[tierKey];
  const override = config?.modelOverrides?.[id] || {};

  const revalMs = Math.max(24, Number(config?.limitRevalidationIntervalHours) || 168) * 3_600_000;
  const rawDiscovered = state?.discoveredLimits?.[id];
  const discovered =
    rawDiscovered &&
    typeof rawDiscovered === 'object' &&
    (!rawDiscovered.updatedAtMs || nowMs - Number(rawDiscovered.updatedAtMs) < revalMs)
      ? rawDiscovered
      : {};

  const learnedUpdatedAt = Number(state?.learnedRpdCapsUpdatedAtMs?.[id] || state?.limitRevalidatedAtMs || 0);
  const learnedFresh = !learnedUpdatedAt || nowMs - learnedUpdatedAt < revalMs;
  const learnedRpd = learnedFresh ? Number(state?.learnedRpdCaps?.[id] || 0) : 0;

  let rpdLimit = base.rpdLimit;
  if (Number.isFinite(Number(override.rpdLimit)) && Number(override.rpdLimit) >= 0) {
    rpdLimit = Number(override.rpdLimit);
  } else if (discovered.rpdLimit !== undefined && discovered.rpdLimit !== null && Number.isFinite(Number(discovered.rpdLimit)) && Number(discovered.rpdLimit) >= 0) {
    rpdLimit = Number(discovered.rpdLimit);
  } else if (learnedRpd > 0) {
    rpdLimit = Math.min(base.rpdLimit, learnedRpd);
  }

  const rpmLimit =
    Number(override.rpmLimit) > 0
      ? Number(override.rpmLimit)
      : discovered.rpmLimit !== undefined && discovered.rpmLimit !== null && Number(discovered.rpmLimit) >= 0
        ? Number(discovered.rpmLimit)
        : base.rpmLimit;

  const tpmLimit =
    Number(override.tpmLimit) > 0
      ? Number(override.tpmLimit)
      : Number(discovered.tpmLimit) > 0
        ? Number(discovered.tpmLimit)
        : base.tpmLimit;

  const tpdLimit =
    Number(override.tpdLimit) > 0
      ? Number(override.tpdLimit)
      : Number(discovered.tpdLimit) > 0
        ? Number(discovered.tpdLimit)
        : base.tpdLimit;

  const rpmRatio = Number(config?.rpmSafetyRatio) || 0.8;
  const tpmRatio = Number(config?.tpmSafetyRatio) || 0.8;
  const rpdBuffer = isLite ? Number(config?.liteRpdBuffer ?? 10) : Number(config?.premierRpdBuffer ?? 1);

  const safeRpm = rpmLimit <= 0 ? 0 : Math.max(1, Math.floor(rpmLimit * rpmRatio));
  const safeTpm = Math.max(10_000, Math.floor(tpmLimit * tpmRatio));
  const safeRpd = rpdLimit <= 0 ? 0 : Math.max(1, rpdLimit - Math.min(rpdBuffer, Math.max(0, rpdLimit - 1)));
  const minSpacingMs = safeRpm <= 0 ? 60_000 : Math.ceil(60_000 / safeRpm);

  return {
    modelId: id,
    pool: isLite ? 'lite' : 'premier',
    rpmLimit,
    tpmLimit,
    rpdLimit,
    tpdLimit,
    safeRpm,
    safeTpm,
    safeRpd,
    minSpacingMs,
    limitSource:
      override.rpdLimit !== undefined || override.rpmLimit !== undefined
        ? 'config-override'
        : discovered.source || (learnedRpd > 0 ? 'empirical-429' : 'tier-default')
  };
}

/**
 * Creates or normalizes a persistent Gemini quota & catalog state object,
 * resetting daily RPD/TPD/exhausted/search counters cleanly at midnight PT and
 * expiring stale quarantined/discovered limit entries on the weekly re-validation cadence.
 */
export function normalizeGeminiQuotaState(rawState = null, nowMs = Date.now(), config = DEFAULT_GEMINI_QUOTA_CONFIG) {
  const datePt = getQuotaPacificDateKey(nowMs);
  const sameDay = String(rawState?.datePt || '') === datePt;
  const revalMs = Math.max(24, Number(config?.limitRevalidationIntervalHours) || 168) * 3_600_000;

  const prevDep = rawState?.deprecatedModels && typeof rawState.deprecatedModels === 'object'
    ? rawState.deprecatedModels
    : {};
  const deprecatedModels = {};
  for (const [m, untilMs] of Object.entries(prevDep)) {
    if (Number(untilMs) > nowMs) deprecatedModels[m] = Number(untilMs);
  }

  const prevZero = rawState?.zeroQuotaModels && typeof rawState.zeroQuotaModels === 'object'
    ? rawState.zeroQuotaModels
    : {};
  const zeroQuotaModels = {};
  for (const [m, untilMs] of Object.entries(prevZero)) {
    if (Number(untilMs) > nowMs) zeroQuotaModels[m] = Number(untilMs);
  }

  const prevCooldown = rawState?.rpmCooldownUntilMs && typeof rawState.rpmCooldownUntilMs === 'object'
    ? rawState.rpmCooldownUntilMs
    : {};
  const rpmCooldownUntilMs = {};
  for (const [m, untilMs] of Object.entries(prevCooldown)) {
    if (Number(untilMs) > nowMs) rpmCooldownUntilMs[m] = Number(untilMs);
  }

  const prevDiscovered = rawState?.discoveredLimits && typeof rawState.discoveredLimits === 'object'
    ? rawState.discoveredLimits
    : {};
  const discoveredLimits = {};
  for (const [m, entry] of Object.entries(prevDiscovered)) {
    if (!entry || typeof entry !== 'object') continue;
    const upd = Number(entry.updatedAtMs || 0);
    if (upd > 0 && nowMs - upd >= revalMs) continue;
    discoveredLimits[m] = { ...entry };
  }

  const prevLearned = rawState?.learnedRpdCaps && typeof rawState.learnedRpdCaps === 'object'
    ? rawState.learnedRpdCaps
    : {};
  const prevLearnedAt = rawState?.learnedRpdCapsUpdatedAtMs && typeof rawState.learnedRpdCapsUpdatedAtMs === 'object'
    ? rawState.learnedRpdCapsUpdatedAtMs
    : {};
  const learnedRpdCaps = {};
  const learnedRpdCapsUpdatedAtMs = {};
  for (const [m, cap] of Object.entries(prevLearned)) {
    const upd = Number(prevLearnedAt[m] || rawState?.limitRevalidatedAtMs || 0);
    if (upd > 0 && nowMs - upd >= revalMs) continue;
    if (Number(cap) > 0) {
      learnedRpdCaps[m] = Number(cap);
      if (upd > 0) learnedRpdCapsUpdatedAtMs[m] = upd;
    }
  }

  const prevProbed = rawState?.probedModels && typeof rawState.probedModels === 'object'
    ? rawState.probedModels
    : {};
  const probedModels = {};
  for (const [m, meta] of Object.entries(prevProbed)) {
    if (!meta || typeof meta !== 'object') continue;
    const ts = Number(meta.probedAtMs || 0);
    if (ts > 0 && nowMs - ts >= revalMs) continue;
    probedModels[m] = { ...meta };
  }

  const prevCatalogMeta = rawState?.modelCatalogMeta && typeof rawState.modelCatalogMeta === 'object'
    ? rawState.modelCatalogMeta
    : {};

  const prevUsage = sameDay && rawState?.dailyUsage && typeof rawState.dailyUsage === 'object'
    ? rawState.dailyUsage
    : {};
  const dailyUsage = {};
  for (const [m, u] of Object.entries(prevUsage)) {
    if (!u || typeof u !== 'object') continue;
    dailyUsage[m] = {
      requests: Math.max(0, Number(u.requests) || 0),
      tokens: Math.max(0, Number(u.tokens) || 0),
      exhausted: Boolean(u.exhausted),
      sfRequests: Math.max(0, Number(u.sfRequests) || 0)
    };
  }

  const prevRecent = Array.isArray(rawState?.recentWindow) ? rawState.recentWindow : [];
  const windowCutoff = nowMs - 65_000;
  const recentWindow = prevRecent.filter(e => e && Number(e.ts) >= windowCutoff && e.model);

  return {
    version: 3,
    catalogSchemaVersion: Number(rawState?.catalogSchemaVersion) || 0,
    datePt,
    catalogUpdatedAtMs: Number(rawState?.catalogUpdatedAtMs) || 0,
    limitProbeUpdatedAtMs: Number(rawState?.limitProbeUpdatedAtMs) || 0,
    limitRevalidatedAtMs: Number(rawState?.limitRevalidatedAtMs) || 0,
    pools: {
      premier: Array.isArray(rawState?.pools?.premier) && rawState.pools.premier.length > 0
        ? [...rawState.pools.premier]
        : [...DEFAULT_PREMIER_FALLBACK_MODELS],
      lite: Array.isArray(rawState?.pools?.lite) && rawState.pools.lite.length > 0
        ? [...rawState.pools.lite]
        : [...DEFAULT_LITE_FALLBACK_MODELS]
    },
    modelCatalogMeta: { ...prevCatalogMeta },
    deprecatedModels,
    zeroQuotaModels,
    rpmCooldownUntilMs,
    discoveredLimits,
    probedModels,
    learnedRpdCaps,
    learnedRpdCapsUpdatedAtMs,
    searchGroundingDisabledDatePt:
      String(rawState?.searchGroundingDisabledDatePt || '') === datePt ? datePt : '',
    dailyUsage,
    recentWindow
  };
}

export function isSearchGroundingAllowed(state, nowMs = Date.now()) {
  const datePt = getQuotaPacificDateKey(nowMs);
  return String(state?.searchGroundingDisabledDatePt || '') !== datePt;
}

export function markSearchGroundingUnavailableToday(state, nowMs = Date.now()) {
  if (!state) return;
  state.searchGroundingDisabledDatePt = getQuotaPacificDateKey(nowMs);
}

/**
 * Computes the adaptive SF priority reservation for a model at `rankIndex` inside its pool.
 * Never hard-coded: scales dynamically with both `rpdLimit` and configurable `sfPremierReservedCalls`.
 */
export function computePriorityReservationForModel(
  pool = 'premier',
  rankIndex = 0,
  limits = null,
  config = DEFAULT_GEMINI_QUOTA_CONFIG
) {
  if (!limits || limits.safeRpd <= 0) return 0;
  if (pool === 'lite') {
    if (rankIndex !== 0) return 0;
    return Math.min(Math.floor(limits.safeRpd * 0.15), Number(config?.sfLiteReservedCalls) || 20);
  }
  if (rankIndex === 0) {
    return Math.min(Math.floor(limits.rpdLimit * 0.4), Number(config?.sfPremierReservedCalls) || 6);
  }
  if (rankIndex === 1) {
    return Math.min(
      Math.floor(limits.rpdLimit * 0.25),
      Number(config?.sfSecondaryReservedCalls) || Math.ceil((Number(config?.sfPremierReservedCalls) || 6) / 2)
    );
  }
  return 0;
}

/**
 * Selects the best available model from Pool 1 (`premier`) or Pool 2 (`lite`) while strictly enforcing:
 *   1. SF-first early degradation (non-SF teams degrade early so SF retains top-tier tokens)
 *   2. Daily RPD safety ceiling (incorporating API-discovered & weekly re-validated limits)
 *   3. Daily TPD safety ceiling
 *   4. Sliding 60-second RPM & TPM ceilings + active per-minute cooldown timers
 */
export function selectBestAvailableModel(
  rawState,
  {
    pool = 'premier',
    isPriorityTeam = false,
    estimatedTokens = 10_000,
    nowMs = Date.now(),
    config = DEFAULT_GEMINI_QUOTA_CONFIG,
    allowPoolFallbackToLite = false,
    preferredModels = null
  } = {}
) {
  const state = normalizeGeminiQuotaState(rawState, nowMs, config);
  const isBlocked = m =>
    Number(state.deprecatedModels[m] || 0) > nowMs ||
    Number(state.zeroQuotaModels[m] || 0) > nowMs;

  const baseList =
    Array.isArray(preferredModels) && preferredModels.length > 0
      ? preferredModels.filter(m => !isBlocked(m))
      : [...(state.pools?.[pool] || (pool === 'lite' ? DEFAULT_LITE_FALLBACK_MODELS : DEFAULT_PREMIER_FALLBACK_MODELS))].filter(
          m => !isBlocked(m)
        );

  const candidateSequence =
    allowPoolFallbackToLite && pool === 'premier'
      ? [
          ...baseList,
          ...(state.pools?.lite || DEFAULT_LITE_FALLBACK_MODELS).filter(
            m => !baseList.includes(m) && !isBlocked(m)
          )
        ]
      : baseList;

  const windowStartMs = nowMs - 60_000;
  let bestWaitOption = null;

  for (let idx = 0; idx < candidateSequence.length; idx += 1) {
    const modelId = candidateSequence[idx];
    if (isBlocked(modelId)) continue;

    const limits = resolveModelLimits(modelId, { config, state, nowMs });
    const usage = state.dailyUsage[modelId] || { requests: 0, tokens: 0, exhausted: false, sfRequests: 0 };
    if (usage.exhausted || limits.safeRpd <= 0 || limits.safeRpm <= 0) continue;

    // 1. Adaptive SF Early-Degradation Reserve check
    const reserveCount = isPriorityTeam
      ? 0
      : computePriorityReservationForModel(limits.pool, idx, limits, config);
    const effectiveRpdCap = Math.max(0, limits.safeRpd - reserveCount);
    if (usage.requests >= effectiveRpdCap) continue;

    // 2. Daily TPD budget check
    if (usage.tokens + estimatedTokens > limits.tpdLimit) continue;

    // 3. Sliding 60s RPM & TPM check + transient per-minute cooldown
    const recentForModel = state.recentWindow
      .filter(e => e.model === modelId && Number(e.ts) >= windowStartMs)
      .sort((a, b) => a.ts - b.ts);
    const recentCount = recentForModel.length;
    const recentTokens = recentForModel.reduce((s, e) => s + (Number(e.tokens) || 0), 0);
    const lastTs = recentForModel.length > 0 ? recentForModel[recentForModel.length - 1].ts : 0;

    let waitMs = 0;
    const cooldownUntil = Number(state.rpmCooldownUntilMs?.[modelId] || 0);
    if (cooldownUntil > nowMs) {
      waitMs = Math.max(waitMs, cooldownUntil - nowMs);
    }
    if (lastTs > 0 && nowMs - lastTs < limits.minSpacingMs) {
      waitMs = Math.max(waitMs, limits.minSpacingMs - (nowMs - lastTs));
    }
    if (recentCount >= limits.safeRpm && recentForModel.length > 0) {
      const oldestBlocking = recentForModel[recentCount - limits.safeRpm];
      waitMs = Math.max(waitMs, oldestBlocking.ts + 60_500 - nowMs);
    }
    if (recentTokens + estimatedTokens > limits.safeTpm && recentForModel.length > 0) {
      let running = recentTokens;
      for (const entry of recentForModel) {
        running -= Number(entry.tokens) || 0;
        if (running + estimatedTokens <= limits.safeTpm) {
          waitMs = Math.max(waitMs, entry.ts + 60_500 - nowMs);
          break;
        }
      }
      if (running + estimatedTokens > limits.safeTpm) {
        waitMs = Math.max(waitMs, recentForModel[recentForModel.length - 1].ts + 60_500 - nowMs);
      }
    }

    const selection = {
      ok: true,
      modelId,
      pool: limits.pool,
      rankIndex: idx,
      waitMs: Math.max(0, Math.ceil(waitMs)),
      limits,
      usedRpd: usage.requests,
      effectiveRpdCap,
      reservedForPriority: reserveCount,
      usedTpd: usage.tokens,
      recentRpm: recentCount,
      recentTpm: recentTokens
    };

    // Prefer an immediately ready higher-tier model; if this model only needs brief staggering,
    // remember it in case no other model is ready immediately (or for SF priority, prefer waiting
    // on the #1 premier model rather than needlessly downgrading!).
    if (selection.waitMs === 0) {
      return selection;
    }
    if (isPriorityTeam && idx === 0 && selection.waitMs <= 20_000) {
      return selection;
    }
    if (!bestWaitOption || selection.waitMs < bestWaitOption.waitMs) {
      bestWaitOption = selection;
    }
  }

  if (bestWaitOption) return bestWaitOption;
  return {
    ok: false,
    reason: 'all_pool_models_exhausted_or_reserved',
    modelId: null,
    waitMs: 0
  };
}

/**
 * Records the outcome of a Gemini API call onto `state` (mutating in-place for convenience):
 *   - Updates daily RPD, TPD, SF counters, and sliding 60s RPM/TPM window
 *   - Parses rate-limit HTTP headers and Google `QuotaFailure` payloads to auto-discover
 *     per-model RPM, TPM, RPD, and TPD limits without hardcoding
 *   - Distinguishes transient per-minute RPM/TPM 429s (short cooldown) from true daily RPD
 *     exhaustion and `limit: 0` paid-only tiers (quarantined 7 days)
 *   - Quarantines `HTTP 404` deprecated models for 7 days
 */
export function recordGeminiCallOutcome(
  state,
  {
    modelId,
    status = 200,
    ok = true,
    actualTokens = 0,
    estimatedTokens = 0,
    isPriorityTeam = false,
    usedSearch = false,
    errorBody = '',
    headers = null,
    reservationId = null,
    nowMs = Date.now(),
    config = DEFAULT_GEMINI_QUOTA_CONFIG
  } = {}
) {
  if (!state || !modelId) return state;
  const id = String(modelId).replace(/^models\//i, '').trim().toLowerCase();
  const datePt = getQuotaPacificDateKey(nowMs);
  if (state.datePt !== datePt) {
    const fresh = normalizeGeminiQuotaState(state, nowMs, config);
    Object.assign(state, fresh);
  }
  if (!state.dailyUsage) state.dailyUsage = {};
  if (!state.dailyUsage[id]) {
    state.dailyUsage[id] = { requests: 0, tokens: 0, exhausted: false, sfRequests: 0 };
  }
  if (!state.discoveredLimits) state.discoveredLimits = {};
  if (!state.zeroQuotaModels) state.zeroQuotaModels = {};
  if (!state.rpmCooldownUntilMs) state.rpmCooldownUntilMs = {};
  if (!state.learnedRpdCaps) state.learnedRpdCaps = {};
  if (!state.learnedRpdCapsUpdatedAtMs) state.learnedRpdCapsUpdatedAtMs = {};
  if (!state.deprecatedModels) state.deprecatedModels = {};

  const tokensUsed = Math.max(0, Number(actualTokens) || Number(estimatedTokens) || 0);
  const parsedQuota = parseGeminiQuotaErrorDetails(status, errorBody, headers);

  const upsertDiscovered = patch => {
    const prev = state.discoveredLimits[id] || {};
    state.discoveredLimits[id] = {
      ...prev,
      ...patch,
      updatedAtMs: nowMs
    };
  };

  // Capture any rate-limit headers even on HTTP 200 responses
  if (parsedQuota.rpmLimit !== null || parsedQuota.tpmLimit !== null || parsedQuota.rpdLimit !== null) {
    const hdrPatch = {};
    if (parsedQuota.rpmLimit !== null && parsedQuota.rpmLimit > 0) hdrPatch.rpmLimit = parsedQuota.rpmLimit;
    if (parsedQuota.tpmLimit !== null && parsedQuota.tpmLimit > 0) hdrPatch.tpmLimit = parsedQuota.tpmLimit;
    if (parsedQuota.rpdLimit !== null && parsedQuota.rpdLimit > 0) hdrPatch.rpdLimit = parsedQuota.rpdLimit;
    if (Object.keys(hdrPatch).length > 0) {
      upsertDiscovered({ ...hdrPatch, source: ok ? 'api-headers' : 'api-429-quota' });
    }
  }

  // Record in sliding 60s window for ALL non-404 requests (even 429s count toward Google's RPM meter!)
  if (status !== 404) {
    if (!Array.isArray(state.recentWindow)) state.recentWindow = [];
    if (reservationId) {
      const idx = state.recentWindow.findIndex(e => e && e.reservationId === reservationId);
      if (idx >= 0) {
        state.recentWindow[idx] = { ts: nowMs, model: id, tokens: tokensUsed };
      } else {
        state.recentWindow.push({ ts: nowMs, model: id, tokens: tokensUsed });
      }
    } else {
      state.recentWindow.push({ ts: nowMs, model: id, tokens: tokensUsed });
    }
    const cutoff = nowMs - 65_000;
    state.recentWindow = state.recentWindow.filter(e => Number(e.ts) >= cutoff);
  }

  if (status === 404) {
    const days = Number(config?.deprecatedQuarantineDays) || 7;
    state.deprecatedModels[id] = nowMs + days * 86_400_000;
    state.pools.premier = (state.pools.premier || []).filter(m => m !== id);
    state.pools.lite = (state.pools.lite || []).filter(m => m !== id);
    return state;
  }

  if (ok) {
    state.dailyUsage[id].requests += 1;
    state.dailyUsage[id].tokens += tokensUsed;
    if (isPriorityTeam) state.dailyUsage[id].sfRequests += 1;
    delete state.rpmCooldownUntilMs[id];
    delete state.zeroQuotaModels[id];
    return state;
  }

  // Handle 0-quota / paid-only models (`limit: 0` on 429 or free-tier 403)
  if (parsedQuota.isZeroQuota && !usedSearch) {
    const days = Number(config?.zeroQuotaQuarantineDays) || 7;
    state.zeroQuotaModels[id] = nowMs + days * 86_400_000;
    upsertDiscovered({ rpdLimit: 0, rpmLimit: 0, source: 'api-zero-quota' });
    state.pools.premier = (state.pools.premier || []).filter(m => m !== id);
    state.pools.lite = (state.pools.lite || []).filter(m => m !== id);
    return state;
  }

  if (status === 429) {
    if (usedSearch || parsedQuota.isSearchQuota) {
      // Do NOT mark the model itself exhausted if only `google_search` triggered 429;
      // caller will probe/fall back to direct (`search=false`) and mark search disabled if direct succeeds.
      return state;
    }

    // Transient per-minute RPM/TPM limit -> record exact RPM/TPM & apply short cooldown (DO NOT kill model for the day!)
    if (parsedQuota.isPerMinute && !parsedQuota.isPerDay) {
      const recentCount = (state.recentWindow || []).filter(
        e => e.model === id && Number(e.ts) >= nowMs - 60_000
      ).length;
      const patch = { source: 'api-429-rpm' };
      if (parsedQuota.rpmLimit !== null && parsedQuota.rpmLimit > 0) {
        patch.rpmLimit = parsedQuota.rpmLimit;
      } else if (recentCount >= 1 && !parsedQuota.tpmLimit) {
        const prevRpm = Number(state.discoveredLimits[id]?.rpmLimit || 0);
        patch.rpmLimit = prevRpm > 0 ? Math.min(prevRpm, recentCount) : recentCount;
      }
      if (parsedQuota.tpmLimit !== null && parsedQuota.tpmLimit > 0) {
        patch.tpmLimit = parsedQuota.tpmLimit;
      }
      upsertDiscovered(patch);
      const cooldownMs = Math.max(15_000, Math.min(90_000, parsedQuota.retryAfterMs || 60_000));
      state.rpmCooldownUntilMs[id] = nowMs + cooldownMs;
      return state;
    }

    // Daily RPD / TPD exhaustion (or unspecified 429)
    if (parsedQuota.rpdLimit !== null && parsedQuota.rpdLimit > 0) {
      upsertDiscovered({ rpdLimit: parsedQuota.rpdLimit, source: 'api-429-rpd' });
    }
    if (parsedQuota.tpdLimit !== null && parsedQuota.tpdLimit > 0) {
      upsertDiscovered({ tpdLimit: parsedQuota.tpdLimit, source: 'api-429-tpd' });
    }
    state.dailyUsage[id].exhausted = true;
    const observed = state.dailyUsage[id].requests;
    if (observed >= 1) {
      const prevLearned = Number(state.learnedRpdCaps[id] || 0);
      state.learnedRpdCaps[id] = prevLearned > 0 ? Math.min(prevLearned, observed) : observed;
      state.learnedRpdCapsUpdatedAtMs[id] = nowMs;
    }
  }
  return state;
}

/**
 * Sends a tiny minimal `maxOutputTokens: 8` live probe to verify whether a discovered model has
 * active Free-Tier quota (>0) vs `limit: 0` (paid-only) vs `404` (deprecated), and harvests any
 * rate-limit headers or exact `QuotaFailure` RPM/RPD values returned by Google's API.
 */
export async function probeModelFreeTierLimits(
  modelId = '',
  apiKey = '',
  { timeoutMs = 8000, fetchImpl = globalThis.fetch } = {}
) {
  const id = String(modelId || '').replace(/^models\//i, '').trim().toLowerCase();
  if (!id || !apiKey || typeof fetchImpl !== 'function') {
    return { ok: false, skipped: true, modelId: id };
  }
  try {
    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(id)}:generateContent?key=${encodeURIComponent(String(apiKey).trim())}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          generationConfig: { maxOutputTokens: 8, temperature: 0 },
          contents: [{ role: 'user', parts: [{ text: 'Reply OK' }] }]
        })
      }
    );
    const bodyText = res.ok ? '' : await res.text().catch(() => '');
    const details = parseGeminiQuotaErrorDetails(res.status, bodyText, res.headers);
    return {
      ok: res.ok,
      status: res.status,
      modelId: id,
      details
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      modelId: id,
      error: err?.message || String(err),
      details: parseGeminiQuotaErrorDetails(0, '', null)
    };
  }
}

/**
 * Periodically polls `GET /v1beta/models` (default daily / every 24h, or immediately when schema
 * upgrades) to automatically discover newly launched premier/lite models, drop deprecated ones,
 * and—when `probeLimits: true`—periodically (weekly or on any brand-new top premier candidate)
 * verify live Free-Tier availability & RPM/RPD limits without hardcoding model IDs.
 */
export async function refreshGeminiModelCatalogIfDue(
  rawState,
  apiKey = '',
  {
    nowMs = Date.now(),
    force = false,
    probeLimits = false,
    timeoutMs = 8000,
    fetchImpl = globalThis.fetch,
    config = DEFAULT_GEMINI_QUOTA_CONFIG
  } = {}
) {
  const state = normalizeGeminiQuotaState(rawState, nowMs, config);
  const intervalMs = Math.max(1, Number(config?.catalogRefreshIntervalHours) || 24) * 3_600_000;
  const schemaOutdated = Number(state.catalogSchemaVersion || 0) < GEMINI_CATALOG_SCHEMA_VERSION;
  const isDue = force || schemaOutdated || !state.catalogUpdatedAtMs || nowMs - state.catalogUpdatedAtMs >= intervalMs;
  if (!isDue || !apiKey || typeof fetchImpl !== 'function') {
    return { state, refreshed: false, probedModels: [] };
  }

  try {
    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(String(apiKey).trim())}&pageSize=1000`,
      { signal: AbortSignal.timeout(timeoutMs) }
    );
    if (!res.ok) return { state, refreshed: false, status: res.status, probedModels: [] };
    const json = await res.json();
    const models = Array.isArray(json?.models) ? json.models : [];
    if (models.length === 0) return { state, refreshed: false, probedModels: [] };

    // Record lightweight catalog metadata per discovered model for downstream introspection
    const nextMeta = {};
    for (const entry of models) {
      const cleanId = String(entry?.name || entry?.id || '').replace(/^models\//i, '').trim().toLowerCase();
      if (!cleanId.startsWith('gemini-')) continue;
      if (classifyAndScoreCatalogModel(entry)) {
        nextMeta[cleanId] = {
          displayName: String(entry?.displayName || '').slice(0, 80),
          version: String(entry?.version || '').slice(0, 24),
          inputTokenLimit: Number(entry?.inputTokenLimit) || 0,
          outputTokenLimit: Number(entry?.outputTokenLimit) || 0,
          thinking: Boolean(entry?.thinking),
          firstSeenAtMs: Number(state.modelCatalogMeta?.[cleanId]?.firstSeenAtMs) || nowMs
        };
      }
    }
    state.modelCatalogMeta = nextMeta;

    // Weekly re-validation of expired learned/discovered caps
    const revalMs = Math.max(24, Number(config?.limitRevalidationIntervalHours) || 168) * 3_600_000;
    if (!state.limitRevalidatedAtMs || nowMs - state.limitRevalidatedAtMs >= revalMs) {
      state.limitRevalidatedAtMs = nowMs;
    }

    const pools = buildDynamicGeminiPoolsFromCatalog(models, { state, nowMs, config });
    state.pools = {
      premier: pools.premier,
      lite: pools.lite
    };
    state.catalogUpdatedAtMs = nowMs;
    state.catalogSchemaVersion = GEMINI_CATALOG_SCHEMA_VERSION;

    // Optional live Free-Tier availability & RPM/RPD limit probing (weekly OR whenever a brand-new #1 premier appears)
    const probedList = [];
    if (probeLimits && state.pools.premier.length > 0) {
      const probeIntervalMs = Math.max(24, Number(config?.limitProbeIntervalHours) || 168) * 3_600_000;
      const weeklyProbeDue = !state.limitProbeUpdatedAtMs || nowMs - state.limitProbeUpdatedAtMs >= probeIntervalMs;
      const topModel = state.pools.premier[0];
      const topUnprobed = !state.probedModels?.[topModel];

      if (weeklyProbeDue || topUnprobed) {
        const maxProbes = Math.max(1, Math.min(4, Number(config?.maxLiveProbesPerRefresh) || 2));
        const candidatesToProbe = state.pools.premier.slice(0, maxProbes + 2);
        let probesRun = 0;

        for (const candidate of candidatesToProbe) {
          if (probesRun >= maxProbes) break;
          if (!weeklyProbeDue && state.probedModels?.[candidate]) continue;
          probesRun += 1;
          const probe = await probeModelFreeTierLimits(candidate, apiKey, { timeoutMs, fetchImpl });
          probedList.push({ modelId: candidate, ok: probe.ok, status: probe.status, details: probe.details });

          if (probe.ok) {
            state.probedModels[candidate] = { verifiedFreeTier: true, probedAtMs: nowMs, status: probe.status };
            recordGeminiCallOutcome(state, {
              modelId: candidate,
              status: probe.status || 200,
              ok: true,
              actualTokens: 16,
              headers: null,
              nowMs,
              config
            });
            // Merge any header-discovered RPM/RPD limits from the live probe
            if (probe.details && (probe.details.rpmLimit || probe.details.rpdLimit || probe.details.tpmLimit)) {
              state.discoveredLimits[candidate] = {
                ...(state.discoveredLimits[candidate] || {}),
                ...(probe.details.rpmLimit ? { rpmLimit: probe.details.rpmLimit } : {}),
                ...(probe.details.rpdLimit ? { rpdLimit: probe.details.rpdLimit } : {}),
                ...(probe.details.tpmLimit ? { tpmLimit: probe.details.tpmLimit } : {}),
                source: 'live-probe-headers',
                updatedAtMs: nowMs
              };
            }
            // Stop probing once we verify a working #1 premier model!
            break;
          } else if (probe.status === 404) {
            recordGeminiCallOutcome(state, { modelId: candidate, status: 404, ok: false, nowMs, config });
          } else if (probe.details?.isZeroQuota || probe.status === 403) {
            recordGeminiCallOutcome(state, {
              modelId: candidate,
              status: probe.status || 429,
              ok: false,
              errorBody: JSON.stringify({
                error: {
                  message: 'limit: 0',
                  details: [
                    {
                      '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
                      violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier', quotaValue: '0' }]
                    }
                  ]
                }
              }),
              nowMs,
              config
            });
            state.probedModels[candidate] = { verifiedFreeTier: false, zeroQuota: true, probedAtMs: nowMs, status: probe.status };
          } else if (probe.status === 429) {
            // Harvest exact RPM/RPD limits directly from the 429 QuotaFailure payload
            if (probe.details?.rpmLimit || probe.details?.rpdLimit || probe.details?.tpmLimit) {
              state.discoveredLimits[candidate] = {
                ...(state.discoveredLimits[candidate] || {}),
                ...(probe.details.rpmLimit !== null ? { rpmLimit: probe.details.rpmLimit } : {}),
                ...(probe.details.rpdLimit !== null ? { rpdLimit: probe.details.rpdLimit } : {}),
                ...(probe.details.tpmLimit !== null ? { tpmLimit: probe.details.tpmLimit } : {}),
                source: 'live-probe-429',
                updatedAtMs: nowMs
              };
            }
            state.probedModels[candidate] = {
              verifiedFreeTier: !probe.details?.isZeroQuota,
              probedAtMs: nowMs,
              status: 429
            };
            if (probe.details?.isPerDay) {
              if (!state.dailyUsage[candidate]) {
                state.dailyUsage[candidate] = { requests: 0, tokens: 0, exhausted: true, sfRequests: 0 };
              } else {
                state.dailyUsage[candidate].exhausted = true;
              }
            }
          }
        }
        state.limitProbeUpdatedAtMs = nowMs;

        // Rebuild pools cleanly if any probed candidate was quarantined as 404 or 0-quota
        const rebuilt = buildDynamicGeminiPoolsFromCatalog(models, { state, nowMs, config });
        state.pools = {
          premier: rebuilt.premier,
          lite: rebuilt.lite
        };
      }
    }

    return {
      state,
      refreshed: true,
      modelCount: models.length,
      activePremierModel: getActivePremierModel(state),
      probedModels: probedList
    };
  } catch {
    return { state, refreshed: false, probedModels: [] };
  }
}

/**
 * Optimistically reserves a sliding-window RPM/TPM slot BEFORE `await fetch(...)` begins,
 * preventing concurrent async callers inside the same process from racing past RPM / TPM ceilings.
 * Pass the returned `reservationId` into `recordGeminiCallOutcome` to reconcile exact token usage.
 */
export function reserveGeminiQuotaSlot(state, { modelId, estimatedTokens = 10_000, nowMs = Date.now() } = {}) {
  if (!state || !modelId) return null;
  const id = String(modelId).replace(/^models\//i, '').trim().toLowerCase();
  const reservationId = `res_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;
  if (!Array.isArray(state.recentWindow)) state.recentWindow = [];
  state.recentWindow.push({ ts: nowMs, model: id, tokens: Math.max(0, Number(estimatedTokens) || 0), reservationId });
  const cutoff = nowMs - 65_000;
  state.recentWindow = state.recentWindow.filter(e => Number(e.ts) >= cutoff);
  return reservationId;
}

/**
 * Creates a lightweight promise-chain mutex so concurrent callers serialize quota selection
 * and state updates with zero race conditions.
 */
export function createSerializedQuotaMutex() {
  let chain = Promise.resolve();
  return function withQuotaLock(fn) {
    const next = chain.then(() => fn(), () => fn());
    chain = next.catch(() => {});
    return next;
  };
}

/**
 * Produces a concise diagnostic snapshot of remaining daily RPD/TPD headroom and discovered
 * RPM/RPD limits across Pool 1 & Pool 2.
 */
export function summarizeGeminiQuotaHeadroom(rawState, { nowMs = Date.now(), config = DEFAULT_GEMINI_QUOTA_CONFIG } = {}) {
  const state = normalizeGeminiQuotaState(rawState, nowMs, config);
  const summarizePool = poolName => {
    const models = state.pools?.[poolName] || [];
    let totalUsedRpd = 0;
    let totalSafeRpd = 0;
    let totalUsedTpd = 0;
    let totalTpdLimit = 0;
    const perModel = models.map((m, idx) => {
      const limits = resolveModelLimits(m, { config, state, nowMs });
      const u = state.dailyUsage[m] || { requests: 0, tokens: 0, exhausted: false, sfRequests: 0 };
      const sfReserve = computePriorityReservationForModel(poolName, idx, limits, config);
      totalUsedRpd += u.requests;
      totalSafeRpd += limits.safeRpd;
      totalUsedTpd += u.tokens;
      totalTpdLimit += limits.tpdLimit;
      return {
        modelId: m,
        usedRpd: u.requests,
        safeRpd: limits.safeRpd,
        rpdLimit: limits.rpdLimit,
        rpmLimit: limits.rpmLimit,
        safeRpm: limits.safeRpm,
        tpmLimit: limits.tpmLimit,
        limitSource: limits.limitSource,
        sfReserve,
        usedTpd: u.tokens,
        tpdLimit: limits.tpdLimit,
        exhausted: Boolean(u.exhausted)
      };
    });
    return { totalUsedRpd, totalSafeRpd, totalUsedTpd, totalTpdLimit, perModel };
  };

  return {
    datePt: state.datePt,
    activePremierModel: getActivePremierModel(state),
    catalogUpdatedAtMs: state.catalogUpdatedAtMs,
    limitProbeUpdatedAtMs: state.limitProbeUpdatedAtMs,
    searchGroundingAllowed: isSearchGroundingAllowed(state, nowMs),
    deprecatedCount: Object.keys(state.deprecatedModels || {}).length,
    zeroQuotaCount: Object.keys(state.zeroQuotaModels || {}).length,
    premier: summarizePool('premier'),
    lite: summarizePool('lite')
  };
}
