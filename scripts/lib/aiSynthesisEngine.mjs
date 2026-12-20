/**
 * Deep Thinking & Chain-of-Verification AI Synthesis Engine for 49ers Faithful
 *
 * Design Principles (Accuracy > Velocity + Automatic Free-Tier Model Upgrading):
 * 1. Gemini 4 Hydrogen on `XHIGH` thinking (`gemini-4-hydrogen` with `{ thinkingLevel: "XHIGH" }`)
 *    delivers frontier multi-step NFL math, CBA salary cap proration, and Google Search Grounding
 *    while remaining 100% eligible on the Google AI Studio Free Tier, cascading cleanly to
 *    `gemini-3.8-flash` (`HIGH`) and `gemini-2.5` fallbacks.
 * 2. Periodically polls `GET https://generativelanguage.googleapis.com/v1beta/models`
 *    via `discoverBestFreeGeminiModel()` to detect newly released free-tier Gemini models
 *    and automatically upgrades to the highest-ranked free model that passes a live quota check.
 * 3. Strips internal reasoning parts (`!part.thought`) before parsing output.
 * 4. Runs a two-stage Chain-of-Verification (Generator -> Adversarial Fact-Checker)
 *    plus deterministic programmatic validation against OverTheCap cap tables,
 *    ESPN active/IR rosters, Tankathon pick capital, and calibrated Monte Carlo odds.
 */

import { resolveTeamConfig } from '../../src/config/teamRegistry.js';
import {
  buildAuthoritativeLiveContextSnapshot,
  buildLiveGroundingSystemPrompt,
  sanitizeHallucinatedRosterText,
  validateNoHallucinatedRosterClaims
} from '../../src/engine/groundingValidator.js';
import {
  buildGeminiThinkingConfig,
  resolveGeminiThinkingLevelLabel,
  scoreBestGeminiReasoningModel
} from '../../src/engine/geminiStudioPrompts.js';
import {
  DEFAULT_GEMINI_QUOTA_CONFIG,
  DEFAULT_LITE_FALLBACK_MODELS,
  DEFAULT_PREMIER_FALLBACK_MODELS,
  createSerializedQuotaMutex,
  estimateGeminiCallTokens,
  getActivePremierModel,
  isSearchGroundingAllowed,
  markSearchGroundingUnavailableToday,
  normalizeGeminiQuotaState,
  recordGeminiCallOutcome,
  refreshGeminiModelCatalogIfDue,
  reserveGeminiQuotaSlot,
  selectBestAvailableModel,
  shouldRetryWithoutSearchAfterError
} from '../../src/engine/geminiQuotaManager.js';
import { isModelAllowedForOverflow } from './geminiOverflowBudgetGuard.mjs';

const withPipelineQuotaLock = createSerializedQuotaMutex();

/**
 * Bootstrap fallback cascade of Free-Tier Gemini models (dynamically overridden
 * by periodic `/v1beta/models` polling + live RPM/RPD limit discovery via `geminiQuotaManager.js`).
 */
export const DEFAULT_FREE_MODEL_CASCADE = [...DEFAULT_PREMIER_FALLBACK_MODELS];

export const HIGH_THINKING_BUDGET = 24576;

/**
 * Scores a Gemini model identifier or `/v1beta/models` catalog entry for Free-Tier
 * high-reasoning suitability (delegates to shared non-hardcoded scorer in `geminiStudioPrompts.js`).
 */
export function scoreFreeTierGeminiModel(modelEntryOrId) {
  return scoreBestGeminiReasoningModel(modelEntryOrId);
}

/**
 * Ranks a list of `/v1beta/models` entries (or model IDs) from best to worst free-tier model,
 * merging with `DEFAULT_FREE_MODEL_CASCADE` so known fallbacks are always present.
 */
export function rankFreeTierModelsFromCatalog(catalogModels = []) {
  const scored = new Map();

  for (const entry of catalogModels) {
    const rawName = typeof entry === 'string' ? entry : String(entry?.name || '');
    const cleanId = rawName.replace(/^models\//i, '').trim();
    if (!cleanId) continue;
    const sc = scoreFreeTierGeminiModel(entry);
    if (sc > 0) {
      scored.set(cleanId, Math.max(scored.get(cleanId) || 0, sc));
    }
  }

  for (const fallbackId of DEFAULT_FREE_MODEL_CASCADE) {
    if (!scored.has(fallbackId)) {
      scored.set(fallbackId, scoreFreeTierGeminiModel(fallbackId));
    }
  }

  return [...scored.entries()]
    .filter(([, sc]) => sc > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id);
}

/**
 * Polls `GET https://generativelanguage.googleapis.com/v1beta/models` to discover all
 * available Gemini models on the user's key, ranks them by generation + Free-Tier High-Thinking
 * capability, and optionally probes the top candidates to verify live Free-Tier quota (>0 RPM).
 */
export async function discoverBestFreeGeminiModel(apiKey = process.env.GEMINI_API_KEY, options = {}) {
  const { probeQuota = false, timeoutMs = 10000 } = options;
  const nowIso = new Date().toISOString();

  if (!apiKey) {
    return {
      activeModel: DEFAULT_FREE_MODEL_CASCADE[0],
      thinkingLevel: resolveGeminiThinkingLevelLabel(DEFAULT_FREE_MODEL_CASCADE[0]),
      thinkingBudget: HIGH_THINKING_BUDGET,
      autoPollEnabled: true,
      pollIntervalHours: 24,
      candidateCascade: [...DEFAULT_FREE_MODEL_CASCADE],
      source: `default-free-tier-cascade (${DEFAULT_FREE_MODEL_CASCADE[0]} ${resolveGeminiThinkingLevelLabel(DEFAULT_FREE_MODEL_CASCADE[0])})`,
      lastCheckedAt: nowIso
    };
  }

  let catalogModels = [];
  let catalogSource = 'fallback-cascade';
  try {
    const listUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}&pageSize=1000`;
    const res = await fetch(listUrl, { signal: AbortSignal.timeout(timeoutMs) });
    if (res.ok) {
      const json = await res.json();
      if (Array.isArray(json?.models)) {
        catalogModels = json.models;
        catalogSource = 'google-ai-studio-v1beta-models-poll';
      }
    }
  } catch {}

  const rankedCascade = rankFreeTierModelsFromCatalog(catalogModels);
  let selectedModel = rankedCascade[0] || DEFAULT_FREE_MODEL_CASCADE[0];

  if (probeQuota && catalogModels.length > 0) {
    for (const candidate of rankedCascade.slice(0, 5)) {
      try {
        const probeUrl = `https://generativelanguage.googleapis.com/v1beta/models/${candidate}:generateContent?key=${apiKey}`;
        const probeRes = await fetch(probeUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            generationConfig: {
              maxOutputTokens: 8,
              temperature: 0,
              thinkingConfig: buildGeminiThinkingConfig(candidate, 1024, {
                preferredThinkingLevel: 'HIGH'
              })
            },
            contents: [{ role: 'user', parts: [{ text: 'Reply OK' }] }]
          })
        });
        if (probeRes.ok) {
          selectedModel = candidate;
          catalogSource = 'verified-live-free-tier-probe';
          break;
        }
      } catch {}
    }
  }

  return {
    activeModel: selectedModel,
    thinkingLevel: resolveGeminiThinkingLevelLabel(selectedModel),
    thinkingBudget: HIGH_THINKING_BUDGET,
    autoPollEnabled: true,
    pollIntervalHours: 2,
    candidateCascade: [selectedModel, ...rankedCascade.filter(m => m !== selectedModel)],
    source: catalogSource,
    lastCheckedAt: nowIso
  };
}

/**
 * Rich Hill NFL Draft Trade Value Chart (Picks 1–262).
 */
const RICH_HILL_VALUES = [
  0,
  1000, 717, 514, 491, 468, 446, 426, 406, 387, 369, 358, 347, 336, 325, 315, 305,
  296, 287, 278, 269, 260, 252, 244, 236, 228, 220, 213, 206, 199, 196, 190, 184,
  180, 175, 170, 166, 162, 158, 154, 150, 146, 142, 138, 135, 131, 128, 124, 121,
  118, 115, 112, 109, 106, 103, 100, 98, 95, 93, 90, 88, 86, 84, 82, 80,
  78, 76, 75, 73, 71, 70, 68, 67, 65, 64, 62, 61, 59, 58, 57, 55,
  54, 53, 51, 50, 49, 48, 47, 46, 45, 44, 43, 42, 42, 41, 41, 40
];

export function estimateRichHillPickValue(overallPick) {
  const n = Math.max(1, Math.round(Number(overallPick) || 250));
  if (n < RICH_HILL_VALUES.length) return RICH_HILL_VALUES[n];
  if (n <= 110) return Math.max(26, Math.round(39 - (n - 96) * 0.9));
  if (n <= 145) return Math.max(13, Math.round(25 - (n - 110) * 0.34));
  if (n <= 180) return Math.max(7, Math.round(13 - (n - 145) * 0.17));
  if (n <= 220) return Math.max(3, Math.round(7 - (n - 180) * 0.1));
  return Math.max(1, Math.round(3 - (n - 220) * 0.05));
}

/**
 * Parses any NFL team's live upcoming draft pick inventory directly from
 * `https://www.tankathon.com/nfl/<team-slug>` HTML (`Current Draft Picks` section),
 * including standard, traded, and compensatory (`Comp`) picks.
 */
export function parseTankathonTeamPicksHtml(html = '', teamAbbr = 'SF') {
  if (!html || typeof html !== 'string') return [];
  const sectionIdx = html.indexOf('Current Draft Picks');
  if (sectionIdx < 0) return [];
  const endIdx = html.indexOf('Mock Draft Selections', sectionIdx);
  const slice = html.slice(sectionIdx, endIdx > sectionIdx ? endIdx : sectionIdx + 14000);
  const normAbbr = a => {
    const u = String(a || '').trim().toUpperCase();
    const map = { WSH: 'WAS', JAC: 'JAX', LA: 'LAR', LVR: 'LV', ARZ: 'ARI', BLT: 'BAL', CLV: 'CLE', HST: 'HOU' };
    return map[u] || u;
  };
  const ownTeam = normAbbr(teamAbbr || 'SF');

  const picks = [];
  // Slice strictly between consecutive pick cards so an own pick lacking `<div class="abbreviation">`
  // NEVER spills across card boundaries and steals the next pick's traded-team abbreviation!
  const cardStarts = [...slice.matchAll(/<div class="pick-card-round">/gi)].map(m => m.index);
  for (let i = 0; i < cardStarts.length; i += 1) {
    const start = cardStarts[i];
    const end = i + 1 < cardStarts.length ? cardStarts[i + 1] : Math.min(slice.length, start + 600);
    const cardHtml = slice.slice(start, end);
    const headMatch = cardHtml.match(
      /<div class="pick-card-round">\s*(\d+)\.(\d+)(\s*Comp)?\s*<\/div>\s*(\d+)\s*<\/div>/i
    );
    if (!headMatch) continue;
    const round = Number(headMatch[1]);
    const isComp = Boolean(headMatch[3] && /comp/i.test(headMatch[3]));
    const overall = Number(headMatch[4]);
    const abbrMatch = cardHtml.match(/<div class="abbreviation">\s*([A-Z]{2,3})\s*<\/div>/i);
    const origAbbr = normAbbr(abbrMatch?.[1] || ownTeam);
    if (!Number.isFinite(round) || !Number.isFinite(overall)) continue;

    let origin;
    if (isComp) {
      origin = origAbbr === ownTeam ? 'Compensatory Pick' : `From ${origAbbr} (Compensatory)`;
    } else if (origAbbr === ownTeam) {
      origin =
        round === 1
          ? overall >= 20
            ? 'Own Pick (Live Contender Slot)'
            : 'Own Pick (Projected Slot)'
          : 'Own Pick';
    } else {
      origin = `From ${origAbbr} (Acquired via Trade)`;
    }

    picks.push({
      round,
      projectedOverall: overall,
      origin,
      fromTeam: origAbbr,
      isComp,
      valueRichHill: estimateRichHillPickValue(overall)
    });
  }

  return picks;
}

/**
 * Extracts non-thought text from a Gemini response object.
 * Critical when `thinkingConfig` is enabled so `part.thought === true` blocks never leak.
 */
export function extractGeminiResponseText(geminiJson) {
  const parts = geminiJson?.candidates?.[0]?.content?.parts || [];
  return parts
    .filter(p => p && !p.thought && typeof p.text === 'string')
    .map(p => p.text)
    .join('\n')
    .trim();
}

/**
 * Extracts balanced JSON object or array from model output (even when wrapped in prose or fences
 * because `google_search` grounding cannot always be paired with `responseMimeType: application/json`).
 */
export function parseGroundedJsonSafe(rawText = '', fallback = null) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;

  try {
    return JSON.parse(cleaned);
  } catch {}

  // Scan balanced JSON objects/arrays in order of appearance so single-element arrays `[{"a":1}]`
  // are preserved as arrays and trailing prose with stray `{`/`}` never corrupts the slice.
  for (let start = 0; start < cleaned.length; start += 1) {
    const openCh = cleaned[start];
    if (openCh !== '{' && openCh !== '[') continue;
    const closeCh = openCh === '{' ? '}' : ']';
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < cleaned.length; i += 1) {
      const ch = cleaned[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === openCh) {
        depth += 1;
      } else if (ch === closeCh) {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(cleaned.slice(start, i + 1));
          } catch {
            break;
          }
        }
      }
    }
  }
  return fallback;
}

async function callGeminiCascade(
  apiKey,
  modelsCascade,
  payload,
  timeoutMs,
  {
    quotaState = null,
    pool = 'premier',
    isPriorityTeam = false,
    allowSearchGrounding = true,
    maxOutputTokens = 2048,
    preferredThinkingLevel = null,
    quotaConfig = DEFAULT_GEMINI_QUOTA_CONFIG
  } = {}
) {
  const requestedBudget =
    payload?.generationConfig?.thinkingConfig?.thinkingBudget ?? HIGH_THINKING_BUDGET;
  const estTokens = estimateGeminiCallTokens(
    payload?.contents?.[0]?.parts?.[0]?.text || '',
    payload?.systemInstruction?.parts?.[0]?.text || '',
    maxOutputTokens
  );

  // Build ordered candidate attempts respecting Two-Pool RPM/TPM/RPD/TPD & SF Early-Degradation Reserve!
  const attempted = new Set();
  const maxAttempts = Math.max(modelsCascade.length, 6);

  for (let step = 0; step < maxAttempts; step += 1) {
    let model = null;
    let reservationId = null;
    if (quotaState) {
      const slotDecision = await withPipelineQuotaLock(async () => {
        const remainingPreferred = modelsCascade.filter(m => !attempted.has(m));
        const picked = selectBestAvailableModel(quotaState, {
          pool,
          isPriorityTeam,
          estimatedTokens: estTokens,
          nowMs: Date.now(),
          config: quotaConfig,
          preferredModels: remainingPreferred.length > 0 ? remainingPreferred : null
        });
        if (!picked.ok || !picked.modelId) return { ok: false };
        if (picked.waitMs > 0) {
          // Stagger cleanly inside lock so concurrent callers never burst past 5 RPM / 15 RPM!
          await new Promise(r => setTimeout(r, Math.min(picked.waitMs, 22_000)));
        }
        const resId = reserveGeminiQuotaSlot(quotaState, {
          modelId: picked.modelId,
          estimatedTokens: estTokens,
          nowMs: Date.now()
        });
        return { ok: true, modelId: picked.modelId, reservationId: resId };
      });
      if (!slotDecision.ok || !slotDecision.modelId) break;
      model = slotDecision.modelId;
      reservationId = slotDecision.reservationId;
    } else {
      model = modelsCascade.find(m => !attempted.has(m)) || null;
      if (!model) break;
    }
    attempted.add(model);

    try {
      const modelThinkingConfig =
        preferredThinkingLevel
          ? buildGeminiThinkingConfig(model, { preferredThinkingLevel })
          : buildGeminiThinkingConfig(model, requestedBudget);
      const trySearchFirst = Boolean(
        allowSearchGrounding &&
          payload?.tools?.some?.(t => t && 'google_search' in t) &&
          (!quotaState || isSearchGroundingAllowed(quotaState, Date.now()))
      );
      const searchModes = trySearchFirst ? [true, false] : [false];
      let searchFailedQuota = false;

      for (const useSearch of searchModes) {
        const { tools: _origTools, ...payloadWithoutTools } = payload || {};
        const modelPayload = {
          ...payloadWithoutTools,
          ...(useSearch ? { tools: [{ google_search: {} }] } : {}),
          generationConfig: {
            ...(payload.generationConfig || {}),
            ...(modelThinkingConfig ? { thinkingConfig: modelThinkingConfig } : {})
          }
        };
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
        let res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify(modelPayload)
        });
        if (res.status === 400 && (modelThinkingConfig?.thinkingLevel === 'XHIGH' || pool === 'lite')) {
          const { thinkingConfig: _dropThink, ...cleanGenCfg } = modelPayload.generationConfig || {};
          const fallbackPayload = {
            ...modelPayload,
            generationConfig:
              modelThinkingConfig?.thinkingLevel === 'XHIGH'
                ? { ...cleanGenCfg, thinkingConfig: { thinkingLevel: 'HIGH' } }
                : cleanGenCfg
          };
          res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: AbortSignal.timeout(timeoutMs),
            body: JSON.stringify(fallbackPayload)
          });
        }
        if (res.ok) {
          const json = await res.json();
          const actualTokens = Number(json?.usageMetadata?.totalTokenCount) || estTokens;
          if (quotaState) {
            await withPipelineQuotaLock(() => {
              recordGeminiCallOutcome(quotaState, {
                modelId: model,
                status: 200,
                ok: true,
                actualTokens,
                estimatedTokens: estTokens,
                isPriorityTeam,
                usedSearch: useSearch,
                headers: res.headers,
                reservationId,
                nowMs: Date.now(),
                config: quotaConfig
              });
              // Only disable search for rest of PT day when search failed with genuine quota/permission error (429/403),
              // NOT on transient 500/timeout errors!
              if (trySearchFirst && !useSearch && searchFailedQuota) {
                markSearchGroundingUnavailableToday(quotaState, Date.now());
              }
            });
          }
          return { ok: true, modelUsed: model, grounded: useSearch, json, actualTokens };
        }
        const errBody = await res.text().catch(() => '');
        if (quotaState) {
          await withPipelineQuotaLock(() => {
            recordGeminiCallOutcome(quotaState, {
              modelId: model,
              status: res.status,
              ok: false,
              estimatedTokens: estTokens,
              isPriorityTeam,
              usedSearch: useSearch,
              errorBody: errBody,
              headers: res.headers,
              reservationId,
              nowMs: Date.now(),
              config: quotaConfig
            });
          });
        }
        reservationId = null;
        const canRetryWithoutSearch =
          useSearch &&
          shouldRetryWithoutSearchAfterError(res.status, errBody, res.headers, {
            allowTransientServerFallback: false
          });
        if (canRetryWithoutSearch && (res.status === 429 || res.status === 403)) {
          searchFailedQuota = true;
        }
        if (canRetryWithoutSearch) {
          // Immediately retry direct (`search=false`) on this same model ONLY for search/tool errors
          // (never double-tap a model that already returned a model-level RPD/RPM/zero-quota 429!)
          continue;
        }
        if (![400, 403, 404, 429, 503].includes(res.status)) return { ok: false, modelUsed: null, json: null };
        break;
      }
    } catch {}
  }
  return { ok: false, modelUsed: null, json: null };
}

/**
 * Executes a two-pass Deep Thinking + Adversarial Fact-Check Gemini synthesis when
 * `process.env.GEMINI_API_KEY` is configured, automatically polling and selecting
 * the best available Free-Tier Gemini model on HIGH thinking (`thinkingBudget: 24576`).
 */
export async function runVerifiedDeepGeminiSynthesis({
  apiKey = process.env.GEMINI_API_KEY,
  taskPrompt,
  userPrompt,
  groundingFacts,
  rosterPlayers = [],
  appData,
  expectJson = true,
  thinkingBudget = HIGH_THINKING_BUDGET,
  timeoutMs = 90000
}) {
  const effectivePrompt = taskPrompt || userPrompt;
  if (!apiKey || !effectivePrompt) return { ok: false, data: null };

  const discovery = await discoverBestFreeGeminiModel(apiKey, { probeQuota: false });
  const cascade =
    process.env.GEMINI_SYNTHESIS_MODEL && process.env.GEMINI_SYNTHESIS_MODEL !== 'auto'
      ? [process.env.GEMINI_SYNTHESIS_MODEL, ...discovery.candidateCascade]
      : discovery.candidateCascade;

  const systemPrompt = buildLiveGroundingSystemPrompt(appData);
  const contextSnapshot = groundingFacts
    ? JSON.stringify(groundingFacts, null, 2)
    : buildAuthoritativeLiveContextSnapshot(appData);

  try {
    // Pass 1: Deep Thinking (HIGH) + Google Search Grounded Generation
    const genCall = await callGeminiCascade(
      apiKey,
      cascade,
      {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        tools: [{ google_search: {} }],
        generationConfig: {
          temperature: 0.15,
          thinkingConfig: { thinkingBudget }
        },
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `${effectivePrompt}\n\nAUTHORITATIVE LIVE GROUND-TRUTH SNAPSHOT:\n${contextSnapshot}`
              }
            ]
          }
        ]
      },
      timeoutMs
    );
    if (!genCall.ok || !genCall.json) return { ok: false, data: null };
    const draftText = extractGeminiResponseText(genCall.json);
    if (!draftText) return { ok: false, data: null };

    // Pass 2: Adversarial Fact-Check & Consistency Verifier on the winning model
    const verifyPrompt = [
      'ACT AS AN ADVERSARIAL NFL CAP, ROSTER & ANALYTICS AUDITOR.',
      'Audit the DRAFT SYNTHESIS below line-by-line against the AUTHORITATIVE LIVE GROUND-TRUTH SNAPSHOT and live Google Search.',
      'Fix ANY discrepancy in:',
      '1) Current-season Cap Space vs. Next-Year Projected Cap Position and CBA Article 13 rollover math (purchasing power lets teams absorb remaining weekly base salary on expiring rentals to lower pick costs; never claim sellers must eat cash unless an expensive future guarantee exists).',
      '2) Remaining Draft Picks (verify exact count and rounds from the live snapshot).',
      '3) Active vs. Injured Reserve vs. Out team players, current coaching staff (HC/OC/DC/GM from snapshot), and opponent coaches/records.',
      '4) Trade target current teams, current-season production (reject declining aging traps), and future contract guarantees/extensions.',
      '5) Calibrated Playoff Monte Carlo odds (must match the exact snapshot numbers).',
      '6) Impartiality & Balance Audit: Strip any homerism, first-person "we/our" fan pronouns, or effusive cheerleading. Ensure assessments are calibrated to the Vegas spread / implied win probability and give honest weight to opponent top-10 units, star players, and league-relative weaknesses.',
      expectJson
        ? 'Output ONLY the corrected, valid JSON structure with zero markdown fences or commentary.'
        : 'Output ONLY the corrected final markdown analysis with zero meta-commentary.',
      `\nDRAFT SYNTHESIS TO AUDIT:\n${draftText}`,
      `\nAUTHORITATIVE LIVE GROUND-TRUTH SNAPSHOT:\n${contextSnapshot}`
    ].join('\n');

    const verCall = await callGeminiCascade(
      apiKey,
      [genCall.modelUsed, ...cascade],
      {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        tools: [{ google_search: {} }],
        generationConfig: {
          temperature: 0.1,
          thinkingConfig: { thinkingBudget: Math.min(16384, thinkingBudget) }
        },
        contents: [{ role: 'user', parts: [{ text: verifyPrompt }] }]
      },
      timeoutMs
    );

    const finalRaw = verCall.ok
      ? extractGeminiResponseText(verCall.json) || draftText
      : draftText;
    const auditOpts = {
      team: resolveTeamConfig(appData?.meta?.teamAbbr || appData?.meta?.teamSlug || 'SF'),
      departedPlayers: appData?.roster?.departedPlayers || []
    };
    const sanitizedRaw = auditAndSanitizeTextBlock(finalRaw, rosterPlayers, auditOpts);
    const parsedData = expectJson ? parseGroundedJsonSafe(sanitizedRaw, null) : sanitizedRaw;
    return {
      ok: Boolean(parsedData),
      modelUsed: genCall.modelUsed,
      data: parsedData
    };
  } catch {
    return { ok: false, data: null };
  }
}

/**
 * Single-pass High-Thinking + Google Search Grounding synthesis for 1/day scheduled artifacts
 * (strictly consumes 1 RPD credit per invocation).
 */
export async function runSinglePassDailyGeminiSynthesis({
  apiKey = process.env.GEMINI_API_KEY,
  overflowApiKey = '',
  overflowBudgetController = null,
  teamAbbr = 'NFL',
  preferredModel = null,
  promptText,
  appData,
  rosterPlayers = [],
  thinkingBudget = HIGH_THINKING_BUDGET,
  timeoutMs = 75000,
  quotaState = null,
  pool = 'premier',
  isPriorityTeam = false,
  allowSearchGrounding = true,
  maxOutputTokens = 2048
} = {}) {
  const cleanFreeKey = String(apiKey || '').trim();
  const cleanOverflowKey = String(overflowApiKey || '').trim();
  if ((!cleanFreeKey && !cleanOverflowKey) || !promptText) return { ok: false, rawText: '', modelUsed: null };
  let cascade = [];
  if (quotaState) {
    const poolModels =
      pool === 'lite'
        ? quotaState.pools?.lite || DEFAULT_LITE_FALLBACK_MODELS
        : quotaState.pools?.premier || DEFAULT_PREMIER_FALLBACK_MODELS;
    cascade = preferredModel && poolModels.includes(preferredModel)
      ? [preferredModel, ...poolModels.filter(m => m !== preferredModel)]
      : [...poolModels];
  } else if (cleanFreeKey) {
    const discovery = await discoverBestFreeGeminiModel(cleanFreeKey, { probeQuota: false });
    cascade = preferredModel
      ? [preferredModel, ...discovery.candidateCascade.filter(m => m !== preferredModel)]
      : discovery.candidateCascade;
  } else {
    cascade = pool === 'lite' ? [...DEFAULT_LITE_FALLBACK_MODELS] : [...DEFAULT_PREMIER_FALLBACK_MODELS];
  }
  const systemPrompt = buildLiveGroundingSystemPrompt(appData);
  const useSearch = Boolean(
    allowSearchGrounding && (!quotaState || isSearchGroundingAllowed(quotaState, Date.now()))
  );

  try {
    // 1. Primary: Strictly Free Tier (`GEMINI_NFL_API_KEY`) first
    if (cleanFreeKey) {
      const genCall = await callGeminiCascade(
        cleanFreeKey,
        cascade,
        {
          systemInstruction: { parts: [{ text: systemPrompt }] },
          ...(useSearch ? { tools: [{ google_search: {} }] } : {}),
          generationConfig: {
            temperature: 0.18,
            maxOutputTokens,
            thinkingConfig: { thinkingBudget }
          },
          contents: [{ role: 'user', parts: [{ text: promptText }] }]
        },
        timeoutMs,
        {
          quotaState,
          pool,
          isPriorityTeam,
          allowSearchGrounding: useSearch,
          maxOutputTokens
        }
      );
      if (genCall.ok && genCall.json) {
        const auditOpts = {
          team: resolveTeamConfig(appData?.meta?.teamAbbr || appData?.meta?.teamSlug || teamAbbr),
          departedPlayers: appData?.roster?.departedPlayers || []
        };
        const rawText = auditAndSanitizeTextBlock(extractGeminiResponseText(genCall.json), rosterPlayers, auditOpts);
        if (rawText) {
          return { ok: true, rawText, modelUsed: genCall.modelUsed, grounded: Boolean(genCall.grounded), usedOverflow: false };
        }
      }
    }

    // 2. Paid Tier 1 Overflow ONLY when Free Tier is genuinely exhausted & hard budget guard approves
    if (cleanOverflowKey && cleanOverflowKey !== cleanFreeKey && overflowBudgetController) {
      const overflowModel =
        cascade.find(m => isModelAllowedForOverflow(m)) ||
        (pool === 'lite' ? DEFAULT_LITE_FALLBACK_MODELS[0] : getActivePremierModel(quotaState));
      const gate = await overflowBudgetController.checkAllowed({ modelId: overflowModel, useSearch: false });
      if (gate.allowed) {
        if (gate.waitMs > 0) await new Promise(r => setTimeout(r, Math.min(gate.waitMs, 15_000)));
        const modelThinkingConfig = buildGeminiThinkingConfig(overflowModel, Math.min(thinkingBudget, 16384));
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(overflowModel)}:generateContent?key=${encodeURIComponent(cleanOverflowKey)}`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            // Batch briefs already inject live scraped Stage-1 dossiers -> search=false guarantees $0 search surcharge
            generationConfig: {
              temperature: 0.18,
              maxOutputTokens,
              ...(modelThinkingConfig ? { thinkingConfig: modelThinkingConfig } : {})
            },
            contents: [{ role: 'user', parts: [{ text: promptText }] }]
          })
        });
        if (res.ok) {
          const json = await res.json();
          const usage = json?.usageMetadata || {};
          const inputTokens = Number(usage.promptTokenCount) || estimateGeminiCallTokens(promptText, systemPrompt, 0);
          const outputTokens =
            (Number(usage.candidatesTokenCount) || 0) + (Number(usage.thoughtsTokenCount) || 0) ||
            Math.max(128, Math.ceil(extractGeminiResponseText(json).length / 4));
          await overflowBudgetController.recordAndNotify({
            modelId: overflowModel,
            status: 200,
            inputTokens,
            outputTokens,
            searchQueries: 0,
            teamAbbr,
            reason: 'free_tier_exhausted'
          });
          const auditOpts = {
            team: resolveTeamConfig(appData?.meta?.teamAbbr || appData?.meta?.teamSlug || teamAbbr),
            departedPlayers: appData?.roster?.departedPlayers || []
          };
          const rawText = auditAndSanitizeTextBlock(extractGeminiResponseText(json), rosterPlayers, auditOpts);
          if (rawText) {
            return { ok: true, rawText, modelUsed: overflowModel, grounded: false, usedOverflow: true };
          }
        } else if (res.status === 402) {
          await overflowBudgetController.recordAndNotify({
            modelId: overflowModel,
            status: 402,
            teamAbbr,
            reason: 'http_402_prepaid_depleted'
          });
        }
      }
    }
    return { ok: false, rawText: '', modelUsed: null };
  } catch {
    return { ok: false, rawText: '', modelUsed: null };
  }
}

/**
 * Free-tier-only structured JSON call on Pool 2 (`lite`) for background 30-min pipeline triage,
 * trade intelligence classification, and weekly self-healing parsers.
 * Prefers `gemini-3.1-flash-lite` -> `gemini-3.5-flash-lite` (opposite of the Edge Worker's
 * `3.5 -> 3.1` preference) so GitHub Actions and Cloudflare Edge never contend on RPM.
 */
export async function runFlashLiteStructuredJsonCall({
  apiKey = process.env.GEMINI_NFL_API_KEY || process.env.GEMINI_API_KEY,
  systemPrompt = 'Return ONLY valid JSON matching the requested schema.',
  userPrompt = '',
  responseSchema = null,
  quotaState = null,
  isPriorityTeam = false,
  maxOutputTokens = 2048,
  temperature = 0.05,
  timeoutMs = 15000
} = {}) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey || !userPrompt) return { ok: false, rawText: '', modelUsed: null };

  const dynamicLite =
    Array.isArray(quotaState?.pools?.lite) && quotaState.pools.lite.length > 0
      ? [...quotaState.pools.lite]
      : [...DEFAULT_LITE_FALLBACK_MODELS];
  const ciPreferred = ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'].filter(m =>
    dynamicLite.includes(m)
  );
  const cascade = [...ciPreferred, ...dynamicLite.filter(m => !ciPreferred.includes(m))];
  if (cascade.length === 0) return { ok: false, rawText: '', modelUsed: null };

  try {
    const res = await callGeminiCascade(
      cleanKey,
      cascade,
      {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: {
          temperature,
          maxOutputTokens,
          responseMimeType: 'application/json',
          ...(responseSchema ? { responseSchema } : {})
        },
        contents: [{ role: 'user', parts: [{ text: String(userPrompt).slice(0, 24000) }] }]
      },
      timeoutMs,
      {
        quotaState,
        pool: 'lite',
        isPriorityTeam,
        allowSearchGrounding: false,
        preferredThinkingLevel: 'NONE',
        maxOutputTokens
      }
    );
    if (res.ok && res.json) {
      const rawText = extractGeminiResponseText(res.json);
      if (rawText) {
        return { ok: true, rawText, modelUsed: res.modelUsed };
      }
    }
  } catch {}
  return { ok: false, rawText: '', modelUsed: null };
}

/**
 * Deterministic post-synthesis auditor ensuring zero hallucinated active 49ers,
 * zero stale probability numbers, and zero forbidden terminology across text blocks.
 */
export function auditAndSanitizeTextBlock(text = '', rosterPlayers = [], opts = {}) {
  const clean = String(text || '').trim();
  if (!clean) return clean;
  const check = validateNoHallucinatedRosterClaims(clean, rosterPlayers, opts);
  return check.valid ? clean : sanitizeHallucinatedRosterText(clean, rosterPlayers, opts);
}
