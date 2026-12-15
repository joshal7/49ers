/**
 * Auto Podcast, 49ers Beat Podcasts (7-Day Native App Directory) & Deep Scouting/Cap Analysis View
 */

import {
  esc,
  escJargon,
  renderMarkdownSafe,
  formatRelativeAge,
  renderAvatarStackHtml,
  renderTeamLogoHtml,
  registerRosterPlayersForInlineLinks,
  renderReporterSourceLinksHtml
} from './uiHelpers.js';
import {
  optimizeImageUrlForSlot,
  resolveAudioEpisodeVisual
} from '../engine/salientMediaEngine.js';
import { iconSvg } from './icons.js';
import { getActiveTeamConfig } from '../config/teamRegistry.js';
import { formatTimeMmSs } from '../components/audioPlayer.js';
import { hasCachedEpisodeAudioSync } from '../services/podcastAudioStore.js';
import { sanitizeExternalUrl } from '../engine/linkIntegrity.js';
import { isPasskeyPrfPotentiallySupported } from '../services/sharedApiKeyStore.js';
import {
  PODCAST_PIPELINE_STAGES,
  ANALYSIS_PIPELINE_STAGES,
  estimateGenerationWait,
  hasLiveAiConnection,
  resolveActiveHighQualityModelLabel
} from '../services/aiWorkerClient.js';

const SEVEN_DAYS_MS = 7 * 86_400_000;

/**
 * Builds a platform-native Podcast App launch URI:
 * - iOS / iPadOS (including iPhone 16 Safari & Home Screen PWA): `podcasts://podcasts.apple.com/...`
 *   launches Apple Podcasts natively straight to the episode without getting trapped in an in-app webview.
 * - Android: `intent://<feed>#Intent;scheme=pcast;...;S.browser_fallback_url=<appleUrl>;end`
 *   launches the user's installed Android podcast player with seamless fallback.
 * - Desktop: `https://podcasts.apple.com/...` Universal Link.
 */
export function buildNativePodcastAppHref(
  episode = {},
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  maxTouchPoints = typeof navigator !== 'undefined' ? Number(navigator.maxTouchPoints || 0) : 0
) {
  const rawAppleUrl = String(
    episode.appleEpisodeUrl || episode.appleShowUrl || 'https://podcasts.apple.com/us/genre/podcasts-sports/id1545'
  ).trim();
  const safeHttpsApple = rawAppleUrl.startsWith('https://')
    ? rawAppleUrl
    : `https://${rawAppleUrl.replace(/^https?:\/\//i, '')}`;

  const ua = String(userAgent || '');
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);

  if (isIOS) {
    return {
      href: safeHttpsApple.replace(/^https?:\/\//i, 'podcasts://'),
      platform: 'ios',
      isExternalHttp: false,
      ctaLabel: 'Open in Apple Podcasts'
    };
  }

  if (isAndroid) {
    const cleanFeed = String(episode.feedUrl || '')
      .trim()
      .replace(/^https?:\/\//i, '');
    if (cleanFeed) {
      return {
        href: `intent://${cleanFeed}#Intent;scheme=pcast;action=android.intent.action.VIEW;S.browser_fallback_url=${encodeURIComponent(safeHttpsApple)};end`,
        platform: 'android',
        isExternalHttp: false,
        ctaLabel: 'Open in Podcast App'
      };
    }
    return {
      href: safeHttpsApple,
      platform: 'android',
      isExternalHttp: true,
      ctaLabel: 'Open in Podcast App'
    };
  }

  return {
    href: safeHttpsApple,
    platform: 'desktop',
    isExternalHttp: true,
    ctaLabel: 'Open in Podcasts App'
  };
}

function formatPodcastEpisodeDate(isoStr = '') {
  if (!isoStr) return '';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: getActiveTeamConfig()?.timezone || 'America/New_York'
  });
}

function filterEpisodesLast7Days(episodes = [], referenceUpdatedAt = '') {
  if (!Array.isArray(episodes) || episodes.length === 0) return [];
  const nowMs = Date.now();
  const refMs = referenceUpdatedAt ? new Date(referenceUpdatedAt).getTime() : NaN;
  const liveWindow = episodes.filter(ep => {
    const ms = ep?.publishedAt ? new Date(ep.publishedAt).getTime() : 0;
    return ms > 0 && nowMs - ms <= SEVEN_DAYS_MS + 3_600_000;
  });
  const isStaleOfflineBundle =
    Number.isFinite(refMs) && nowMs - refMs > 4 * 86_400_000 && liveWindow.length < Math.min(6, episodes.length);
  if (liveWindow.length > 0 && !isStaleOfflineBundle) {
    return liveWindow.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
  }
  const anchorMs = Number.isFinite(refMs) ? refMs : nowMs;
  return episodes
    .filter(ep => {
      const ms = ep?.publishedAt ? new Date(ep.publishedAt).getTime() : 0;
      return ms > 0 && anchorMs - ms <= SEVEN_DAYS_MS + 3_600_000;
    })
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}

function renderSourceChips(items = []) {
  if (!Array.isArray(items) || items.length === 0) return '';
  const rendered = items
    .map(item => {
      if (!item) return '';
      if (typeof item === 'string') {
        return `<span class="badge badge-neutral">${esc(item)}</span>`;
      }
      const label = item.label || item.outlet || item.title || 'Source';
      const safeUrl = sanitizeExternalUrl(item.url, null);
      if (safeUrl) {
        return `<a href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer" class="source-chip-link"><span>${esc(label)}</span>${iconSvg('externalLink', 10)}</a>`;
      }
      return `<span class="badge badge-neutral">${esc(label)}</span>`;
    })
    .filter(Boolean)
    .join('');
  return rendered ? `<div class="source-link-strip">${rendered}</div>` : '';
}

function renderAnalysisLiveBox({ jobStatus, waitEst }) {
  const mode = jobStatus?.mode === 'deep' ? 'deep' : 'fast';
  const modeLabel = jobStatus?.modelLabel || (mode === 'deep' ? 'Deep' : 'Fast');
  const elapsedSec = jobStatus?.startedAtMs
    ? Math.max(0, Math.floor((Date.now() - jobStatus.startedAtMs) / 1000))
    : 0;
  const elapsedLabel = `Elapsed ${formatTimeMmSs(elapsedSec)}`;
  const streamedText = String(jobStatus?.streamedText || '');
  const hasStreamedText = streamedText.trim().length > 0;
  const statusMsg =
    jobStatus?.message ||
    (hasStreamedText
      ? 'Streaming analysis…'
      : mode === 'deep'
        ? 'Running deep analysis…'
        : 'Analyzing…');

  return `
    <div class="job-progress-box analysis-stream-box" data-job-progress="active" data-analysis-stream-box="true" data-analysis-mode="${esc(mode)}" role="status" aria-live="polite" style="margin-bottom:10px">
      <div class="job-progress-head analysis-stream-head">
        <div class="job-progress-lead">
          <span class="job-spinner-ring" aria-hidden="true"></span>
          <span class="analysis-stream-status" data-analysis-live-msg>${esc(statusMsg)}</span>
        </div>
        <div class="analysis-stream-meta">
          <span class="mono" id="jobElapsedClock" style="font-size:11px;color:var(--gold-bright);font-weight:700">${esc(elapsedLabel)}</span>
          <span class="badge badge-gold mono">${esc(modeLabel)}</span>
        </div>
      </div>
      <div class="analysis-stream-shimmer" data-analysis-shimmer ${hasStreamedText ? 'hidden' : ''} aria-hidden="true">
        <div class="analysis-stream-shimmer-bar"></div>
      </div>
      <div class="analysis-stream-output md-report" data-analysis-stream-output ${hasStreamedText ? '' : 'hidden'}>${
        hasStreamedText ? renderMarkdownSafe(streamedText) : ''
      }</div>
    </div>
  `;
}

function renderJobProcessingBanner({ jobStatus, waitEst, modelInfo, isPodcast = true }) {
  const pct = Math.max(8, Math.min(99, Number(jobStatus?.percent || 14)));
  const activeStep = Math.max(1, Math.min(3, Number(jobStatus?.stepIdx || 1)));
  const stages = Array.isArray(jobStatus?.stages) && jobStatus.stages.length === 3
    ? jobStatus.stages
    : isPodcast
      ? PODCAST_PIPELINE_STAGES
      : ANALYSIS_PIPELINE_STAGES;
  const stagePercents = Array.isArray(jobStatus?.stagePercents) && jobStatus.stagePercents.length === 3
    ? jobStatus.stagePercents
    : [
        activeStep > 1 ? 100 : Math.min(95, Math.max(15, pct * 2)),
        activeStep > 2 ? 100 : activeStep === 2 ? Math.min(95, Math.max(12, (pct - 30) * 2)) : 0,
        activeStep === 3 ? Math.min(98, Math.max(10, (pct - 60) * 2.4)) : 0
      ];
  const stageElapsed = Array.isArray(jobStatus?.stageElapsedSec) && jobStatus.stageElapsedSec.length === 3
    ? jobStatus.stageElapsedSec
    : [0, 0, 0];
  const estText = jobStatus?.estLabel || waitEst.estLabel;
  const modelBadge = jobStatus?.modelLabel || modelInfo.displayLabel;
  const elapsedSec = jobStatus?.startedAtMs
    ? Math.max(0, Math.floor((Date.now() - jobStatus.startedAtMs) / 1000))
    : 0;
  const elapsedLabel = `Elapsed ${formatTimeMmSs(elapsedSec)}`;
  const heading = isPodcast
    ? 'Creating Studio Podcast…'
    : 'Running Deep Research & Scouting Analysis…';

  const stepperRows = stages
    .map((label, idx) => {
      const stepNum = idx + 1;
      const stateClass =
        stepNum < activeStep ? 'done' : stepNum === activeStep ? 'current' : 'pending';
      const rawStagePct = Number(stagePercents[idx] ?? 0);
      const stageBarPct =
        stateClass === 'done'
          ? 100
          : stateClass === 'current'
            ? Math.max(8, Math.min(99, Math.round(rawStagePct || 12)))
            : 0;
      const stageSec = Math.max(0, Math.floor(Number(stageElapsed[idx] || 0)));
      const statusText =
        stateClass === 'done'
          ? stageSec > 0
            ? `Done · ${stageSec}s`
            : 'Done'
          : stateClass === 'current'
            ? `In progress · ${stageSec}s`
            : 'Queued';
      const indicator =
        stepNum < activeStep
          ? `<span class="stage-step-icon done" aria-hidden="true">${iconSvg('check', 11)}</span>`
          : stepNum === activeStep
            ? `<span class="stage-step-icon current" aria-hidden="true"></span>`
            : `<span class="stage-step-icon pending" aria-hidden="true">${stepNum}</span>`;
      return `
        <div class="job-stage-row ${stateClass}" data-pipeline-step="${stepNum}" data-step-state="${stateClass}">
          <div class="job-stage-top">
            ${indicator}
            <span class="job-stage-label">${esc(label)}</span>
            <span class="job-stage-status mono" data-stage-status="${stepNum}">${esc(statusText)}</span>
          </div>
          <div class="job-stage-bar-track" aria-hidden="true">
            <div class="job-stage-bar-fill" data-stage-bar="${stepNum}" style="width:${stageBarPct}%"></div>
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="job-progress-box" data-job-progress="active" role="status" aria-live="polite" style="margin-bottom:10px">
      <div class="job-progress-head">
        <div class="job-progress-lead">
          <span class="job-spinner-ring" aria-hidden="true"></span>
          ${
            isPodcast
              ? `<span class="job-wave-bars" aria-hidden="true"><span></span><span></span><span></span><span></span></span>`
              : ''
          }
          <span style="font-weight:800;color:var(--gold-bright);min-width:0">${esc(heading)}</span>
        </div>
        <span class="badge badge-gold mono">${esc(modelBadge)}</span>
      </div>

      <div class="job-stage-stepper" aria-label="Generation Pipeline Progress">
        ${stepperRows}
      </div>

      <div class="job-progress-step">${esc(jobStatus?.message || 'Step 1 of 3: Deep research on the topic…')}</div>
      ${
        jobStatus?.subDetail
          ? `<div class="job-progress-subdetail">${esc(jobStatus.subDetail)}</div>`
          : ''
      }
      <div class="job-progress-track" aria-hidden="true">
        <div class="job-progress-fill" style="width:${pct}%"></div>
      </div>
      <div class="job-eta-strip">
        <span class="inline-icon-meta">${iconSvg('clock', 12)}<span><strong>Est. wait:</strong> ${esc(estText)} • Quality prioritized over speed</span></span>
        <span class="mono" id="jobElapsedClock" style="color:var(--gold-bright);font-weight:700">${esc(elapsedLabel)}</span>
      </div>
    </div>
  `;
}

function renderTranscriptTurnsList(episode, activeTurnIdx = -1) {
  const turns = episode?.transcript || [];
  if (turns.length === 0) return '';
  return `
    <div class="podcast-transcript-drawer" data-transcript-for="${esc(episode.id)}">
      <div class="mono" style="font-size:11px;color:var(--text-muted);margin-bottom:6px">
        Interactive Transcript • Tap any turn to jump audio
      </div>
      <div style="display:flex;flex-direction:column;gap:7px">
        ${turns
          .map(
            (seg, idx) => `
          <div class="transcript-turn ${activeTurnIdx === idx ? 'active-turn' : ''}"
               data-action="seek-podcast-turn"
               data-episode-id="${esc(episode.id)}"
               data-seek-sec="${seg.startSec}">
            <div class="speaker-tag">
              <span class="inline-icon-meta">${iconSvg('mic', 12)}<span>${esc(seg.speaker)} <span style="font-weight:500;color:var(--text-muted)">(${esc(seg.speakerRole || '')})</span></span></span>
              <span class="mono">${formatTimeMmSs(seg.startSec)}</span>
            </div>
            <div>${escJargon(seg.text)}</div>
          </div>
        `
          )
          .join('')}
      </div>
    </div>
  `;
}

export const AI_STUDIO_DIRECT_KEY_URL = 'https://aistudio.google.com/app/apikey';
export const AI_STUDIO_RATE_LIMIT_URL = 'https://aistudio.google.com/rate-limit';
export const GEMINI_KEY_WALKTHROUGH_GIF_URL = './assets/gemini-key-walkthrough.gif?v=1';

export function renderGeminiApiKeyStepByStepGuideHtml({ includeFocusButton = true } = {}) {
  return `
    <div class="gemini-guide-steps" data-gemini-guide-steps>
      <figure class="gemini-guide-gif-wrap">
        <img src="${GEMINI_KEY_WALKTHROUGH_GIF_URL}"
             alt="Animated walkthrough: tap Get Free Key, sign in with Gmail, accept terms, tap Create API key, tap Create key, copy, and paste into the app"
             class="gemini-guide-gif"
             width="420" height="330"
             loading="lazy" decoding="async" />
      </figure>

      <div class="gemini-guide-step-item">
        <span class="gemini-guide-step-num" aria-hidden="true">1</span>
        <div style="min-width:0">
          Tap <a href="${AI_STUDIO_DIRECT_KEY_URL}" target="_blank" rel="noopener noreferrer" class="ext-link" style="font-weight:700">Get Free Key ${iconSvg('externalLink', 10)}</a> and sign in with Gmail <span style="color:var(--text-muted)">(free, no credit card)</span>.
        </div>
      </div>

      <div class="gemini-guide-step-item">
        <span class="gemini-guide-step-num" aria-hidden="true">2</span>
        <div style="min-width:0">
          Check the Terms box and tap <strong style="color:var(--text-primary)">Continue</strong>.
        </div>
      </div>

      <div class="gemini-guide-step-item">
        <span class="gemini-guide-step-num" aria-hidden="true">3</span>
        <div style="min-width:0">
          Tap <strong style="color:var(--text-primary)">Create API key</strong> &rarr; leave defaults as-is &rarr; tap <strong style="color:var(--text-primary)">Create key</strong>, then <strong style="color:var(--text-primary)">Copy</strong>.
        </div>
      </div>

      <div class="gemini-guide-step-item">
        <span class="gemini-guide-step-num" aria-hidden="true">4</span>
        <div style="min-width:0">
          Come back here, paste below, and tap <strong style="color:var(--text-primary)">Connect</strong> <span style="color:var(--text-muted)">(unlocks both Auto Pod &amp; AI Analysis)</span>.
        </div>
      </div>

      ${
        includeFocusButton
          ? `<div style="display:flex;gap:8px;flex-wrap:wrap;padding-top:2px">
               <button type="button" class="btn-ghost" data-action="focus-inline-gemini-key" style="font-size:11.5px;padding:5px 10px">
                 ${iconSvg('arrowDown', 11)}
                 <span>Jump to Paste Box</span>
               </button>
             </div>`
          : ''
      }
    </div>
  `;
}

function renderGeminiConnectionStatusCard(
  userPrefs = {},
  _modelInfo = {},
  keyFeedback = '',
  showGeminiKeyGuide = false,
  {
    hasSharedItemAbove = false,
    passkeySupported = isPasskeyPrfPotentiallySupported(),
    showPasskeySyncOffer = false,
    passkeyNeedsSecondTap = false,
    passkeyBusy = false
  } = {}
) {
  const connected = hasLiveAiConnection(userPrefs);
  if (connected) {
    if (!passkeySupported || userPrefs?.passkeySyncEnabled || (!showPasskeySyncOffer && !passkeyNeedsSecondTap)) {
      return '';
    }
    const actionName = passkeyNeedsSecondTap ? 'unlock-passkey-sync' : 'enable-passkey-sync';
    const btnLabel = passkeyBusy
      ? 'Authorizing…'
      : passkeyNeedsSecondTap
        ? 'Finish Face ID Sync'
        : 'Enable Face ID Sync';
    return `
      <div class="passkey-sync-offer-bar" data-passkey-sync-offer="true">
        <span class="inline-icon-meta" style="min-width:0;flex:1 1 170px;line-height:1.35">
          ${iconSvg('faceId', 15)}
          <span><strong style="color:var(--text-primary)">Share key across all 32 standalone team apps?</strong> One-time Face ID enables instant unlock on any other team app.</span>
        </span>
        <div class="passkey-sync-offer-actions">
          <button type="button" class="btn-secondary" data-action="${actionName}" ${passkeyBusy ? 'disabled' : ''} style="font-size:11.5px;padding:6px 10px">
            ${iconSvg(passkeyBusy ? 'loader' : 'faceId', 13, passkeyBusy ? 'btn-spin-icon' : '')}
            <span>${esc(btnLabel)}</span>
          </button>
          <button type="button" class="icon-btn" data-action="dismiss-passkey-sync-offer" aria-label="Dismiss Face ID sync prompt" style="padding:4px 6px">
            ${iconSvg('close', 12)}
          </button>
        </div>
        ${keyFeedback ? `<div style="width:100%;font-size:11px;color:var(--gold-bright)">${esc(keyFeedback)}</div>` : ''}
      </div>
    `;
  }

  return `
    <div class="gemini-guide-banner" data-gemini-guide-banner>
      <div class="gemini-guide-header-row">
        <button type="button" class="gemini-guide-link-btn"
                data-action="toggle-gemini-key-guide"
                data-gemini-guide-trigger
                aria-expanded="${showGeminiKeyGuide ? 'true' : 'false'}">
          ${iconSvg('helpCircle', 14)}
          <span>How to get your free API key (60-sec guide)</span>
          ${iconSvg(showGeminiKeyGuide ? 'chevronUp' : 'chevronDown', 13)}
        </button>
      </div>
      ${showGeminiKeyGuide ? renderGeminiApiKeyStepByStepGuideHtml({ includeFocusButton: true }) : ''}
    </div>

    <div class="gemini-connect-box" data-gemini-setup-card="unconnected">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
        <span class="inline-icon-meta" style="font-weight:800;color:var(--gold-bright);font-size:12.5px">
          ${iconSvg('key', 14)}
          <span>Connect API Key</span>
        </span>
        <a href="${AI_STUDIO_DIRECT_KEY_URL}" target="_blank" rel="noopener noreferrer" class="source-chip-link">
          <span>Get Free Key</span>
          ${iconSvg('externalLink', 10)}
        </a>
      </div>
      ${
        passkeySupported
          ? `
        <button type="button" class="passkey-unlock-btn" data-action="unlock-passkey-sync" data-passkey-unlock-btn="true" ${passkeyBusy ? 'disabled' : ''}>
          ${iconSvg(passkeyBusy ? 'loader' : 'faceId', 15, passkeyBusy ? 'btn-spin-icon' : '')}
          <span>${passkeyBusy ? 'Authorizing with Face ID…' : 'Already added on another team? Tap once for Face ID Sync'}</span>
        </button>
        <div class="gemini-key-divider"><span>or paste a new Gemini key</span></div>
      `
          : `
        <div style="font-size:11.5px;color:var(--text-secondary);line-height:1.4">
          ${
            hasSharedItemAbove
              ? 'No API key needed to listen above. Add one below only to generate new custom episodes.'
              : 'Saved privately on this device & shared across all 32 NFL team apps. Unlocks Auto Pod and AI Analysis.'
          }
        </div>
      `
      }
      <form class="gemini-key-row" data-inline-gemini-form="true" action="#" method="post" novalidate>
        <input type="text" name="username" value="Gemini API Key (joshal.com)" autocomplete="username" tabindex="-1" aria-hidden="true" class="sr-only-cred-field" readonly />
        <input type="password" id="inlineGeminiApiKeyInput" name="password" class="text-input"
               style="flex:1 1 175px;min-width:0;font-size:16px"
               placeholder="Paste AIza... API Key" autocomplete="current-password"
               aria-label="Google Gemini API Key" />
        <button type="submit" class="btn-secondary" data-action="save-inline-gemini-key" style="flex-shrink:0">
          ${iconSvg('check', 14)}
          <span>Connect</span>
        </button>
      </form>
      ${keyFeedback ? `<div style="font-size:11.5px;color:var(--gold-bright)">${esc(keyFeedback)}</div>` : ''}
    </div>
  `;
}

export function renderAudioAiViewHtml({
  appData = null,
  userPrefs = {},
  studioSub = 'podcast', // 'podcast' | 'beat_podcasts' | 'analysis'
  beatPodViewMode = 'date', // 'date' | 'show'
  beatPodShowFilter = 'all',
  podDurationMin = 3,
  podFormat = 'two_host', // 'two_host' | 'solo'
  podTopicDraft = '',
  analysisPromptDraft = '',
  jobStatus = null,
  sharedAudioPrep = null,
  sharedAnalysisHighlightId = null,
  allEpisodes = [],
  allAnalyses = [],
  audioState = {},
  expandedTranscriptIds = new Set(),
  shareToastTargetId = null,
  geminiKeyNotice = '',
  showGeminiKeyGuide = false,
  showPasskeySyncOffer = false,
  passkeyNeedsSecondTap = false,
  passkeyBusy = false
}) {
  registerRosterPlayersForInlineLinks(appData?.roster?.players);
  const beatPodBundle = appData?.beatPodcasts || { shows: [], episodes: [] };
  const recentBeatEpisodes = filterEpisodesLast7Days(beatPodBundle.episodes || [], beatPodBundle.updatedAt);

  const modeSwitcher = `
    <div class="card subnav-card">
      <div class="segmented-control compact-seg-3" role="tablist" aria-label="Audio, ${esc(getActiveTeamConfig().nickname)} Podcasts, and Deep Analysis Modes">
        <button type="button" class="pill-btn seg-btn ${studioSub === 'beat_podcasts' ? 'active' : ''}" data-action="set-studio-sub" data-studio-sub="beat_podcasts">
          ${iconSvg('audio', 13)}
          <span>Podcasts (${recentBeatEpisodes.length})</span>
        </button>
        <button type="button" class="pill-btn seg-btn ${studioSub === 'podcast' ? 'active' : ''}" data-action="set-studio-sub" data-studio-sub="podcast">
          ${iconSvg('mic', 13)}
          <span>Auto Pod (${allEpisodes.length})</span>
        </button>
        <button type="button" class="pill-btn seg-btn ${studioSub === 'analysis' ? 'active' : ''}" data-action="set-studio-sub" data-studio-sub="analysis">
          ${iconSvg('sparkles', 13)}
          <span>AI Analysis (${allAnalyses.length})</span>
        </button>
      </div>
    </div>
  `;

  if (studioSub === 'beat_podcasts') {
    return (
      modeSwitcher +
      renderBeatPodcastsDirectory({
        shows: beatPodBundle.shows || [],
        episodes: recentBeatEpisodes,
        viewMode: beatPodViewMode,
        showFilter: beatPodShowFilter,
        updatedAt: beatPodBundle.updatedAt
      })
    );
  }

  if (studioSub === 'podcast') {
    return (
      modeSwitcher +
      renderPodcastStudio({
        appData,
        userPrefs,
        podDurationMin,
        podFormat,
        podTopicDraft,
        jobStatus,
        sharedAudioPrep,
        allEpisodes,
        audioState,
        expandedTranscriptIds,
        shareToastTargetId,
        geminiKeyNotice,
        showGeminiKeyGuide,
        showPasskeySyncOffer,
        passkeyNeedsSecondTap,
        passkeyBusy
      })
    );
  }

  return (
    modeSwitcher +
    renderDeepAnalysisRunner({
      appData,
      userPrefs,
      analysisPromptDraft,
      jobStatus,
      sharedAnalysisHighlightId,
      allAnalyses,
      shareToastTargetId,
      geminiKeyNotice,
      showGeminiKeyGuide,
      showPasskeySyncOffer,
      passkeyNeedsSecondTap,
      passkeyBusy
    })
  );
}

function renderPodcastEpisodeRowCard(ep, { showPodcastBadge = true } = {}) {
  const launch = buildNativePodcastAppHref(ep);
  const targetAttrs = launch.isExternalHttp ? `target="_blank" rel="noopener noreferrer"` : '';
  const hasArt = ep.artworkUrl && /^https:\/\//i.test(ep.artworkUrl);
  const optArt = hasArt ? optimizeImageUrlForSlot(ep.artworkUrl, 'artwork') : { src: '', fallbackSrc: '' };
  const dateLabel = formatPodcastEpisodeDate(ep.publishedAt);
  const relLabel = ep.publishedAt ? formatRelativeAge(ep.publishedAt) : '';

  return `
    <a href="${esc(launch.href)}" ${targetAttrs}
       class="beat-podcast-ep-card"
       data-podcast-show="${esc(ep.showId)}"
       data-podcast-platform="${esc(launch.platform)}"
       aria-label="Listen to ${esc(ep.title)} from ${esc(ep.showName)} in your podcast app">
      <div class="beat-podcast-ep-top">
        ${
          hasArt
            ? `<div class="beat-podcast-art-wrap">
                 <img src="${esc(optArt.src || ep.artworkUrl)}" ${optArt.fallbackSrc ? `data-fallback-src="${esc(optArt.fallbackSrc)}"` : ''} alt="${esc(ep.showName)}" width="52" height="52" loading="lazy" decoding="async" />
               </div>`
            : `<div class="studio-cover-art" aria-hidden="true">${iconSvg('audio', 17)}</div>`
        }
        <div style="min-width:0;flex:1">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px">
            ${
              showPodcastBadge
                ? `<span class="badge badge-gold">${esc(ep.showName)}</span>`
                : `<span class="mono" style="font-size:11px;font-weight:700;color:var(--gold-bright)">${esc(dateLabel)}</span>`
            }
            <span class="mono" style="font-size:11px;color:var(--text-muted)">
              ${relLabel ? `${esc(relLabel)} • ` : dateLabel ? `${esc(dateLabel)} • ` : ''}${esc(ep.durationDisplay || 'Podcast')}
            </span>
          </div>
          <div class="beat-podcast-ep-title">${esc(ep.title)}</div>
          ${showPodcastBadge && ep.hosts ? `<div style="font-size:11px;color:var(--text-muted);margin-top:1px">${esc(ep.hosts)}</div>` : ''}
        </div>
      </div>
      <div class="beat-podcast-ep-summary">${esc(ep.summary || '')}</div>
      <div class="beat-podcast-ep-footer">
        <span class="mono" style="font-size:11px;color:var(--text-muted)">${
          ep.network && String(ep.network).toLowerCase() !== String(ep.showName || '').toLowerCase()
            ? esc(ep.network)
            : ''
        }</span>
        <span class="beat-podcast-launch-pill">
          ${iconSvg('play', 11)}
          <span>${esc(launch.ctaLabel)}</span>
          ${iconSvg('externalLink', 11)}
        </span>
      </div>
    </a>
  `;
}

function renderBeatPodcastsDirectory({
  shows = [],
  episodes = [],
  viewMode = 'date',
  showFilter = 'all',
  updatedAt = ''
}) {
  const activeTeam = getActiveTeamConfig();
  const defaultShows = shows.length > 0 ? shows : activeTeam.beatPodcastShows || [];
  const allShowsLabel = defaultShows.length > 1 ? `All ${defaultShows.length} Shows` : 'All Shows';

  const headerCard = `
    <section class="card">
      <div class="card-header">
        <div class="card-header-left">
          <div class="card-icon-badge temporal" aria-hidden="true">${iconSvg('audio', 18)}</div>
          <div class="card-title-group">
            <div class="card-eyebrow">Last 7 Days</div>
            <h2 class="card-title">${esc(activeTeam.nickname)} Beat Podcasts</h2>
          </div>
        </div>
        <div class="podcast-view-toggle" role="group" aria-label="Organize Podcasts By">
          <button type="button" class="pill-btn ${viewMode === 'date' ? 'active' : ''}"
                  data-action="set-beat-pod-view" data-pod-view="date">
            ${iconSvg('clock', 13)}
            <span>By Date</span>
          </button>
          <button type="button" class="pill-btn ${viewMode === 'show' ? 'active' : ''}"
                  data-action="set-beat-pod-view" data-pod-view="show">
            ${iconSvg('layers', 13)}
            <span>By Podcast</span>
          </button>
        </div>
      </div>

      ${
        viewMode === 'date'
          ? `<div class="pill-bar" aria-label="Filter By Show">
              <button type="button" class="pill-btn ${showFilter === 'all' ? 'active' : ''}"
                      data-action="set-beat-pod-show-filter" data-show-id="all">
                <span>${esc(allShowsLabel)}</span>
              </button>
              ${defaultShows
                .map(s => {
                  const cnt = episodes.filter(e => e.showId === s.id).length;
                  return `
                    <button type="button" class="pill-btn ${showFilter === s.id ? 'active' : ''}"
                            data-action="set-beat-pod-show-filter" data-show-id="${esc(s.id)}">
                      <span>${esc(s.name)} (${cnt})</span>
                    </button>
                  `;
                })
                .join('')}
            </div>`
          : ''
      }
    </section>
  `;

  if (viewMode === 'date') {
    const filteredEps =
      showFilter === 'all' ? episodes : episodes.filter(ep => ep.showId === showFilter);

    const listBody =
      filteredEps.length === 0
        ? `<section class="card"><div style="font-size:13px;color:var(--text-muted)">No episodes published in the last 7 days for this filter.</div></section>`
        : `<section class="card" style="display:flex;flex-direction:column;gap:10px" data-pod-layout="by-date">
            ${filteredEps.map(ep => renderPodcastEpisodeRowCard(ep, { showPodcastBadge: true })).join('')}
           </section>`;

    return `${headerCard}${listBody}`;
  }

  const groupedHtml = defaultShows
    .map(show => {
      const showEps = episodes
        .filter(e => e.showId === show.id)
        .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

      const showLaunch = buildNativePodcastAppHref({
        appleEpisodeUrl: show.appleShowUrl,
        appleShowUrl: show.appleShowUrl,
        feedUrl: show.feedUrl
      });
      const showTargetAttrs = showLaunch.isExternalHttp ? `target="_blank" rel="noopener noreferrer"` : '';
      const hasShowArt = show.artworkUrl && /^https:\/\//i.test(show.artworkUrl);
      const optShowArt = hasShowArt ? optimizeImageUrlForSlot(show.artworkUrl, 'artwork') : { src: '', fallbackSrc: '' };

      return `
        <section class="card beat-podcast-show-group" data-podcast-group="${esc(show.id)}">
          <div class="card-header" style="margin-bottom:10px">
            <div class="card-header-left">
              <a href="${esc(showLaunch.href)}" ${showTargetAttrs} style="display:inline-flex;text-decoration:none;color:inherit">
                ${
                  hasShowArt
                    ? `<div class="beat-podcast-art-wrap" style="width:44px;height:44px">
                         <img src="${esc(optShowArt.src || show.artworkUrl)}" ${optShowArt.fallbackSrc ? `data-fallback-src="${esc(optShowArt.fallbackSrc)}"` : ''} alt="${esc(show.name)}" width="44" height="44" loading="lazy" decoding="async" />
                       </div>`
                    : `<div class="card-icon-badge" aria-hidden="true">${iconSvg('mic', 17)}</div>`
                }
              </a>
              <div class="card-title-group">
                <div class="card-eyebrow">${renderReporterSourceLinksHtml(show.hosts || show.network || `${activeTeam.nickname} Podcast`)}</div>
                <h3 class="card-title"><a href="${esc(showLaunch.href)}" ${showTargetAttrs} style="color:inherit;text-decoration:none">${esc(show.name)}</a></h3>
              </div>
            </div>
            <a href="${esc(showLaunch.href)}" ${showTargetAttrs} class="source-chip-link">
              <span>${showEps.length} in 7d</span>
              ${iconSvg('externalLink', 10)}
            </a>
          </div>

          ${
            showEps.length === 0
              ? `<div class="subcard-panel" style="font-size:12.5px;color:var(--text-muted);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                   <span>No new episodes published in the past 7 days.</span>
                   <a href="${esc(showLaunch.href)}" ${showTargetAttrs} class="ext-link">Open Show in Podcast App ${iconSvg('externalLink', 11)}</a>
                 </div>`
              : `<div style="display:flex;flex-direction:column;gap:9px">
                   ${showEps.map(ep => renderPodcastEpisodeRowCard(ep, { showPodcastBadge: false })).join('')}
                 </div>`
          }
        </section>
      `;
    })
    .join('');

  return `${headerCard}<div data-pod-layout="by-podcast" style="display:flex;flex-direction:column;gap:12px">${groupedHtml}</div>`;
}

function renderPodcastStudio({
  appData,
  userPrefs = {},
  podDurationMin,
  podFormat,
  podTopicDraft,
  jobStatus,
  sharedAudioPrep = null,
  allEpisodes = [],
  audioState,
  expandedTranscriptIds = new Set(),
  shareToastTargetId = null,
  geminiKeyNotice = '',
  showGeminiKeyGuide = false,
  showPasskeySyncOffer = false,
  passkeyNeedsSecondTap = false,
  passkeyBusy = false
}) {
  const activeEp = audioState?.episode || null;
  const modelInfo = resolveActiveHighQualityModelLabel(appData, userPrefs);
  const waitEst = estimateGenerationWait({
    kind: 'podcast',
    durationMinutes: podDurationMin,
    prefs: userPrefs,
    appData
  });
  const isPodBusy = Boolean(jobStatus?.active && (!jobStatus.kind || jobStatus.kind === 'podcast'));
  const podError = !jobStatus?.active && (!jobStatus?.kind || jobStatus?.kind === 'podcast') ? jobStatus?.error : '';
  const um = appData?.scheduleMatchup?.upcomingMatchup || {};
  const schedPod = Array.isArray(appData?.scheduleMatchup?.schedule) ? appData.scheduleMatchup.schedule : [];
  const umIsFinal = Boolean(um.completed || /\bfinal\b/i.test(String(um.statusDetail || '')));
  const nextUnfinishedPod = umIsFinal
    ? schedPod.find(g => g && !g.isByeWeek && !g.completed) || null
    : null;
  const lastCompletedPod = [...schedPod].reverse().find(g => g && !g.isByeWeek && g.completed) || null;
  const lastCompKoMs = lastCompletedPod?.dateIso ? Date.parse(lastCompletedPod.dateIso) : NaN;
  const isFreshPostGame48h = Number.isFinite(lastCompKoMs) && Date.now() - lastCompKoMs <= 48 * 3_600_000;
  const effNextWk = !umIsFinal ? um.week : nextUnfinishedPod?.week || appData?.meta?.currentWeek || '';
  const effNextOppName = !umIsFinal ? um.oppName : nextUnfinishedPod?.opponent?.name || '';
  const wkLabel = effNextWk ? `Week ${effNextWk}` : `Week ${appData?.meta?.currentWeek || ''}`.trim();
  const oppShort = (effNextOppName || 'Opponent').split(' ').slice(-1)[0] || 'Matchup';
  const activeTeamPod = getActiveTeamConfig();
  const lastOppShort = (lastCompletedPod?.opponent?.name || lastCompletedPod?.opponent?.abbr || '').split(' ').slice(-1)[0] || '';
  const leadPodChip =
    isFreshPostGame48h && lastOppShort
      ? `Week ${lastCompletedPod.week} ${activeTeamPod.nickname} vs. ${lastOppShort} Post-Game Film Recap & Key Takeaways`
      : `${wkLabel} ${activeTeamPod.nickname} vs. ${oppShort}: Balanced Matchup, Spread & Keys for Both Teams`.trim();
  const topicChips = [
    {
      label: isFreshPostGame48h && lastOppShort ? `Wk ${lastCompletedPod.week} ${lastOppShort} Recap` : `${wkLabel} vs ${oppShort}`,
      prompt: leadPodChip
    },
    {
      label: 'Passing & WR Cap',
      prompt: `${activeTeamPod.nickname} Passing Game & Receiver Room: Injury Timeline, Target Share & Cap Math`
    },
    {
      label: 'Pass Rush Check',
      prompt: `${activeTeamPod.nickname} Pass Rush & Defense Reality Check vs. League Benchmarks`
    },
    {
      label: `${activeTeamPod.conference} Seed Odds`,
      prompt: `Calibrated #1 ${activeTeamPod.conference} Seed Odds (${appData?.seasonal?.playoffPicture?.baselineSimulation?.sfOdds?.seed1ByePct ?? 0}%) & Conference Contenders`
    }
  ];

  const isActiveExpanded = Boolean(activeEp && expandedTranscriptIds.has(activeEp.id));
  const activeTurnCount = activeEp?.transcript?.length || 0;
  const isActiveSharedToast = Boolean(activeEp && shareToastTargetId === activeEp.id);

  const isPreparingActiveAudio = Boolean(
    activeEp &&
      (audioState?.isBufferingAudio ||
        (sharedAudioPrep?.active && sharedAudioPrep?.episodeId === activeEp.id))
  );
  const sharedAudioError =
    activeEp &&
    sharedAudioPrep &&
    !sharedAudioPrep.active &&
    sharedAudioPrep.episodeId === activeEp.id
      ? String(sharedAudioPrep.error || '')
      : '';
  const prepPct = Math.max(8, Math.min(99, Math.round(Number(sharedAudioPrep?.percent || 14))));
  const prepElapsedSec = sharedAudioPrep?.startedAtMs
    ? Math.max(0, Math.floor((Date.now() - sharedAudioPrep.startedAtMs) / 1000))
    : 0;

  const activeEyebrow = isPreparingActiveAudio
    ? activeEp?.isSharedImport
      ? 'Preparing Shared Podcast Audio…'
      : 'Preparing Studio Audio…'
    : audioState?.isPlaying
      ? audioState?.usingDeviceSpeech
        ? 'Now Playing • Device Voice'
        : activeEp?.isSharedImport
          ? 'Now Playing • Shared Studio Audio'
          : 'Now Playing • Studio Stereo Audio'
      : activeEp?.isSharedImport && !audioState?.currentTimeSec
        ? 'Shared Podcast Ready to Play'
        : 'Podcast Ready to Play';

  const playBtnLabel = audioState?.isPlaying
    ? 'Pause Podcast'
    : isPreparingActiveAudio
      ? audioState?.isAutoPlayQueued
        ? 'Auto-Play Queued…'
        : 'Play When Ready'
      : activeEp?.isSharedImport && !audioState?.currentTimeSec
        ? 'Play Shared Podcast'
        : 'Play Podcast';

  const sharedAudioPrepHtml = isPreparingActiveAudio
    ? `
      <div class="job-progress-box" data-shared-audio-prep="active" role="status" aria-live="polite" style="margin-bottom:10px">
        <div class="job-progress-head">
          <div class="job-progress-lead">
            <span class="job-spinner-ring" aria-hidden="true"></span>
            <span class="job-wave-bars" aria-hidden="true"><span></span><span></span><span></span><span></span></span>
            <span style="font-weight:800;color:var(--gold-bright);min-width:0">
              ${activeEp?.isSharedImport ? 'Preparing Shared Podcast Audio…' : 'Preparing Podcast Audio…'}
            </span>
          </div>
          <span class="badge badge-gold mono" data-shared-prep-pct>${prepPct}%</span>
        </div>
        <div class="job-progress-step" data-shared-prep-message>
          ${esc(sharedAudioPrep?.message || 'Synthesizing 2-channel Stereo audio for instant playback on your device…')}
        </div>
        <div class="job-progress-subdetail" data-shared-prep-subdetail>
          ${esc(
            audioState?.isAutoPlayQueued
              ? 'Speaker unlocked — playback will start automatically the moment audio reaches 100%.'
              : sharedAudioPrep?.subDetail ||
                  'Tap "Play When Ready" below to start automatically when ready, or tap "Show Transcript" to read now.'
          )}
        </div>
        <div class="job-progress-track" aria-hidden="true">
          <div class="job-progress-fill" data-shared-prep-bar style="width:${prepPct}%"></div>
        </div>
        <div class="job-eta-strip">
          <span class="inline-icon-meta">${iconSvg('clock', 12)}<span>No API key required • Cached on this device once ready</span></span>
          <span class="mono" id="sharedAudioElapsedClock" style="color:var(--gold-bright);font-weight:700">Elapsed ${formatTimeMmSs(prepElapsedSec)}</span>
        </div>
      </div>
    `
    : sharedAudioError
      ? `
        <div class="alert-banner-danger" data-shared-audio-error="true" style="margin-bottom:10px;flex-direction:column;align-items:flex-start;gap:8px">
          <div style="display:flex;align-items:flex-start;gap:7px">
            ${iconSvg('alert', 14)}
            <span>${esc(sharedAudioError)}</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn-secondary" data-action="retry-shared-audio" data-episode-id="${esc(activeEp.id)}" style="font-size:11.5px;padding:5px 10px">
              ${iconSvg('reset', 12)}
              <span>Retry Studio Audio</span>
            </button>
            <button type="button" class="btn-ghost" data-action="play-device-voice" data-episode-id="${esc(activeEp.id)}" style="font-size:11.5px;padding:5px 10px">
              ${iconSvg('play', 12)}
              <span>Listen Now (Device Voice)</span>
            </button>
          </div>
        </div>
      `
      : '';

  const readyOrPlayingCardHtml = activeEp
    ? `
      <section class="card temporal-highlight" data-episode-card="${esc(activeEp.id)}" data-podcast-ready-card="${esc(activeEp.id)}" ${activeEp.isSharedImport ? 'data-shared-podcast-hero="true"' : ''}>
        <div class="card-header" style="margin-bottom:8px">
          <div class="card-header-left">
            <div class="card-icon-badge temporal" aria-hidden="true">${iconSvg(audioState?.isPlaying ? 'audio' : isPreparingActiveAudio ? 'mic' : 'check', 18)}</div>
            <div class="card-title-group">
              <div class="card-eyebrow">${esc(activeEyebrow)}</div>
              <h3 class="card-title">${esc(activeEp.title)}</h3>
            </div>
          </div>
          <span class="badge badge-gold mono">${formatTimeMmSs(audioState.currentTimeSec)} / ${formatTimeMmSs(audioState.durationSec || activeEp.durationSec)}</span>
        </div>

        <div style="font-size:12px;color:var(--text-secondary);margin-bottom:10px">
          ${
            activeEp.isSharedImport
              ? `Shared by <strong>${esc(activeEp.createdBy || getActiveTeamConfig().brandName)}</strong> • ${esc(activeEp.format || 'Two-Host Analytical Banter')} • No API key needed to listen`
              : `${esc(activeEp.format || 'Two-Host Analytical Banter')} • ${esc(activeEp.presetLabel || 'Studio Pod')} • Created by ${esc(activeEp.createdBy || getActiveTeamConfig().brandName)}`
          }
        </div>

        ${sharedAudioPrepHtml}
        ${renderSourceChips(activeEp.sourceLinks || [])}

        <div class="podcast-action-row" style="margin-top:${(activeEp.sourceLinks || []).length > 0 ? '8px' : '0'}">
          <button type="button" class="btn-primary" data-action="play-episode" data-episode-id="${esc(activeEp.id)}">
            ${iconSvg(audioState?.isPlaying ? 'pause' : audioState?.isAutoPlayQueued ? 'audio' : 'play', 14)}
            <span>${esc(playBtnLabel)}</span>
          </button>

          <div class="podcast-secondary-actions">
            ${
              activeTurnCount > 0
                ? `<button type="button" class="btn-ghost" data-action="toggle-podcast-transcript" data-episode-id="${esc(activeEp.id)}" aria-expanded="${isActiveExpanded ? 'true' : 'false'}">
                     ${iconSvg('transcript', 13)}
                     <span>${isActiveExpanded ? 'Hide Transcript' : `Show Transcript (${activeTurnCount})`}</span>
                   </button>`
                : ''
            }
            <button type="button" class="icon-btn share-action-btn" data-action="share-podcast" data-episode-id="${esc(activeEp.id)}" aria-label="Share podcast link" title="Share link to play on ${esc(getActiveTeamConfig().domain)}">
              ${iconSvg(isActiveSharedToast ? 'check' : 'share', 14)}
              <span>${isActiveSharedToast ? 'Link Copied' : 'Share'}</span>
            </button>
            ${
              hasCachedEpisodeAudioSync(activeEp.id)
                ? `<button type="button" class="icon-btn share-action-btn" data-action="share-podcast-audio" data-episode-id="${esc(activeEp.id)}" aria-label="Send podcast MP3 audio file" title="Send compact MP3 studio audio file via iMessage, AirDrop, or Download">
                     ${iconSvg('audio', 13)}
                     <span>MP3</span>
                   </button>`
                : ''
            }
            <button type="button" class="icon-btn share-action-btn danger-action-btn" data-action="delete-podcast" data-episode-id="${esc(activeEp.id)}" aria-label="Delete podcast" title="Delete podcast">
              ${iconSvg('trash', 13)}
              <span>Delete</span>
            </button>
          </div>
        </div>

        ${isActiveExpanded ? renderTranscriptTurnsList(activeEp, audioState.activeTurnIdx) : ''}
      </section>
    `
    : '';

  return `
    ${readyOrPlayingCardHtml}

    <!-- On-Demand Autopodcast Generator -->
    <section class="card" data-podcast-generator-card>
      <div class="card-header">
        <div class="card-header-left">
          <div class="card-icon-badge" aria-hidden="true">${iconSvg('mic', 18)}</div>
          <div class="card-title-group">
            ${activeEp?.isSharedImport ? `<div class="card-eyebrow">Create New Episode</div>` : ''}
            <h2 class="card-title">${activeEp?.isSharedImport ? 'Create Your Own Auto Podcast' : 'Auto Podcast'}</h2>
          </div>
        </div>
        <button type="button" class="btn-ghost" data-action="open-settings" title="Change Host Format in Settings" style="font-size:11px;padding:4px 8px">
          ${iconSvg('settings', 12)}
          <span>${podFormat === 'solo' ? 'Solo Host' : 'Two-Host'}</span>
        </button>
      </div>

      ${renderGeminiConnectionStatusCard(userPrefs, modelInfo, geminiKeyNotice, showGeminiKeyGuide, {
        hasSharedItemAbove: Boolean(activeEp?.isSharedImport),
        showPasskeySyncOffer,
        passkeyNeedsSecondTap,
        passkeyBusy
      })}

      <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
        <label for="podDurationSlider" style="font-size:12px;color:var(--text-secondary);font-weight:700" class="mono">Length</label>
        <input type="range" id="podDurationSlider" min="2" max="20" step="1" value="${Number(podDurationMin)}" style="flex:1" aria-label="Custom Podcast Duration Minutes" />
        <span class="badge badge-gold mono" id="podDurationBadge">${podDurationMin} min</span>
      </div>

      <div class="sub-label" style="margin-bottom:6px">Topic</div>
      <div class="pill-bar" style="margin-bottom:8px">
        ${topicChips
          .map(
            t => `
          <button type="button" class="btn-ghost" style="flex-shrink:0" data-action="fill-pod-topic" data-topic="${esc(t.prompt)}">
            ${iconSvg('plus', 12)}
            <span>${esc(t.label)}</span>
          </button>
        `
          )
          .join('')}
      </div>

      <textarea id="podTopicInput" class="textarea-input" rows="3" style="margin-bottom:10px"
                placeholder="${esc(`e.g., ${getActiveTeamConfig().nickname} offense vs. two-high shells, or ${Number(appData?.meta?.seasonYear || 2026) + 1} cap flexibility`)}"
                aria-label="Podcast Topic">${esc(podTopicDraft)}</textarea>

      ${
        isPodBusy
          ? renderJobProcessingBanner({ jobStatus, waitEst, modelInfo, isPodcast: true })
          : `<div class="est-wait-hint" data-est-wait-preview="podcast">
               <span class="inline-icon-meta">${iconSvg('clock', 12)}<span>${esc(waitEst.summaryText)}</span></span>
             </div>`
      }
      ${
        podError
          ? `<div class="alert-banner-danger" style="margin-bottom:10px">${iconSvg('alert', 14)}<span>${esc(podError)}</span></div>`
          : ''
      }

      <button type="button" class="btn-primary" style="width:100%" data-action="generate-autopodcast" ${isPodBusy ? 'disabled' : ''}>
        ${isPodBusy ? iconSvg('loader', 15, 'btn-spin-icon') : iconSvg('mic', 15)}
        <span>${isPodBusy ? `Creating ${podDurationMin}-Min Podcast…` : `Generate ${podDurationMin}-Min Podcast`}</span>
      </button>
    </section>

    <!-- Audio Briefing Library -->
    ${(() => {
      // Avoid duplicating the active hero episode card directly underneath in Saved Episodes
      const libraryEpisodes = activeEp?.id ? allEpisodes.filter(ep => ep.id !== activeEp.id) : allEpisodes;
      return `
    <section class="card" data-podcast-library-section>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:9px">
        <h3 class="card-title">Saved Episodes (${allEpisodes.length})</h3>
        ${activeEp?.id ? `<span class="mono" style="font-size:11px;color:var(--text-muted)">1 active above</span>` : ''}
      </div>

      ${
        libraryEpisodes.length === 0
          ? `<div class="subcard-panel" style="font-size:12.5px;color:var(--text-muted)">
               ${activeEp?.id ? 'Active episode is loaded above. Generate another topic anytime.' : 'No saved episodes yet.'}
             </div>`
          : `<div style="display:flex;flex-direction:column;gap:8px">
              ${libraryEpisodes
                .map(ep => {
                  const isCurrent = activeEp?.id === ep.id;
                  const isPlayingNow = isCurrent && audioState?.isPlaying;
                  const turnCnt = ep.transcript?.length || 0;
                  const isCardTranscriptExpanded = expandedTranscriptIds.has(ep.id);
                  const isCopied = shareToastTargetId === ep.id;
                  const epVisual = resolveAudioEpisodeVisual(ep, { rosterPlayers: appData?.roster?.players || [] });
                  const epAccentHtml =
                    epVisual.players.length > 0 || epVisual.opponent
                      ? `<div class="episode-visual-accents">
                          ${epVisual.players.length ? renderAvatarStackHtml(epVisual.players, 24, 2) : ''}
                          ${epVisual.opponent ? renderTeamLogoHtml(epVisual.opponent.abbr, '', 22) : ''}
                        </div>`
                      : '';
                  return `
                    <div class="brief-card" data-episode-card="${esc(ep.id)}" style="border-color:${isCurrent ? 'var(--gold)' : 'var(--border-subtle)'}">
                      <div class="episode-row-head">
                        <div class="studio-cover-art" aria-hidden="true">
                          ${iconSvg('mic', 17)}
                          <span class="studio-wave-bars">
                            <span style="height:${isPlayingNow ? '9px' : '4px'}"></span>
                            <span style="height:${isPlayingNow ? '5px' : '9px'}"></span>
                            <span style="height:10px"></span>
                            <span style="height:${isPlayingNow ? '8px' : '5px'}"></span>
                            <span style="height:6px"></span>
                          </span>
                        </div>
                        <div style="min-width:0;flex:1;display:flex;flex-direction:column;gap:4px">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                            <span class="badge badge-positive">${esc(ep.presetLabel || ep.format)}</span>
                            <span class="mono" style="font-size:11px;color:var(--text-muted)">
                              ${formatTimeMmSs(ep.durationSec)} • ${esc(ep.createdBy)} • ${formatRelativeAge(ep.createdAt)}
                            </span>
                          </div>
                          <div style="font-weight:800;font-size:14px">${esc(ep.title)}</div>
                          <div style="font-size:12px;color:var(--text-secondary)">${esc(ep.topic)}</div>
                        </div>
                        ${epAccentHtml}
                      </div>
                      ${renderSourceChips(ep.sourceLinks || [])}
                      <div class="podcast-action-row" style="margin-top:4px">
                        <div class="podcast-secondary-actions">
                          <button type="button" class="icon-btn share-action-btn" data-action="share-podcast" data-episode-id="${esc(ep.id)}" aria-label="Share ${esc(ep.title)}" title="Share link to play on ${esc(getActiveTeamConfig().domain)}">
                            ${iconSvg(isCopied ? 'check' : 'share', 13)}
                            <span>${isCopied ? 'Link Copied' : 'Share'}</span>
                          </button>
                          ${
                            hasCachedEpisodeAudioSync(ep.id)
                              ? `<button type="button" class="icon-btn share-action-btn" data-action="share-podcast-audio" data-episode-id="${esc(ep.id)}" aria-label="Send MP3 audio file for ${esc(ep.title)}" title="Send compact MP3 studio audio file via iMessage, AirDrop, or Download">
                                   ${iconSvg('audio', 13)}
                                   <span>MP3</span>
                                 </button>`
                              : ''
                          }
                          ${
                            turnCnt > 0
                              ? `<button type="button" class="btn-ghost" data-action="toggle-podcast-transcript" data-episode-id="${esc(ep.id)}" aria-expanded="${isCardTranscriptExpanded ? 'true' : 'false'}">
                                   ${iconSvg('transcript', 12)}
                                   <span>${isCardTranscriptExpanded ? 'Hide Transcript' : 'Transcript'}</span>
                                 </button>`
                              : ''
                          }
                          <button type="button" class="icon-btn share-action-btn danger-action-btn" data-action="delete-podcast" data-episode-id="${esc(ep.id)}" aria-label="Delete ${esc(ep.title)}" title="Delete podcast">
                            ${iconSvg('trash', 13)}
                            <span>Delete</span>
                          </button>
                        </div>
                        <button type="button" class="btn-primary" data-action="play-episode" data-episode-id="${esc(ep.id)}">
                          ${iconSvg(isPlayingNow ? 'pause' : 'play', 13)}
                          <span>${isPlayingNow ? 'Pause' : isCurrent ? 'Play Ready' : 'Play Episode'}</span>
                        </button>
                      </div>
                      ${
                        isCardTranscriptExpanded && !isCurrent
                          ? renderTranscriptTurnsList(ep, -1)
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')}
            </div>`
      }
    </section>
    `;
    })()}
  `;
}

function renderDeepAnalysisRunner({
  appData,
  userPrefs = {},
  analysisPromptDraft,
  jobStatus,
  sharedAnalysisHighlightId = null,
  allAnalyses = [],
  shareToastTargetId = null,
  geminiKeyNotice = '',
  showGeminiKeyGuide = false,
  showPasskeySyncOffer = false,
  passkeyNeedsSecondTap = false,
  passkeyBusy = false
}) {
  const modelInfo = resolveActiveHighQualityModelLabel(appData, userPrefs);
  const analysisMode = userPrefs?.analysisMode === 'deep' ? 'deep' : 'fast';
  const waitEst = estimateGenerationWait({ kind: 'analysis', mode: analysisMode, prefs: userPrefs, appData });
  const isAnalysisBusy = Boolean(jobStatus?.active && (!jobStatus.kind || jobStatus.kind === 'analysis'));
  const analysisError =
    !jobStatus?.active && (!jobStatus?.kind || jobStatus?.kind === 'analysis') ? jobStatus?.error : '';
  const um = appData?.scheduleMatchup?.upcomingMatchup || {};
  const schedAn = Array.isArray(appData?.scheduleMatchup?.schedule) ? appData.scheduleMatchup.schedule : [];
  const umAnDone = Boolean(um.completed || /\bfinal\b/i.test(String(um.statusDetail || '')));
  const nextUnfinishedAn = umAnDone
    ? schedAn.find(g => g && !g.isByeWeek && !g.completed) || null
    : null;
  const lastCompletedAn = [...schedAn].reverse().find(g => g && !g.isByeWeek && g.completed) || null;
  const lastAnKoMs = lastCompletedAn?.dateIso ? Date.parse(lastCompletedAn.dateIso) : NaN;
  const isAnPostGame48h = Number.isFinite(lastAnKoMs) && Date.now() - lastAnKoMs <= 48 * 3_600_000;
  const effAnWk = !umAnDone ? um.week : nextUnfinishedAn?.week || '';
  const effAnOpp = !umAnDone ? um.oppName : nextUnfinishedAn?.opponent?.name || '';
  const wkLabel = effAnWk ? `Week ${effAnWk}` : 'upcoming';
  const oppLabel = effAnOpp || 'opponent';
  const activeTeamAnalysis = getActiveTeamConfig();
  const leadAnalysisPrompt =
    isAnPostGame48h && lastCompletedAn?.opponent?.name
      ? `Week ${lastCompletedAn.week} ${activeTeamAnalysis.nickname} vs. ${lastCompletedAn.opponent.name} post-game breakdown: film takeaways, EPA/unit shifts & Week ${effAnWk || 'next'} outlook`
      : `Balanced ${wkLabel} ${activeTeamAnalysis.nickname} vs. ${oppLabel} scouting breakdown: unit edges, vulnerabilities & paths to win for both teams`;
  const quickPrompts = [
    {
      label: isAnPostGame48h && lastCompletedAn?.opponent?.name ? `Wk ${lastCompletedAn.week} Film Recap` : `${wkLabel} Matchup Keys`,
      prompt: leadAnalysisPrompt
    },
    {
      label: 'Playmakers & Cap',
      prompt: `Deep dive on ${activeTeamAnalysis.nickname} offensive playmakers: active depth, IR/Out timelines, target share & 2027 cap math`
    },
    {
      label: 'Trade & Draft Needs',
      prompt: `Assess ${activeTeamAnalysis.nickname} 2026 trade & roster needs, realistic targets, draft capital & multi-year OverTheCap flexibility`
    },
    {
      label: 'Defense & ST Check',
      prompt: `Honest league-wide check on ${activeTeamAnalysis.nickname} pass rush, pass defense & special teams vs. ${activeTeamAnalysis.conference} contenders`
    }
  ];

  const sharedHeroReport = sharedAnalysisHighlightId
    ? allAnalyses.find(r => r.id === sharedAnalysisHighlightId) || null
    : null;
  const isHeroCopied = Boolean(sharedHeroReport && shareToastTargetId === sharedHeroReport.id);

  const sharedHeroReportHtml = sharedHeroReport
    ? `
      <section class="card temporal-highlight" data-shared-analysis-hero="${esc(sharedHeroReport.id)}">
        <div class="card-header" style="margin-bottom:8px">
          <div class="card-header-left">
            <div class="card-icon-badge temporal" aria-hidden="true">${iconSvg('sparkles', 18)}</div>
            <div class="card-title-group">
              <div class="card-eyebrow">Shared Scouting &amp; Cap Report • By ${esc(sharedHeroReport.createdBy || getActiveTeamConfig().brandName)}</div>
              <h3 class="card-title">${esc(sharedHeroReport.title)}</h3>
            </div>
          </div>
          <button type="button" class="icon-btn share-action-btn" data-action="share-analysis" data-analysis-id="${esc(sharedHeroReport.id)}" aria-label="Share analysis link">
            ${iconSvg(isHeroCopied ? 'check' : 'share', 13)}
            <span>${isHeroCopied ? 'Link Copied' : 'Share'}</span>
          </button>
        </div>
        ${renderMarkdownSafe(sharedHeroReport.markdown)}
        <div style="border-top:1px solid var(--border-subtle);padding-top:6px;margin-top:8px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span style="font-size:11px;color:var(--text-muted)">Sources:</span>
          ${renderSourceChips(sharedHeroReport.sourcesCited || [])}
        </div>
      </section>
    `
    : '';

  return `
    ${sharedHeroReportHtml}

    <section class="card">
      <div class="card-header">
        <div class="card-header-left">
          <div class="card-icon-badge" aria-hidden="true">${iconSvg('sparkles', 18)}</div>
          <div class="card-title-group">
            ${sharedHeroReport ? `<div class="card-eyebrow">Run Custom Analysis</div>` : ''}
            <h2 class="card-title">${sharedHeroReport ? 'Run Your Own Scouting &amp; Cap Analysis' : 'Scouting &amp; Cap Analysis'}</h2>
          </div>
        </div>
      </div>

      ${renderGeminiConnectionStatusCard(userPrefs, modelInfo, geminiKeyNotice, showGeminiKeyGuide, {
        hasSharedItemAbove: Boolean(sharedHeroReport),
        showPasskeySyncOffer,
        passkeyNeedsSecondTap,
        passkeyBusy
      })}

      <div class="pill-bar" style="margin-bottom:8px">
        ${quickPrompts
          .map(
            p => `
          <button type="button" class="btn-ghost" style="flex-shrink:0" data-action="fill-analysis-prompt" data-prompt="${esc(p.prompt)}">
            ${iconSvg('plus', 12)}
            <span>${esc(p.label)}</span>
          </button>
        `
          )
          .join('')}
      </div>

      <textarea id="analysisPromptInput" class="textarea-input" rows="3" style="margin-bottom:10px"
                placeholder="Ask any nuanced ${esc(getActiveTeamConfig().nickname)} position room, film, EPA, injury, cap, trade, or draft question…"
                aria-label="Deep Analysis Question">${esc(analysisPromptDraft)}</textarea>

      ${
        isAnalysisBusy
          ? renderAnalysisLiveBox({ jobStatus, waitEst })
          : `<div class="est-wait-hint est-wait-analysis-bar" data-est-wait-preview="analysis">
               <span class="inline-icon-meta">${iconSvg('clock', 12)}<span data-analysis-est-text>${esc(waitEst.summaryText)}</span></span>
               <div class="analysis-mode-pill" role="group" aria-label="Analysis speed and depth mode" data-analysis-mode-toggle>
                 <button type="button"
                         class="analysis-mode-opt ${analysisMode === 'fast' ? 'active' : ''}"
                         data-action="set-analysis-mode"
                         data-analysis-mode="fast"
                         aria-pressed="${analysisMode === 'fast' ? 'true' : 'false'}"
                         title="Fast streaming analysis (~5–14 sec)">Fast</button>
                 <button type="button"
                         class="analysis-mode-opt ${analysisMode === 'deep' ? 'active' : ''}"
                         data-action="set-analysis-mode"
                         data-analysis-mode="deep"
                         aria-pressed="${analysisMode === 'deep' ? 'true' : 'false'}"
                         title="Deep high-thinking analysis + live web search (~18–35 sec)">Deep</button>
               </div>
             </div>`
      }
      ${
        analysisError
          ? `<div class="alert-banner-danger" style="margin-bottom:10px">${iconSvg('alert', 14)}<span>${esc(analysisError)}</span></div>`
          : ''
      }

      <button type="button" class="btn-primary" style="width:100%" data-action="run-deep-analysis" ${isAnalysisBusy ? 'disabled' : ''}>
        ${isAnalysisBusy ? iconSvg('loader', 15, 'btn-spin-icon') : iconSvg('sparkles', 15)}
        <span data-analysis-run-label>${
          isAnalysisBusy
            ? analysisMode === 'deep'
              ? 'Running Deep Analysis…'
              : 'Analyzing…'
            : analysisMode === 'deep'
              ? 'Run Deep Analysis'
              : 'Run Analysis'
        }</span>
      </button>
    </section>

    ${(() => {
      const libraryAnalyses = sharedHeroReport?.id ? allAnalyses.filter(r => r.id !== sharedHeroReport.id) : allAnalyses;
      return `
    <section class="card" data-analysis-library-section>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <h3 class="card-title">Saved Reports (${allAnalyses.length})</h3>
        ${sharedHeroReport?.id ? `<span class="mono" style="font-size:11px;color:var(--text-muted)">1 highlighted above</span>` : ''}
      </div>

      ${
        libraryAnalyses.length === 0
          ? `<div class="subcard-panel" style="font-size:12.5px;color:var(--text-muted)">
               ${sharedHeroReport?.id ? 'Shared report is displayed above.' : 'No saved reports yet.'}
             </div>`
          : `<div style="display:flex;flex-direction:column;gap:10px">
              ${libraryAnalyses
                .map(rep => {
                  const isCopied = shareToastTargetId === rep.id;
                  return `
                    <article class="brief-card" data-analysis-card="${esc(rep.id)}">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                        <span class="badge badge-gold">${esc(rep.category)}</span>
                        <div class="podcast-secondary-actions">
                          <span class="mono" style="font-size:11px;color:var(--text-muted)">By ${esc(rep.createdBy)} • ${formatRelativeAge(rep.createdAt)}</span>
                          <button type="button" class="icon-btn share-action-btn" data-action="share-analysis" data-analysis-id="${esc(rep.id)}" aria-label="Share analysis link" title="Share link on ${esc(getActiveTeamConfig().domain)}">
                            ${iconSvg(isCopied ? 'check' : 'share', 13)}
                            <span>${isCopied ? 'Link Copied' : 'Share'}</span>
                          </button>
                          <button type="button" class="icon-btn share-action-btn danger-action-btn" data-action="delete-analysis" data-analysis-id="${esc(rep.id)}" aria-label="Delete ${esc(rep.title)}" title="Delete report">
                            ${iconSvg('trash', 13)}
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                      <h4 style="margin:2px 0;font-size:14.5px">${esc(rep.title)}</h4>
                      <div class="analysis-report-body" data-analysis-card-body="${esc(rep.id)}">${renderMarkdownSafe(rep.markdown)}</div>
                      <div style="border-top:1px solid var(--border-subtle);padding-top:6px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                        <span style="font-size:11px;color:var(--text-muted)">Sources:</span>
                        ${renderSourceChips(rep.sourcesCited || [])}
                      </div>
                    </article>
                  `;
                })
                .join('')}
            </div>`
      }
    </section>
    `;
    })()}
  `;
}
