/**
 * Main Application Controller for 49ers Faithful (https://49ers.joshal.com)
 */

import {
  applyTeamThemeToDocument,
  getActiveTeamConfig,
  hasCrossOpponentCoachLeak,
  hasCrossTeam49ersLeak,
  isNflHubMode,
  resolveTeamFromHostname,
  setActiveTeamConfig
} from './config/teamRegistry.js';
import {
  applyCrossTeamBackButtonToDocument,
  buildCrossTeamLinkAttrs,
  clearStoredCrossTeamReturn,
  getActiveCrossTeamReturnState,
  initCrossTeamReturnState,
  parseIncomingDeepLinkRoute,
  registerPeerDirectoryForCrossLinks,
  setCurrentNavigationContext
} from './services/crossTeamLinkService.js';

const RUNNING_APP_ASSET_VERSION = '289';

const ACTIVE_TEAM =
  typeof window !== 'undefined' && window.location
    ? setActiveTeamConfig(
        window.__ACTIVE_TEAM_SLUG__ ||
          resolveTeamFromHostname(window.location.hostname, window.location.search)
      )
    : getActiveTeamConfig();
const INITIAL_DEEP_LINK_ROUTE =
  typeof window !== 'undefined' && window.location
    ? parseIncomingDeepLinkRoute(window.location.search)
    : { hasRoute: false };
if (typeof document !== 'undefined') {
  applyTeamThemeToDocument(ACTIVE_TEAM);
  const crossReturn = initCrossTeamReturnState({
    locationLike: window.location,
    historyLike: window.history,
    activeTeam: ACTIVE_TEAM
  });
  applyCrossTeamBackButtonToDocument(ACTIVE_TEAM, crossReturn, {
    locationLike: window.location
  });
  try {
    if (
      isNflHubMode() &&
      (window.navigator?.standalone === true ||
        window.matchMedia?.('(display-mode: standalone)')?.matches ||
        window.matchMedia?.('(display-mode: fullscreen)')?.matches ||
        window.matchMedia?.('(display-mode: minimal-ui)')?.matches)
    ) {
      window.sessionStorage?.setItem('nfl_hub_standalone_session_v1', '1');
    }
  } catch {}
}

import {
  ALL_DASHBOARD_BLOCKS,
  evaluateSeasonState,
  resolveHomeDashboardState
} from './engine/seasonStateMachine.js';
import { simulateCapScenario, formatCompactDollars } from './engine/capSimulator.js';
import {
  runPlayoffMonteCarlo,
  getRecommendedPlayoffIterations,
  evaluateSingleRootingGame,
  isNeutralRivalClashRow,
  buildOtherConferenceSimulatorConfig
} from './engine/playoffMonteCarlo.js';
import { filterNewsByUserPrefs } from './engine/antiFluffFilter.js';
import {
  canonicalOpponentHealthSnapshotKey,
  reconcileRosterAndHealthWithNews
} from './engine/injuryProbabilityModel.js';
import {
  is49ersGameLiveWindow,
  isCompletedGameAvailabilityCluster,
  isActiveInGameAvailabilityCluster,
  resolveGameNewsContext,
  sortNewsWithBreakingPriority,
  filterOutCompletedGameAvailabilityItems
} from './engine/breakingClassifier.js';
import { PodcastAudioController, formatTimeMmSs } from './components/audioPlayer.js';
import {
  loadAll49ersData,
  fetchFresherUpstreamData,
  persistLiveBootSnapshot,
  dedupeRawStreamAtomically,
  hydrateLiveMultiSourceBeatWire,
  LIVE_WIRE_SOURCE_LABELS,
  hydrateLiveEspnOverlay,
  triggerPendingRootingGuideRefresh,
  hydrateLive49ersPodcasts,
  fetchGamecastForGame,
  fetchLiveSituationFingerprint,
  getCachedGamecastModel,
  syncGamecastScoresBackToAppData,
  loadUserPrefs,
  saveUserPrefs
} from './services/dataService.js';
import { hydrateLiveStatsAndRankingsOverlay } from './services/liveStatsService.js';
import {
  isNumericEspnGameId,
  resolveGamecastGamesList
} from './engine/gamecastEngine.js';
import {
  SHARED_GEMINI_KEY_STORAGE_KEY,
  appendSharedKeyHandoffToUrl,
  enablePasskeyKeySync,
  isEligibleE2eeSyncPasscode,
  isPasskeyPrfPotentiallySupported,
  loadCachedPasskeyVaultKeys,
  publishSharedGeminiApiKey,
  publishClearedSharedGeminiApiKey,
  readSameOriginSharedGeminiKey,
  syncPrefsWithSharedGeminiKeyVault,
  unlockAndSyncWithPasskey
} from './services/sharedApiKeyStore.js';
import {
  PODCAST_PIPELINE_STAGES,
  ANALYSIS_PIPELINE_STAGES,
  fetchSharedWorkerFeed,
  runOnDemandDeepAnalysis,
  generateOnDemandAutopodcast,
  synthesizeMissingEpisodeAudio,
  estimateGenerationWait,
  resolveActiveHighQualityModelLabel,
  verifyGeminiApiKey,
  checkAndAutoUpdateBestGeminiModel,
  hydrateCachedDailyMatchupIntel,
  hydrateDailyMatchupIntelFromSharedKv,
  shouldTriggerDailyMatchupIntelRefresh,
  refreshDailyMatchupIntelIfDue,
  clearDailyMatchupIntelAttemptLock,
  hydrateCachedDailyTopNewsBrief,
  hydrateDailyTopNewsBriefFromSharedKv,
  mergeDailyTopNewsBriefOnUpstreamRefresh,
  shouldTriggerDailyTopNewsBriefRefresh,
  refreshDailyTopNewsBriefIfDue,
  clearDailyNewsBriefAttemptLock,
  resolveReadOnlyPlatformApiBase
} from './services/aiWorkerClient.js';
import {
  deleteEpisodeAudioBlob,
  exportEpisodeShareableAudioFile
} from './services/podcastAudioStore.js';
import {
  buildShareablePodcastUrl,
  buildShareableAnalysisUrl,
  extractIncomingSharedRoute,
  shareItemNatively,
  shareAudioFileNatively
} from './services/shareService.js';

import {
  resolveNflTeamMeta,
  getRemoteTeamSheetThemeVars,
  findPlayerInTeamRoster,
  buildOpponentSeedPlayer,
  mergeRemoteAndLocalOpponentPlayer,
  fetchRemoteTeamBundle,
  getCachedRemoteTeamBundle,
  clearRemoteTeamCache
} from './services/remoteTeamDossierService.js';

import {
  esc,
  formatRelativeAge,
  rankBadgeClass,
  renderMarkdownSafe,
  renderTeamLogoHtml,
  renderPlayerAvatarHtml,
  renderMiniMeterHtml,
  registerRosterPlayersForInlineLinks
} from './views/uiHelpers.js';
import { getJargonEntry } from './engine/jargonGlossary.js';
import {
  isAllowedInlineVideoStreamUrl,
  resolveIosStandaloneExternalVideoBreakoutUrl,
  sanitizeExternalUrl
} from './engine/linkIntegrity.js';
import {
  BIG_BOARD_SORT_FIELDS,
  parseBigBoardUrlParams,
  buildBigBoardUrlSearch,
  normalizeBigBoardLens,
  normalizeBigBoardSort
} from './engine/draftBigBoardEngine.js';
import { resolveLeaderboardModalModel, TEAM_STAT_UNITS_SCHEMA } from './engine/statsLeaderboardEngine.js';
import { iconSvg } from './views/icons.js';
import { renderHomeDashboardHtml } from './views/homeView.js';
import {
  isYouTubeVideoKnownBlocked,
  markYouTubeVideoBlocked,
  renderNewsViewHtml,
  renderVideoEmbedOrFacade,
  VALID_NEWS_CATEGORIES
} from './views/newsView.js';
import { renderRosterCapViewHtml, ROSTER_SORT_FIELDS, normalizeRosterSort } from './views/rosterCapView.js';
import { renderPlayerDossierSheetHtml } from './views/playerSheetView.js';
import {
  renderSeasonMatchupViewHtml,
  renderRootingGameImpactLineHtml
} from './views/seasonMatchupView.js';
import { renderAudioAiViewHtml } from './views/audioAiView.js';
import {
  computeGmCapPresetMoves,
  computePlayoffScenarioPreset
} from './components/uxVisuals.js';
import {
  renderSettingsSheetHtml,
  renderUniversalSearchSheetHtml,
  renderUniversalSearchResultsHtml,
  renderUniversalSearchScopeBarHtml
} from './views/settingsArchiveView.js';
import {
  normalizeNewsSortMode,
  computeCatchUpState,
  urlBase64ToUint8Array,
  evaluatePushSupportStatus,
  runUniversalSearch,
  normalizeSearchText,
  stripVolatileRelativeTimesFromHtml,
  extractNewsFeedSnapshotFromHtml,
  evaluateNewsBackgroundUpdate,
  computeScrollAnchorTargetY,
  formatVideoDurationDisplay
} from './engine/digestExperienceEngine.js';

const RECENT_SEARCHES_KEY = ACTIVE_TEAM.storageKeys?.recentSearches || '49ers_faithful_recent_searches_v1';

function loadRecentSearches() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_SEARCHES_KEY) || '[]');
    return Array.isArray(raw) ? raw.map(s => String(s || '').trim()).filter(Boolean).slice(0, 6) : [];
  } catch {
    return [];
  }
}

function saveRecentSearchTerm(term = '') {
  const clean = String(term || '').trim();
  if (!clean || clean.length < 2) return;
  const norm = clean.toLowerCase();
  const next = [clean, ...(state.recentSearches || []).filter(t => t.toLowerCase() !== norm)].slice(0, 6);
  state.recentSearches = next;
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {}
}

function clearRecentSearchTerms() {
  state.recentSearches = [];
  try {
    localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {}
}

let lastMeasuredHeaderHomeMode = null;
let headerHeightRafId = null;
function syncTopHeaderHeight({ force = false } = {}) {
  if (typeof document === 'undefined') return;
  const isHomeMode = (state?.activeNavTab || 'home') === 'home';
  if (!force && lastMeasuredHeaderHomeMode === isHomeMode) return;
  const measure = () => {
    headerHeightRafId = null;
    const headerEl = document.querySelector('.top-header');
    if (!headerEl) return;
    const h = Math.ceil(headerEl.getBoundingClientRect().height || 0);
    if (h > 24) {
      lastMeasuredHeaderHomeMode = (state?.activeNavTab || 'home') === 'home';
      document.documentElement.style.setProperty('--top-header-h', `${h}px`);
    }
  };
  if (typeof requestAnimationFrame === 'function') {
    if (headerHeightRafId) return;
    headerHeightRafId = requestAnimationFrame(measure);
  } else {
    measure();
  }
}

function yieldToMainThread() {
  if (typeof globalThis?.scheduler?.yield === 'function') {
    return globalThis.scheduler.yield().catch(() => {});
  }
  return new Promise(resolve => setTimeout(resolve, 0));
}

let deferredBootSnapTimerId = null;
function schedulePersistLiveBootSnapshotIdle(appData) {
  if (!appData) return;
  if (deferredBootSnapTimerId) {
    clearTimeout(deferredBootSnapTimerId);
    deferredBootSnapTimerId = null;
  }
  const run = () => {
    deferredBootSnapTimerId = null;
    if (state.appData !== appData) return;
    try {
      persistLiveBootSnapshot(appData);
    } catch {}
  };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(run, { timeout: 1400 });
  } else {
    deferredBootSnapTimerId = setTimeout(run, 180);
  }
}

// Pointer-active guard & coalesced background render scheduler:
// Guarantees background async hydrations NEVER replace `#mainView` / `#sheetBody` innerHTML
// between `pointerdown`/`touchstart` and iOS Safari's synthesized `click` (80–300ms after `pointerup`),
// or during active momentum scrolling — eliminating swallowed first-clicks on startup!
let isPointerInteractionActive = false;
let lastUserInteractionMs = 0;
let postPointerClickGraceUntilMs = 0;
let lastScrollEventMs = 0;
let pointerSafetyTimerId = null;
let bgRenderFlushTimerId = null;
let bgRenderRafId = null;
const pendingBgRender = { main: false, sheet: false, preserveSheetScroll: true, forceNewsApply: false };

function markPointerInteractionStart() {
  isPointerInteractionActive = true;
  lastUserInteractionMs = Date.now();
  postPointerClickGraceUntilMs = 0;
  if (pointerSafetyTimerId) clearTimeout(pointerSafetyTimerId);
  pointerSafetyTimerId = setTimeout(() => {
    isPointerInteractionActive = false;
    pointerSafetyTimerId = null;
    if (pendingBgRender.main || pendingBgRender.sheet) {
      schedulePendingBgRenderFlush(40);
    }
  }, 1500);
}

function markPointerInteractionEnd(delayFlushMs = 340) {
  const now = Date.now();
  lastUserInteractionMs = now;
  isPointerInteractionActive = false;
  postPointerClickGraceUntilMs = Math.max(postPointerClickGraceUntilMs, now + Math.max(0, delayFlushMs));
  if (pointerSafetyTimerId) {
    clearTimeout(pointerSafetyTimerId);
    pointerSafetyTimerId = null;
  }
  if (pendingBgRender.main || pendingBgRender.sheet) {
    schedulePendingBgRenderFlush(Math.max(40, delayFlushMs));
  }
}

function markSynthesizedClickSettled() {
  lastUserInteractionMs = Date.now();
  postPointerClickGraceUntilMs = 0;
  if (!isPointerInteractionActive && (pendingBgRender.main || pendingBgRender.sheet)) {
    schedulePendingBgRenderFlush(30);
  }
}

function schedulePendingBgRenderFlush(delayMs = 0) {
  if (bgRenderFlushTimerId) clearTimeout(bgRenderFlushTimerId);
  const runFlush = () => {
    bgRenderFlushTimerId = null;
    if (isPointerInteractionActive) return;
    const now = Date.now();
    if (now < postPointerClickGraceUntilMs) {
      schedulePendingBgRenderFlush(Math.max(25, postPointerClickGraceUntilMs - now + 10));
      return;
    }
    if (now - lastScrollEventMs < 140 && !pendingBgRender.forceNewsApply) {
      schedulePendingBgRenderFlush(150);
      return;
    }
    if (!pendingBgRender.main && !pendingBgRender.sheet) return;

    const execute = () => {
      bgRenderRafId = null;
      if (!pendingBgRender.main && !pendingBgRender.sheet) return;
      if (isPointerInteractionActive) return;
      const execNow = Date.now();
      if (execNow < postPointerClickGraceUntilMs && !pendingBgRender.forceNewsApply) {
        schedulePendingBgRenderFlush(Math.max(25, postPointerClickGraceUntilMs - execNow + 10));
        return;
      }
      if (execNow - lastScrollEventMs < 140 && !pendingBgRender.forceNewsApply) {
        schedulePendingBgRenderFlush(150);
        return;
      }
      const doMain = pendingBgRender.main;
      const doSheet = pendingBgRender.sheet;
      const preserveSheetScroll = pendingBgRender.preserveSheetScroll;
      const forceNewsApply = pendingBgRender.forceNewsApply;
      pendingBgRender.main = false;
      pendingBgRender.sheet = false;
      pendingBgRender.preserveSheetScroll = true;
      pendingBgRender.forceNewsApply = false;

      const activeTag = document.activeElement?.tagName;
      const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
      if (doMain && state.appData && !isTyping && !hasActivelyPlayingInlineMedia() && !state.jobStatus?.active) {
        renderMain({ isBackground: true, forceNewsApply });
      }
      if (doSheet && state.sheetMode && !isTyping) {
        renderSheet({ preserveScroll: preserveSheetScroll });
      }
    };

    if (typeof requestAnimationFrame === 'function') {
      if (bgRenderRafId) cancelAnimationFrame(bgRenderRafId);
      bgRenderRafId = requestAnimationFrame(execute);
    } else {
      execute();
    }
  };

  if (delayMs > 0) {
    bgRenderFlushTimerId = setTimeout(runFlush, delayMs);
  } else {
    runFlush();
  }
}

function requestBackgroundRender({
  main = false,
  sheet = false,
  preserveSheetScroll = true,
  forceNewsApply = false
} = {}) {
  if (main) pendingBgRender.main = true;
  if (forceNewsApply) pendingBgRender.forceNewsApply = true;
  if (sheet) {
    pendingBgRender.sheet = true;
    pendingBgRender.preserveSheetScroll = Boolean(preserveSheetScroll);
  }
  if (!pendingBgRender.main && !pendingBgRender.sheet) return;
  if (isPointerInteractionActive) return;
  const now = Date.now();
  const waitMs = pendingBgRender.forceNewsApply
    ? 0
    : Math.max(
        now < postPointerClickGraceUntilMs ? postPointerClickGraceUntilMs - now + 10 : 0,
        now - lastScrollEventMs < 140 ? 150 : 0
      );
  schedulePendingBgRenderFlush(waitMs);
}

function fetchWithAbortTimeout(url, init = {}, timeoutMs = 5000) {
  if (typeof AbortController !== 'function') {
    return fetch(url, init);
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  return fetch(url, { ...init, signal: ctrl.signal }).finally(() => clearTimeout(timer));
}

let reanchorBottomDockRaf = 0;

function reanchorBottomFixedChrome(force = false) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const root = document.documentElement;
  if (!root || root.classList.contains('is-virtual-keyboard-open')) return;
  const nav = document.querySelector('.bottom-nav');
  if (!nav) return;
  const layoutH = window.innerHeight || root.clientHeight || 0;
  if (layoutH <= 0) return;
  const vv = window.visualViewport;
  const effectiveBottom =
    vv && Number.isFinite(vv.height) && vv.height > 120
      ? Math.round(vv.height + (Number.isFinite(vv.offsetTop) ? vv.offsetTop : 0))
      : layoutH;
  const rect = nav.getBoundingClientRect();
  const drifted = Math.abs(rect.bottom - layoutH) > 4 || Math.abs(rect.bottom - effectiveBottom) > 6;
  if (!force && !drifted) return;
  if (reanchorBottomDockRaf) cancelAnimationFrame(reanchorBottomDockRaf);
  // Nudge WebKit's fixed-layer ScrollingTree cleanly back to bottom: 0 without layout jump
  nav.style.transform = 'translate3d(0, 0.01px, 0)';
  const mini = document.getElementById('miniPlayer');
  if (mini && !mini.hidden) mini.style.transform = 'translate3d(0, 0.01px, 0)';
  reanchorBottomDockRaf = requestAnimationFrame(() => {
    reanchorBottomDockRaf = 0;
    nav.style.transform = '';
    if (mini) mini.style.transform = '';
  });
}

function syncVisualViewportVars() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const root = document.documentElement;
  if (!root) return;
  const wasKbOpen = root.classList.contains('is-virtual-keyboard-open');
  const vv = window.visualViewport;
  const layoutH = window.innerHeight || root.clientHeight || 0;
  const vvH = vv && Number.isFinite(vv.height) && vv.height > 120 ? Math.round(vv.height) : layoutH;
  const vvTop = vv && Number.isFinite(vv.offsetTop) ? Math.max(0, Math.round(vv.offsetTop)) : 0;
  const keyboardInset = vv ? Math.max(0, Math.round(layoutH - vv.height - vv.offsetTop)) : 0;
  const isKbOpen = keyboardInset > 110;
  if (vvH > 0) root.style.setProperty('--vv-height', `${vvH}px`);
  root.style.setProperty('--vv-offset-top', `${vvTop}px`);
  root.style.setProperty('--vv-keyboard-inset', `${keyboardInset}px`);
  root.classList.toggle('is-virtual-keyboard-open', isKbOpen);
  if (wasKbOpen && !isKbOpen) {
    reanchorBottomFixedChrome(true);
  } else if (!isKbOpen) {
    reanchorBottomFixedChrome(false);
  }
}

const state = {
  appData: null,
  prefs: loadUserPrefs(),
  seasonState: null,

  activeNavTab: 'home', // 'home' | 'news' | 'roster' | 'season' | 'audio'
  isCustomizingLayout: false,
  draggedBlockId: null,

  // News state
  newsCategoryFilter: 'all',
  newsSortMode: 'top', // 'top' (default) | 'latest'
  newsTopicFilter: 'all',
  newsVideoSubFilter: 'all',
  newsSearchQuery: '',
  newsSourceFilter: null,
  newsVisibleLimit: 36,
  activeVideosSet: new Set(),
  lastWireSyncAt: null,
  isSyncingWire: false,
  pendingNewsRefresh: null, // { addedCount, hasBreakingAdded, briefChanged, pillLabel, pendingKeys }
  sessionLastVisitedAt: null,
  tabScrollPositions: {},
  universalSearchQuery: '',
  universalSearchScope: 'all',
  universalSearchSource: null,
  universalSearchForceLiteral: false,
  recentSearches: loadRecentSearches(),
  pushStatusNotice: '',

  // Roster & Cap state
  rosterSubTab: 'roster',
  rosterSearch: '',
  rosterUnitFilter: 'All',
  rosterPosFilter: 'ALL',
  rosterSort: 'jersey',
  rosterSortDir: 'asc',
  depthMode: 'projected',
  depthViewMode: 'field', // 'field' | 'list'
  depthSelectedSlot: '',
  rosterMovesFilter: 'all',
  capSelectedYear: '2026',
  capViewMode: 'sim',
  capFaFilter: 'ALL',
  capUnitFilter: 'ALL',
  capShareCopied: false,
  capPresetNotice: '',

  // Season & Temporal state
  seasonSubTab: 'matchup',
  draftSubTab: 'prep',
  userPickedSeasonSubDuringLive: false,
  matchupStatsUnit: 'offense',
  teamStatsUnit: 'offense',
  statsSubMode: 'ranks',
  statsQuadrantMode: 'epa',
  statsQuadrantTeam: '',
  expandedHealthPlayerIds: new Set(),
  scheduleFilter: 'upcoming',
  playoffStandingsCompact: true,
  playoffShareCopied: false,
  teamPlayersCat: 'rec',
  teamPlayersSortKey: '',
  teamPlayersSortDir: 'desc',
  snapMatrixUnit: 'offense',
  schedulePrevExpanded: false,
  expandedRootingWeeks: new Set(),
  playoffStandingsView: 'picture',
  playoffStandingsConf: ACTIVE_TEAM.conference || 'NFC',
  playoffSeedBarsExpanded: false,
  // Gamecast (Live & Historical Box Score / Team Stats / Play-by-Play) state
  gamecastGameId: null,
  gamecastTab: null, // 'box' | 'team' | 'pbp' | null (auto: 'pbp' when live, 'box' when final)
  gamecastBoxTeam: 'team',
  gamecastBoxUnit: 'all',
  gamecastPbpFilter: 'all',
  gamecastPbpQuarter: 'ALL',
  gamecastPbpOrder: 'newest',
  gamecastExpandedDrives: new Set(),
  gamecastFromSchedule: false,
  gamecastModelsById: new Map(),
  gamecastLoadingId: null,
  gamecastSyncing: false,
  gamecastFieldAnimKey: 0,
  gamecastLastSituationFp: '',
  activeGamecastClipKey: '',
  combineSearch: '',
  bigBoardSearch: '',
  bigBoardPosFilter: 'ALL',
  bigBoardPositions: [],
  bigBoardLens: 'consensus',
  bigBoardSortField: 'consensus',
  bigBoardSortDir: 'asc',
  bigBoardRange: 'all',
  bigBoardAgreement: 'all',
  bigBoardRankedOnly: false,
  bigBoardFilterDrawerOpen: false,
  bigBoardExpanded: false,
  bigBoardShowAll: false,
  bigBoardExpandedIds: new Set(),
  bigBoardShareCopied: false,
  expandedDraftSpiderIdx: -1,

  // Audio & AI Studio state
  studioSubTab: 'beat_podcasts',
  beatPodViewMode: 'date',
  beatPodShowFilter: 'all',
  podDurationMin: 3,
  podFormat: 'two_host',
  podTopicDraft: '',
  analysisPromptDraft: '',
  geminiKeyNotice: '',
  showGeminiKeyGuide: false,
  showPasskeySyncOffer: false,
  passkeyNeedsSecondTap: false,
  passkeyBusy: false,
  passkeyNotice: '',
  jobStatus: null,
  sharedAudioPrep: null,
  sharedAnalysisHighlightId: null,
  workerSharedFeed: { analyses: [], episodes: [] },
  audioState: {},
  expandedTranscriptIds: new Set(),
  shareToastTargetId: null,

  // Bottom Sheet & Rank Modal state
  sheetMode: null, // 'player' | 'settings' | 'search' | null
  sheetPlayerId: null,
  sheetRemoteContext: null, // { teamMeta, query, seedPlayer, bundle, remotePlayer, status, error }
  sheetPlayerTab: 'overview',
  sheetPlayerStatsMode: '2026',
  sheetPlayerGameLogSub: 'games',
  sheetPlayerGameLogMetric: '',
  sheetPlayerGameLogMetricPickerOpen: false,
  sheetPlayerGameLogSelectedWeek: null,
  sheetCompareState: {
    playerB: null,
    playerBTeamAbbr: '',
    loading: false,
    search: '',
    shareCopied: false
  },
  sheetPlayerTxScenario: 'cut',
  sheetPlayerMentionsSort: 'top',
  reporterSearch: '',
  rankModal: null // { scope: 'team' | 'player', key: string, playerId: string | null }
};

let audioController = null;
const inMemorySharedVoiceKeys = new Map();
const monteCarloResultCache = new Map(); // 32-entry LRU cache for primary 10k scenario sims
let cachedOtherConfBaselineKey = '';
let cachedOtherConfBaselineResult = null;
const otherConfMcResultCache = new Map(); // 32-entry LRU cache for opposite-conference 10k sims
const dynamicRootingCache = new Map();
let activeDynamicRootingJob = null; // { cacheKey, token, rows, pending }
let dynamicRootingRunSeq = 0;

function setLruCacheEntry(map, key, value, maxSize = 32) {
  if (map.has(key)) map.delete(key);
  else if (map.size >= maxSize) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

function invalidateMonteCarloCaches() {
  monteCarloResultCache.clear();
  cachedOtherConfBaselineKey = '';
  cachedOtherConfBaselineResult = null;
  otherConfMcResultCache.clear();
  dynamicRootingCache.clear();
  dynamicRootingRunSeq++;
  activeDynamicRootingJob = null;
}

function pruneStalePlayoffOverrides(appData) {
  const overrides = state.prefs?.playoffForcedWinners;
  if (!overrides || typeof overrides !== 'object') return false;
  const keys = Object.keys(overrides);
  if (keys.length === 0) return false;
  const pp = appData?.seasonal?.playoffPicture;
  const rem = pp?.simulatorInputs?.remainingGames;
  if (!Array.isArray(rem)) return false;
  // Strictly validate overrides against remaining unfinished games (if 0 remaining after Week 18, prune all!)
  const validIds = new Set(rem.map(g => String(g?.id ?? '')).filter(Boolean));
  let removed = false;
  for (const gid of keys) {
    if (!validIds.has(String(gid))) {
      delete overrides[gid];
      removed = true;
    }
  }
  if (removed) {
    saveUserPrefs(state.prefs);
    invalidateMonteCarloCaches();
  }
  return removed;
}
let activeJargonAnchor = null;
let remoteSheetRequestSeq = 0;

function getCapMovesForYear(yearKey = '2026') {
  const yr = String(yearKey || '2026');
  const byYr = state.prefs?.capMovesByYear;
  if (byYr && typeof byYr === 'object' && byYr[yr] && typeof byYr[yr] === 'object') {
    return byYr[yr];
  }
  if (yr === '2026' && state.prefs?.capMoves && typeof state.prefs.capMoves === 'object') {
    return state.prefs.capMoves;
  }
  return {};
}

function setCapMovesForYear(yearKey, nextMoves) {
  const yr = String(yearKey || '2026');
  const clean = nextMoves && typeof nextMoves === 'object' ? { ...nextMoves } : {};
  if (!state.prefs.capMovesByYear || typeof state.prefs.capMovesByYear !== 'object') {
    state.prefs.capMovesByYear = {};
  }
  state.prefs.capMovesByYear[yr] = clean;
  if (yr === '2026') {
    state.prefs.capMoves = clean;
  }
}

function closeJargonPopover() {
  if (!activeJargonAnchor) return;
  const pop = document.getElementById('jargonPopover');
  if (pop) {
    pop.hidden = true;
    pop.innerHTML = '';
  }
  activeJargonAnchor = null;
}

function openJargonPopover(anchorEl, jargonKey) {
  const pop = document.getElementById('jargonPopover');
  if (!pop || !anchorEl) return;

  if (!pop.hidden && activeJargonAnchor === anchorEl) {
    closeJargonPopover();
    return;
  }

  const entry = getJargonEntry(jargonKey);
  if (!entry) return;

  const dynDraftYr = Number(state.appData?.seasonal?.draftPrep2027?.draftYear) || 2027;
  const safeLinks = Array.isArray(entry.links)
    ? entry.links
        .map(lnk => {
          const rawUrl = String(lnk?.url || '').replace(/2027(?=\/|-|\.asp)/g, String(dynDraftYr));
          const safeUrl = sanitizeExternalUrl(rawUrl, null);
          return safeUrl && lnk?.label ? { label: String(lnk.label), url: safeUrl } : null;
        })
        .filter(Boolean)
    : [];

  activeJargonAnchor = anchorEl;
  pop.setAttribute('aria-label', `${entry.term} definition`);
  pop.innerHTML = `
    <div class="jargon-popover-head">
      <div>
        <div class="jargon-popover-cat">${esc(entry.category)}</div>
        <div class="jargon-popover-title">${esc(entry.term)}</div>
        ${entry.badge ? `<div class="jargon-popover-badge">${esc(entry.badge)}</div>` : ''}
      </div>
      <button type="button" class="jargon-popover-close" data-action="close-jargon-popover" aria-label="Close definition">✕</button>
    </div>
    <div class="jargon-popover-body">${esc(entry.definition)}</div>
    ${
      safeLinks.length > 0
        ? `<div class="jargon-popover-links" aria-label="Data Sources">${safeLinks
            .map(
              l => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" class="source-chip-link jargon-popover-link"><span>${esc(l.label)}</span>${iconSvg('externalLink', 9)}</a>`
            )
            .join('')}</div>`
        : ''
    }
  `;
  pop.style.left = '10px';
  pop.style.top = '10px';
  pop.hidden = false;

  const anchorRect = anchorEl.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  const vw = window.innerWidth || document.documentElement.clientWidth || 390;
  const vh = window.innerHeight || document.documentElement.clientHeight || 844;

  let left = anchorRect.left + anchorRect.width / 2 - popRect.width / 2;
  left = Math.max(10, Math.min(left, vw - popRect.width - 10));

  let top = anchorRect.bottom + 8;
  if (top + popRect.height > vh - 12 && anchorRect.top - popRect.height - 8 >= 10) {
    top = anchorRect.top - popRect.height - 8;
  }
  top = Math.max(10, Math.min(top, vh - popRect.height - 10));

  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function syncBigBoardUrlIfActive({ includeDraftNav = false } = {}) {
  try {
    if (state.activeNavTab !== 'season' || state.seasonSubTab !== 'draft_prep') return;
    const nextSearch = buildBigBoardUrlSearch(window.location.search || '', {
      lens: state.bigBoardLens,
      sortField: state.bigBoardSortField,
      sortDir: state.bigBoardSortDir,
      positions: state.bigBoardPositions,
      posGroup: state.bigBoardPosFilter,
      range: state.bigBoardRange,
      agreement: state.bigBoardAgreement,
      rankedOnly: state.bigBoardRankedOnly,
      search: state.bigBoardSearch,
      includeDraftNav
    });
    const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash || ''}`;
    if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(null, '', nextUrl);
    }
  } catch {
    // ignore history errors in restricted contexts
  }
}

function resetBigBoardState() {
  state.bigBoardSearch = '';
  state.bigBoardPosFilter = 'ALL';
  state.bigBoardPositions = [];
  state.bigBoardLens = 'consensus';
  state.bigBoardSortField = 'consensus';
  state.bigBoardSortDir = 'asc';
  state.bigBoardRange = 'all';
  state.bigBoardAgreement = 'all';
  state.bigBoardRankedOnly = false;
  state.bigBoardShowAll = false;
}

function applyTheme(theme) {
  const clean = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', clean);
  const metaTheme = document.getElementById('metaThemeColor');
  if (metaTheme) {
    const lightColor = ACTIVE_TEAM.themes?.light?.themeColor || '#F7F5F0';
    const darkColor = ACTIVE_TEAM.themes?.dark?.themeColor || '#0B0D10';
    metaTheme.setAttribute('content', clean === 'light' ? lightColor : darkColor);
  }
  const metaStatusBar = document.getElementById('metaStatusBarStyle');
  if (metaStatusBar) {
    metaStatusBar.setAttribute('content', clean === 'light' ? 'default' : 'black');
  }
}

function applyFeedDensity(density) {
  const clean = density === 'compact' ? 'compact' : 'rich';
  document.documentElement.setAttribute('data-feed-density', clean);
}

const SESSION_NAV_SNAPSHOT_KEY = `nfl_nav_restore_v1:${ACTIVE_TEAM.slug || '49ers'}`;
const SESSION_NAV_SNAPSHOT_TTL_MS = 30_000;
const SW_BACKGROUND_RESUME_RELOAD_MIN_HIDDEN_MS = 20_000;
const VALID_NAV_TABS = new Set(['home', 'news', 'season', 'roster', 'audio']);
const VALID_TEAM_STATS_UNITS = new Set(TEAM_STAT_UNITS_SCHEMA.map(u => u.id));
let userNavigatedSinceBoot = false;
let pendingEarlyBootTap = null;
let swUpdateControllerState = {
  registerUrl: './sw.js',
  hadController: false,
  pendingSwReload: false,
  hiddenSinceMs: 0,
  reloadCount: 0
};

function getActiveScrollMemoryKey() {
  if (state.activeNavTab === 'season') return `season:${state.seasonSubTab}`;
  if (state.activeNavTab === 'roster') return `roster:${state.rosterSubTab}`;
  if (state.activeNavTab === 'audio') return `audio:${state.studioSubTab}`;
  return state.activeNavTab || 'home';
}

function saveCurrentTabScroll() {
  const key = getActiveScrollMemoryKey();
  state.tabScrollPositions[key] = Math.max(0, Math.round(window.scrollY || 0));
}

function restoreScrollForCurrentTab({ fallbackTop = 0 } = {}) {
  const key = getActiveScrollMemoryKey();
  const saved = Number(state.tabScrollPositions[key]);
  const targetY = Number.isFinite(saved) && saved >= 0 ? saved : fallbackTop;
  requestAnimationFrame(() => {
    if (Math.abs((window.scrollY || 0) - targetY) >= 1) {
      window.scrollTo({ top: targetY, behavior: 'instant' });
    }
  });
}

function saveSessionNavSnapshot({ reason = 'sw_reload' } = {}) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    saveCurrentTabScroll();
    const curY = Math.max(0, Math.round(window.scrollY || 0));
    const snap = {
      v: 1,
      reason,
      savedAt: Date.now(),
      activeNavTab: VALID_NAV_TABS.has(state.activeNavTab) ? state.activeNavTab : 'home',
      seasonSubTab: state.seasonSubTab,
      draftSubTab: state.draftSubTab,
      userPickedSeasonSubDuringLive: Boolean(state.userPickedSeasonSubDuringLive),
      rosterSubTab: state.rosterSubTab,
      studioSubTab: state.studioSubTab,
      newsCategoryFilter: state.newsCategoryFilter,
      newsTopicFilter: state.newsTopicFilter,
      newsSearchQuery: state.newsSearchQuery,
      newsSourceFilter: state.newsSourceFilter,
      matchupStatsUnit: state.matchupStatsUnit,
      teamStatsUnit: state.teamStatsUnit,
      statsSubMode: state.statsSubMode,
      statsQuadrantMode: state.statsQuadrantMode,
      statsQuadrantTeam: state.statsQuadrantTeam,
      expandedHealthPlayerIds: state.expandedHealthPlayerIds,
      scheduleFilter: state.scheduleFilter,
      playoffStandingsCompact: state.playoffStandingsCompact,
      playoffShareCopied: state.playoffShareCopied,
      teamPlayersCat: state.teamPlayersCat,
      teamPlayersSortKey: state.teamPlayersSortKey,
      teamPlayersSortDir: state.teamPlayersSortDir,
      snapMatrixUnit: state.snapMatrixUnit,
      playoffStandingsView: state.playoffStandingsView,
      playoffStandingsConf: state.playoffStandingsConf,
      playoffSeedBarsExpanded: Boolean(state.playoffSeedBarsExpanded),
      expandedRootingWeeks: [...(state.expandedRootingWeeks || [])],
      gamecastGameId: state.gamecastGameId,
      gamecastTab: state.gamecastTab,
      gamecastBoxTeam: state.gamecastBoxTeam,
      gamecastBoxUnit: state.gamecastBoxUnit,
      gamecastPbpFilter: state.gamecastPbpFilter,
      gamecastPbpQuarter: state.gamecastPbpQuarter,
      gamecastPbpOrder: state.gamecastPbpOrder,
      gamecastFromSchedule: Boolean(state.gamecastFromSchedule),
      rosterSearch: state.rosterSearch,
      rosterUnitFilter: state.rosterUnitFilter,
      rosterPosFilter: state.rosterPosFilter,
      rosterSort: state.rosterSort,
      rosterSortDir: state.rosterSortDir,
      depthMode: state.depthMode,
      rosterMovesFilter: state.rosterMovesFilter,
      capSelectedYear: state.capSelectedYear,
      capViewMode: state.capViewMode,
      capFaFilter: state.capFaFilter,
      beatPodViewMode: state.beatPodViewMode,
      beatPodShowFilter: state.beatPodShowFilter,
      tabScrollPositions: { ...(state.tabScrollPositions || {}) },
      scrollY: curY
    };
    window.sessionStorage.setItem(SESSION_NAV_SNAPSHOT_KEY, JSON.stringify(snap));
    return snap;
  } catch {
    return null;
  }
}

function consumeSessionNavSnapshot() {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(SESSION_NAV_SNAPSHOT_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(SESSION_NAV_SNAPSHOT_KEY);
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const ageMs = Date.now() - Number(parsed.savedAt || 0);
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > SESSION_NAV_SNAPSHOT_TTL_MS) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function applyRestoredSessionNavSnapshot(snap) {
  if (!snap || typeof snap !== 'object') return false;
  if (VALID_NAV_TABS.has(snap.activeNavTab)) state.activeNavTab = snap.activeNavTab;
  if (typeof snap.seasonSubTab === 'string' && snap.seasonSubTab) state.seasonSubTab = snap.seasonSubTab;
  if (snap.draftSubTab === 'prep' || snap.draftSubTab === 'class') state.draftSubTab = snap.draftSubTab;
  if (typeof snap.userPickedSeasonSubDuringLive === 'boolean') {
    state.userPickedSeasonSubDuringLive = snap.userPickedSeasonSubDuringLive;
  }
  if (typeof snap.rosterSubTab === 'string' && snap.rosterSubTab) state.rosterSubTab = snap.rosterSubTab;
  if (typeof snap.studioSubTab === 'string' && snap.studioSubTab) state.studioSubTab = snap.studioSubTab;
  if (typeof snap.newsCategoryFilter === 'string' && VALID_NEWS_CATEGORIES.has(snap.newsCategoryFilter)) {
    state.newsCategoryFilter = snap.newsCategoryFilter;
  }
  if (typeof snap.newsTopicFilter === 'string') state.newsTopicFilter = snap.newsTopicFilter;
  if (typeof snap.newsSearchQuery === 'string') state.newsSearchQuery = snap.newsSearchQuery;
  if (snap.newsSourceFilter && typeof snap.newsSourceFilter === 'object') {
    state.newsSourceFilter = snap.newsSourceFilter;
  }
  if (typeof snap.matchupStatsUnit === 'string' && VALID_TEAM_STATS_UNITS.has(snap.matchupStatsUnit)) {
    state.matchupStatsUnit = snap.matchupStatsUnit;
  }
  if (typeof snap.teamStatsUnit === 'string' && VALID_TEAM_STATS_UNITS.has(snap.teamStatsUnit)) {
    state.teamStatsUnit = snap.teamStatsUnit;
  }
  if (typeof snap.statsSubMode === 'string' && snap.statsSubMode) state.statsSubMode = snap.statsSubMode;
  if (typeof snap.teamPlayersCat === 'string' && snap.teamPlayersCat) state.teamPlayersCat = snap.teamPlayersCat;
  if (typeof snap.teamPlayersSortKey === 'string') state.teamPlayersSortKey = snap.teamPlayersSortKey;
  if (snap.teamPlayersSortDir === 'asc' || snap.teamPlayersSortDir === 'desc') {
    state.teamPlayersSortDir = snap.teamPlayersSortDir;
  }
  if (snap.snapMatrixUnit === 'offense' || snap.snapMatrixUnit === 'defense') {
    state.snapMatrixUnit = snap.snapMatrixUnit;
  }
  if (typeof snap.playoffStandingsView === 'string' && snap.playoffStandingsView) {
    state.playoffStandingsView = snap.playoffStandingsView;
  }
  if (snap.playoffStandingsConf === 'NFC' || snap.playoffStandingsConf === 'AFC') {
    state.playoffStandingsConf = snap.playoffStandingsConf;
  }
  if (typeof snap.playoffSeedBarsExpanded === 'boolean') {
    state.playoffSeedBarsExpanded = snap.playoffSeedBarsExpanded;
  }
  if (Array.isArray(snap.expandedRootingWeeks)) {
    state.expandedRootingWeeks = new Set(
      snap.expandedRootingWeeks.map(Number).filter(Number.isFinite)
    );
  }
  if (typeof snap.gamecastGameId === 'string' && snap.gamecastGameId) state.gamecastGameId = snap.gamecastGameId;
  if (snap.gamecastTab === 'box' || snap.gamecastTab === 'team' || snap.gamecastTab === 'pbp') {
    state.gamecastTab = snap.gamecastTab;
  }
  if (snap.gamecastBoxTeam === 'team' || snap.gamecastBoxTeam === 'opponent') {
    state.gamecastBoxTeam = snap.gamecastBoxTeam;
  }
  if (typeof snap.gamecastBoxUnit === 'string' && snap.gamecastBoxUnit) state.gamecastBoxUnit = snap.gamecastBoxUnit;
  if (typeof snap.gamecastPbpFilter === 'string' && snap.gamecastPbpFilter) {
    state.gamecastPbpFilter = snap.gamecastPbpFilter;
  }
  if (typeof snap.gamecastPbpQuarter === 'string' && snap.gamecastPbpQuarter) {
    state.gamecastPbpQuarter = snap.gamecastPbpQuarter;
  }
  if (snap.gamecastPbpOrder === 'newest' || snap.gamecastPbpOrder === 'chrono') {
    state.gamecastPbpOrder = snap.gamecastPbpOrder;
  }
  if (typeof snap.gamecastFromSchedule === 'boolean') state.gamecastFromSchedule = snap.gamecastFromSchedule;
  if (typeof snap.rosterSearch === 'string') state.rosterSearch = snap.rosterSearch;
  if (typeof snap.rosterUnitFilter === 'string' && snap.rosterUnitFilter) state.rosterUnitFilter = snap.rosterUnitFilter;
  if (typeof snap.rosterPosFilter === 'string' && snap.rosterPosFilter) state.rosterPosFilter = snap.rosterPosFilter;
  if (typeof snap.rosterSort === 'string' && snap.rosterSort) state.rosterSort = snap.rosterSort;
  if (snap.rosterSortDir === 'asc' || snap.rosterSortDir === 'desc') state.rosterSortDir = snap.rosterSortDir;
  if (typeof snap.depthMode === 'string' && snap.depthMode) state.depthMode = snap.depthMode;
  if (typeof snap.rosterMovesFilter === 'string' && snap.rosterMovesFilter) {
    state.rosterMovesFilter = snap.rosterMovesFilter;
  }
  if (typeof snap.capSelectedYear === 'string' && snap.capSelectedYear) state.capSelectedYear = snap.capSelectedYear;
  if (snap.capViewMode === 'sim' || snap.capViewMode === 'fa') state.capViewMode = snap.capViewMode;
  if (typeof snap.capFaFilter === 'string' && snap.capFaFilter) state.capFaFilter = snap.capFaFilter;
  if (typeof snap.beatPodViewMode === 'string' && snap.beatPodViewMode) state.beatPodViewMode = snap.beatPodViewMode;
  if (typeof snap.beatPodShowFilter === 'string' && snap.beatPodShowFilter) {
    state.beatPodShowFilter = snap.beatPodShowFilter;
  }
  if (snap.tabScrollPositions && typeof snap.tabScrollPositions === 'object') {
    state.tabScrollPositions = { ...snap.tabScrollPositions };
  }
  return true;
}

function markReadKey(key) {
  const clean = String(key || '').trim();
  if (!clean) return;
  const cur = Array.isArray(state.prefs.readItemKeys) ? state.prefs.readItemKeys : [];
  if (!cur.includes(clean)) {
    state.prefs.readItemKeys = [...cur.slice(-399), clean];
    saveUserPrefs(state.prefs);
  }
  document.querySelectorAll(`[data-read-key="${CSS.escape(clean)}"]`).forEach(el => {
    el.classList.add('is-read-item');
    el.classList.remove('is-new-item');
    const dot = el.querySelector('.new-item-dot');
    if (dot) dot.remove();
  });
  syncNavUnreadBadge();
}

function markAllCaughtUp() {
  const nowIso = new Date().toISOString();
  state.prefs.lastVisitedAt = nowIso;
  state.sessionLastVisitedAt = nowIso;
  saveUserPrefs(state.prefs);
  syncNavUnreadBadge();
  renderMain();
}

function syncNavUnreadBadge() {
  const newsTabBtn = document.querySelector('.nav-tab-btn[data-nav-tab="news"]');
  if (!newsTabBtn || !state.appData) return;
  let badge = newsTabBtn.querySelector('.nav-unread-dot');
  const filteredRaw = filterNewsByUserPrefs(
    state.appData.news?.rawStream || [],
    getReportersMap(),
    state.prefs
  );
  const catchUp = computeCatchUpState(
    filteredRaw,
    {
      lastVisitedAt: state.sessionLastVisitedAt,
      readKeys: state.prefs.readItemKeys || []
    },
    Date.now()
  );
  if (catchUp.hasWatermark && catchUp.newCount > 0) {
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'nav-unread-dot mono';
      badge.setAttribute('aria-label', `${catchUp.newCount} new updates`);
      newsTabBtn.appendChild(badge);
    }
    badge.textContent = catchUp.newCount > 9 ? '9+' : String(catchUp.newCount);
  } else if (badge) {
    badge.remove();
  }
}

function countObservedPracticeSlots(row = {}) {
  return [row?.wed, row?.thu, row?.fri].filter(v => {
    const s = String(v ?? '').trim();
    return Boolean(s) && s !== '-' && s !== '—';
  }).length;
}

function buildPracticeSlotSig(row = {}) {
  return `${row?.wed || '-'}/${row?.thu || '-'}/${row?.fri || '-'}`;
}

function buildHealthSnapshotMap(rows = [], keyFn = r => (r?.playerId ? String(r.playerId) : '')) {
  const map = {};
  for (const r of rows || []) {
    const key = keyFn(r);
    if (!key) continue;
    const pct = Number(r.playProbabilityPct ?? 0);
    if (!Number.isFinite(pct)) continue;
    map[key] = {
      playProbabilityPct: pct,
      currentPct: pct,
      currentSig: buildPracticeSlotSig(r),
      daysCount: countObservedPracticeSlots(r),
      wed: r.wed || '-',
      thu: r.thu || '-',
      fri: r.fri || '-'
    };
  }
  return map;
}

function getCurrentOppHealthContext(appData) {
  const um = appData?.scheduleMatchup?.upcomingMatchup || {};
  const oppAbbr = String(um?.oppAbbr || 'OPP')
    .trim()
    .toUpperCase();
  const oppWeek = Number(um?.week || appData?.health?.week || appData?.meta?.currentWeek || 0) || null;
  const oppRows = um?.opponentHealth?.injuryReport || [];
  const oppHealthKey = oppWeek && oppAbbr ? `${oppWeek}:${oppAbbr}` : null;
  return { oppAbbr, oppWeek, oppRows, oppHealthKey };
}

function mergeHealthSnapshotTransitions(existingMap = {}, rows = [], keyFn) {
  const nextMap = { ...(existingMap || {}) };
  let changed = false;

  for (const r of rows || []) {
    const key = keyFn(r);
    const pct = Number(r?.playProbabilityPct);
    if (!key || !Number.isFinite(pct)) continue;

    const sig = buildPracticeSlotSig(r);
    const days = countObservedPracticeSlots(r);
    const prev = nextMap[key];

    if (!prev) {
      nextMap[key] = {
        playProbabilityPct: pct,
        currentPct: pct,
        currentSig: sig,
        daysCount: days,
        wed: r.wed || '-',
        thu: r.thu || '-',
        fri: r.fri || '-'
      };
      changed = true;
      continue;
    }

    const prevDays = Number.isFinite(Number(prev.daysCount))
      ? Number(prev.daysCount)
      : countObservedPracticeSlots(prev);
    const prevSig = typeof prev.currentSig === 'string' ? prev.currentSig : buildPracticeSlotSig(prev);
    const prevCurrent = Number.isFinite(Number(prev.currentPct))
      ? Number(prev.currentPct)
      : Number(prev.playProbabilityPct);

    // Ignore completely blank fallback flashes (days === 0) when a real practice report was already cached,
    // but self-heal when live official sync has fewer non-blank days than a stale/poisoned earlier snapshot
    if (days < prevDays) {
      if (days === 0) continue;
      nextMap[key] = {
        playProbabilityPct: pct,
        currentPct: pct,
        currentSig: sig,
        daysCount: days,
        wed: r.wed || '-',
        thu: r.thu || '-',
        fri: r.fri || '-'
      };
      changed = true;
      continue;
    }

    if (sig !== prevSig) {
      nextMap[key] = {
        playProbabilityPct: Number.isFinite(prevCurrent) ? prevCurrent : pct,
        currentPct: pct,
        currentSig: sig,
        daysCount: days,
        wed: r.wed || '-',
        thu: r.thu || '-',
        fri: r.fri || '-'
      };
      changed = true;
    } else if (Number.isFinite(prevCurrent) && Math.abs(pct - prevCurrent) >= 5) {
      nextMap[key] = {
        playProbabilityPct: prevCurrent,
        currentPct: pct,
        currentSig: sig,
        daysCount: days,
        wed: r.wed || '-',
        thu: r.thu || '-',
        fri: r.fri || '-'
      };
      changed = true;
    }
  }

  return { nextMap, changed };
}

function captureDeltaSnapshotsOnBoot(appData) {
  if (!appData) return;
  const curWeek = Number(appData?.health?.week || appData?.meta?.currentWeek || 0) || null;
  const { oppAbbr, oppRows, oppHealthKey } = getCurrentOppHealthContext(appData);
  const oppKeyFn = r => canonicalOpponentHealthSnapshotKey(r, oppAbbr);
  const existing = state.prefs.deltaSnapshots || {
    week: null,
    healthWeek: null,
    healthByPlayer: {},
    oppHealthKey: null,
    oppHealthByPlayer: {},
    statsByKey: {},
    playoffBaseline: null
  };

  // Seed initial baseline snapshot on first visit, or roll forward cleanly when NFL week advances
  const needsSeed = !existing.week || Object.keys(existing.healthByPlayer || {}).length === 0;
  const weekAdvanced = curWeek && existing.week && curWeek > existing.week;

  if (needsSeed) {
    const healthByPlayer = buildHealthSnapshotMap(appData?.health?.practiceReport || []);
    const oppHealthByPlayer = buildHealthSnapshotMap(oppRows, oppKeyFn);
    const statsByKey = {};
    for (const u of appData?.scheduleMatchup?.teamStats?.units || []) {
      if (u?.overall?.key && Number.isFinite(Number(u.overall.rank))) {
        statsByKey[u.overall.key] = { rank: Number(u.overall.rank) };
      }
    }
    const baseSf = appData?.seasonal?.playoffPicture?.baselineSimulation?.sfOdds || null;
    state.prefs.deltaSnapshots = {
      week: curWeek,
      healthWeek: curWeek,
      healthByPlayer,
      oppHealthKey,
      oppHealthByPlayer,
      statsByKey,
      playoffBaseline: baseSf
        ? {
            makePlayoffsPct: baseSf.makePlayoffsPct,
            winDivisionPct: baseSf.winDivisionPct,
            seed1ByePct: baseSf.seed1ByePct
          }
        : null
    };
    saveUserPrefs(state.prefs);
  } else if (weekAdvanced) {
    // Roll weekly health baselines immediately so prior-week injury percentages never leak into the new week,
    // while keeping prior-week team stats / playoff baselines visible for this session until hide.
    const existingHealthWk = Number(existing.healthWeek || existing.week || 0);
    if (curWeek > existingHealthWk || (oppHealthKey && existing.oppHealthKey !== oppHealthKey)) {
      state.prefs.deltaSnapshots = {
        ...existing,
        healthWeek: curWeek,
        healthByPlayer: buildHealthSnapshotMap(appData?.health?.practiceReport || []),
        oppHealthKey,
        oppHealthByPlayer: buildHealthSnapshotMap(oppRows, oppKeyFn)
      };
      saveUserPrefs(state.prefs);
    }
    state._pendingWeekSnapshotRollover = curWeek;
  } else if (
    oppHealthKey &&
    (existing.oppHealthKey !== oppHealthKey || Object.keys(existing.oppHealthByPlayer || {}).length === 0) &&
    oppRows.length > 0
  ) {
    state.prefs.deltaSnapshots = {
      ...existing,
      oppHealthKey,
      oppHealthByPlayer: buildHealthSnapshotMap(oppRows, oppKeyFn)
    };
    saveUserPrefs(state.prefs);
  }
}

/**
 * Last-distinct-state transition tracker for weekly injury probability deltas (both 49ers & Upcoming Opponent).
 * - Runs atomically AFTER both ESPN overlay and live beat wire complete so mid-hydration states never flicker.
 * - Seeds newly surfaced mid-week injury reportees so subsequent Thu/Fri changes display exact % deltas.
 * - Never regresses a snapshot backwards to an earlier blank (`-/-/-`) static bundle state within the same week.
 */
function syncHealthDeltaSnapshots(appData) {
  if (!appData || appData._awaitingInitialLiveWireSync) return;
  // Do not overwrite weekly mid-week practice trajectory snapshots with resolved game-day 0%/99% states
  if (appData?.health?.gameDayRoster?.isActive) return;
  const rows = appData?.health?.practiceReport || [];
  const { oppAbbr, oppRows, oppHealthKey } = getCurrentOppHealthContext(appData);
  if (rows.length === 0 && oppRows.length === 0) return;

  const curWeek = Number(appData?.health?.week || appData?.meta?.currentWeek || 0) || null;
  const oppKeyFn = r => canonicalOpponentHealthSnapshotKey(r, oppAbbr);
  const snap = state.prefs.deltaSnapshots || {
    week: curWeek,
    healthWeek: curWeek,
    healthByPlayer: {},
    oppHealthKey,
    oppHealthByPlayer: {},
    statsByKey: {},
    playoffBaseline: null
  };
  const prevHealthWk = Number(snap.healthWeek || snap.week || 0);
  if (curWeek && prevHealthWk && curWeek > prevHealthWk) {
    state.prefs.deltaSnapshots = {
      ...snap,
      healthWeek: curWeek,
      healthByPlayer: buildHealthSnapshotMap(rows),
      oppHealthKey,
      oppHealthByPlayer: buildHealthSnapshotMap(oppRows, oppKeyFn)
    };
    saveUserPrefs(state.prefs);
    return;
  }

  let changed = false;
  let healthByPlayer = snap.healthByPlayer || {};
  if (rows.length > 0) {
    const sfRes = mergeHealthSnapshotTransitions(healthByPlayer, rows, r => (r?.playerId ? String(r.playerId) : ''));
    healthByPlayer = sfRes.nextMap;
    if (sfRes.changed) changed = true;
  }

  let oppHealthByPlayer = snap.oppHealthByPlayer || {};
  let nextOppHealthKey = snap.oppHealthKey || oppHealthKey;
  if (oppRows.length > 0) {
    if (oppHealthKey && snap.oppHealthKey !== oppHealthKey) {
      oppHealthByPlayer = buildHealthSnapshotMap(oppRows, oppKeyFn);
      nextOppHealthKey = oppHealthKey;
      changed = true;
    } else {
      const oppRes = mergeHealthSnapshotTransitions(oppHealthByPlayer, oppRows, oppKeyFn);
      oppHealthByPlayer = oppRes.nextMap;
      if (oppRes.changed) changed = true;
    }
  }

  if (changed) {
    state.prefs.deltaSnapshots = {
      ...snap,
      healthWeek: curWeek || snap.healthWeek || snap.week,
      healthByPlayer,
      oppHealthKey: nextOppHealthKey,
      oppHealthByPlayer
    };
    saveUserPrefs(state.prefs);
  }
}

function commitPendingWeekSnapshotRollover() {
  const nextWk = state._pendingWeekSnapshotRollover;
  if (!nextWk || !state.appData) return;
  const statsByKey = {};
  for (const u of state.appData?.scheduleMatchup?.teamStats?.units || []) {
    if (u?.overall?.key && Number.isFinite(Number(u.overall.rank))) {
      statsByKey[u.overall.key] = { rank: Number(u.overall.rank) };
    }
  }
  const baseSf = state.appData?.seasonal?.playoffPicture?.baselineSimulation?.sfOdds || null;
  state.prefs.deltaSnapshots = {
    ...(state.prefs.deltaSnapshots || {}),
    week: nextWk,
    healthWeek: nextWk,
    statsByKey,
    playoffBaseline: baseSf
      ? {
          makePlayoffsPct: baseSf.makePlayoffsPct,
          winDivisionPct: baseSf.winDivisionPct,
          seed1ByePct: baseSf.seed1ByePct
        }
      : state.prefs.deltaSnapshots?.playoffBaseline || null
  };
  state._pendingWeekSnapshotRollover = null;
  saveUserPrefs(state.prefs);
}

async function toggleQuietPushAlerts() {
  const pushPrefs = state.prefs.pushAlerts || {
    enabled: false,
    channels: { tier1Breaking: true, dailyBriefReady: true, practiceDowngrades: false },
    subscribedAt: null,
    endpoint: ''
  };
  const workerBase = String(state.prefs?.workerBaseUrl || '').trim().replace(/\/+$/, '');

  if (pushPrefs.enabled) {
    // Disable cleanly
    try {
      const reg = await navigator.serviceWorker?.ready;
      const sub = await reg?.pushManager?.getSubscription?.();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe().catch(() => {});
        if (workerBase && /^https:\/\//i.test(workerBase)) {
          fetchWithAbortTimeout(
            `${workerBase}/api/push-unsubscribe`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ endpoint })
            },
            4500
          ).catch(() => {});
        }
      }
    } catch {}
    state.prefs.pushAlerts = { ...pushPrefs, enabled: false, endpoint: '', subscribedAt: null };
    state.pushStatusNotice = 'Quiet alerts turned off.';
    saveUserPrefs(state.prefs);
    if (state.sheetMode === 'settings') requestBackgroundRender({ sheet: true, preserveSheetScroll: true });
    return;
  }

  const support = evaluatePushSupportStatus();
  if (support.reason === 'ios_requires_pwa') {
    state.pushStatusNotice = 'On iPhone, tap Safari Share → Add to Home Screen first to enable Web Push.';
    renderSheet({ preserveScroll: true });
    return;
  }

  if (typeof Notification === 'undefined') {
    state.pushStatusNotice = 'Notifications are not supported in this browser.';
    renderSheet({ preserveScroll: true });
    return;
  }

  let perm = Notification.permission;
  if (perm === 'default') {
    try {
      perm = await Notification.requestPermission();
    } catch {
      perm = 'denied';
    }
  }
  if (perm !== 'granted') {
    state.pushStatusNotice = 'Notification permission was blocked. Enable it in browser site settings.';
    if (state.sheetMode === 'settings') requestBackgroundRender({ sheet: true, preserveSheetScroll: true });
    return;
  }

  let subscribedEndpoint = '';
  let noticeMsg = 'Quiet alerts active on this device.';

  if (workerBase && /^https:\/\//i.test(workerBase) && 'serviceWorker' in navigator && 'PushManager' in window) {
    try {
      const cfgRes = await fetchWithAbortTimeout(`${workerBase}/api/push-config`, {}, 4500);
      const cfgType = String(cfgRes.headers?.get?.('content-type') || '').toLowerCase();
      const cfg = cfgRes.ok && !cfgType.includes('text/html') ? await cfgRes.json() : null;
      if (cfg?.vapidPublicKey) {
        const reg = await navigator.serviceWorker.ready;
        const existingSub = await reg.pushManager.getSubscription();
        const sub =
          existingSub ||
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(cfg.vapidPublicKey)
          }));
        subscribedEndpoint = sub.endpoint || '';
        const saveRes = await fetchWithAbortTimeout(
          `${workerBase}/api/push-subscribe`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              subscription: sub.toJSON(),
              channels: pushPrefs.channels,
              author: state.prefs.authorName || ACTIVE_TEAM.brandName
            })
          },
          5000
        );
        if (saveRes.ok) {
          noticeMsg = 'Quiet Web Push alerts connected to Worker.';
        }
      }
    } catch {
      noticeMsg = 'Quiet alerts active locally (Worker push sync skipped).';
    }
  }

  state.prefs.pushAlerts = {
    ...pushPrefs,
    enabled: true,
    endpoint: subscribedEndpoint,
    subscribedAt: new Date().toISOString()
  };
  state.pushStatusNotice = noticeMsg;
  saveUserPrefs(state.prefs);
  if (state.sheetMode === 'settings') requestBackgroundRender({ sheet: true, preserveSheetScroll: true });
}

async function sendTestQuietAlert() {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    state.pushStatusNotice = 'Enable browser notification permission first.';
    renderSheet({ preserveScroll: true });
    return;
  }
  const title = `${ACTIVE_TEAM.brandName} · Quiet Alert Test`;
  const tzDailyLabel =
    ACTIVE_TEAM.timezone === 'America/Los_Angeles'
      ? '5:00 PM PT'
      : ACTIVE_TEAM.timezone === 'America/Denver' || ACTIVE_TEAM.timezone === 'America/Phoenix'
        ? '6:00 PM MT'
        : ACTIVE_TEAM.timezone === 'America/Chicago'
          ? '7:00 PM CT'
          : '8:00 PM ET';
  const body = `High-signal alerts only (Tier-1 breaking & ${tzDailyLabel} daily brief). Zero score spam.`;
  const alertIcon = ACTIVE_TEAM.assets?.appleTouchIconPng || `./assets/teams/${ACTIVE_TEAM.slug || '49ers'}/apple-touch-icon.png`;
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg?.showNotification) {
      await reg.showNotification(title, {
        body,
        icon: alertIcon,
        tag: `${ACTIVE_TEAM.slug}-quiet-test`
      });
    } else {
      new Notification(title, { body, icon: alertIcon });
    }
    state.pushStatusNotice = 'Test alert sent.';
  } catch {
    state.pushStatusNotice = 'Test alert triggered (check device notification center).';
  }
  if (state.sheetMode === 'settings') requestBackgroundRender({ sheet: true, preserveSheetScroll: true });
}

function getReportersMap() {
  return new Map((state.appData?.reporters?.reporters || []).map(r => [r.id, r]));
}

function getPlayerById(id) {
  if (!id || !state.appData?.roster?.players) return null;
  const sid = String(id);
  return (
    state.appData.roster.players.find(
      p => String(p.id) === sid || String(p.otcId) === sid || String(p.pfrId) === sid
    ) || null
  );
}

function getPlayoffSimCacheFingerprint() {
  const pp = state.appData?.seasonal?.playoffPicture;
  const inputs = pp?.simulatorInputs;
  const simStamp = pp?.lastSimulatedAt || inputs?.lastSimulatedAt || '';
  const activeRating = (inputs?.conferenceTeams || inputs?.nfcTeams || []).find(
    t => String(t?.abbr || '').toUpperCase() === String(ACTIVE_TEAM.abbr || '').toUpperCase()
  )?.powerRating ?? '';
  const rem = inputs?.remainingGames || [];
  let liveAndSpreadSig = '';
  for (let i = 0; i < rem.length; i++) {
    const g = rem[i];
    if (g?.liveHomeWinProb != null) {
      liveAndSpreadSig += `L${g.id}:${Math.round(Number(g.liveHomeWinProb) * 100)}`;
    } else if (g?.spreadLine != null) {
      liveAndSpreadSig += `S${g.id}:${g.spreadLine}`;
    }
  }
  return `${ACTIVE_TEAM.abbr}|${simStamp}|${activeRating}|${(inputs?.completedGames || []).length}|${rem.length}|${liveAndSpreadSig}`;
}

function getCoherentPlayoffBaseline() {
  const pp = state.appData?.seasonal?.playoffPicture;
  const inputs = pp?.simulatorInputs;
  if (!inputs) return pp?.baselineSimulation || null;
  // Normal path (0ms): static build & live ESPN Step 3/7b guarantee baselineSimulation matches inputs.
  if (!inputs._needsPlayoffResync && pp?.baselineSimulation) {
    return pp.baselineSimulation;
  }
  // Boot-race guard: if the user clicks a simulated game in the brief T=0..500ms window while
  // boot snapshot patching is still waiting on live ESPN hydration, derive the exact 0-override
  // baseline from the same `inputs` so simulated deltas can never drift from baseline.
  const baseKey = `${getPlayoffSimCacheFingerprint()}|[]`;
  if (monteCarloResultCache.has(baseKey)) {
    return monteCarloResultCache.get(baseKey);
  }
  const baseRes = runPlayoffMonteCarlo({
    ...inputs,
    targetTeam: ACTIVE_TEAM.abbr,
    conference: ACTIVE_TEAM.conference,
    forcedWinners: {},
    iterations: getRecommendedPlayoffIterations((inputs?.remainingGames || []).length),
    seed: 492026
  });
  setLruCacheEntry(monteCarloResultCache, baseKey, baseRes, 32);
  return baseRes;
}

function getMonteCarloResult() {
  const pp = state.appData?.seasonal?.playoffPicture;
  const inputs = pp?.simulatorInputs;
  if (!inputs) return pp?.baselineSimulation || null;

  const overrides = state.prefs.playoffForcedWinners || {};
  const overrideKeys = Object.keys(overrides);
  if (overrideKeys.length === 0) {
    return pp.baselineSimulation;
  }
  const canonicalOverrides = JSON.stringify(overrideKeys.sort().map(k => [k, overrides[k]]));
  const key = `${getPlayoffSimCacheFingerprint()}|${canonicalOverrides}`;
  if (monteCarloResultCache.has(key)) {
    const hit = monteCarloResultCache.get(key);
    setLruCacheEntry(monteCarloResultCache, key, hit, 32);
    return hit;
  }
  const targetIterations =
    pp?.baselineSimulation?.iterations || getRecommendedPlayoffIterations((inputs?.remainingGames || []).length);
  const result = runPlayoffMonteCarlo({
    ...inputs,
    targetTeam: ACTIVE_TEAM.abbr,
    conference: ACTIVE_TEAM.conference,
    forcedWinners: overrides,
    iterations: targetIterations,
    seed: 492026
  });
  setLruCacheEntry(monteCarloResultCache, key, result, 32);
  return result;
}

function getOtherConferenceMonteCarloPair() {
  const pp = state.appData?.seasonal?.playoffPicture;
  const inputs = pp?.simulatorInputs;
  if (!inputs) return { baseline: null, active: null };
  const activeConf = ACTIVE_TEAM.conference || 'NFC';
  const otherConf = activeConf === 'AFC' ? 'NFC' : 'AFC';
  const overrides = state.prefs.playoffForcedWinners || {};
  const overrideKeys = Object.keys(overrides);

  // Lazy opposite-conference guard: skip wasted synchronous opposite-conference simulation when
  // viewing the active team's own conference and no picked game involves an opposite-conference club.
  const viewingOtherConf =
    state.playoffStandingsView === 'league' ||
    (state.playoffStandingsConf === otherConf && state.playoffStandingsView !== 'league');
  let overrideTouchesOtherConf = false;
  if (overrideKeys.length > 0 && !viewingOtherConf) {
    const activeConfSet = new Set(
      (inputs.conferenceTeams || inputs.nfcTeams || []).map(t => String(t?.abbr || '').toUpperCase())
    );
    const overrideSet = new Set(overrideKeys.map(k => String(k)));
    for (const g of inputs.remainingGames || []) {
      if (!g || !overrideSet.has(String(g.id))) continue;
      const h = String(g.home || '').toUpperCase();
      const a = String(g.away || '').toUpperCase();
      if ((h && !activeConfSet.has(h)) || (a && !activeConfSet.has(a))) {
        overrideTouchesOtherConf = true;
        break;
      }
    }
  }

  const simFp = getPlayoffSimCacheFingerprint();
  const hasWarmBaseline = cachedOtherConfBaselineKey === simFp && Boolean(cachedOtherConfBaselineResult);
  if (!viewingOtherConf && !overrideTouchesOtherConf) {
    return {
      baseline: hasWarmBaseline ? cachedOtherConfBaselineResult : null,
      active: hasWarmBaseline ? cachedOtherConfBaselineResult : null
    };
  }

  const otherCfg = buildOtherConferenceSimulatorConfig(inputs, otherConf);
  if (!otherCfg) return { baseline: null, active: null };

  const otherIterations = getRecommendedPlayoffIterations((otherCfg?.remainingGames || []).length);
  if (!hasWarmBaseline) {
    cachedOtherConfBaselineKey = simFp;
    cachedOtherConfBaselineResult = runPlayoffMonteCarlo({
      ...otherCfg,
      iterations: otherIterations,
      seed: 492026
    });
  }

  if (overrideKeys.length === 0 || (!viewingOtherConf && !overrideTouchesOtherConf)) {
    return {
      baseline: cachedOtherConfBaselineResult,
      active: cachedOtherConfBaselineResult
    };
  }

  const canonicalOverrides = JSON.stringify(overrideKeys.sort().map(k => [k, overrides[k]]));
  const key = `${simFp}|${canonicalOverrides}`;
  if (otherConfMcResultCache.has(key)) {
    const hit = otherConfMcResultCache.get(key);
    setLruCacheEntry(otherConfMcResultCache, key, hit, 32);
    return {
      baseline: cachedOtherConfBaselineResult,
      active: hit
    };
  }
  const activeRes = runPlayoffMonteCarlo({
    ...otherCfg,
    forcedWinners: overrides,
    iterations: cachedOtherConfBaselineResult?.iterations || otherIterations,
    seed: 492026
  });
  setLruCacheEntry(otherConfMcResultCache, key, activeRes, 32);
  return {
    baseline: cachedOtherConfBaselineResult,
    active: activeRes
  };
}

function patchDynamicRootingRowInDom(updatedRow, overrides) {
  if (!updatedRow || state.activeNavTab !== 'season' || state.seasonSubTab !== 'playoffs') return;
  const weeksEl = document.querySelector('[data-rooting-guide-weeks]');
  if (!weeksEl) return;
  const targetId = String(updatedRow.gameId ?? '');
  const rowEl = [...weeksEl.querySelectorAll('[data-rooting-game-id]')].find(
    el => el.getAttribute('data-rooting-game-id') === targetId
  );
  if (!rowEl) return;
  const lineEl = rowEl.querySelector('[data-rooting-impact-line]');
  if (lineEl) {
    lineEl.innerHTML = renderRootingGameImpactLineHtml(updatedRow, overrides);
    lineEl.style.opacity = '';
  }
  const picked = overrides?.[targetId] || null;
  const leverageSwing =
    picked && typeof updatedRow.pickedDeltaPct === 'number' && Number.isFinite(updatedRow.pickedDeltaPct)
      ? Math.abs(updatedRow.pickedDeltaPct)
      : Math.max(
          Math.abs(Number(updatedRow.primaryDeltaPct || 0)),
          Math.abs(Number(updatedRow.primaryLossDeltaPct || 0))
        );
  const barEl = rowEl.querySelector('[data-rooting-leverage-bar]');
  const highlightRec = !isNeutralRivalClashRow(updatedRow);
  if (barEl) {
    const fillEl = barEl.firstElementChild;
    if (leverageSwing >= 0.5 && (picked || highlightRec) && fillEl) {
      const pct = Math.max(6, Math.min(100, Math.round((leverageSwing / 18) * 100)));
      const tone = leverageSwing >= 8 ? 'var(--emerald)' : leverageSwing >= 3 ? 'var(--gold)' : 'var(--text-muted)';
      barEl.style.display = '';
      fillEl.style.width = `${pct}%`;
      fillEl.style.background = tone;
    } else {
      barEl.style.display = 'none';
    }
  }
  for (const btn of rowEl.querySelectorAll('.team-pick-btn[data-side]')) {
    const side = btn.getAttribute('data-side');
    btn.classList.toggle('recommended', highlightRec && side === updatedRow.recommendedWinner);
  }
}

function getDynamicRootingGuideState(mcSimResult) {
  const pp = state.appData?.seasonal?.playoffPicture;
  const baseRows = Array.isArray(pp?.rootingLeverage) ? pp.rootingLeverage : [];
  const inputs = pp?.simulatorInputs;
  const overrides = state.prefs?.playoffForcedWinners || {};
  const overrideKeys = Object.keys(overrides);

  if (overrideKeys.length === 0 || !inputs || baseRows.length === 0) {
    dynamicRootingRunSeq++;
    activeDynamicRootingJob = null;
    return { rows: baseRows, pending: false };
  }

  const canonicalOverridesKey = JSON.stringify(
    overrideKeys
      .sort()
      .map(k => [k, overrides[k]])
  );
  const cacheKey = `${getPlayoffSimCacheFingerprint()}|${canonicalOverridesKey}`;

  if (dynamicRootingCache.has(cacheKey)) {
    activeDynamicRootingJob = null;
    return { rows: dynamicRootingCache.get(cacheKey), pending: false };
  }

  if (activeDynamicRootingJob && activeDynamicRootingJob.cacheKey === cacheKey) {
    return { rows: activeDynamicRootingJob.rows, pending: activeDynamicRootingJob.pending };
  }

  const runToken = ++dynamicRootingRunSeq;
  const baselineSim = getCoherentPlayoffBaseline();
  const simConfig = {
    ...inputs,
    targetTeam: ACTIVE_TEAM.abbr,
    conference: ACTIVE_TEAM.conference,
    forcedWinners: { ...overrides }
  };

  const targetIterations =
    mcSimResult?.iterations ||
    baselineSim?.iterations ||
    getRecommendedPlayoffIterations((inputs?.remainingGames || []).length);

  // Seed initial working rows synchronously:
  // - If exactly 1 pick is active, that picked game's exact impact is computed in 0ms from baselineSim vs mcSimResult!
  // - All remaining games keep their current visible numbers with `_isUpdating: true` while evaluating at exact parity in non-blocking ticks.
  const queueIndices = [];
  const workingRows = baseRows.map((g, idx) => {
    const gid = String(g.gameId ?? g.id ?? '');
    if (overrideKeys.length === 1 && overrides[gid] && baselineSim && mcSimResult) {
      const exactPicked = evaluateSingleRootingGame(simConfig, g, {
        iterations: targetIterations,
        seed: 492026,
        currentSim: mcSimResult,
        baselineSim,
        fastAdaptive: false
      });
      if (exactPicked) return exactPicked;
    }
    queueIndices.push(idx);
    return { ...g, _isUpdating: true };
  });

  if (queueIndices.length === 0) {
    if (dynamicRootingCache.size >= 16) {
      const oldestKey = dynamicRootingCache.keys().next().value;
      if (oldestKey !== undefined) dynamicRootingCache.delete(oldestKey);
    }
    dynamicRootingCache.set(cacheKey, workingRows);
    activeDynamicRootingJob = null;
    return { rows: workingRows, pending: false };
  }

  const useFastAdaptive = queueIndices.length > 6;
  const job = { cacheKey, token: runToken, rows: workingRows, pending: true };
  activeDynamicRootingJob = job;

  let qPos = 0;
  const runNextChunk = () => {
    if (runToken !== dynamicRootingRunSeq) return;
    if (qPos >= queueIndices.length) {
      job.pending = false;
      if (dynamicRootingCache.size >= 16) {
        const oldestKey = dynamicRootingCache.keys().next().value;
        if (oldestKey !== undefined) dynamicRootingCache.delete(oldestKey);
      }
      dynamicRootingCache.set(cacheKey, job.rows);
      if (activeDynamicRootingJob === job) activeDynamicRootingJob = null;
      const weeksEl = document.querySelector('[data-rooting-guide-weeks]');
      if (weeksEl) weeksEl.setAttribute('data-rooting-sim-state', 'ready');
      return;
    }

    const rowIdx = queueIndices[qPos++];
    const origRow = baseRows[rowIdx];
    const updatedRow = evaluateSingleRootingGame(simConfig, origRow, {
      iterations: targetIterations,
      seed: 492026,
      currentSim: mcSimResult,
      baselineSim,
      fastAdaptive: useFastAdaptive
    });
    if (runToken !== dynamicRootingRunSeq) return;
    if (updatedRow) {
      job.rows[rowIdx] = updatedRow;
      patchDynamicRootingRowInDom(updatedRow, overrides);
    } else {
      job.rows[rowIdx] = { ...origRow, _isUpdating: false };
    }
    setTimeout(runNextChunk, 0);
  };

  setTimeout(runNextChunk, 0);
  return { rows: workingRows, pending: true };
}

function getAllEpisodes() {
  const base = state.appData?.podcastIndex?.episodes || [];
  const workerEps = state.workerSharedFeed?.episodes || [];
  const localEps = state.prefs.localCustomEpisodes || [];
  const deletedSet = new Set(state.prefs.deletedEpisodeIds || []);
  const merged = [...localEps, ...workerEps, ...base];
  const seen = new Set();
  return merged.filter(ep => {
    if (!ep?.id || seen.has(ep.id) || deletedSet.has(ep.id)) return false;
    seen.add(ep.id);
    return true;
  });
}

function getAllAnalyses() {
  const base = state.appData?.podcastIndex?.sharedAnalyses || [];
  const workerItems = state.workerSharedFeed?.analyses || [];
  const localItems = state.prefs.localCustomAnalyses || [];
  const deletedSet = new Set(state.prefs.deletedAnalysisIds || []);
  const merged = [...localItems, ...workerItems, ...base];
  const seen = new Set();
  return merged.filter(item => {
    if (!item?.id || seen.has(item.id) || deletedSet.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function getSavedAnalyses() {
  const activeList = getAllAnalyses().filter(
    item => !isCompletedGameAvailabilityCluster(item, state.appData)
  );
  if (activeList.length > 1) {
    const normal = [];
    const demoted = [];
    for (const item of activeList) {
      if (isActiveInGameAvailabilityCluster(item, state.appData)) {
        demoted.push(item);
      } else {
        normal.push(item);
      }
    }
    return [...normal, ...demoted];
  }
  return activeList;
}

function preserveFocusAroundRender(renderFn) {
  const active = document.activeElement;
  const activeId = active?.id || null;
  const selStart = typeof active?.selectionStart === 'number' ? active.selectionStart : null;
  const selEnd = typeof active?.selectionEnd === 'number' ? active.selectionEnd : null;

  renderFn();

  if (activeId) {
    const nextEl = document.getElementById(activeId);
    if (nextEl && typeof nextEl.focus === 'function') {
      nextEl.focus({ preventScroll: true });
      if (selStart != null && typeof nextEl.setSelectionRange === 'function') {
        try {
          nextEl.setSelectionRange(selStart, selEnd ?? selStart);
        } catch {}
      }
    }
  }
}

function syncLiveWireButtonsDom() {
  const syncAnchorIso = state.lastWireSyncAt || state.appData?.meta?.updatedAt || '';
  const syncAge = syncAnchorIso ? formatRelativeAge(syncAnchorIso) : '1m ago';
  const syncing = Boolean(state.isSyncingWire);

  const sheetSyncBtn = document.getElementById('sheetSyncWireBtn');
  if (sheetSyncBtn) {
    if (state.sheetMode === 'player' && state.appData) {
      sheetSyncBtn.hidden = false;
      const prevSyncing = sheetSyncBtn.classList.contains('is-syncing');
      sheetSyncBtn.classList.toggle('is-syncing', syncing);
      sheetSyncBtn.setAttribute('aria-busy', syncing ? 'true' : 'false');
      const existingLabel = sheetSyncBtn.querySelector('#sheetSyncWireLabel');
      const nextText = syncing ? 'Sync…' : syncAge;
      if (existingLabel && prevSyncing === syncing) {
        if (existingLabel.textContent !== nextText) existingLabel.textContent = nextText;
      } else if (!isPointerInteractionActive) {
        sheetSyncBtn.innerHTML = `${iconSvg(syncing ? 'loader' : 'bolt', 12, syncing ? 'wire-sync-spin' : '')}<span id="sheetSyncWireLabel">${esc(nextText)}</span>`;
      }
    } else {
      sheetSyncBtn.hidden = true;
      sheetSyncBtn.classList.remove('is-syncing');
      sheetSyncBtn.setAttribute('aria-busy', 'false');
    }
  }

  document
    .querySelectorAll('#mainView [data-action="sync-live-wire-now"]')
    .forEach(btn => {
      const prevSyncing = btn.classList.contains('is-syncing');
      btn.classList.toggle('is-syncing', syncing);
      btn.setAttribute('aria-busy', syncing ? 'true' : 'false');
      const existingSpan = btn.querySelector('span');
      const nextText = syncing ? 'Sync…' : syncAge;
      if (existingSpan && prevSyncing === syncing) {
        if (existingSpan.textContent !== nextText) existingSpan.textContent = nextText;
      } else if (!isPointerInteractionActive) {
        btn.innerHTML = `${iconSvg(syncing ? 'loader' : 'bolt', 12, syncing ? 'wire-sync-spin' : '')}<span>${esc(nextText)}</span>`;
      }
    });
}

const TAB_HEADER_TITLES = {
  home: ACTIVE_TEAM.brandName || '49ers Faithful',
  news: 'News & Film',
  season: 'Game & Season',
  roster: 'Roster & Cap',
  audio: 'Audio & AI'
};

function formatCompactHeaderStanding(rawSummary = '') {
  const fallbackDiv = ACTIVE_TEAM.division || 'NFC West';
  const clean = String(rawSummary || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return fallbackDiv;
  const parts = clean
    .split(/\s*[•·]\s*/)
    .map(part =>
      part
        .replace(/\bin\s+((?:NFC|AFC)\s+(?:North|South|East|West))\b/i, '$1')
        .replace(/\bWild\s*Card\s+in\s+(?:NFC|AFC)\b/i, 'Seed')
        .replace(/\bSeed\s+in\s+(?:NFC|AFC)\b/i, 'Seed')
        .replace(/\bin\s+(NFC|AFC)\b/i, '$1')
        .trim()
    )
    .filter(p => p && !/^outside\s+playoffs$/i.test(p) && !/^eliminated$/i.test(p));
  return parts.length > 0 ? parts.slice(0, 2).join(' · ') : fallbackDiv;
}

function renderHeader() {
  const activeTab = state.activeNavTab || 'home';
  const topHeaderEl = document.querySelector('.top-header');
  if (topHeaderEl) {
    topHeaderEl.setAttribute('data-active-tab', activeTab);
  }
  const titleEl = document.getElementById('headerTitleText');
  if (titleEl) {
    titleEl.textContent = TAB_HEADER_TITLES[activeTab] || ACTIVE_TEAM.brandName || '49ers Faithful';
  }
  if (!state.appData) {
    syncTopHeaderHeight();
    return;
  }
  const m = state.appData.meta || {};
  const recPill = document.getElementById('headerRecordPill');
  const subStatus = document.getElementById('headerSubStatus');
  if (recPill) recPill.textContent = m.teamRecord || '—';
  if (subStatus) {
    const compactStanding = formatCompactHeaderStanding(m.standingSummary || ACTIVE_TEAM.division || 'NFC West');
    const syncAge = formatRelativeAge(state.lastWireSyncAt || m.updatedAt);
    subStatus.innerHTML = `<span class="header-standing-text">${esc(compactStanding)}</span><span class="header-sub-sep" aria-hidden="true">·</span><span class="header-live-sync" title="Live data synced ${esc(syncAge)}"><span class="live-pulse-dot" aria-hidden="true"></span><span><span class="header-sync-verb">Synced </span>${esc(syncAge)}</span></span>`;
  }
  syncLiveWireButtonsDom();
  syncTopHeaderHeight();
}

function renderNavTabs() {
  document.querySelectorAll('.nav-tab-btn').forEach(btn => {
    const tab = btn.getAttribute('data-nav-tab');
    btn.classList.toggle('active', tab === state.activeNavTab);
  });
}

let lastRenderedMainTab = '';
let lastRenderedViewKey = '';
let lastRenderedMainHtml = '';
let lastRenderedMainStableHtml = '';
let lastRenderedNewsSnapshot = null;
const failedImageUrls = new Set();

function recordFailedImageUrl(src) {
  const clean = String(src || '').trim();
  if (!clean) return;
  if (failedImageUrls.size >= 220) {
    const first = failedImageUrls.values().next().value;
    if (first) failedImageUrls.delete(first);
  }
  failedImageUrls.add(clean);
}

function reapplyKnownFailedImageWrappers(rootEl) {
  if (!rootEl || failedImageUrls.size === 0) return;
  rootEl.querySelectorAll('img[src]').forEach(img => {
    const src = String(img.getAttribute('src') || '').trim();
    if (!src || !failedImageUrls.has(src)) return;
    const wrap = img.closest(
      '.player-avatar, .team-logo-wrap, .gc-ldr-avatar, .salient-hero-banner, .rich-feed-media-card, .quoted-post-media-link, .raw-item-thumb, .video-thumb-stage, .beat-podcast-art-wrap, .home-pod-art-item, .tweet-linked-article-media, .ncaa-mini-logo, .gemini-guide-gif-wrap'
    );
    if (wrap) wrap.classList.add('img-error');
  });
}

function syncVisibleRelativeAgesInPlace(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll('[data-wire-age][data-published-at]').forEach(el => {
    const iso = el.getAttribute('data-published-at');
    if (!iso) return;
    const prefix = el.getAttribute('data-age-prefix') || '';
    const nextTxt = `${prefix}${formatRelativeAge(iso)}`;
    if (el.textContent !== nextTxt) el.textContent = nextTxt;
  });
  rootEl.querySelectorAll('[data-daily-brief-age][data-published-at]').forEach(el => {
    const iso = el.getAttribute('data-published-at');
    if (!iso) return;
    const nextTxt = formatRelativeAge(iso);
    if (el.textContent !== nextTxt) el.textContent = nextTxt;
  });
}

function clearPendingNewsRefresh() {
  state.pendingNewsRefresh = null;
  syncPendingNewsUpdatesPillDom();
}

function syncPendingNewsUpdatesPillDom() {
  const pill = document.getElementById('newsPendingUpdatesPill');
  if (!pill) return;
  const pending = state.pendingNewsRefresh;
  const shouldShow =
    Boolean(pending && pending.pillLabel) &&
    state.activeNavTab === 'news' &&
    !state.sheetMode &&
    !state.rankModal;
  if (!shouldShow) {
    pill.hidden = true;
    pill.classList.remove('is-breaking');
    return;
  }
  pill.classList.toggle('is-breaking', Boolean(pending.hasBreakingAdded));
  const nextHtml = `<span class="news-pending-updates-pill-arrow" aria-hidden="true">↑</span><span>${esc(pending.pillLabel)}</span>`;
  if (pill.innerHTML !== nextHtml) {
    pill.innerHTML = nextHtml;
  }
  pill.setAttribute('aria-label', `${pending.pillLabel} — jump to top to view`);
  pill.hidden = false;
}

const ANCHOR_CANDIDATE_SELECTOR =
  '.brief-card[data-read-key], [data-daily-news-brief], [data-dashboard-block], [data-gamecast-drive-id], [data-rooting-game-id], [data-rooting-week], [data-episode-id], [data-analysis-id], [data-prospect-id], .card[id], .card';

function getReadingAnchorKey(el, cardIndex = -1) {
  if (!el) return '';
  if (el.classList?.contains('brief-card') && el.hasAttribute('data-read-key')) {
    return `brief-card:${el.getAttribute('data-read-key')}`;
  }
  if (el.hasAttribute('data-daily-news-brief')) {
    return 'daily-brief';
  }
  if (el.hasAttribute('data-dashboard-block')) {
    return `block:${el.getAttribute('data-dashboard-block')}`;
  }
  if (el.hasAttribute('data-gamecast-drive-id')) {
    return `drive:${el.getAttribute('data-gamecast-drive-id')}`;
  }
  if (el.hasAttribute('data-rooting-game-id')) {
    return `rooting-game:${el.getAttribute('data-rooting-game-id')}`;
  }
  if (el.hasAttribute('data-rooting-week')) {
    return `rooting-week:${el.getAttribute('data-rooting-week')}`;
  }
  if (el.hasAttribute('data-episode-id') && el.classList?.contains('card')) {
    return `episode:${el.getAttribute('data-episode-id')}`;
  }
  if (el.hasAttribute('data-analysis-id') && el.classList?.contains('card')) {
    return `analysis:${el.getAttribute('data-analysis-id')}`;
  }
  if (el.hasAttribute('data-prospect-id')) {
    return `prospect:${el.getAttribute('data-prospect-id')}`;
  }
  if (el.id) {
    return `id:${el.id}`;
  }
  if (el.classList?.contains('card') && cardIndex >= 0) {
    return `card-idx:${cardIndex}`;
  }
  return '';
}

function findReadingAnchorElement(rootEl, anchorKey) {
  if (!rootEl || !anchorKey) return null;
  if (anchorKey === 'daily-brief') {
    return rootEl.querySelector('[data-daily-news-brief]');
  }
  if (anchorKey.startsWith('brief-card:')) {
    const k = anchorKey.slice('brief-card:'.length);
    return rootEl.querySelector(`.brief-card[data-read-key="${CSS.escape(k)}"]`);
  }
  if (anchorKey.startsWith('block:')) {
    const k = anchorKey.slice('block:'.length);
    return rootEl.querySelector(`[data-dashboard-block="${CSS.escape(k)}"]`);
  }
  if (anchorKey.startsWith('drive:')) {
    const k = anchorKey.slice('drive:'.length);
    return rootEl.querySelector(`[data-gamecast-drive-id="${CSS.escape(k)}"]`);
  }
  if (anchorKey.startsWith('rooting-game:')) {
    const k = anchorKey.slice('rooting-game:'.length);
    return rootEl.querySelector(`[data-rooting-game-id="${CSS.escape(k)}"]`);
  }
  if (anchorKey.startsWith('rooting-week:')) {
    const k = anchorKey.slice('rooting-week:'.length);
    return rootEl.querySelector(`[data-rooting-week="${CSS.escape(k)}"]`);
  }
  if (anchorKey.startsWith('episode:')) {
    const k = anchorKey.slice('episode:'.length);
    return rootEl.querySelector(`.card[data-episode-id="${CSS.escape(k)}"]`);
  }
  if (anchorKey.startsWith('analysis:')) {
    const k = anchorKey.slice('analysis:'.length);
    return rootEl.querySelector(`.card[data-analysis-id="${CSS.escape(k)}"]`);
  }
  if (anchorKey.startsWith('prospect:')) {
    const k = anchorKey.slice('prospect:'.length);
    return rootEl.querySelector(`[data-prospect-id="${CSS.escape(k)}"]`);
  }
  if (anchorKey.startsWith('id:')) {
    const id = anchorKey.slice('id:'.length);
    return rootEl.querySelector(`#${CSS.escape(id)}`);
  }
  if (anchorKey.startsWith('card-idx:')) {
    const idx = Number(anchorKey.slice('card-idx:'.length));
    if (Number.isInteger(idx) && idx >= 0) {
      return rootEl.querySelectorAll('.card')[idx] || null;
    }
  }
  return null;
}

function captureViewportReadingAnchors(mainEl) {
  if (!mainEl || typeof window === 'undefined') return null;
  const scrollY = window.scrollY || 0;
  if (scrollY <= 8) return null;
  const headerBottom = Math.max(
    0,
    Math.round(document.querySelector('.top-header')?.getBoundingClientRect()?.bottom || 58)
  );
  const vh = window.innerHeight || document.documentElement?.clientHeight || 844;
  const allCards = Array.from(mainEl.querySelectorAll('.card'));
  const cardIndexMap = new Map(allCards.map((c, idx) => [c, idx]));
  const candidates = Array.from(mainEl.querySelectorAll(ANCHOR_CANDIDATE_SELECTOR));
  const inView = [];
  const straddling = [];
  const seenKeys = new Set();
  for (const el of candidates) {
    const key = getReadingAnchorKey(el, cardIndexMap.has(el) ? cardIndexMap.get(el) : -1);
    if (!key || seenKeys.has(key)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.height <= 0) continue;
    if (rect.bottom <= headerBottom + 4) continue;
    if (rect.top >= vh) break;
    seenKeys.add(key);
    if (rect.top >= headerBottom - 12) {
      inView.push({ key, prevTop: rect.top });
    } else {
      straddling.push({ key, prevTop: rect.top });
    }
    if (inView.length >= 3) break;
  }
  const ordered = [...inView, ...straddling].slice(0, 4);
  if (ordered.length === 0) return null;
  return { prevScrollY: scrollY, anchors: ordered };
}

function restoreViewportReadingAnchors(mainEl, captured) {
  if (!mainEl || !captured || !Array.isArray(captured.anchors) || captured.anchors.length === 0) {
    return false;
  }
  const curY = window.scrollY || 0;
  const maxScrollY = Math.max(
    0,
    (document.documentElement?.scrollHeight || 0) - (window.innerHeight || 0)
  );
  for (const anchor of captured.anchors) {
    const nextEl = findReadingAnchorElement(mainEl, anchor.key);
    if (!nextEl) continue;
    const nextRect = nextEl.getBoundingClientRect();
    if (nextRect.height <= 0 && nextRect.top === 0) continue;
    const targetY = computeScrollAnchorTargetY({
      prevAnchorTop: anchor.prevTop,
      nextAnchorTop: nextRect.top,
      currentScrollY: curY,
      maxScrollY
    });
    if (Math.abs(targetY - curY) >= 1) {
      window.scrollTo({ top: targetY, behavior: 'instant' });
    }
    return true;
  }
  return false;
}

const HORIZONTAL_SCROLL_SELECTOR = '.table-scroll, [data-scroll-anchor="right"], .sub-tabs, .filter-strip';

function captureHorizontalScrollPositions(mainEl) {
  if (!mainEl) return null;
  const els = Array.from(mainEl.querySelectorAll(HORIZONTAL_SCROLL_SELECTOR));
  if (els.length === 0) return null;
  const saved = new Map();
  els.forEach((el, idx) => {
    if (el.scrollLeft > 0) {
      const key = el.id ? `id:${el.id}` : `idx:${idx}`;
      saved.set(key, el.scrollLeft);
    }
  });
  return saved.size > 0 ? saved : null;
}

function restoreHorizontalScrollPositions(mainEl, savedMap) {
  if (!mainEl || !savedMap || savedMap.size === 0) return;
  const els = Array.from(mainEl.querySelectorAll(HORIZONTAL_SCROLL_SELECTOR));
  els.forEach((el, idx) => {
    const key = el.id ? `id:${el.id}` : `idx:${idx}`;
    if (savedMap.has(key)) {
      el.scrollLeft = savedMap.get(key);
    }
  });
}

function getDetailsPreservationSignature(el) {
  if (!el) return '';
  if (el.hasAttribute('data-parent-read-key')) {
    return `similar-parent=${el.getAttribute('data-parent-read-key')}`;
  }
  for (const attr of [
    'data-gameday-active-roster',
    'data-stats-expander',
    'data-matchup-stats-expander',
    'data-ps-elevations-card',
    'data-cap-positional-spend',
    'data-daily-brief-sources',
    'data-presser-takeaways',
    'data-news-sources-details',
    'data-related-cluster-details',
    'data-rooting-week',
    'data-prospect-id',
    'data-gamecast-drive-id'
  ]) {
    if (el.hasAttribute(attr)) return `${attr}=${el.getAttribute(attr) || '1'}`;
  }
  const sumTxt = String(el.querySelector('summary')?.textContent || '')
    .replace(/\(\d+\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return sumTxt ? `sum:${sumTxt}` : '';
}

function syncCurrentNavContext() {
  const tab = state.activeNavTab || 'home';
  let sub = '';
  if (tab === 'season') {
    sub =
      state.seasonSubTab === 'draft_prep' && state.draftSubTab === 'class'
        ? 'draft_class'
        : state.seasonSubTab || 'matchup';
  } else if (tab === 'roster') {
    sub = state.rosterSubTab || 'roster';
  } else if (tab === 'news') {
    sub = state.newsCategoryFilter || 'all';
  } else if (tab === 'audio') {
    sub = state.studioSubTab || 'beat_podcasts';
  }
  const isLocalPlayerSheet = Boolean(
    state.sheetMode === 'player' && !state.sheetRemoteContext && state.sheetPlayerId
  );
  const localSheetPlayer = isLocalPlayerSheet ? getPlayerById(state.sheetPlayerId) : null;
  setCurrentNavigationContext({
    tab,
    sub,
    gameId: tab === 'season' && sub === 'gamecast' ? state.gamecastGameId || '' : '',
    sview: tab === 'season' && sub === 'playoffs' ? state.playoffStandingsView || '' : '',
    sconf: tab === 'season' && sub === 'playoffs' ? state.playoffStandingsConf || '' : '',
    player: isLocalPlayerSheet ? localSheetPlayer?.id || state.sheetPlayerId : '',
    ppos: isLocalPlayerSheet ? localSheetPlayer?.position || '' : '',
    ptab: isLocalPlayerSheet ? state.sheetPlayerTab || 'overview' : ''
  });
}

function applyDeepLinkRouteToState(route, { openPlayerSheet = false } = {}) {
  if (!route || !route.hasRoute) return false;
  let applied = false;
  if (route.tab && VALID_NAV_TABS.has(route.tab)) {
    state.activeNavTab = route.tab;
    applied = true;
  }
  if (route.tab === 'season' && route.sub) {
    if (route.sub === 'draft_class') {
      state.seasonSubTab = 'draft_prep';
      state.draftSubTab = 'class';
    } else {
      state.seasonSubTab = route.sub;
      if (route.sub === 'draft_prep') state.draftSubTab = 'prep';
    }
    if (route.sub === 'gamecast') {
      state.userPickedSeasonSubDuringLive = true;
      if (isNumericEspnGameId(route.gameId)) state.gamecastGameId = route.gameId;
    }
    if (route.sub === 'playoffs') {
      if (route.sview) state.playoffStandingsView = route.sview;
      if (route.sconf) state.playoffStandingsConf = route.sconf;
    }
    applied = true;
  } else if (route.tab === 'roster' && route.sub) {
    state.rosterSubTab = route.sub;
    applied = true;
  } else if (route.tab === 'news' && route.sub && VALID_NEWS_CATEGORIES.has(route.sub)) {
    state.newsCategoryFilter = route.sub;
    applied = true;
  } else if (route.tab === 'audio' && route.sub) {
    state.studioSubTab = route.sub;
    applied = true;
  }

  if (openPlayerSheet && route.player && state.appData?.roster?.players) {
    const players = state.appData.roster.players;
    const matched =
      getPlayerById(route.player) ||
      findPlayerInTeamRoster(players, {
        playerId: /^\d+$/.test(route.player) ? route.player : '',
        name: route.player,
        position: route.ppos || ''
      });
    if (matched) {
      state.sheetRemoteContext = null;
      state.sheetMode = 'player';
      state.sheetPlayerId = matched.id;
      state.sheetPlayerTab = route.ptab || 'overview';
      state.sheetPlayerStatsMode = '2026';
      state.sheetPlayerGameLogSub = 'games';
      state.sheetPlayerGameLogMetric = '';
      state.sheetPlayerGameLogMetricPickerOpen = false;
      state.sheetPlayerTxScenario = 'cut';
      state.sheetPlayerMentionsSort = 'top';
      applied = true;
    }
  }
  if (applied) syncCurrentNavContext();
  return applied;
}

let filteredRawStreamMemo = { sig: '', rawRef: null, items: [] };
function getFilteredNewsRawStream(reportersMap) {
  const raw = state.appData?.news?.rawStream || [];
  const p = state.prefs || {};
  const disRep = Array.isArray(p.disabledReporterIds) ? p.disabledReporterIds.join(',') : '';
  const disOut = Array.isArray(p.disabledOutlets) ? p.disabledOutlets.join(',') : '';
  const firstId = raw[0]?.id || raw[0]?.url || '';
  const lastId = raw.length > 0 ? raw[raw.length - 1]?.id || raw[raw.length - 1]?.url || '' : '';
  const sig = `${raw.length}|${firstId}|${lastId}|${p.hideFluff ? 1 : 0}|${disRep}|${disOut}|${reportersMap ? reportersMap.size : 0}`;
  if (filteredRawStreamMemo.sig === sig && filteredRawStreamMemo.rawRef === raw) {
    return filteredRawStreamMemo.items;
  }
  const filtered = filterNewsByUserPrefs(raw, reportersMap, p);
  filteredRawStreamMemo = { sig, rawRef: raw, items: filtered };
  return filtered;
}

let newsLoadMoreObserver = null;
function bindNewsLoadMoreObserver(mainEl) {
  if (newsLoadMoreObserver) {
    try {
      newsLoadMoreObserver.disconnect();
    } catch {}
    newsLoadMoreObserver = null;
  }
  if (!mainEl || state.activeNavTab !== 'news' || typeof IntersectionObserver !== 'function') return;
  const loadMoreBtn = mainEl.querySelector('[data-action="load-more-news"]');
  if (!loadMoreBtn) return;
  newsLoadMoreObserver = new IntersectionObserver(
    entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      if (state.activeNavTab !== 'news') return;
      if (newsLoadMoreObserver) {
        newsLoadMoreObserver.disconnect();
        newsLoadMoreObserver = null;
      }
      state.newsVisibleLimit = Math.min(120, Math.max(36, Number(state.newsVisibleLimit) || 36) + 36);
      requestBackgroundRender({ main: true });
    },
    { rootMargin: '600px 0px' }
  );
  newsLoadMoreObserver.observe(loadMoreBtn);
}

function renderMain({ isBackground = false, forceNewsApply = false, preserveScrollAnchor = false } = {}) {
  if (!state.appData) return;
  const mainEl = document.getElementById('mainView');
  if (!mainEl) return;

  syncCurrentNavContext();

  // Explicit user renders supersede any queued background render
  if (!isBackground) {
    pendingBgRender.main = false;
    pendingBgRender.forceNewsApply = false;
    closeJargonPopover();
  }
  registerRosterPlayersForInlineLinks(state.appData?.roster?.players);
  registerPeerDirectoryForCrossLinks(state.appData?.roster?.peerDirectory);

  const shouldPreserveReadingState = Boolean(isBackground || preserveScrollAnchor);

  // Sync currently open collapsible Rooting Guide week cards BEFORE building nextMainHtml
  // so expanded Week N+1 cards never collapse when picking games or before queued toggle events fire.
  if (mainEl.querySelector('[data-rooting-guide-weeks]')) {
    const openRooting = Array.from(mainEl.querySelectorAll('details[data-rooting-week][open]'))
      .map(el => Number(el.getAttribute('data-rooting-week')))
      .filter(Number.isFinite);
    state.expandedRootingWeeks = new Set(openRooting);
  }

  // Preserve user-expanded `<details>` disclosures and inline "Show more" summaries across renders
  const openDetailSignatures = shouldPreserveReadingState
    ? new Set(
        Array.from(mainEl.querySelectorAll('details[open]'))
          .map(getDetailsPreservationSignature)
          .filter(Boolean)
      )
    : null;
  const expandedSummaryKeys = shouldPreserveReadingState
    ? new Set(
        Array.from(mainEl.querySelectorAll('.brief-card[data-read-key] [data-expandable-summary="expanded"]'))
          .map(el => el.closest('.brief-card[data-read-key]')?.getAttribute('data-read-key'))
          .filter(Boolean)
      )
    : null;

  const sortedCapYears = Object.keys(state.appData.cap?.years || {}).sort();
  const primaryCapYear = sortedCapYears[0] || '2026';
  const activeCapYear =
    state.capSelectedYear && state.appData.cap?.years?.[state.capSelectedYear]
      ? String(state.capSelectedYear)
      : primaryCapYear;
  state.capSelectedYear = activeCapYear;

  const tab = state.activeNavTab;
  const reportersMap =
    tab === 'home' || tab === 'news' || (tab === 'season' && state.seasonSubTab === 'health')
      ? getReportersMap()
      : null;

  let nextMainHtml = null;
  if (tab === 'home') {
    const filteredRawItems = getFilteredNewsRawStream(reportersMap);
    const homeSimCapResult = simulateCapScenario(
      state.appData.cap,
      getCapMovesForYear(primaryCapYear),
      { baseYear: primaryCapYear }
    );
    const { orderedBlocks } = resolveHomeDashboardState();
    const mcSimResult = orderedBlocks.some(b => b.id === 'playoff_picture') ? getMonteCarloResult() : null;
    nextMainHtml = renderHomeDashboardHtml({
      orderedBlocks,
      isCustomizingLayout: false,
      appData: state.appData,
      simCapResult: homeSimCapResult,
      mcSimResult,
      filteredRawItems,
      userPrefs: state.prefs,
      activeVideosSet: state.activeVideosSet,
      sessionLastVisitedAt: state.sessionLastVisitedAt,
      allEpisodes: getAllEpisodes(),
      audioState: state.audioState
    });
  } else if (tab === 'news') {
    const filteredRawItems = getFilteredNewsRawStream(reportersMap);
    nextMainHtml = renderNewsViewHtml({
      appData: state.appData,
      newsCategoryFilter: state.newsCategoryFilter,
      newsSortMode: state.newsSortMode,
      newsTopicFilter: state.newsTopicFilter,
      newsVideoSubFilter: state.newsVideoSubFilter,
      newsSearchQuery: state.newsSearchQuery,
      newsSourceFilter: state.newsSourceFilter,
      newsVisibleLimit: state.newsVisibleLimit,
      filteredRawItems,
      reportersById: reportersMap,
      activeVideosSet: state.activeVideosSet,
      allEpisodes: getAllEpisodes(),
      audioState: state.audioState,
      userPrefs: state.prefs,
      lastWireSyncAt: state.lastWireSyncAt || state.appData.meta?.updatedAt,
      isSyncingWire: state.isSyncingWire,
      sessionLastVisitedAt: state.sessionLastVisitedAt
    });
  } else if (tab === 'roster') {
    const activeYearMoves = getCapMovesForYear(activeCapYear);
    const rosterSimCapResult = simulateCapScenario(state.appData.cap, activeYearMoves, { baseYear: activeCapYear });
    nextMainHtml = renderRosterCapViewHtml({
      subTab: state.rosterSubTab,
      rosterSearch: state.rosterSearch,
      rosterUnitFilter: state.rosterUnitFilter,
      rosterPosFilter: state.rosterPosFilter,
      rosterSort: state.rosterSort,
      rosterSortDir: state.rosterSortDir,
      depthMode: state.depthMode,
      depthViewMode: state.depthViewMode,
      depthSelectedSlot: state.depthSelectedSlot,
      rosterMovesFilter: state.rosterMovesFilter,
      capSelectedYear: activeCapYear,
      capViewMode: state.capViewMode,
      capFaFilter: state.capFaFilter,
      capUnitFilter: state.capUnitFilter,
      capShareCopied: state.capShareCopied,
      capPresetNotice: state.capPresetNotice,
      appData: state.appData,
      simCapResult: rosterSimCapResult,
      userCapMoves: activeYearMoves
    });
  } else if (tab === 'season') {
    if (state.seasonSubTab === 'playoffs' && state.appData?.seasonal?.playoffPicture?._pendingRootingRefreshFn) {
      const cb = state.appData.seasonal.playoffPicture._pendingRootingRefreshOnReady;
      triggerPendingRootingGuideRefresh(state.appData, cb);
    }
    const mcSimResult =
      state.seasonSubTab === 'playoffs' || state.seasonSubTab === 'schedule' || state.seasonSubTab === 'gamecast'
        ? getMonteCarloResult()
        : null;
    const baselineMcSimResult =
      state.seasonSubTab === 'playoffs' && Object.keys(state.prefs.playoffForcedWinners || {}).length > 0
        ? getCoherentPlayoffBaseline()
        : null;
    const otherConfMcPair =
      state.seasonSubTab === 'playoffs' ? getOtherConferenceMonteCarloPair() : { baseline: null, active: null };
    const dynamicRootingState =
      state.seasonSubTab === 'playoffs'
        ? getDynamicRootingGuideState(mcSimResult)
        : { rows: null, pending: false };
    const resolvedGcInfo =
      state.seasonSubTab === 'gamecast' ? resolveGamecastGamesList(state.appData, mcSimResult) : null;
    const activeGcId =
      resolvedGcInfo
        ? (state.gamecastGameId && resolvedGcInfo.games.some(g => g.id === String(state.gamecastGameId))
            ? String(state.gamecastGameId)
            : resolvedGcInfo.defaultGameId)
        : null;
    const activeGcMeta = resolvedGcInfo?.games?.find(g => g.id === activeGcId) || null;
    const activeGcModel =
      (activeGcId && state.gamecastModelsById.get(activeGcId)) ||
      (activeGcId && getCachedGamecastModel(activeGcId)) ||
      null;
    const resolvedGcTab =
      state.gamecastTab ||
      (activeGcModel?.isLive || activeGcMeta?.isLive ? 'pbp' : 'box');
    nextMainHtml = renderSeasonMatchupViewHtml({
      seasonSub: state.seasonSubTab,
      draftSub: state.draftSubTab,
      appData: state.appData,
      mcSimResult,
      baselineMcSimResult,
      otherConfMcSimResult: otherConfMcPair.active,
      otherConfBaselineSimResult: otherConfMcPair.baseline,
      playoffStandingsView: state.playoffStandingsView,
      playoffStandingsConf: state.playoffStandingsConf,
      playoffSeedBarsExpanded: state.playoffSeedBarsExpanded,
      dynamicRootingLeverage: dynamicRootingState.rows,
      dynamicRootingPending: dynamicRootingState.pending,
      forcedWinners: state.prefs.playoffForcedWinners,
      combineSearch: state.combineSearch,
      bigBoardSearch: state.bigBoardSearch,
      bigBoardPosFilter: state.bigBoardPosFilter,
      bigBoardPositions: state.bigBoardPositions,
      bigBoardLens: state.bigBoardLens,
      bigBoardSortField: state.bigBoardSortField,
      bigBoardSortDir: state.bigBoardSortDir,
      bigBoardRange: state.bigBoardRange,
      bigBoardAgreement: state.bigBoardAgreement,
      bigBoardRankedOnly: state.bigBoardRankedOnly,
      bigBoardFilterDrawerOpen: state.bigBoardFilterDrawerOpen,
      bigBoardExpanded: state.bigBoardExpanded,
      bigBoardShowAll: state.bigBoardShowAll,
      bigBoardExpandedIds: state.bigBoardExpandedIds,
      bigBoardShareCopied: state.bigBoardShareCopied,
      expandedDraftSpiderIdx: state.expandedDraftSpiderIdx,
      activeVideosSet: state.activeVideosSet,
      schedulePrevExpanded: state.schedulePrevExpanded,
      expandedRootingWeeks: state.expandedRootingWeeks,
      matchupStatsUnit: state.matchupStatsUnit,
      teamStatsUnit: state.teamStatsUnit,
      statsSubMode: state.statsSubMode,
      statsQuadrantMode: state.statsQuadrantMode,
      statsQuadrantTeam: state.statsQuadrantTeam,
      expandedHealthPlayerIds: state.expandedHealthPlayerIds,
      scheduleFilter: state.scheduleFilter,
      playoffStandingsCompact: state.playoffStandingsCompact,
      playoffShareCopied: state.playoffShareCopied,
      teamPlayersCat: state.teamPlayersCat,
      teamPlayersSortKey: state.teamPlayersSortKey,
      teamPlayersSortDir: state.teamPlayersSortDir,
      snapMatrixUnit: state.snapMatrixUnit,
      userPrefs: state.prefs,
      reportersById: reportersMap,
      gamecastGameId: activeGcId,
      gamecastTab: resolvedGcTab,
      gamecastBoxTeam: state.gamecastBoxTeam,
      gamecastBoxUnit: state.gamecastBoxUnit,
      gamecastPbpFilter: state.gamecastPbpFilter,
      gamecastPbpQuarter: state.gamecastPbpQuarter,
      gamecastPbpOrder: state.gamecastPbpOrder,
      gamecastExpandedDrives: state.gamecastExpandedDrives,
      gamecastFromSchedule: state.gamecastFromSchedule,
      gamecastModel: activeGcModel,
      gamecastIsLoading: Boolean(activeGcId && state.gamecastLoadingId === activeGcId && !activeGcModel),
      gamecastIsSyncing: state.gamecastSyncing,
      gamecastFieldAnimKey: state.gamecastFieldAnimKey,
      activeGamecastClipKey: state.activeGamecastClipKey
    });
  } else if (tab === 'audio') {
    nextMainHtml = renderAudioAiViewHtml({
      appData: state.appData,
      userPrefs: state.prefs,
      studioSub: state.studioSubTab,
      beatPodViewMode: state.beatPodViewMode,
      beatPodShowFilter: state.beatPodShowFilter,
      podDurationMin: state.podDurationMin,
      podFormat: state.podFormat,
      podTopicDraft: state.podTopicDraft,
      analysisPromptDraft: state.analysisPromptDraft,
      jobStatus: state.jobStatus,
      sharedAudioPrep: state.sharedAudioPrep,
      sharedAnalysisHighlightId: state.sharedAnalysisHighlightId,
      allEpisodes: getAllEpisodes(),
      allAnalyses: getSavedAnalyses(),
      audioState: state.audioState,
      expandedTranscriptIds: state.expandedTranscriptIds,
      shareToastTargetId: state.shareToastTargetId,
      geminiKeyNotice: state.geminiKeyNotice,
      showGeminiKeyGuide: state.showGeminiKeyGuide,
      showPasskeySyncOffer: state.showPasskeySyncOffer,
      passkeyNeedsSecondTap: state.passkeyNeedsSecondTap,
      passkeyBusy: state.passkeyBusy
    });
  }

  const nextStableHtml = nextMainHtml !== null ? stripVolatileRelativeTimesFromHtml(nextMainHtml) : null;
  const currentViewKey = getActiveScrollMemoryKey();
  const isSameViewRerender = currentViewKey === lastRenderedViewKey && tab === lastRenderedMainTab;

  // 1. Skip no-op background re-renders (including routine relative-age ticks) to eliminate visual flicker
  if (
    isBackground &&
    nextMainHtml !== null &&
    isSameViewRerender &&
    (nextMainHtml === lastRenderedMainHtml || nextStableHtml === lastRenderedMainStableHtml)
  ) {
    syncVisibleRelativeAgesInPlace(mainEl);
    renderHeader();
    syncNavUnreadBadge();
    syncPendingNewsUpdatesPillDom();
    return;
  }

  // 2. While scrolled down reading News & Film, NEVER replace the DOM underneath the user on background polls.
  //    Instead preserve the exact reading position with 0 flicker and surface a floating pill when new stories arrive.
  if (
    isBackground &&
    !forceNewsApply &&
    tab === 'news' &&
    lastRenderedMainTab === 'news' &&
    nextMainHtml !== null
  ) {
    const nextSnapshot = extractNewsFeedSnapshotFromHtml(nextMainHtml);
    const evalRes = evaluateNewsBackgroundUpdate({
      renderedSnapshot: lastRenderedNewsSnapshot,
      nextSnapshot,
      scrollY: window.scrollY || 0,
      deferScrollThresholdPx: 72,
      existingPendingKeys: state.pendingNewsRefresh?.pendingKeys || [],
      existingBriefPending: Boolean(state.pendingNewsRefresh?.briefChanged)
    });
    if (evalRes.shouldDeferDomSwap) {
      if (evalRes.shouldShowPendingPill) {
        state.pendingNewsRefresh = {
          addedCount: evalRes.addedCount,
          hasBreakingAdded: evalRes.hasBreakingAdded,
          briefChanged: evalRes.briefChanged,
          pillLabel: evalRes.pillLabel,
          pendingKeys: evalRes.pendingKeys
        };
      }
      syncVisibleRelativeAgesInPlace(mainEl);
      renderHeader();
      syncNavUnreadBadge();
      syncPendingNewsUpdatesPillDom();
      return;
    }
  }

  // 3. Whenever a background or in-place render DOES update the DOM while scrolled, capture the
  //    current viewport reading anchor, fallback scrollY, and horizontal table scroll offsets so
  //    the user's exact visual position stays locked across all 5 tabs and all sub-tabs.
  const prevScrollYBeforeSwap =
    shouldPreserveReadingState && isSameViewRerender ? Math.max(0, window.scrollY || 0) : 0;
  const capturedReadingAnchor =
    shouldPreserveReadingState && isSameViewRerender
      ? captureViewportReadingAnchors(mainEl)
      : null;
  const capturedHorizontalScroll =
    shouldPreserveReadingState && isSameViewRerender
      ? captureHorizontalScrollPositions(mainEl)
      : null;

  preserveFocusAroundRender(() => {
    if (nextMainHtml !== null) {
      mainEl.innerHTML = nextMainHtml;
      lastRenderedMainTab = tab;
      lastRenderedViewKey = currentViewKey;
      lastRenderedMainHtml = nextMainHtml;
      lastRenderedMainStableHtml = nextStableHtml || '';
      lastRenderedNewsSnapshot = tab === 'news' ? extractNewsFeedSnapshotFromHtml(nextMainHtml) : null;
    }
  });

  if (tab === 'news') {
    state.pendingNewsRefresh = null;
  } else {
    state.pendingNewsRefresh = null;
  }

  if (openDetailSignatures && openDetailSignatures.size > 0) {
    mainEl.querySelectorAll('details').forEach(el => {
      const sig = getDetailsPreservationSignature(el);
      if (sig && openDetailSignatures.has(sig)) {
        el.open = true;
      }
    });
  }

  if (expandedSummaryKeys && expandedSummaryKeys.size > 0) {
    expandedSummaryKeys.forEach(rk => {
      const box = mainEl.querySelector(`.brief-card[data-read-key="${CSS.escape(rk)}"] [data-expandable-summary]`);
      if (!box) return;
      box.setAttribute('data-expandable-summary', 'expanded');
      const prevEl = box.querySelector('[data-summary-preview]');
      const fullEl = box.querySelector('[data-summary-full]');
      if (prevEl) prevEl.hidden = true;
      if (fullEl) fullEl.hidden = false;
    });
  }

  reapplyKnownFailedImageWrappers(mainEl);

  const anchorRestored = capturedReadingAnchor
    ? restoreViewportReadingAnchors(mainEl, capturedReadingAnchor)
    : false;
  if (!anchorRestored && prevScrollYBeforeSwap > 0) {
    const maxScrollY = Math.max(
      0,
      (document.documentElement?.scrollHeight || 0) - (window.innerHeight || 0)
    );
    const targetY = Math.min(prevScrollYBeforeSwap, maxScrollY);
    if (Math.abs((window.scrollY || 0) - targetY) >= 1) {
      window.scrollTo({ top: targetY, behavior: 'instant' });
    }
  }
  if (capturedHorizontalScroll) {
    restoreHorizontalScrollPositions(mainEl, capturedHorizontalScroll);
  }

  bindAllMountedInlineVideos();
  bindNewsLoadMoreObserver(mainEl);
  // Anchor right-aligned weekly scroll tables (e.g. Weekly Snap Matrix W1..latest) to most recent week
  // on initial/explicit view renders, without overriding a user's horizontal scroll during background updates
  const rightAnchored = document.querySelectorAll('#mainView [data-scroll-anchor="right"]');
  if (rightAnchored.length > 0 && !(isBackground && isSameViewRerender)) {
    const scrollToRightEdge = () => {
      rightAnchored.forEach(el => {
        if (el.scrollWidth > el.clientWidth) {
          el.scrollLeft = el.scrollWidth - el.clientWidth;
        }
      });
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(scrollToRightEdge);
    } else {
      scrollToRightEdge();
    }
  }
  renderHeader();
  renderNavTabs();
  syncNavUnreadBadge();
  syncPendingNewsUpdatesPillDom();
}

function safePlayInlineVideo(videoEl) {
  if (!videoEl || typeof videoEl.play !== 'function') return;
  try {
    const playPromise = videoEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(err => {
        const errName = String(err?.name || '');
        if (!videoEl.muted && (errName === 'NotAllowedError' || /notallowed|interact|gesture/i.test(String(err)))) {
          videoEl.muted = true;
          try {
            const mutedRetry = videoEl.play();
            if (mutedRetry && typeof mutedRetry.catch === 'function') mutedRetry.catch(() => {});
          } catch {}
        }
      });
    }
  } catch {}
}

function renderInlineVideoErrorFallback(videoEl) {
  if (!videoEl || videoEl.dataset.inlineFailed === '1') return;
  videoEl.dataset.inlineFailed = '1';
  const vidKey = videoEl.getAttribute('data-vid-key') || '';
  if (vidKey) {
    state.activeVideosSet.delete(vidKey);
  }
  const watchUrl = sanitizeExternalUrl(videoEl.getAttribute('data-watch-url') || '', null);
  const provider = videoEl.getAttribute('data-provider') || 'Source';
  const poster = videoEl.getAttribute('poster') || '';
  const wrap = videoEl.closest('.video-iframe-wrap');
  const box = videoEl.closest('.video-embed-box');
  if (box && vidKey) {
    const statusEl = box.querySelector('[data-vid-status-label] span');
    if (statusEl) statusEl.textContent = `Watch directly on ${provider}`;
  }
  if (wrap && watchUrl) {
    wrap.outerHTML = `
      <a href="${esc(watchUrl)}" target="_blank" rel="noopener noreferrer" class="video-external-card" aria-label="Watch clip on ${esc(provider)}">
        <div class="video-thumb-stage">
          ${
            poster
              ? `<img src="${esc(poster)}" alt="Video thumbnail" class="video-thumb-img" decoding="async" />`
              : `<div class="video-thumb-img" style="background:linear-gradient(135deg,var(--bg-card-alt),var(--bg-primary));min-height:165px"></div>`
          }
          <div class="video-thumb-overlay">
            <span class="video-play-pill">${iconSvg('externalLink', 13)}<span>Watch Clip on ${esc(provider)}</span></span>
          </div>
        </div>
      </a>
    `;
  }
}

function bindInlineVideoFallbacks(videoEl) {
  if (!videoEl || videoEl.dataset.fallbackBound === '1') return;
  videoEl.dataset.fallbackBound = '1';
  const originalSrc = videoEl.getAttribute('src') || '';

  videoEl.addEventListener('ended', () => {
    if (videoEl.loop || videoEl.dataset.isGif === '1') return;
    const key = videoEl.getAttribute('data-vid-key');
    if (key) state.activeVideosSet.delete(key);
  });

  videoEl.addEventListener('error', () => {
    const workerBase = resolveReadOnlyPlatformApiBase(state.prefs || {});
    if (
      !videoEl.dataset.retriedRelay &&
      workerBase &&
      /^https?:\/\//i.test(workerBase) &&
      isAllowedInlineVideoStreamUrl(originalSrc)
    ) {
      videoEl.dataset.retriedRelay = '1';
      videoEl.src = `${workerBase}/api/video-stream?url=${encodeURIComponent(originalSrc)}`;
      try {
        videoEl.load();
      } catch {}
      safePlayInlineVideo(videoEl);
      return;
    }
    renderInlineVideoErrorFallback(videoEl);
  });
}

let youtubeEmbedErrorListenerBound = false;

function replaceBlockedYouTubeIframeWithCard(iframeEl) {
  if (!iframeEl || iframeEl.dataset.ytFallbackApplied === '1') return;
  iframeEl.dataset.ytFallbackApplied = '1';
  const videoId = iframeEl.getAttribute('data-yt-video-id') || '';
  const vidKey = iframeEl.getAttribute('data-vid-key') || '';
  const title = iframeEl.getAttribute('data-yt-title') || 'Watch Video';
  const channel = iframeEl.getAttribute('data-yt-channel') || 'YouTube';
  const compactFooter = iframeEl.getAttribute('data-yt-compact') === '1';
  if (videoId) markYouTubeVideoBlocked(videoId);
  if (vidKey) state.activeVideosSet.delete(vidKey);
  const box = iframeEl.closest('.video-embed-box');
  if (box && videoId) {
    box.outerHTML = renderVideoEmbedOrFacade(
      vidKey || `yt_${videoId}`,
      videoId,
      0,
      title,
      channel,
      false,
      false,
      { compactFooter }
    );
  }
}

function subscribeYouTubeIframeErrors(iframeEl) {
  if (!iframeEl || iframeEl.dataset.ytApiBound === '1') return;
  iframeEl.dataset.ytApiBound = '1';
  const vidKey = iframeEl.getAttribute('data-vid-key') || iframeEl.getAttribute('data-yt-video-id') || 'yt';
  const sendHandshake = () => {
    try {
      const win = iframeEl.contentWindow;
      if (!win || typeof win.postMessage !== 'function') return;
      win.postMessage(JSON.stringify({ event: 'listening', id: vidKey, channel: 'widget' }), '*');
      win.postMessage(
        JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'], id: vidKey, channel: 'widget' }),
        '*'
      );
    } catch {}
  };
  iframeEl.addEventListener('load', sendHandshake, { once: true });
  // Retry handshake across slow mobile cellular boot windows so YouTube `onError` never misses
  setTimeout(sendHandshake, 450);
  setTimeout(sendHandshake, 1500);
  setTimeout(sendHandshake, 3000);
}

function bindYouTubeEmbedErrorListener() {
  if (youtubeEmbedErrorListenerBound || typeof window === 'undefined') return;
  youtubeEmbedErrorListenerBound = true;
  window.addEventListener('message', ev => {
    if (!/^https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com$/i.test(String(ev.origin || ''))) return;
    let payload = ev.data;
    if (typeof payload === 'string') {
      if (!payload.startsWith('{')) return;
      try {
        payload = JSON.parse(payload);
      } catch {
        return;
      }
    }
    if (!payload || typeof payload !== 'object') return;
    const isErrorEvent =
      payload.event === 'onError' ||
      (payload.event === 'infoDelivery' && payload.info && typeof payload.info.errorCode === 'number');
    if (!isErrorEvent) return;
    const code = Number(payload.event === 'onError' ? payload.info : payload.info?.errorCode);
    // 2=invalid param, 5=HTML5 error, 100=not found/private, 101/150/153=embed blocked by owner/NFL Content ID
    if (![2, 5, 100, 101, 150, 153].includes(code)) return;
    const iframes = document.querySelectorAll('iframe[data-yt-iframe="1"]');
    for (const ifr of iframes) {
      if (ifr.contentWindow === ev.source || (payload.id && ifr.getAttribute('data-vid-key') === String(payload.id))) {
        replaceBlockedYouTubeIframeWithCard(ifr);
        return;
      }
    }
  });
}

let feedAutoplayObserver = null;
let feedAutoplayVisibleMap = new Map();
let feedAutoplayNativeTimer = null;
let feedAutoplayYtTimer = null;
let feedAutoplayActiveStage = null;
let feedAutoplayGlobalListenersBound = false;
let feedAutoplayLastScrollMs = 0;

function isFeedAutoplayAllowed() {
  if (typeof window === 'undefined') return false;
  if (state.prefs?.feedDensity === 'compact') return false;
  if (state.sheetMode || state.imageLightbox || state.videoLightbox) return false;
  if (typeof document !== 'undefined' && document.hidden) return false;
  try {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    if (navigator.connection?.saveData) return false;
  } catch {}
  return true;
}

function updateFeedVideoMuteButtonUi(stage, isMuted) {
  if (!stage) return;
  const btn = stage.querySelector('[data-action="toggle-feed-video-mute"]');
  if (!btn) return;
  btn.innerHTML = iconSvg(isMuted ? 'volumeOff' : 'volumeOn', 14);
  btn.setAttribute('aria-label', isMuted ? 'Unmute video' : 'Mute video');
  btn.dataset.mutedState = isMuted ? '1' : '0';
  stage.classList.toggle('is-unmuted', !isMuted);
}

function unmountAutoplayYouTubeIframe(stage) {
  if (!stage || stage.dataset.ytAutoplayMounted !== '1') return;
  stage.dataset.ytAutoplayMounted = '0';
  stage.dataset.autoplayActive = '0';
  const wrap = stage.querySelector('.feed-yt-autoplay-frame');
  if (wrap) wrap.remove();
  const thumbStage = stage.querySelector('.video-thumb-stage');
  if (thumbStage) thumbStage.hidden = false;
}

function pauseFeedAutoplayStage(stage) {
  if (!stage) return;
  const kind = stage.getAttribute('data-autoplay-video');
  if (kind === 'youtube') {
    unmountAutoplayYouTubeIframe(stage);
    return;
  }
  const v = stage.querySelector('video[data-autoplay-el="1"]');
  if (v && !v.paused) {
    try {
      v.pause();
    } catch {}
  }
  stage.dataset.autoplayActive = '0';
}

function pauseAllFeedAutoplayVideos({ exceptStage = null } = {}) {
  clearTimeout(feedAutoplayNativeTimer);
  clearTimeout(feedAutoplayYtTimer);
  feedAutoplayNativeTimer = null;
  feedAutoplayYtTimer = null;
  if (typeof document === 'undefined') return;
  const stages = document.querySelectorAll('[data-autoplay-video]');
  for (const st of stages) {
    if (exceptStage && st === exceptStage) continue;
    pauseFeedAutoplayStage(st);
  }
  if (!exceptStage) feedAutoplayActiveStage = null;
}

function mountAutoplayYouTubeIframe(stage) {
  if (!stage || stage.dataset.ytAutoplayMounted === '1' || !isFeedAutoplayAllowed()) return;
  const videoId = stage.getAttribute('data-yt-video-id') || '';
  if (!videoId || isYouTubeVideoKnownBlocked(videoId)) return;
  const vidKey = stage.getAttribute('data-vid-key') || `yt_${videoId}`;
  const startNum = Number(stage.getAttribute('data-yt-start') || 0);
  const title = stage.getAttribute('data-yt-title') || 'Watch Video';
  const channel = stage.getAttribute('data-yt-channel') || 'YouTube';
  const watchUrl = stage.getAttribute('data-watch-url') || `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
  const safeOrigin =
    typeof window !== 'undefined' && window.location?.origin && /^https?:\/\//i.test(window.location.origin)
      ? `&origin=${encodeURIComponent(window.location.origin)}`
      : '';
  const src = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?start=${startNum}&autoplay=1&mute=1&rel=0&playsinline=1&enablejsapi=1&modestbranding=1${safeOrigin}`;

  pauseAllFeedAutoplayVideos({ exceptStage: stage });
  const thumbStage = stage.querySelector('.video-thumb-stage');
  if (thumbStage) thumbStage.hidden = true;

  const frameWrap = document.createElement('div');
  frameWrap.className = 'video-iframe-wrap feed-yt-autoplay-frame';
  frameWrap.innerHTML = `
    <iframe src="${esc(src)}" title="${esc(title)}" data-yt-iframe="1" data-yt-autoplay="1" data-yt-video-id="${esc(videoId)}" data-vid-key="${esc(vidKey)}" data-watch-url="${esc(watchUrl)}" data-yt-title="${esc(title)}" data-yt-channel="${esc(channel)}" data-yt-compact="1" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>
    <div class="feed-video-controls-overlay">
      <button type="button" class="feed-video-ctrl-btn" data-action="toggle-feed-video-mute" data-vid-key="${esc(vidKey)}" data-muted-state="1" aria-label="Unmute video" title="Mute / Unmute">${iconSvg('volumeOff', 14)}</button>
      <button type="button" class="feed-video-ctrl-btn" data-action="maximize-feed-video" data-vid-key="${esc(vidKey)}" aria-label="Maximize video with sound" title="Fullscreen with sound">${iconSvg('maximize', 13)}</button>
    </div>
  `;
  stage.appendChild(frameWrap);
  stage.dataset.ytAutoplayMounted = '1';
  stage.dataset.autoplayActive = '1';
  feedAutoplayActiveStage = stage;
  const ifr = frameWrap.querySelector('iframe[data-yt-iframe="1"]');
  if (ifr) subscribeYouTubeIframeErrors(ifr);
}

function scheduleFeedAutoplayEvaluation() {
  clearTimeout(feedAutoplayNativeTimer);
  clearTimeout(feedAutoplayYtTimer);
  feedAutoplayNativeTimer = null;
  feedAutoplayYtTimer = null;

  if (!isFeedAutoplayAllowed()) {
    pauseAllFeedAutoplayVideos();
    return;
  }

  const vpCenter = (window.innerHeight || 700) / 2;
  let bestStage = null;
  let bestScore = Infinity;

  for (const [stage, ratio] of feedAutoplayVisibleMap.entries()) {
    if (!stage || !stage.isConnected) {
      feedAutoplayVisibleMap.delete(stage);
      continue;
    }
    if (ratio < 0.25) {
      pauseFeedAutoplayStage(stage);
      continue;
    }
    if (ratio < 0.55) continue;
    const rect = stage.getBoundingClientRect();
    const centerY = rect.top + rect.height / 2;
    const dist = Math.abs(centerY - vpCenter);
    const kindBias = stage.getAttribute('data-autoplay-video') === 'native' ? -40 : 0;
    const score = dist + kindBias;
    if (score < bestScore) {
      bestScore = score;
      bestStage = stage;
    }
  }

  if (!bestStage) {
    pauseAllFeedAutoplayVideos();
    return;
  }

  // Pause all non-selected stages immediately
  pauseAllFeedAutoplayVideos({ exceptStage: bestStage });

  const kind = bestStage.getAttribute('data-autoplay-video');
  if (kind === 'native') {
    const v = bestStage.querySelector('video[data-autoplay-el="1"]');
    if (!v || v.dataset.inlineFailed === '1') return;
    feedAutoplayNativeTimer = setTimeout(() => {
      if (!bestStage.isConnected || !isFeedAutoplayAllowed()) return;
      if ((feedAutoplayVisibleMap.get(bestStage) || 0) < 0.55) return;
      if (v.dataset.userUnmuted !== '1') {
        v.muted = true;
      }
      updateFeedVideoMuteButtonUi(bestStage, v.muted);
      bestStage.dataset.autoplayActive = '1';
      feedAutoplayActiveStage = bestStage;
      if (v.paused) {
        const p = v.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    }, 140);
  } else if (kind === 'youtube') {
    if (bestStage.dataset.ytAutoplayMounted === '1') return;
    // Wait for scroll idle (~550ms) so fast scrolling stays 100% 60fps butter-smooth
    const elapsedSinceScroll = Date.now() - feedAutoplayLastScrollMs;
    const waitMs = Math.max(220, 550 - elapsedSinceScroll);
    feedAutoplayYtTimer = setTimeout(() => {
      if (!bestStage.isConnected || !isFeedAutoplayAllowed()) return;
      if (Date.now() - feedAutoplayLastScrollMs < 460) {
        scheduleFeedAutoplayEvaluation();
        return;
      }
      if ((feedAutoplayVisibleMap.get(bestStage) || 0) < 0.55) return;
      mountAutoplayYouTubeIframe(bestStage);
    }, waitMs);
  }
}

function bindFeedAutoplayGlobalListeners() {
  if (feedAutoplayGlobalListenersBound || typeof document === 'undefined' || typeof window === 'undefined') return;
  feedAutoplayGlobalListenersBound = true;

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pauseAllFeedAutoplayVideos();
    } else {
      scheduleFeedAutoplayEvaluation();
    }
  });

  window.addEventListener(
    'scroll',
    () => {
      feedAutoplayLastScrollMs = Date.now();
      if (feedAutoplayYtTimer) {
        clearTimeout(feedAutoplayYtTimer);
        feedAutoplayYtTimer = null;
        scheduleFeedAutoplayEvaluation();
      }
    },
    { passive: true }
  );

  document.addEventListener('fullscreenchange', () => {
    const fsEl = document.fullscreenElement;
    if (fsEl) {
      const v = fsEl.tagName === 'VIDEO' ? fsEl : fsEl.querySelector?.('video[data-autoplay-el="1"]');
      if (v && v.dataset.isGif !== '1') {
        v.muted = false;
        v.volume = 1;
        v.controls = true;
        const st = v.closest('[data-autoplay-video]');
        if (st) {
          st.dataset.inFullscreen = '1';
          updateFeedVideoMuteButtonUi(st, false);
        }
      }
    } else {
      const prevStages = document.querySelectorAll('[data-autoplay-video][data-in-fullscreen="1"]');
      for (const st of prevStages) {
        st.dataset.inFullscreen = '0';
        const v = st.querySelector('video[data-autoplay-el="1"]');
        if (v) {
          v.controls = false;
          if (v.dataset.userUnmuted !== '1') {
            v.muted = true;
          }
          updateFeedVideoMuteButtonUi(st, v.muted);
        }
      }
      scheduleFeedAutoplayEvaluation();
    }
  });
}

function setupFeedVideoAutoplayObserver() {
  if (typeof document === 'undefined') return;
  bindFeedAutoplayGlobalListeners();
  if (feedAutoplayObserver) {
    try {
      feedAutoplayObserver.disconnect();
    } catch {}
    feedAutoplayObserver = null;
  }
  feedAutoplayVisibleMap.clear();
  clearTimeout(feedAutoplayNativeTimer);
  clearTimeout(feedAutoplayYtTimer);
  feedAutoplayNativeTimer = null;
  feedAutoplayYtTimer = null;
  feedAutoplayActiveStage = null;

  const stages = Array.from(document.querySelectorAll('#mainView [data-autoplay-video]'));
  if (stages.length === 0) return;

  for (const st of stages) {
    const v = st.querySelector('video[data-autoplay-el="1"]');
    if (v && v.dataset.feedAutoplayBound !== '1') {
      v.dataset.feedAutoplayBound = '1';
      v.addEventListener('webkitbeginfullscreen', () => {
        if (v.dataset.isGif !== '1') {
          v.muted = false;
          v.volume = 1;
          updateFeedVideoMuteButtonUi(st, false);
        }
      });
      v.addEventListener('webkitendfullscreen', () => {
        v.controls = false;
        if (v.dataset.userUnmuted !== '1') {
          v.muted = true;
        }
        updateFeedVideoMuteButtonUi(st, v.muted);
        scheduleFeedAutoplayEvaluation();
      });
      // Tapping the muted video body maximizes & unmutes cleanly (like X/Twitter)
      v.addEventListener('click', ev => {
        if (document.fullscreenElement || st.dataset.inFullscreen === '1') return;
        ev.preventDefault();
        ev.stopPropagation();
        maximizeFeedVideoStage(st);
      });
    }
  }

  if (!isFeedAutoplayAllowed() || typeof IntersectionObserver === 'undefined') return;

  feedAutoplayObserver = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          feedAutoplayVisibleMap.set(entry.target, entry.intersectionRatio);
        } else {
          feedAutoplayVisibleMap.delete(entry.target);
          pauseFeedAutoplayStage(entry.target);
        }
      }
      scheduleFeedAutoplayEvaluation();
    },
    {
      root: null,
      rootMargin: '-64px 0px -72px 0px',
      threshold: [0, 0.25, 0.55, 0.75]
    }
  );

  for (const st of stages) {
    feedAutoplayObserver.observe(st);
  }
}

function toggleFeedVideoMute(stage) {
  if (!stage) return;
  const kind = stage.getAttribute('data-autoplay-video');
  if (kind === 'youtube') {
    const ifr = stage.querySelector('iframe[data-yt-iframe="1"]');
    const btn = stage.querySelector('[data-action="toggle-feed-video-mute"]');
    const currentlyMuted = btn?.dataset.mutedState !== '0';
    const nextMuted = !currentlyMuted;
    if (ifr?.contentWindow) {
      try {
        ifr.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: nextMuted ? 'mute' : 'unMute', args: [] }),
          '*'
        );
        if (!nextMuted) {
          ifr.contentWindow.postMessage(
            JSON.stringify({ event: 'command', func: 'setVolume', args: [100] }),
            '*'
          );
        }
      } catch {}
    }
    updateFeedVideoMuteButtonUi(stage, nextMuted);
    return;
  }
  const v = stage.querySelector('video[data-autoplay-el="1"]');
  if (!v) return;
  const nextMuted = !v.muted;
  v.muted = nextMuted;
  v.dataset.userUnmuted = nextMuted ? '' : '1';
  if (!nextMuted) {
    v.volume = 1;
    pauseAllFeedAutoplayVideos({ exceptStage: stage });
    if (v.paused) {
      const p = v.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  }
  updateFeedVideoMuteButtonUi(stage, nextMuted);
}

function closeVideoLightbox() {
  const prev = state.videoLightbox;
  state.videoLightbox = null;
  const backdrop = document.getElementById('videoLightboxBackdrop');
  const stageEl = document.getElementById('videoLightboxStage');
  const footerEl = document.getElementById('videoLightboxFooter');
  if (stageEl) {
    const v = stageEl.querySelector('video');
    if (v) {
      try {
        if (prev?.sourceVideo && Number.isFinite(v.currentTime)) {
          prev.sourceVideo.currentTime = v.currentTime;
        }
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch {}
    }
    stageEl.innerHTML = '';
  }
  if (footerEl) footerEl.innerHTML = '';
  if (backdrop) backdrop.hidden = true;
  if (prev?.sourceVideo) {
    if (prev.sourceVideo.dataset.userUnmuted !== '1') {
      prev.sourceVideo.muted = true;
    }
    if (prev.sourceStage) updateFeedVideoMuteButtonUi(prev.sourceStage, prev.sourceVideo.muted);
  }
  document.body.style.overflow = '';
  reanchorBottomFixedChrome(true);
  scheduleFeedAutoplayEvaluation();
}

function collectFeedVideoReelQueue(currentStage = null) {
  const stages = Array.from(document.querySelectorAll('#mainView .feed-video-stage[data-autoplay-video]'));
  const queue = [];
  let startIdx = 0;
  stages.forEach(st => {
    const kind = st.getAttribute('data-autoplay-video') || 'native';
    const card = st.closest('.brief-card');
    const author = card?.querySelector('.wire-author-single-link, .wire-author-label')?.textContent?.trim() || '';
    const headline = card?.querySelector('.wire-card-headline')?.textContent?.trim()?.slice(0, 120) || '';
    if (kind === 'youtube') {
      const videoId = st.getAttribute('data-yt-video-id') || '';
      if (!videoId) return;
      if (st === currentStage) startIdx = queue.length;
      queue.push({
        kind: 'youtube',
        videoId,
        startSec: Number(st.getAttribute('data-yt-start') || 0),
        title: st.getAttribute('data-yt-title') || headline || 'Video',
        author,
        watchUrl: st.getAttribute('data-watch-url') || `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
        provider: 'YouTube',
        sourceStage: st
      });
    } else {
      const v = st.querySelector('video[data-autoplay-el="1"]');
      const src = v?.currentSrc || v?.getAttribute('src') || '';
      if (!src) return;
      if (st === currentStage) startIdx = queue.length;
      queue.push({
        kind: 'native',
        src,
        poster: v?.getAttribute('poster') || '',
        title: headline || 'Highlight Clip',
        author,
        watchUrl: v?.getAttribute('data-watch-url') || '',
        provider: v?.getAttribute('data-provider') || 'Source',
        isGif: v?.dataset?.isGif === '1',
        sourceVideo: v,
        sourceStage: st
      });
    }
  });
  return { queue, startIdx };
}

function stepVideoLightbox(delta) {
  const cur = state.videoLightbox;
  if (!cur?.queue || cur.queue.length < 2) return;
  const nextIdx = (cur.queueIdx + delta + cur.queue.length) % cur.queue.length;
  const item = cur.queue[nextIdx];
  if (!item) return;
  openVideoLightbox({
    ...item,
    queue: cur.queue,
    queueIdx: nextIdx
  });
}

function openVideoLightbox({
  kind = 'native',
  src = '',
  poster = '',
  videoId = '',
  startSec = 0,
  title = 'Video',
  author = '',
  watchUrl = '',
  provider = 'Source',
  isGif = false,
  currentTime = 0,
  sourceVideo = null,
  sourceStage = null,
  queue = null,
  queueIdx = 0
}) {
  const backdrop = document.getElementById('videoLightboxBackdrop');
  const stageEl = document.getElementById('videoLightboxStage');
  const footerEl = document.getElementById('videoLightboxFooter');
  const metaEl = document.getElementById('videoLightboxMeta');
  const prevBtn = document.getElementById('videoLightboxPrevBtn');
  const nextBtn = document.getElementById('videoLightboxNextBtn');
  if (!backdrop || !stageEl) return;

  pauseAllFeedAutoplayVideos();
  let resolvedQueue = Array.isArray(queue) && queue.length > 0 ? queue : null;
  let resolvedIdx = Number(queueIdx || 0);
  if (!resolvedQueue && sourceStage) {
    const collected = collectFeedVideoReelQueue(sourceStage);
    if (collected.queue.length > 1) {
      resolvedQueue = collected.queue;
      resolvedIdx = collected.startIdx;
    }
  }
  state.videoLightbox = { kind, src, videoId, sourceVideo, sourceStage, queue: resolvedQueue, queueIdx: resolvedIdx };

  if (prevBtn) prevBtn.hidden = !(resolvedQueue && resolvedQueue.length > 1);
  if (nextBtn) nextBtn.hidden = !(resolvedQueue && resolvedQueue.length > 1);
  if (metaEl) {
    const countTxt = resolvedQueue && resolvedQueue.length > 1 ? `Clip ${resolvedIdx + 1} / ${resolvedQueue.length}` : '';
    const metaTitle = title || '';
    if (countTxt || author || metaTitle) {
      metaEl.hidden = false;
      metaEl.innerHTML = `
        <div class="video-lightbox-meta-top mono">
          ${countTxt ? `<span class="badge badge-gold">${esc(countTxt)}</span>` : ''}
          ${author ? `<span>${esc(author)}</span>` : ''}
        </div>
        ${metaTitle ? `<div class="video-lightbox-meta-title">${esc(metaTitle.slice(0, 110))}</div>` : ''}
      `;
    } else {
      metaEl.hidden = true;
      metaEl.innerHTML = '';
    }
  }

  if (kind === 'youtube' && videoId) {
    const safeOrigin =
      typeof window !== 'undefined' && window.location?.origin && /^https?:\/\//i.test(window.location.origin)
        ? `&origin=${encodeURIComponent(window.location.origin)}`
        : '';
    const embedUrl = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?start=${Number(startSec || 0)}&autoplay=1&mute=0&rel=0&playsinline=1&enablejsapi=1${safeOrigin}`;
    stageEl.innerHTML = `
      <div class="video-lightbox-frame">
        <iframe src="${esc(embedUrl)}" title="${esc(title)}" data-yt-iframe="1" data-yt-video-id="${esc(videoId)}" data-watch-url="${esc(watchUrl)}" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>
      </div>
    `;
    const ifr = stageEl.querySelector('iframe[data-yt-iframe="1"]');
    if (ifr) subscribeYouTubeIframeErrors(ifr);
  } else if (src) {
    stageEl.innerHTML = `
      <div class="video-lightbox-frame">
        <video src="${esc(src)}" ${poster ? `poster="${esc(poster)}"` : ''} data-watch-url="${esc(watchUrl)}" data-provider="${esc(provider)}"${isGif ? ' data-is-gif="1" loop muted' : ''} controls autoplay playsinline></video>
      </div>
    `;
    const lbVid = stageEl.querySelector('video');
    if (lbVid) {
      if (!isGif) {
        lbVid.muted = false;
        lbVid.volume = 1;
      }
      if (currentTime > 0) {
        lbVid.addEventListener(
          'loadedmetadata',
          () => {
            try {
              lbVid.currentTime = currentTime;
            } catch {}
          },
          { once: true }
        );
      }
      bindInlineVideoFallbacks(lbVid);
      const p = lbVid.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  }

  if (footerEl) {
    const safeOut = sanitizeExternalUrl(watchUrl, null);
    footerEl.innerHTML = safeOut
      ? `<a href="${esc(safeOut)}" target="_blank" rel="noopener noreferrer" class="video-lightbox-ext-link">Open on ${esc(provider || 'Source')} ${iconSvg('externalLink', 12)}</a>`
      : '';
  }

  backdrop.hidden = false;
  document.body.style.overflow = 'hidden';
}

function maximizeFeedVideoStage(stage) {
  if (!stage) return;
  const kind = stage.getAttribute('data-autoplay-video');
  if (kind === 'youtube') {
    const videoId = stage.getAttribute('data-yt-video-id') || '';
    const startSec = Number(stage.getAttribute('data-yt-start') || 0);
    const title = stage.getAttribute('data-yt-title') || 'Video';
    const watchUrl = stage.getAttribute('data-watch-url') || `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    unmountAutoplayYouTubeIframe(stage);
    openVideoLightbox({
      kind: 'youtube',
      videoId,
      startSec,
      title,
      watchUrl,
      provider: 'YouTube',
      sourceStage: stage
    });
    return;
  }

  const v = stage.querySelector('video[data-autoplay-el="1"]');
  if (!v) return;
  const isGif = v.dataset.isGif === '1';
  pauseAllFeedAutoplayVideos({ exceptStage: stage });

  // Unmute synchronously inside user gesture so browsers immediately unlock audio!
  if (!isGif) {
    v.muted = false;
    v.volume = 1;
    updateFeedVideoMuteButtonUi(stage, false);
  }
  v.controls = true;

  const fallbackToLightbox = () => {
    v.controls = false;
    try {
      v.pause();
    } catch {}
    openVideoLightbox({
      kind: 'native',
      src: v.currentSrc || v.getAttribute('src') || '',
      poster: v.getAttribute('poster') || '',
      watchUrl: v.getAttribute('data-watch-url') || '',
      provider: v.getAttribute('data-provider') || 'Source',
      isGif,
      currentTime: Number.isFinite(v.currentTime) ? v.currentTime : 0,
      sourceVideo: v,
      sourceStage: stage
    });
  };

  // Prefer native iOS Safari fullscreen or standard Fullscreen API; fall back cleanly to in-app theater lightbox
  if (typeof v.webkitEnterFullscreen === 'function') {
    try {
      const playP = v.play();
      if (playP && typeof playP.catch === 'function') playP.catch(() => {});
      v.webkitEnterFullscreen();
      return;
    } catch {
      fallbackToLightbox();
      return;
    }
  }

  if (typeof v.requestFullscreen === 'function') {
    stage.dataset.inFullscreen = '1';
    const playP = v.play();
    if (playP && typeof playP.catch === 'function') playP.catch(() => {});
    const fsPromise = v.requestFullscreen();
    if (fsPromise && typeof fsPromise.catch === 'function') {
      fsPromise.catch(() => {
        stage.dataset.inFullscreen = '0';
        fallbackToLightbox();
      });
    }
    return;
  }

  fallbackToLightbox();
}

function bindAllMountedInlineVideos() {
  if (typeof document === 'undefined') return;
  bindYouTubeEmbedErrorListener();
  const videos = document.querySelectorAll('.video-iframe-wrap video, .gc-inline-clip-stage video');
  for (const v of videos) {
    bindInlineVideoFallbacks(v);
  }
  const ytIframes = document.querySelectorAll('iframe[data-yt-iframe="1"]');
  for (const ifr of ytIframes) {
    subscribeYouTubeIframeErrors(ifr);
  }
  setupFeedVideoAutoplayObserver();
}

function activateInlineVideoElement(vidKey) {
  if (!vidKey || typeof document === 'undefined') return;
  bindYouTubeEmbedErrorListener();
  const videos = document.querySelectorAll('.video-iframe-wrap video, .gc-inline-clip-stage video');
  for (const v of videos) {
    if (v.getAttribute('data-vid-key') === vidKey) {
      bindInlineVideoFallbacks(v);
      safePlayInlineVideo(v);
      return;
    }
  }
  const ytIframes = document.querySelectorAll('iframe[data-yt-iframe="1"]');
  for (const ifr of ytIframes) {
    if (ifr.getAttribute('data-vid-key') === vidKey) {
      subscribeYouTubeIframeErrors(ifr);
      return;
    }
  }
}

function closeStatRankModal() {
  state.rankModal = null;
  const backdrop = document.getElementById('statRankModalBackdrop');
  const body = document.getElementById('rankModalBody');
  if (backdrop) backdrop.hidden = true;
  if (body) body.innerHTML = '';
}

function closeImageLightbox() {
  state.imageLightbox = null;
  const backdrop = document.getElementById('imageLightboxBackdrop');
  const img = document.getElementById('imageLightboxImg');
  if (backdrop) backdrop.hidden = true;
  if (img) {
    img.src = '';
    img.alt = '';
    img.classList.remove('is-player-cutout');
    img.removeAttribute('data-fallback-src');
  }
  document.body.style.overflow = '';
  reanchorBottomFixedChrome(true);
}

function renderImageLightbox() {
  const backdrop = document.getElementById('imageLightboxBackdrop');
  const img = document.getElementById('imageLightboxImg');
  const prevBtn = document.getElementById('imageLightboxPrevBtn');
  const nextBtn = document.getElementById('imageLightboxNextBtn');
  const counter = document.getElementById('imageLightboxCounter');
  if (!backdrop || !img) return;

  const lb = state.imageLightbox;
  if (!lb || !lb.src) {
    closeImageLightbox();
    return;
  }

  const gallery = Array.isArray(lb.gallery) && lb.gallery.length > 1 ? lb.gallery : null;
  const activeSrc = gallery ? gallery[lb.index] || lb.src : lb.src;
  img.alt = lb.alt || 'Maximized image';
  img.classList.toggle('is-player-cutout', lb.kind === 'player');
  if (lb.fallbackSrc && lb.fallbackSrc !== activeSrc) {
    img.setAttribute('data-fallback-src', lb.fallbackSrc);
  } else {
    img.removeAttribute('data-fallback-src');
  }
  img.onerror = () => {
    const fb = img.getAttribute('data-fallback-src');
    if (fb && img.src !== fb) {
      img.removeAttribute('data-fallback-src');
      img.src = fb;
    }
  };
  img.src = activeSrc;

  if (prevBtn && nextBtn && counter) {
    if (gallery) {
      prevBtn.hidden = false;
      nextBtn.hidden = false;
      counter.hidden = false;
      counter.textContent = `${lb.index + 1} / ${gallery.length}`;
    } else {
      prevBtn.hidden = true;
      nextBtn.hidden = true;
      counter.hidden = true;
      counter.textContent = '';
    }
  }

  backdrop.hidden = false;
  document.body.style.overflow = 'hidden';
}

function openImageLightboxFromTrigger(triggerEl) {
  if (!triggerEl) return;
  const src = String(triggerEl.getAttribute('data-lightbox-src') || '').trim();
  const fallbackSrc = String(triggerEl.getAttribute('data-lightbox-fallback') || '').trim();
  if (!src && !fallbackSrc) return;
  const alt = String(triggerEl.getAttribute('data-lightbox-alt') || '').trim();
  const kind = String(triggerEl.getAttribute('data-lightbox-kind') || 'editorial').trim();
  let gallery = null;
  const rawGallery = triggerEl.getAttribute('data-lightbox-gallery');
  if (rawGallery) {
    try {
      const parsed = JSON.parse(rawGallery);
      if (Array.isArray(parsed) && parsed.length > 1) {
        gallery = parsed.filter(u => typeof u === 'string' && /^https:\/\//i.test(u));
      }
    } catch {}
  }
  const rawIdx = Number(triggerEl.getAttribute('data-lightbox-index') || 0);
  const index = gallery ? Math.max(0, Math.min(gallery.length - 1, Number.isFinite(rawIdx) ? rawIdx : 0)) : 0;
  closeJargonPopover();
  pauseAllFeedAutoplayVideos();
  state.imageLightbox = { src: src || fallbackSrc, fallbackSrc, alt, kind, gallery, index };
  renderImageLightbox();
}

function stepImageLightbox(delta = 1) {
  const lb = state.imageLightbox;
  if (!lb || !Array.isArray(lb.gallery) || lb.gallery.length <= 1) return;
  lb.index = (lb.index + delta + lb.gallery.length) % lb.gallery.length;
  renderImageLightbox();
}

function renderStatRankModal() {
  const backdrop = document.getElementById('statRankModalBackdrop');
  const eyebrow = document.getElementById('rankModalEyebrow');
  const title = document.getElementById('rankModalTitle');
  const body = document.getElementById('rankModalBody');
  if (!backdrop || !body) return;

  if (!state.rankModal) {
    backdrop.hidden = true;
    body.innerHTML = '';
    return;
  }

  const remoteLeaderboardAppData =
    state.sheetMode === 'player' &&
    state.sheetRemoteContext?.bundle?.ok &&
    state.sheetRemoteContext.bundle.appData?.roster?.positionalLeaderboards?.[state.rankModal.key]
      ? state.sheetRemoteContext.bundle.appData
      : null;

  const model = resolveLeaderboardModalModel({
    appData: remoteLeaderboardAppData || state.appData,
    scope: state.rankModal.scope,
    key: state.rankModal.key,
    playerId: state.rankModal.playerId,
    focusTeamAbbr: state.rankModal.focusTeamAbbr || null,
    sortBy: state.rankModal.sortBy || 'current'
  });

  if (!model || !model.rows?.length) {
    closeStatRankModal();
    return;
  }

  if (eyebrow) eyebrow.textContent = model.eyebrow;
  if (title) title.textContent = model.title;

  const isTeamLikeScope = model.scope === 'team' || model.scope === 'health';
  const crossSubTab = model.crossLinkSub || 'stats';
  const totalRows = model.rows.length;
  const rowsHtml = [];

  model.rows.forEach((r, idx) => {
    const scaled32 = Math.max(1, Math.min(32, Math.round((r.rank / Math.max(1, totalRows)) * 32)));
    const meterColor = scaled32 <= 8 ? 'emerald' : scaled32 <= 18 ? 'gold' : 'scarlet';
    const visualThumb =
      isTeamLikeScope
        ? renderTeamLogoHtml(r.id, r.logoUrl, 26)
        : renderPlayerAvatarHtml({ name: r.title, headshotUrl: r.headshotUrl }, 28);

    const oppRowTeam =
      model.scope === 'player' && !r.is49erTeammate && !r.isHighlighted && r.teamAbbr
        ? resolveNflTeamMeta(r.teamAbbr)
        : null;
    const teamRowCrossAttrs =
      isTeamLikeScope && r.id && r.id !== ACTIVE_TEAM.abbr
        ? buildCrossTeamLinkAttrs(r.id, { tab: 'season', sub: crossSubTab })
        : '';
    const nameHtml =
      isTeamLikeScope
        ? teamRowCrossAttrs
          ? `<a ${teamRowCrossAttrs} class="ext-link"><strong>${esc(r.title)}</strong></a>`
          : `<strong>${esc(r.title)}</strong>`
        : r.isHighlighted
          ? `<strong>${esc(r.title)}</strong>`
          : r.is49erTeammate && r.sfPlayerId
            ? `<button type="button" class="inline-player-link" style="background:none;border:0;padding:0;font:inherit;text-align:left" data-action="open-player-from-rank-modal" data-player-id="${esc(r.sfPlayerId)}"><strong>${esc(r.title)}</strong></button>`
            : oppRowTeam && oppRowTeam.abbr !== ACTIVE_TEAM.abbr
              ? `<button type="button" class="inline-player-link" style="background:none;border:0;padding:0;font:inherit;text-align:left" data-action="open-opponent-player-from-rank-modal" data-opp-team="${esc(oppRowTeam.abbr)}" data-opp-player-name="${esc(r.title)}"${r.playerPos ? ` data-opp-player-pos="${esc(r.playerPos)}"` : ''}${r.espnUrl ? ` data-opp-espn-url="${esc(r.espnUrl)}"` : ''}><strong>${esc(r.title)}</strong></button>`
              : r.extUrl
                ? `<a href="${esc(r.extUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link"><strong>${esc(r.title)}</strong></a>`
                : `<strong>${esc(r.title)}</strong>`;

    rowsHtml.push(`
      <div class="rank-modal-row ${r.isHighlighted ? 'highlighted' : ''}" ${r.isHighlighted ? 'data-rank-highlight="true"' : ''} data-rank-num="${r.rank}"${isTeamLikeScope ? ` data-rank-team="${esc(r.id)}"` : ''}>
        <div class="rank-modal-left">
          <span class="badge ${rankBadgeClass(scaled32)} mono rank-modal-num">#${r.rank}</span>
          ${visualThumb}
          <div class="rank-modal-meta">
            <div class="rank-modal-name">${nameHtml}</div>
            <div class="rank-modal-sub mono">${esc(r.subtitle)}</div>
          </div>
        </div>
        <div class="rank-modal-right">
          <div class="rank-modal-val mono"><strong>${esc(r.displayValue)}</strong></div>
          ${r.secondaryDisplay ? `<div class="rank-modal-subval mono">${esc(r.secondaryDisplay)}</div>` : ''}
          ${renderMiniMeterHtml(r.barPct, meterColor)}
        </div>
      </div>
    `);

    if (idx === model.avgInsertAfterIdx && idx < model.rows.length - 1) {
      rowsHtml.push(`
        <div class="rank-modal-avg-divider" data-rank-avg-divider="true">
          <span class="mono">${esc(model.avgLabel)}</span>
        </div>
      `);
    }
  });

  const sortBarHtml =
    Array.isArray(model.sortOptions) && model.sortOptions.length > 1
      ? `
        <div class="rank-modal-sort-bar" data-rank-modal-sort-bar="true">
          <span class="rank-modal-sort-hint mono">Rank by</span>
          <div class="segmented-control compact-seg" role="group" aria-label="Sort 32-team health rankings">
            ${model.sortOptions
              .map(
                opt => `
                  <button type="button" class="pill-btn seg-btn ${model.sortBy === opt.key ? 'active' : ''}" data-action="set-rank-modal-sort" data-rank-sort="${esc(opt.key)}">${esc(opt.label)}</button>
                `
              )
              .join('')}
          </div>
        </div>
      `
      : '';

  body.innerHTML = `${sortBarHtml}<div class="rank-modal-list" data-rank-scope="${esc(model.scope)}"${model.sortBy ? ` data-rank-sort-active="${esc(model.sortBy)}"` : ''}>${rowsHtml.join('')}</div>`;
  backdrop.hidden = false;

  requestAnimationFrame(() => {
    const hl = body.querySelector('[data-rank-highlight="true"]');
    if (hl && typeof hl.scrollIntoView === 'function') {
      hl.scrollIntoView({ block: 'center', behavior: 'instant' });
    } else {
      body.scrollTop = 0;
    }
  });
}

function getFilteredRawItemsForSearch() {
  return filterNewsByUserPrefs(
    state.appData?.news?.rawStream || [],
    getReportersMap(),
    state.prefs
  );
}

function focusUniversalSearchInput({ moveCursorToEnd = false } = {}) {
  const inp = document.getElementById('universalSearchInput');
  if (!inp) return;
  try {
    inp.focus({ preventScroll: true });
  } catch {
    inp.focus();
  }
  if (moveCursorToEnd) {
    try {
      const len = inp.value.length;
      inp.setSelectionRange(len, len);
    } catch {}
  }
  syncVisualViewportVars();
}

function updateUniversalSearchLiveDom({ resetScroll = true, syncInputValue = false } = {}) {
  if (state.sheetMode !== 'search') return;
  const resultsPane = document.getElementById('universalSearchResultsPane');
  if (!resultsPane) {
    renderSheet({ preserveScroll: false });
    return;
  }

  const filteredRawItems = getFilteredRawItemsForSearch();
  const allEpisodes = getAllEpisodes();
  const allAnalyses = getSavedAnalyses();
  const res = runUniversalSearch(state.universalSearchQuery, {
    appData: state.appData,
    filteredRawItems,
    allEpisodes,
    allAnalyses,
    scope: state.universalSearchScope,
    sourceFilter: state.universalSearchSource,
    forceLiteral: state.universalSearchForceLiteral
  });

  const inp = document.getElementById('universalSearchInput');
  if (inp) {
    if (syncInputValue && inp.value !== state.universalSearchQuery) {
      inp.value = state.universalSearchQuery;
    }
    const startingQbJersey = (state.appData?.roster?.players || []).find(
      p => p && String(p.position || '').toUpperCase() === 'QB' && p.jersey != null
    )?.jersey;
    const jerseyHint = startingQbJersey != null ? `#${startingQbJersey}` : '#jersey';
    inp.placeholder = res.activeSource
      ? `Search words in ${res.activeSource.name}…`
      : `Search players, ${jerseyHint}, beat writers, words in tweets/articles…`;
  }

  const clearBtn = document.getElementById('universalSearchClearBtn');
  if (clearBtn) {
    clearBtn.hidden = !(res.query || res.activeSource);
  }

  const sourceBar = document.getElementById('universalSearchActiveSourceBar');
  if (sourceBar) {
    if (res.activeSource) {
      sourceBar.hidden = false;
      sourceBar.innerHTML = `
        <span class="search-source-active-pill" data-active-source-pill>
          <span>Source: <strong>${esc(res.activeSource.name)}</strong></span>
          <button type="button" class="search-pill-x" data-action="search-clear-source" aria-label="Remove source filter">${iconSvg('close', 11)}</button>
        </span>
        <span class="search-source-hint">Type words to filter within ${esc(res.activeSource.name)}</span>
      `;
    } else {
      sourceBar.hidden = true;
      sourceBar.innerHTML = '';
    }
  }

  const scopeWrap = document.getElementById('universalSearchScopeBarWrap');
  if (scopeWrap) {
    scopeWrap.innerHTML = renderUniversalSearchScopeBarHtml(res);
  }

  resultsPane.innerHTML = renderUniversalSearchResultsHtml({
    query: state.universalSearchQuery,
    appData: state.appData,
    filteredRawItems,
    allEpisodes,
    allAnalyses,
    scope: state.universalSearchScope,
    sourceFilter: state.universalSearchSource,
    forceLiteral: state.universalSearchForceLiteral,
    recentSearches: state.recentSearches,
    precomputedResult: res
  });

  if (resetScroll) {
    resultsPane.scrollTop = 0;
  }
}

function openUniversalSearchSheet({ seedFromActiveFeed = false } = {}) {
  if (seedFromActiveFeed && state.activeNavTab === 'news') {
    if (state.newsSearchQuery && !state.universalSearchQuery) {
      state.universalSearchQuery = state.newsSearchQuery;
    }
    if (state.newsSourceFilter && !state.universalSearchSource) {
      state.universalSearchSource = state.newsSourceFilter;
    }
  }
  state.universalSearchForceLiteral = false;
  state.sheetMode = 'search';
  syncVisualViewportVars();
  renderSheet();
  focusUniversalSearchInput({ moveCursorToEnd: true });
}

const REMOTE_SHEET_THEME_VAR_KEYS = [
  '--scarlet',
  '--scarlet-bright',
  '--scarlet-soft',
  '--gold',
  '--gold-bright',
  '--gold-soft',
  '--gold-border',
  '--dossier-hero-glow-primary',
  '--dossier-hero-glow-secondary',
  '--pill-active-shadow'
];

function applyRemoteTeamThemeToSheet(teamMeta = null) {
  const sheetEl = document.getElementById('bottomSheetContainer');
  if (!sheetEl) return;
  if (!teamMeta || teamMeta.abbr === ACTIVE_TEAM.abbr) {
    sheetEl.removeAttribute('data-remote-team');
    sheetEl.removeAttribute('data-remote-team-slug');
    for (const k of REMOTE_SHEET_THEME_VAR_KEYS) {
      sheetEl.style.removeProperty(k);
    }
    return;
  }
  const themeMode = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  const vars = getRemoteTeamSheetThemeVars(teamMeta, themeMode) || {};
  sheetEl.setAttribute('data-remote-team', teamMeta.abbr);
  sheetEl.setAttribute('data-remote-team-slug', teamMeta.slug);
  for (const [k, v] of Object.entries(vars)) {
    sheetEl.style.setProperty(k, v);
  }
}

async function openOpponentPlayerSheet({
  teamAbbr = '',
  playerId = '',
  playerName = '',
  position = '',
  espnUrl = '',
  initialTab = 'overview',
  forceRefresh = false
} = {}) {
  const teamMeta = resolveNflTeamMeta(teamAbbr);
  if (!teamMeta) return;

  // If the resolved team is the currently active team site, open local dossier directly
  if (teamMeta.abbr === ACTIVE_TEAM.abbr) {
    const localPlayers = state.appData?.roster?.players || [];
    const localPlayer =
      (playerId && getPlayerById(playerId)) ||
      findPlayerInTeamRoster(localPlayers, { playerId, name: playerName, position });
    if (localPlayer) {
      state.sheetRemoteContext = null;
      state.sheetMode = 'player';
      state.sheetPlayerId = localPlayer.id;
      state.sheetPlayerTab = initialTab || 'overview';
      state.sheetPlayerStatsMode = '2026';
      state.sheetPlayerGameLogSub = 'games';
      state.sheetPlayerGameLogMetric = '';
      state.sheetPlayerGameLogMetricPickerOpen = false;
      resetPlayerSheetTransientUx();
      state.sheetPlayerTxScenario = 'cut';
      state.sheetPlayerMentionsSort = 'top';
      renderSheet();
    }
    return;
  }

  const matchupData = state.appData?.scheduleMatchup?.upcomingMatchup || null;
  const seedPlayer = buildOpponentSeedPlayer({
    teamMeta,
    playerId,
    playerName,
    matchupData:
      String(matchupData?.oppAbbr || '').toUpperCase() === teamMeta.abbr ? matchupData : null,
    extraSeed: { id: playerId, name: playerName, position, espnUrl }
  });

  const isSameOpponentRefresh = Boolean(
    forceRefresh &&
      state.sheetMode === 'player' &&
      state.sheetRemoteContext?.teamMeta?.abbr === teamMeta.abbr
  );
  const cachedBundle = !forceRefresh ? getCachedRemoteTeamBundle(teamMeta) : null;
  if (cachedBundle?.ok) {
    const remotePlayer = findPlayerInTeamRoster(cachedBundle.appData?.roster?.players, {
      playerId: seedPlayer.id,
      name: seedPlayer.name,
      position: seedPlayer.position
    });
    remoteSheetRequestSeq += 1;
    state.sheetMode = 'player';
    state.sheetPlayerId = remotePlayer?.id || seedPlayer.id;
    state.sheetPlayerTab = initialTab || 'overview';
    if (!isSameOpponentRefresh) {
      state.sheetPlayerStatsMode = '2026';
      state.sheetPlayerGameLogSub = 'games';
      state.sheetPlayerGameLogMetric = '';
      state.sheetPlayerGameLogMetricPickerOpen = false;
      resetPlayerSheetTransientUx();
      state.sheetPlayerTxScenario = 'cut';
      state.sheetPlayerMentionsSort = 'top';
    }
    state.sheetRemoteContext = {
      teamMeta,
      query: { playerId: seedPlayer.id, name: seedPlayer.name, position: seedPlayer.position, espnUrl },
      seedPlayer,
      bundle: cachedBundle,
      remotePlayer: remotePlayer || null,
      status: remotePlayer ? 'ready' : 'fallback',
      error: remotePlayer ? null : 'Player not listed on remote roster'
    };
    renderSheet();
    return;
  }

  const reqSeq = ++remoteSheetRequestSeq;
  state.sheetMode = 'player';
  state.sheetPlayerId = seedPlayer.id;
  state.sheetPlayerTab = initialTab || 'overview';
  if (!isSameOpponentRefresh) {
    state.sheetPlayerStatsMode = '2026';
    state.sheetPlayerGameLogSub = 'games';
    state.sheetPlayerGameLogMetric = '';
    state.sheetPlayerGameLogMetricPickerOpen = false;
    resetPlayerSheetTransientUx();
    state.sheetPlayerTxScenario = 'cut';
    state.sheetPlayerMentionsSort = 'top';
  }
  state.sheetRemoteContext = {
    teamMeta,
    query: { playerId: seedPlayer.id, name: seedPlayer.name, position: seedPlayer.position, espnUrl },
    seedPlayer,
    bundle: isSameOpponentRefresh ? state.sheetRemoteContext?.bundle || null : null,
    remotePlayer: isSameOpponentRefresh ? state.sheetRemoteContext?.remotePlayer || null : null,
    status: 'loading',
    error: null
  };
  renderSheet({ preserveScroll: isSameOpponentRefresh });

  const bundle = await fetchRemoteTeamBundle(teamMeta, { forceRefresh });
  if (
    reqSeq !== remoteSheetRequestSeq ||
    state.sheetMode !== 'player' ||
    state.sheetRemoteContext?.teamMeta?.abbr !== teamMeta.abbr
  ) {
    return;
  }

  if (bundle?.ok) {
    const remotePlayer = findPlayerInTeamRoster(bundle.appData?.roster?.players, {
      playerId: seedPlayer.id,
      name: seedPlayer.name,
      position: seedPlayer.position
    });
    if (remotePlayer?.id) {
      state.sheetPlayerId = remotePlayer.id;
    }
    state.sheetRemoteContext = {
      ...state.sheetRemoteContext,
      bundle,
      remotePlayer: remotePlayer || null,
      status: remotePlayer ? 'ready' : 'fallback',
      error: remotePlayer ? null : 'Player not listed on remote roster'
    };
  } else {
    state.sheetRemoteContext = {
      ...state.sheetRemoteContext,
      bundle: bundle || null,
      remotePlayer: null,
      status: 'fallback',
      error: bundle?.error || 'Unavailable'
    };
  }
  requestBackgroundRender({ sheet: true, preserveSheetScroll: true });
}

function resetPlayerSheetTransientUx() {
  state.sheetPlayerGameLogSelectedWeek = null;
  state.sheetCompareState = {
    playerB: null,
    playerBTeamAbbr: '',
    loading: false,
    search: '',
    shareCopied: false
  };
}

function triggerSimDeltaPulse(selector = '[data-pulse-on-sim]') {
  if (typeof document === 'undefined') return;
  const els = document.querySelectorAll(selector);
  els.forEach(el => {
    el.classList.remove('is-pulsing');
    void el.offsetWidth;
    el.classList.add('is-pulsing');
    setTimeout(() => el.classList.remove('is-pulsing'), 620);
  });
}

function buildPlayerCompareContext(playerA, teamAbbr = ACTIVE_TEAM.abbr) {
  const cs = state.sheetCompareState || {
    playerB: null,
    playerBTeamAbbr: '',
    loading: false,
    search: '',
    shareCopied: false
  };
  if (!playerA) return { ...cs, suggestions: [], searchMatches: [] };
  const localPlayers = Array.isArray(state.appData?.roster?.players) ? state.appData.roster.players : [];
  const peerDir = state.appData?.roster?.peerDirectory && typeof state.appData.roster.peerDirectory === 'object'
    ? state.appData.roster.peerDirectory
    : {};
  const oppAbbr = String(state.appData?.scheduleMatchup?.upcomingMatchup?.oppAbbr || '').toUpperCase();
  const posA = String(playerA.position || '').toUpperCase();
  const nameANorm = String(playerA.name || '').trim().toLowerCase();
  const teamANorm = String(teamAbbr || ACTIVE_TEAM.abbr).toUpperCase();

  const samePosGroup = (p1, p2) => {
    const a = String(p1 || '').toUpperCase();
    const b = String(p2 || '').toUpperCase();
    if (!a || !b) return false;
    if (a === b) return true;
    const edgeSet = new Set(['DE', 'EDGE', 'OLB', 'DL']);
    const dtSet = new Set(['DT', 'NT', 'DL']);
    const dbSet = new Set(['CB', 'S', 'FS', 'SS', 'DB']);
    const olSet = new Set(['OT', 'T', 'LT', 'RT', 'OG', 'G', 'LG', 'RG', 'C', 'OL']);
    const groups = [edgeSet, dtSet, dbSet, olSet];
    return groups.some(g => g.has(a) && g.has(b));
  };

  const suggestions = [];
  const seenKeys = new Set([`${teamANorm}:${nameANorm}`]);
  const pushSuggestion = item => {
    const k = `${String(item.teamAbbr || '').toUpperCase()}:${String(item.name || '').trim().toLowerCase()}`;
    if (!item.name || seenKeys.has(k)) return;
    seenKeys.add(k);
    suggestions.push(item);
  };

  const localSamePos = localPlayers
    .filter(p => p && p.id !== playerA.id && samePosGroup(p.position, posA))
    .sort((a, b) => Number(b.primarySnapPct || 0) - Number(a.primarySnapPct || 0));
  for (const p of localSamePos.slice(0, teamANorm === ACTIVE_TEAM.abbr ? 2 : 3)) {
    pushSuggestion({ id: p.id, name: p.name, pos: p.position, teamAbbr: ACTIVE_TEAM.abbr });
  }

  const peerList = Object.entries(peerDir).map(([gsisId, v]) => ({
    id: v?.sfPlayerId || gsisId,
    name: v?.name || '',
    pos: String(v?.pos || v?.position || '').toUpperCase(),
    teamAbbr: String(v?.team || v?.teamAbbr || '').toUpperCase()
  })).filter(x => x.name && x.teamAbbr);

  const oppPeers = oppAbbr
    ? peerList.filter(p => p.teamAbbr === oppAbbr && samePosGroup(p.pos, posA))
    : [];
  for (const p of oppPeers.slice(0, 2)) pushSuggestion(p);

  const otherPeers = peerList.filter(p => p.teamAbbr !== teamANorm && samePosGroup(p.pos, posA));
  for (const p of otherPeers) {
    if (suggestions.length >= 6) break;
    pushSuggestion(p);
  }
  if (suggestions.length < 4) {
    for (const p of localPlayers.filter(x => x && x.id !== playerA.id).sort((a, b) => Number(b.primarySnapPct || 0) - Number(a.primarySnapPct || 0)).slice(0, 6)) {
      if (suggestions.length >= 6) break;
      pushSuggestion({ id: p.id, name: p.name, pos: p.position, teamAbbr: ACTIVE_TEAM.abbr });
    }
  }

  const q = String(cs.search || '').trim().toLowerCase();
  const searchMatches = [];
  if (q) {
    const matchSeen = new Set([`${teamANorm}:${nameANorm}`]);
    const pool = [
      ...localPlayers.map(p => ({ id: p.id, name: p.name, pos: p.position, teamAbbr: ACTIVE_TEAM.abbr, snap: Number(p.primarySnapPct || 0) })),
      ...peerList.map(p => ({ ...p, snap: 50 }))
    ];
    for (const item of pool) {
      const k = `${item.teamAbbr}:${String(item.name || '').toLowerCase()}`;
      if (matchSeen.has(k)) continue;
      const hay = `${item.name} ${item.pos} ${item.teamAbbr}`.toLowerCase();
      if (!hay.includes(q)) continue;
      matchSeen.add(k);
      const starts = String(item.name || '').toLowerCase().startsWith(q) ? 2 : 0;
      const posBoost = samePosGroup(item.pos, posA) ? 1 : 0;
      searchMatches.push({ ...item, _score: starts * 100 + posBoost * 40 + item.snap });
    }
    searchMatches.sort((a, b) => b._score - a._score);
  }

  return {
    ...cs,
    suggestions: suggestions.slice(0, 6),
    searchMatches: searchMatches.slice(0, 10)
  };
}

function renderSheet({ preserveScroll = false } = {}) {
  pendingBgRender.sheet = false;
  const backdrop = document.getElementById('bottomSheetBackdrop');
  const eyebrow = document.getElementById('sheetEyebrow');
  const title = document.getElementById('sheetTitle');
  const body = document.getElementById('sheetBody');
  if (!backdrop || !body) return;

  if (!state.sheetMode) {
    remoteSheetRequestSeq += 1;
    state.sheetRemoteContext = null;
    applyRemoteTeamThemeToSheet(null);
    backdrop.hidden = true;
    backdrop.removeAttribute('data-sheet-mode');
    document.body.classList.remove('sheet-open');
    syncCurrentNavContext();
    syncLiveWireButtonsDom();
    syncPendingNewsUpdatesPillDom();
    reanchorBottomFixedChrome(true);
    return;
  }
  syncCurrentNavContext();

  const prevScrollTop = preserveScroll ? body.scrollTop : 0;
  const openStatExpanders = preserveScroll
    ? new Set(
        Array.from(body.querySelectorAll('details[data-player-stats-expander][open]'))
          .map(el => el.getAttribute('data-player-stats-expander'))
          .filter(Boolean)
      )
    : null;

  backdrop.setAttribute('data-sheet-mode', state.sheetMode);
  backdrop.hidden = false;
  document.body.classList.add('sheet-open');
  syncVisualViewportVars();
  syncLiveWireButtonsDom();
  syncPendingNewsUpdatesPillDom();

  preserveFocusAroundRender(() => {
    registerRosterPlayersForInlineLinks(state.appData?.roster?.players, {
      teamAbbr: ACTIVE_TEAM.abbr,
      activeTeamAbbr: ACTIVE_TEAM.abbr
    });
    if (state.sheetMode === 'player' && state.sheetRemoteContext?.teamMeta) {
      const remoteCtx = state.sheetRemoteContext;
      applyRemoteTeamThemeToSheet(remoteCtx.teamMeta);
      const liveMatchup = state.appData?.scheduleMatchup?.upcomingMatchup || null;
      const isCurrentOppMatchup = Boolean(
        liveMatchup && String(liveMatchup.oppAbbr || '').toUpperCase() === remoteCtx.teamMeta.abbr
      );
      const freshSeedPlayer = isCurrentOppMatchup
        ? buildOpponentSeedPlayer({
            teamMeta: remoteCtx.teamMeta,
            playerId: remoteCtx.query?.playerId || remoteCtx.seedPlayer?.id || '',
            playerName: remoteCtx.query?.name || remoteCtx.seedPlayer?.name || '',
            matchupData: liveMatchup,
            extraSeed: remoteCtx.query || remoteCtx.seedPlayer || null
          })
        : remoteCtx.seedPlayer;
      const combinedLocalStream = isCurrentOppMatchup && Array.isArray(state.appData?._oppNewsWire)
        ? [...state.appData._oppNewsWire, ...(state.appData?.news?.rawStream || [])]
        : state.appData?.news?.rawStream || [];
      const merged = mergeRemoteAndLocalOpponentPlayer({
        remotePlayer: remoteCtx.remotePlayer,
        remoteBundle: remoteCtx.bundle,
        seedPlayer: freshSeedPlayer,
        teamMeta: remoteCtx.teamMeta,
        activeTeamAbbr: ACTIVE_TEAM.abbr,
        localNewsRawStream: combinedLocalStream
      });
      const player = merged.player;
      if (eyebrow) {
        eyebrow.hidden = false;
        eyebrow.textContent = player
          ? `${remoteCtx.teamMeta.abbr} • ${player.position} • #${player.jersey ?? '—'}`
          : `${remoteCtx.teamMeta.abbr} Dossier`;
      }
      if (title) title.textContent = player ? player.name : 'Player Dossier';
      try {
        registerRosterPlayersForInlineLinks(merged.appData?.roster?.players || [], {
          teamAbbr: remoteCtx.teamMeta.abbr,
          activeTeamAbbr: ACTIVE_TEAM.abbr
        });
        body.innerHTML = renderPlayerDossierSheetHtml({
          player,
          activeTab: state.sheetPlayerTab,
          statsMode: state.sheetPlayerStatsMode,
          gameLogSub: state.sheetPlayerGameLogSub,
          gameLogTrendMetric: state.sheetPlayerGameLogMetric,
          gameLogMetricPickerOpen: state.sheetPlayerGameLogMetricPickerOpen,
          gameLogSelectedWeek: state.sheetPlayerGameLogSelectedWeek,
          compareState: buildPlayerCompareContext(player, remoteCtx.teamMeta.abbr),
          txScenario: state.sheetPlayerTxScenario,
          mentionsSortMode: state.sheetPlayerMentionsSort,
          rawStream: merged.rawStream,
          appData: merged.appData,
          userPrefs: state.prefs,
          reportersById: merged.reportersById,
          activeVideosSet: state.activeVideosSet,
          teamContext: merged.teamContext,
          remoteStatus: {
            state: remoteCtx.status,
            error: remoteCtx.error
          }
        });
      } finally {
        registerRosterPlayersForInlineLinks(state.appData?.roster?.players, {
          teamAbbr: ACTIVE_TEAM.abbr,
          activeTeamAbbr: ACTIVE_TEAM.abbr
        });
      }
      if (openStatExpanders && openStatExpanders.size > 0) {
        body.querySelectorAll('details[data-player-stats-expander]').forEach(el => {
          const secId = el.getAttribute('data-player-stats-expander');
          if (secId && openStatExpanders.has(secId)) el.open = true;
        });
      }
      if (preserveScroll) {
        body.scrollTop = prevScrollTop;
      } else {
        body.scrollTop = 0;
      }
    } else if (state.sheetMode === 'player') {
      applyRemoteTeamThemeToSheet(null);
      const player = getPlayerById(state.sheetPlayerId);
      if (eyebrow) {
        eyebrow.hidden = false;
        eyebrow.textContent = player ? `${player.position} • #${player.jersey ?? '—'}` : 'Player Dossier';
      }
      if (title) title.textContent = player ? player.name : 'Player Dossier';
      body.innerHTML = renderPlayerDossierSheetHtml({
        player,
        activeTab: state.sheetPlayerTab,
        statsMode: state.sheetPlayerStatsMode,
        gameLogSub: state.sheetPlayerGameLogSub,
        gameLogTrendMetric: state.sheetPlayerGameLogMetric,
        gameLogMetricPickerOpen: state.sheetPlayerGameLogMetricPickerOpen,
        gameLogSelectedWeek: state.sheetPlayerGameLogSelectedWeek,
        compareState: buildPlayerCompareContext(player, ACTIVE_TEAM.abbr),
        txScenario: state.sheetPlayerTxScenario,
        mentionsSortMode: state.sheetPlayerMentionsSort,
        rawStream: state.appData?.news?.rawStream || [],
        appData: state.appData,
        userPrefs: state.prefs,
        reportersById: getReportersMap(),
        activeVideosSet: state.activeVideosSet
      });
      if (openStatExpanders && openStatExpanders.size > 0) {
        body.querySelectorAll('details[data-player-stats-expander]').forEach(el => {
          const secId = el.getAttribute('data-player-stats-expander');
          if (secId && openStatExpanders.has(secId)) el.open = true;
        });
      }
      if (preserveScroll) {
        body.scrollTop = prevScrollTop;
      } else {
        body.scrollTop = 0;
      }
    } else if (state.sheetMode === 'settings') {
      applyRemoteTeamThemeToSheet(null);
      if (eyebrow) {
        eyebrow.textContent = '';
        eyebrow.hidden = true;
      }
      if (title) title.textContent = 'Settings';
      body.innerHTML = renderSettingsSheetHtml({
        userPrefs: state.prefs,
        reportersData: state.appData?.reporters,
        reporterSearch: state.reporterSearch,
        pushStatusNotice: state.pushStatusNotice,
        passkeyNotice: state.passkeyNotice,
        passkeyNeedsSecondTap: state.passkeyNeedsSecondTap,
        passkeyBusy: state.passkeyBusy
      });
      if (!preserveScroll) body.scrollTop = 0;
    } else if (state.sheetMode === 'search') {
      applyRemoteTeamThemeToSheet(null);
      if (eyebrow) {
        eyebrow.textContent = '';
        eyebrow.hidden = true;
      }
      if (title) title.textContent = 'Search';
      const filteredRawItems = getFilteredRawItemsForSearch();
      body.innerHTML = renderUniversalSearchSheetHtml({
        query: state.universalSearchQuery,
        appData: state.appData,
        filteredRawItems,
        allEpisodes: getAllEpisodes(),
        allAnalyses: getSavedAnalyses(),
        scope: state.universalSearchScope,
        sourceFilter: state.universalSearchSource,
        forceLiteral: state.universalSearchForceLiteral,
        recentSearches: state.recentSearches
      });
      if (!preserveScroll) body.scrollTop = 0;
    }
  });
}

function renderMiniPlayer(audioSnapshot) {
  const prevEpId = state.audioState?.episode?.id || null;
  const prevPlaying = Boolean(state.audioState?.isPlaying);
  const prevBuffering = Boolean(state.audioState?.isBufferingAudio);
  const prevAutoPlayQueued = Boolean(state.audioState?.isAutoPlayQueued);
  const nextEpId = audioSnapshot?.episode?.id || null;
  const nextPlaying = Boolean(audioSnapshot?.isPlaying);
  const nextBuffering = Boolean(audioSnapshot?.isBufferingAudio);
  const nextAutoPlayQueued = Boolean(audioSnapshot?.isAutoPlayQueued);
  state.audioState = audioSnapshot || {};
  const miniEl = document.getElementById('miniPlayer');
  if (!miniEl) return;

  const activeTagMini = document.activeElement?.tagName;
  const isTypingMini = activeTagMini === 'INPUT' || activeTagMini === 'TEXTAREA';
  const syncAudioTabView = () => {
    if (isPointerInteractionActive || isTypingMini) {
      requestBackgroundRender({ main: true });
    } else {
      renderMain({ preserveScrollAnchor: true });
    }
  };

  if (!audioSnapshot?.episode) {
    miniEl.hidden = true;
    document.body.classList.remove('has-mini-player');
    if (prevEpId && state.activeNavTab === 'audio' && state.studioSubTab === 'podcast') {
      syncAudioTabView();
    }
    return;
  }

  miniEl.hidden = false;
  document.body.classList.add('has-mini-player');

  // Keep Ready-to-Play / Shared Hero / Library cards in sync when episode or play/queue state changes
  if (
    (prevEpId !== nextEpId ||
      prevPlaying !== nextPlaying ||
      prevBuffering !== nextBuffering ||
      prevAutoPlayQueued !== nextAutoPlayQueued) &&
    state.activeNavTab === 'audio' &&
    state.studioSubTab === 'podcast' &&
    !state.jobStatus?.active
  ) {
    syncAudioTabView();
  }

  const titleEl = document.getElementById('miniPlayerTitle');
  const timeEl = document.getElementById('miniPlayerTime');
  const playBtn = document.getElementById('mpPlayPauseBtn');
  const speedBtn = document.getElementById('mpSpeedBtn');

  if (titleEl) titleEl.textContent = audioSnapshot.episode.title;
  if (timeEl) {
    timeEl.textContent = `${formatTimeMmSs(audioSnapshot.currentTimeSec)} / ${formatTimeMmSs(
      audioSnapshot.durationSec || audioSnapshot.episode.durationSec
    )}`;
  }
  if (playBtn) playBtn.innerHTML = iconSvg(audioSnapshot.isPlaying ? 'pause' : 'play', 14);
  if (speedBtn) speedBtn.textContent = `${audioSnapshot.playbackRate}x`;
  const waveEl = miniEl.querySelector('.mini-player-wave');
  if (waveEl) waveEl.classList.toggle('playing', Boolean(audioSnapshot.isPlaying));

  // Update active transcript turn highlight in place for the currently loaded episode
  if (state.activeNavTab === 'audio' && state.studioSubTab === 'podcast' && nextEpId) {
    const drawer = document.querySelector(`[data-transcript-for="${CSS.escape(nextEpId)}"]`);
    if (drawer) {
      drawer.querySelectorAll('.transcript-turn').forEach((el, idx) => {
        el.classList.toggle('active-turn', idx === audioSnapshot.activeTurnIdx);
      });
    }
  }
}

function getCurrentHomeOrderedIds() {
  return resolveHomeDashboardState({
    savedOrderIds: state.prefs.dashboardOrder,
    hiddenBlockIds: state.prefs.hiddenHomeBlockIds,
    pinnedBlockIds: state.prefs.pinnedHomeBlockIds
  }).orderedBlocks.map(b => b.id);
}

function moveDashboardBlock(blockId, direction) {
  const currentOrdered = getCurrentHomeOrderedIds();

  const idx = currentOrdered.indexOf(blockId);
  if (idx === -1) return;
  const targetIdx = idx + direction;
  if (targetIdx < 0 || targetIdx >= currentOrdered.length) return;

  const swapped = [...currentOrdered];
  const [removed] = swapped.splice(idx, 1);
  swapped.splice(targetIdx, 0, removed);

  state.prefs.dashboardOrder = swapped;
  saveUserPrefs(state.prefs);
  renderMain();
}

function reorderBlockBeforeTarget(draggedId, targetId) {
  if (!draggedId || !targetId || draggedId === targetId) return;
  const currentOrdered = getCurrentHomeOrderedIds();

  const fromIdx = currentOrdered.indexOf(draggedId);
  const toIdx = currentOrdered.indexOf(targetId);
  if (fromIdx === -1 || toIdx === -1) return;

  const next = [...currentOrdered];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);

  state.prefs.dashboardOrder = next;
  saveUserPrefs(state.prefs);
  renderMain();
}

let initialLiveHydrationPromise = null;
let initialLiveStatsPromise = null;

function awaitInitialLiveHydrationBounded(maxWaitMs = 15000) {
  if (!initialLiveHydrationPromise) return Promise.resolve();
  return Promise.race([
    initialLiveHydrationPromise.catch(() => {}),
    new Promise(resolve => setTimeout(resolve, maxWaitMs))
  ]);
}

function awaitInitialLiveStatsBounded(maxWaitMs = 4000) {
  if (!initialLiveStatsPromise) return Promise.resolve();
  return Promise.race([
    initialLiveStatsPromise.catch(() => {}),
    new Promise(resolve => setTimeout(resolve, maxWaitMs))
  ]);
}

let fastKvBriefPromise = null;
let fastKvMatchupPromise = null;
let matchupInFlightRetryTimerId = null;
let matchupInFlightRetryCount = 0;

function clearMatchupIntelInFlightPoll() {
  if (matchupInFlightRetryTimerId) {
    clearTimeout(matchupInFlightRetryTimerId);
    matchupInFlightRetryTimerId = null;
  }
  matchupInFlightRetryCount = 0;
}

function scheduleMatchupIntelInFlightPoll() {
  if (matchupInFlightRetryTimerId || matchupInFlightRetryCount >= 3) return;
  matchupInFlightRetryCount += 1;
  matchupInFlightRetryTimerId = setTimeout(() => {
    matchupInFlightRetryTimerId = null;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (!state.appData) return;
    triggerFastSharedKvMatchupHydration({ force: true });
  }, 10_000);
}

async function triggerFastSharedKvMatchupHydration({ force = false } = {}) {
  if (!state.appData) return null;
  if (fastKvMatchupPromise && !force) return fastKvMatchupPromise;
  const runPromise = (async () => {
    try {
      const targetRef = state.appData;
      const hadAiBefore = Boolean(targetRef?.scheduleMatchup?.upcomingMatchup?.aiMatchupMeta?.datePt);
      const localChanged = hydrateCachedDailyMatchupIntel(targetRef);
      const res = await hydrateDailyMatchupIntelFromSharedKv({
        appData: targetRef,
        prefs: state.prefs,
        force
      });
      if (state.appData && state.appData !== targetRef) {
        hydrateCachedDailyMatchupIntel(state.appData);
      }
      const hasAiNow = Boolean(state.appData?.scheduleMatchup?.upcomingMatchup?.aiMatchupMeta?.datePt);
      if (res?.updated && !res?.latestFallback) {
        clearMatchupIntelInFlightPoll();
      } else if (res?.inFlight) {
        scheduleMatchupIntelInFlightPoll();
      }
      if (
        (res?.updated || localChanged || (!hadAiBefore && hasAiNow)) &&
        !hasActivelyPlayingInlineMedia() &&
        (state.activeNavTab === 'home' ||
          (state.activeNavTab === 'season' && state.seasonSubTab === 'matchup'))
      ) {
        requestBackgroundRender({ main: true });
      }
      return res;
    } catch {
      return null;
    } finally {
      if (fastKvMatchupPromise === runPromise) {
        fastKvMatchupPromise = null;
      }
    }
  })();
  fastKvMatchupPromise = runPromise;
  return runPromise;
}

async function triggerDailyMatchupIntelSync() {
  if (!state.appData) return null;
  await awaitInitialLiveHydrationBounded(15000);
  await awaitInitialLiveStatsBounded(4000);
  if (!state.appData) return null;
  const targetRef = state.appData;
  const hadAiBefore = Boolean(targetRef?.scheduleMatchup?.upcomingMatchup?.aiMatchupMeta?.datePt);
  return refreshDailyMatchupIntelIfDue({
    appData: targetRef,
    prefs: state.prefs
  })
    .then(res => {
      if (state.appData && state.appData !== targetRef) {
        hydrateCachedDailyMatchupIntel(state.appData);
      } else if (state.appData) {
        hydrateCachedDailyMatchupIntel(state.appData);
      }
      const hasAiNow = Boolean(state.appData?.scheduleMatchup?.upcomingMatchup?.aiMatchupMeta?.datePt);
      if (res?.updated && !res?.latestFallback) {
        clearMatchupIntelInFlightPoll();
      } else if (res?.inFlight) {
        scheduleMatchupIntelInFlightPoll();
      }
      if (
        (res?.updated || (!hadAiBefore && hasAiNow)) &&
        !hasActivelyPlayingInlineMedia() &&
        (state.activeNavTab === 'home' ||
          (state.activeNavTab === 'season' && state.seasonSubTab === 'matchup'))
      ) {
        requestBackgroundRender({ main: true });
      }
      return res;
    })
    .catch(() => null);
}

async function triggerFastSharedKvBriefHydration() {
  if (!state.appData) return null;
  if (fastKvBriefPromise) return fastKvBriefPromise;
  fastKvBriefPromise = (async () => {
    try {
      const targetRef = state.appData;
      const res = await hydrateDailyTopNewsBriefFromSharedKv({
        appData: targetRef,
        prefs: state.prefs
      });
      // Guard against `state.appData` reference replacement during `refreshLiveFeedsInBackground`
      if (state.appData && state.appData !== targetRef) {
        hydrateCachedDailyTopNewsBrief(state.appData);
        if (targetRef?.news?.dailyTopNewsBrief?.generatedAt && state.appData.news) {
          const merged = mergeDailyTopNewsBriefOnUpstreamRefresh(
            targetRef.news.dailyTopNewsBrief,
            state.appData.news.dailyTopNewsBrief,
            state.appData,
            Date.now()
          );
          if (merged) state.appData.news.dailyTopNewsBrief = merged;
        }
      }
      if (
        res?.updated &&
        !hasActivelyPlayingInlineMedia() &&
        (state.activeNavTab === 'home' || state.activeNavTab === 'news')
      ) {
        requestBackgroundRender({ main: true });
      }
      return res;
    } catch {
      return null;
    } finally {
      fastKvBriefPromise = null;
    }
  })();
  return fastKvBriefPromise;
}

async function triggerDailyTopNewsBriefSync() {
  if (!state.appData) return null;
  await awaitInitialLiveHydrationBounded(15000);
  if (!state.appData) return null;
  return refreshDailyTopNewsBriefIfDue({
    appData: state.appData,
    prefs: state.prefs
  })
    .then(res => {
      if (state.appData) {
        hydrateCachedDailyTopNewsBrief(state.appData);
      }
      if (
        res?.updated &&
        !hasActivelyPlayingInlineMedia() &&
        (state.activeNavTab === 'home' || state.activeNavTab === 'news')
      ) {
        requestBackgroundRender({ main: true });
      }
      return res;
    })
    .catch(() => null);
}

let gamecastPollTimerId = null;
let gamecastPollSeq = 0;
let gamecastSituationTickCount = 0;

function isActiveLiveGamePresent(appData) {
  if (!appData?.scheduleMatchup) return false;
  if (appData.scheduleMatchup.upcomingMatchup?.isGameInProgress) return true;
  return (appData.scheduleMatchup.schedule || []).some(
    g => g && !g.completed && !g.isByeWeek && (g.statusState === 'in' || g.isLive)
  );
}

function stopGamecastLivePoller() {
  if (gamecastPollTimerId) {
    clearTimeout(gamecastPollTimerId);
    gamecastPollTimerId = null;
  }
  gamecastPollSeq += 1;
  state.gamecastSyncing = false;
  state.gamecastLoadingId = null;
}

function getActiveGamecastTarget() {
  if (!state.appData) return { listInfo: null, gameId: null, meta: null };
  const mcSimResult = getMonteCarloResult();
  const listInfo = resolveGamecastGamesList(state.appData, mcSimResult);
  const gameId =
    (state.gamecastGameId && listInfo.games.some(g => g.id === String(state.gamecastGameId))
      ? String(state.gamecastGameId)
      : listInfo.defaultGameId) || null;
  const meta = listInfo.games.find(g => g.id === gameId) || null;
  return { listInfo, gameId, meta };
}

function renderGamecastPreservingScroll({ isBackground = false } = {}) {
  if (hasActivelyPlayingInlineMedia()) return;
  const now = Date.now();
  if (
    isBackground &&
    (isPointerInteractionActive || now < postPointerClickGraceUntilMs || now - lastScrollEventMs < 140)
  ) {
    requestBackgroundRender({ main: true });
    return;
  }
  const prevY = window.scrollY || 0;
  renderMain({ isBackground });
  if (Math.abs((window.scrollY || 0) - prevY) > 4) {
    window.scrollTo({ top: prevY, behavior: 'instant' });
  }
}

function isGamecastKickoffOrLiveWindow(meta, model = null) {
  if (model?.isFinal) return false;
  if (model?.isLive || meta?.isLive) return true;
  if (meta?.completed) return false;
  const koMs = Date.parse(meta?.dateIso || '');
  if (!Number.isFinite(koMs)) return false;
  const nowMs = Date.now();
  return nowMs >= koMs - 10 * 60_000 && nowMs <= koMs + 4.5 * 3_600_000;
}

async function hydrateGamecastById(meta, { forceRefresh = false, silent = false, pollSeq = null } = {}) {
  if (!meta?.id || !state.appData) return null;
  const gameId = String(meta.id);
  const prevModel = state.gamecastModelsById.get(gameId) || getCachedGamecastModel(gameId) || null;
  if (!prevModel && !silent) {
    state.gamecastLoadingId = gameId;
    renderMain({ preserveScrollAnchor: true });
  }
  if (forceRefresh && !silent) {
    state.gamecastSyncing = true;
    renderGamecastPreservingScroll();
  }

  try {
    const fetched = await fetchGamecastForGame(meta, {
      appData: state.appData,
      prefs: state.prefs,
      forceRefresh
    });
    if (pollSeq != null && pollSeq !== gamecastPollSeq) return null;
    if (fetched && fetched.gameId === gameId) {
      const prevPlayId = prevModel?.situation?.lastPlayId || '';
      const nextPlayId = fetched.situation?.lastPlayId || '';
      const buildStateSig = m => {
        if (!m) return '';
        const boxCnt = (m.boxScore?.team?.length || 0) + (m.boxScore?.opponent?.length || 0);
        const tsCnt = m.teamStatsGroups?.length || 0;
        const sit = m.situation || {};
        return [
          m.state || '',
          m.statusDetail || '',
          m.clock || '',
          m.period || 0,
          m.away?.score ?? '',
          m.home?.score ?? '',
          m.totalPlays || 0,
          boxCnt,
          tsCnt,
          sit.possessionAbbr || '',
          sit.downOnlyText || '',
          sit.spotOnlyText || '',
          sit.scoringPlayType || ''
        ].join('|');
      };
      const prevScoreSig = buildStateSig(prevModel);
      const nextScoreSig = buildStateSig(fetched);
      const changed = !prevModel || prevPlayId !== nextPlayId || prevScoreSig !== nextScoreSig || prevModel.isFallback !== fetched.isFallback;

      if (nextPlayId && prevPlayId && nextPlayId !== prevPlayId) {
        state.gamecastFieldAnimKey += 1;
      }
      state.gamecastModelsById.delete(gameId);
      state.gamecastModelsById.set(gameId, fetched);
      while (state.gamecastModelsById.size > 6) {
        const oldestKey = state.gamecastModelsById.keys().next().value;
        state.gamecastModelsById.delete(oldestKey);
      }
      if (state.appData) {
        syncGamecastScoresBackToAppData(state.appData, fetched);
      }
      if (state.gamecastLoadingId === gameId) state.gamecastLoadingId = null;
      state.gamecastSyncing = false;

      if (state.activeNavTab === 'season' && state.seasonSubTab === 'gamecast' && (changed || (!silent && forceRefresh))) {
        renderGamecastPreservingScroll({ isBackground: silent || Boolean(prevModel) });
      }
      return fetched;
    }
  } catch {
    // Keep existing cached/fallback model cleanly
  } finally {
    if (pollSeq == null || pollSeq === gamecastPollSeq) {
      if (state.gamecastLoadingId === gameId) state.gamecastLoadingId = null;
      state.gamecastSyncing = false;
    }
  }
  return prevModel;
}

function scheduleNextGamecastPoll(seq) {
  if (seq !== gamecastPollSeq) return;
  if (
    document.visibilityState !== 'visible' ||
    state.activeNavTab !== 'season' ||
    state.seasonSubTab !== 'gamecast' ||
    !state.appData
  ) {
    return;
  }
  const { gameId, meta } = getActiveGamecastTarget();
  if (!gameId || !meta) return;
  const curModel = state.gamecastModelsById.get(gameId) || getCachedGamecastModel(gameId);
  const isLiveSummary = Boolean(curModel?.isLive);
  const isAwaitingKickoffFlip = Boolean(!isLiveSummary && isGamecastKickoffOrLiveWindow(meta, curModel));
  if (!isLiveSummary && !isAwaitingKickoffFlip) return;

  const activeTab = state.gamecastTab || (isLiveSummary || meta.isLive ? 'pbp' : 'box');
  let intervalMs = activeTab === 'pbp' ? 2000 : 4000;
  if (isAwaitingKickoffFlip) {
    const koMs = Date.parse(meta.dateIso || '');
    const pastOrNearKickoff = Boolean(meta.isLive) || (Number.isFinite(koMs) && Date.now() >= koMs - 2 * 60_000);
    intervalMs = pastOrNearKickoff ? 3000 : 10_000;
  }

  gamecastPollTimerId = setTimeout(async () => {
    if (seq !== gamecastPollSeq) return;
    if (
      document.visibilityState !== 'visible' ||
      state.activeNavTab !== 'season' ||
      state.seasonSubTab !== 'gamecast'
    ) {
      return;
    }
    const latest = getActiveGamecastTarget();
    if (!latest.meta || latest.gameId !== gameId) return;

    if (isAwaitingKickoffFlip) {
      // Directly poll summary until ESPN flips `pre` -> `in` so Box Score, Team Stats & PBP populate immediately at kickoff
      await hydrateGamecastById(latest.meta, { forceRefresh: true, silent: true, pollSeq: seq });
    } else if (activeTab === 'pbp') {
      gamecastSituationTickCount += 1;
      const fp = await fetchLiveSituationFingerprint(gameId, { prefs: state.prefs });
      if (seq !== gamecastPollSeq) return;
      const fpChanged = Boolean(fp?.fingerprint && fp.fingerprint !== state.gamecastLastSituationFp);
      if (fp?.fingerprint) state.gamecastLastSituationFp = fp.fingerprint;
      // Immediately patch live timeout counts onto active model if ESPN's summary omitted them
      const curActiveModel = state.gamecastModelsById.get(gameId);
      if (curActiveModel && fp) {
        let toChanged = false;
        if (fp.awayTimeouts != null && curActiveModel.away && curActiveModel.away.timeoutsRemaining !== fp.awayTimeouts) {
          curActiveModel.away.timeoutsRemaining = fp.awayTimeouts;
          toChanged = true;
        }
        if (fp.homeTimeouts != null && curActiveModel.home && curActiveModel.home.timeoutsRemaining !== fp.homeTimeouts) {
          curActiveModel.home.timeoutsRemaining = fp.homeTimeouts;
          toChanged = true;
        }
        if (toChanged && !fpChanged && state.activeNavTab === 'season' && state.seasonSubTab === 'gamecast') {
          renderGamecastPreservingScroll({ isBackground: true });
        }
      }
      if (fpChanged || gamecastSituationTickCount % 4 === 0) {
        await hydrateGamecastById(latest.meta, { forceRefresh: true, silent: true, pollSeq: seq });
      }
    } else {
      await hydrateGamecastById(latest.meta, { forceRefresh: true, silent: true, pollSeq: seq });
    }
    scheduleNextGamecastPoll(seq);
  }, intervalMs);
}

function ensureGamecastHydratedAndPolling({ forceRefresh = false, skipFetchIfLoaded = false } = {}) {
  stopGamecastLivePoller();
  if (state.activeNavTab !== 'season' || state.seasonSubTab !== 'gamecast' || !state.appData) {
    return;
  }
  const { gameId, meta } = getActiveGamecastTarget();
  if (!gameId || !meta) return;
  // Do NOT pin auto-defaulted `gameId` onto `state.gamecastGameId` so a post-boot live overlay
  // advancing `listInfo.defaultGameId` to a live or newly finished game updates automatically.
  const seq = gamecastPollSeq;
  gamecastSituationTickCount = 0;

  const existingModel = state.gamecastModelsById.get(gameId) || getCachedGamecastModel(gameId) || null;
  const hasLoadedModel = Boolean(existingModel);
  const needsKickoffUpgrade = Boolean(existingModel?.isPre && (meta.isLive || isGamecastKickoffOrLiveWindow(meta, existingModel)));
  if (skipFetchIfLoaded && !forceRefresh && hasLoadedModel && !needsKickoffUpgrade) {
    scheduleNextGamecastPoll(seq);
    return;
  }

  const effectiveForce = Boolean(forceRefresh || needsKickoffUpgrade);
  hydrateGamecastById(meta, { forceRefresh: effectiveForce, silent: hasLoadedModel && !forceRefresh, pollSeq: seq }).then(() => {
    if (seq === gamecastPollSeq) {
      scheduleNextGamecastPoll(seq);
    }
  });
}

function openGamecastForGameId(gameId, { fromSchedule = false } = {}) {
  saveCurrentTabScroll();
  state.activeNavTab = 'season';
  state.seasonSubTab = 'gamecast';
  state.userPickedSeasonSubDuringLive = true;
  if (isNumericEspnGameId(gameId)) {
    const cleanId = String(gameId);
    if (state.gamecastGameId !== cleanId) {
      state.gamecastGameId = cleanId;
      state.gamecastExpandedDrives = new Set();
      state.gamecastPbpQuarter = 'ALL';
      state.gamecastPbpFilter = 'all';
      state.activeGamecastClipKey = '';
      state.gamecastLastSituationFp = '';
      const targetMeta = getActiveGamecastTarget().meta;
      state.gamecastTab = targetMeta?.isLive ? 'pbp' : 'box';
    }
  }
  state.gamecastFromSchedule = Boolean(fromSchedule);
  window.scrollTo({ top: 0, behavior: 'instant' });
  renderMain();
  ensureGamecastHydratedAndPolling({ forceRefresh: false });
}

function bindEvents() {
  if (typeof window !== 'undefined') {
    window.__appEventsBound = true;
    try {
      window.__detachEarlyTap?.();
    } catch {}
  }
  // Global pointer/touch interaction guards so background hydrations NEVER destroy DOM buttons mid-tap
  document.addEventListener('pointerdown', markPointerInteractionStart, { capture: true, passive: true });
  document.addEventListener('pointerup', () => markPointerInteractionEnd(340), { capture: true, passive: true });
  document.addEventListener('pointercancel', () => markPointerInteractionEnd(60), { capture: true, passive: true });
  document.addEventListener('touchstart', markPointerInteractionStart, { capture: true, passive: true });
  document.addEventListener('touchend', () => markPointerInteractionEnd(340), { capture: true, passive: true });
  document.addEventListener('touchcancel', () => markPointerInteractionEnd(60), { capture: true, passive: true });
  document.addEventListener('click', markSynthesizedClickSettled, { capture: true, passive: true });

  // Bottom Nav Tabs (with per-tab scroll memory; tapping active tab scrolls cleanly to top)
  document.querySelectorAll('.nav-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const nextTab = btn.getAttribute('data-nav-tab') || 'home';
      userNavigatedSinceBoot = true;
      pendingEarlyBootTap = null;
      if (nextTab === state.activeNavTab) {
        if (nextTab === 'news' && state.pendingNewsRefresh) {
          clearPendingNewsRefresh();
          renderMain();
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        state.tabScrollPositions[getActiveScrollMemoryKey()] = 0;
        return;
      }
      saveCurrentTabScroll();
      state.activeNavTab = nextTab;
      if (!state.appData) {
        renderNavTabs();
        renderHeader();
        bootOrRecoverAppData({ manual: true });
        return;
      }
      // Smart Live Auto-Land: during an active live game, tapping Season lands directly on Gamecast
      if (state.activeNavTab === 'season') {
        if (isActiveLiveGamePresent(state.appData) && !state.userPickedSeasonSubDuringLive) {
          state.seasonSubTab = 'gamecast';
          state.gamecastTab = state.gamecastTab || 'pbp';
        }
      } else {
        stopGamecastLivePoller();
      }
      if (state.activeNavTab === 'audio' && state.prefs.geminiApiKey) {
        checkAndAutoUpdateBestGeminiModel(state.prefs, () => {
          saveUserPrefs(state.prefs);
          if (state.activeNavTab === 'audio') requestBackgroundRender({ main: true });
        });
      }
      if (state.activeNavTab === 'season' && state.seasonSubTab === 'matchup') {
        triggerFastSharedKvMatchupHydration();
        triggerDailyMatchupIntelSync();
      }
      if (state.activeNavTab === 'news' || state.activeNavTab === 'home') {
        triggerFastSharedKvBriefHydration();
        triggerDailyTopNewsBriefSync();
      }
      renderMain();
      if (state.activeNavTab === 'season' && state.seasonSubTab === 'gamecast') {
        ensureGamecastHydratedAndPolling({ forceRefresh: false });
      }
      restoreScrollForCurrentTab({ fallbackTop: 0 });
    });
  });

  // Top Header triggers (stopPropagation prevents bubbling into delegated `data-action="go-home"` double-fire!)
  document.getElementById('brandHomeTrigger')?.addEventListener('click', e => {
    e.stopPropagation();
    userNavigatedSinceBoot = true;
    pendingEarlyBootTap = null;
    if (state.activeNavTab === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if ((window.scrollY || 0) > 36) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    saveCurrentTabScroll();
    state.activeNavTab = 'home';
    window.scrollTo({ top: 0, behavior: 'instant' });
    renderMain();
  });

  document.getElementById('openSearchBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    pendingEarlyBootTap = null;
    openUniversalSearchSheet({ seedFromActiveFeed: true });
  });

  // Live top-header offset & visualViewport sync so content never hides behind fixed header
  // and top-docked mobile Search stays 100% above the on-screen keyboard
  syncTopHeaderHeight();
  syncVisualViewportVars();
  const topHeaderEl = document.querySelector('.top-header');
  if (topHeaderEl && typeof ResizeObserver === 'function') {
    const headerRo = new ResizeObserver(() => syncTopHeaderHeight({ force: true }));
    headerRo.observe(topHeaderEl);
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncVisualViewportVars, { passive: true });
    window.visualViewport.addEventListener('scroll', syncVisualViewportVars, { passive: true });
  }
  window.addEventListener(
    'orientationchange',
    () =>
      setTimeout(() => {
        syncTopHeaderHeight({ force: true });
        syncVisualViewportVars();
        reanchorBottomFixedChrome(true);
      }, 120),
    { passive: true }
  );
  window.addEventListener(
    'pageshow',
    () => {
      syncTopHeaderHeight({ force: true });
      syncVisualViewportVars();
      reanchorBottomFixedChrome(true);
    },
    { passive: true }
  );
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      setTimeout(() => {
        syncTopHeaderHeight({ force: true });
        syncVisualViewportVars();
        reanchorBottomFixedChrome(true);
      }, 80);
    }
  });
  let scrollSettleReanchorTimer = 0;
  window.addEventListener(
    'scroll',
    () => {
      if (scrollSettleReanchorTimer) clearTimeout(scrollSettleReanchorTimer);
      scrollSettleReanchorTimer = setTimeout(() => {
        scrollSettleReanchorTimer = 0;
        reanchorBottomFixedChrome(false);
      }, 220);
    },
    { passive: true }
  );
  document.addEventListener('focusin', e => {
    if (e.target?.id === 'universalSearchInput' || e.target?.matches?.('input, textarea')) {
      syncVisualViewportVars();
      setTimeout(syncVisualViewportVars, 180);
    }
  });
  document.addEventListener('focusout', e => {
    if (e.target?.id === 'universalSearchInput' || e.target?.matches?.('input, textarea')) {
      // iOS Safari keyboard dismissal animation takes 300–450ms; re-anchor across multiple ticks so `.bottom-nav` never floats mid-screen
      for (const delayMs of [150, 400, 650]) {
        setTimeout(() => {
          syncVisualViewportVars();
          reanchorBottomFixedChrome(true);
        }, delayMs);
      }
    }
  });

  document.getElementById('openSettingsBtn')?.addEventListener('click', () => {
    pendingEarlyBootTap = null;
    state.pushStatusNotice = '';
    state.sheetMode = 'settings';
    renderSheet();
  });

  document.getElementById('closeSheetBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    state.sheetMode = null;
    renderSheet();
  });

  document.getElementById('bottomSheetBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'bottomSheetBackdrop') {
      state.sheetMode = null;
      renderSheet();
    }
  });

  document.getElementById('statRankModalBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'statRankModalBackdrop') {
      closeStatRankModal();
    }
  });

  document.getElementById('imageLightboxBackdrop')?.addEventListener('click', e => {
    if (e.target.id === 'imageLightboxBackdrop' || e.target.id === 'imageLightboxStage') {
      closeImageLightbox();
    }
  });

  // Dynamically backfill video duration in top-right card meta once inline HTML5 <video> metadata loads
  document.addEventListener(
    'loadedmetadata',
    e => {
      const vid = e.target;
      if (!vid || vid.tagName !== 'VIDEO' || vid.hasAttribute('data-is-gif')) return;
      const durLabel = formatVideoDurationDisplay(vid.duration);
      if (!durLabel) return;
      const card = vid.closest('.brief-card, .player-mention-card');
      const ageEl = card?.querySelector?.('[data-wire-age]');
      if (ageEl) {
        const curPrefix = ageEl.getAttribute('data-age-prefix') || '';
        if (!curPrefix) {
          const nextPrefix = `${durLabel} • `;
          ageEl.setAttribute('data-age-prefix', nextPrefix);
          const pubIso = ageEl.getAttribute('data-published-at');
          ageEl.textContent = pubIso ? `${nextPrefix}${formatRelativeAge(pubIso)}` : `${nextPrefix}${ageEl.textContent}`;
        }
      }
    },
    true
  );

  document.addEventListener('keydown', e => {
    if (state.videoLightbox) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeVideoLightbox();
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepVideoLightbox(-1);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepVideoLightbox(1);
        return;
      }
    }
    if (state.imageLightbox) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeImageLightbox();
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepImageLightbox(-1);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepImageLightbox(1);
        return;
      }
    }
    const pop = document.getElementById('jargonPopover');
    if (e.key === 'Escape' && pop && !pop.hidden) {
      closeJargonPopover();
      return;
    }
    if (e.key === 'Escape' && state.rankModal) {
      closeStatRankModal();
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target?.closest?.('[data-jargon]')) {
      const jt = e.target.closest('[data-jargon]');
      e.preventDefault();
      e.stopPropagation();
      openJargonPopover(jt, jt.getAttribute('data-jargon'));
      return;
    }
    if (
      (e.key === 'Enter' || e.key === ' ') &&
      e.target?.getAttribute?.('role') === 'button' &&
      e.target?.hasAttribute?.('data-action')
    ) {
      e.preventDefault();
      if (typeof e.target.click === 'function') {
        e.target.click();
      } else {
        e.target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      }
      return;
    }
    if (e.key === 'Enter' && e.target?.id === 'inlineGeminiApiKeyInput') {
      e.preventDefault();
      document.querySelector('[data-action="save-inline-gemini-key"]')?.click();
      return;
    }
    if (e.target?.id === 'universalSearchInput') {
      if (e.key === 'Tab') {
        const firstAc = document.querySelector('#universalSearchResultsPane [data-search-autocomplete] [data-ac-index="0"]');
        if (firstAc) {
          e.preventDefault();
          firstAc.click();
          return;
        }
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (state.universalSearchQuery.trim()) {
          saveRecentSearchTerm(state.universalSearchQuery.trim());
        }
        // Dismiss mobile keyboard so results expand cleanly to fill the full screen
        e.target.blur();
        syncVisualViewportVars();
        return;
      }
    }
    if (
      (e.key === '/' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k')) &&
      !e.target?.closest?.('input, textarea, select, [contenteditable]')
    ) {
      e.preventDefault();
      openUniversalSearchSheet({ seedFromActiveFeed: true });
      return;
    }
    if (e.key === 'Escape' && state.sheetMode) {
      state.sheetMode = null;
      renderSheet();
    }
  });

  window.addEventListener('resize', () => {
    closeJargonPopover();
    syncTopHeaderHeight();
    syncVisualViewportVars();
  }, { passive: true });
  document.addEventListener(
    'scroll',
    e => {
      lastScrollEventMs = Date.now();
      if (!activeJargonAnchor) return;
      if (e.target && e.target.closest && e.target.closest('#jargonPopover')) return;
      closeJargonPopover();
    },
    { passive: true, capture: true }
  );

  document.addEventListener(
    'toggle',
    e => {
      if (e.target?.matches?.('[data-schedule-previous-games]')) {
        state.schedulePrevExpanded = Boolean(e.target.open);
      } else if (e.target?.matches?.('details[data-rooting-week]')) {
        const wk = Number(e.target.getAttribute('data-rooting-week'));
        if (Number.isFinite(wk)) {
          if (!(state.expandedRootingWeeks instanceof Set)) {
            state.expandedRootingWeeks = new Set();
          }
          if (e.target.open) state.expandedRootingWeeks.add(wk);
          else state.expandedRootingWeeks.delete(wk);
        }
      } else if (e.target?.matches?.('details.big-board-item[data-prospect-id]')) {
        const pid = e.target.getAttribute('data-prospect-id');
        if (pid) {
          if (e.target.open) state.bigBoardExpandedIds.add(pid);
          else state.bigBoardExpandedIds.delete(pid);
        }
      }
    },
    true
  );

  // Sticky Mini-Player Controls
  document.getElementById('miniPlayerExpandTrigger')?.addEventListener('click', () => {
    state.activeNavTab = 'audio';
    state.studioSubTab = 'podcast';
    renderMain();
  });
  document.getElementById('mpPlayPauseBtn')?.addEventListener('click', () => {
    audioController?.primeForUserGesture();
    audioController?.togglePlayPause();
  });
  document.getElementById('mpBack15Btn')?.addEventListener('click', () => audioController?.skip(-15));
  document.getElementById('mpFwd30Btn')?.addEventListener('click', () => audioController?.skip(30));
  document.getElementById('mpSpeedBtn')?.addEventListener('click', () => audioController?.cycleSpeed());
  document.getElementById('mpCloseBtn')?.addEventListener('click', () => audioController?.closePlayer());

  // Delegated Click Handler across Main View, Jargon Bubbles & Bottom Sheet
  document.addEventListener('click', async e => {
    const closeLbBtn = e.target.closest('[data-action="close-image-lightbox"]');
    if (closeLbBtn) {
      e.preventDefault();
      e.stopPropagation();
      closeImageLightbox();
      return;
    }
    const closeVidLbBtn = e.target.closest('[data-action="close-video-lightbox"]');
    if (closeVidLbBtn) {
      e.preventDefault();
      e.stopPropagation();
      closeVideoLightbox();
      return;
    }
    const vidLbPrevBtn = e.target.closest('[data-action="video-lightbox-prev"]');
    if (vidLbPrevBtn) {
      e.preventDefault();
      e.stopPropagation();
      stepVideoLightbox(-1);
      return;
    }
    const vidLbNextBtn = e.target.closest('[data-action="video-lightbox-next"]');
    if (vidLbNextBtn) {
      e.preventDefault();
      e.stopPropagation();
      stepVideoLightbox(1);
      return;
    }
    if (e.target && e.target.id === 'videoLightboxBackdrop') {
      closeVideoLightbox();
      return;
    }

    const lbPrevBtn = e.target.closest('[data-action="image-lightbox-prev"]');
    if (lbPrevBtn) {
      e.preventDefault();
      e.stopPropagation();
      stepImageLightbox(-1);
      return;
    }

    const lbNextBtn = e.target.closest('[data-action="image-lightbox-next"]');
    if (lbNextBtn) {
      e.preventDefault();
      e.stopPropagation();
      stepImageLightbox(1);
      return;
    }

    const lbTrigger = e.target.closest('[data-action="open-image-lightbox"]');
    if (lbTrigger) {
      e.preventDefault();
      e.stopPropagation();
      openImageLightboxFromTrigger(lbTrigger);
      return;
    }

    const closePop = e.target.closest('[data-action="close-jargon-popover"]');
    if (closePop) {
      e.preventDefault();
      e.stopPropagation();
      closeJargonPopover();
      return;
    }

    const jargonTrigger = e.target.closest('[data-jargon]');
    if (jargonTrigger) {
      e.preventDefault();
      e.stopPropagation();
      openJargonPopover(jargonTrigger, jargonTrigger.getAttribute('data-jargon'));
      return;
    }

    const pop = document.getElementById('jargonPopover');
    if (pop && !pop.hidden && !e.target.closest('#jargonPopover')) {
      closeJargonPopover();
    }

    const markReadHit = e.target.closest('[data-mark-read-key]');
    if (markReadHit) {
      markReadKey(markReadHit.getAttribute('data-mark-read-key'));
    }

    const anchorHit = e.target.closest('a[href]');
    if (anchorHit?.classList?.contains('search-result-link')) {
      if (state.universalSearchQuery.trim()) saveRecentSearchTerm(state.universalSearchQuery.trim());
      const rk = anchorHit.getAttribute('data-read-key');
      if (rk) markReadKey(rk);
    }
    const btn = e.target.closest('[data-action]');
    if (anchorHit && (!btn || btn.contains(anchorHit))) {
      // Clear ephemeral cross-team return session when the user clicks the upper-left back arrow
      if (anchorHit.id === 'nflHubBackBtn' && anchorHit.hasAttribute('data-cross-team-back')) {
        clearStoredCrossTeamReturn(ACTIVE_TEAM);
      }

      // Attach transient client-side `#nfl_ks=` fragment on allowlisted cross-subdomain NFL links
      // (Settings "NFL Portal" / "Switch Team", cross-team links & return arrow) so Safari / iOS propagate
      // the API key instantaneously without ever transmitting it to a server or exposing it in static DOM href attributes.
      if (
        anchorHit.hasAttribute('data-nfl-key-handoff') &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.shiftKey &&
        !e.altKey &&
        (e.button === 0 || e.button == null)
      ) {
        const cleanHref = anchorHit.getAttribute('href') || '';
        const sharedRec =
          readSameOriginSharedGeminiKey() ||
          (state.prefs?.geminiApiKey
            ? {
                v: 1,
                k: String(state.prefs.geminiApiKey).trim(),
                m: String(state.prefs.verifiedGeminiModel || '').trim(),
                t: Number(state.prefs.geminiApiKeyUpdatedAt) || Date.now(),
                c: 0
              }
            : null);
        if (cleanHref && sharedRec) {
          const handoffHref = appendSharedKeyHandoffToUrl(anchorHit.href, sharedRec, {
            currentOrigin: window.location.origin
          });
          if (handoffHref && handoffHref !== anchorHit.href) {
            anchorHit.setAttribute('href', handoffHref);
            setTimeout(() => {
              anchorHit.setAttribute('href', cleanHref);
            }, 250);
          }
        }
      }

      // On iOS 17+ installed Home Screen PWAs (standalone mode), opening NFL club/league
      // video pages (`49ers.com/video/...`, `nfl.com/videos/...`) via `target="_blank"`
      // opens them inside `SFSafariViewController`, where NFL's TheoPlayer/Anvato + IMA
      // pre-roll player stalls on an infinite spinner. Hand off directly to Safari via
      // `x-safari-https://` so playback works reliably while keeping the PWA intact.
      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && (e.button === 0 || e.button == null)) {
        const breakoutUrl = resolveIosStandaloneExternalVideoBreakoutUrl(anchorHit.href);
        if (breakoutUrl) {
          e.preventDefault();
          try {
            window.location.href = breakoutUrl;
          } catch {
            window.open(anchorHit.href, '_blank', 'noopener,noreferrer');
          }
          return;
        }
      }
      return;
    }
    if (!btn) return;
    if (anchorHit) e.preventDefault();
    const action = btn.getAttribute('data-action');

    switch (action) {
      case 'toggle-wire-summary': {
        const container = btn.closest('[data-expandable-summary]');
        if (!container) break;
        const previewEl = container.querySelector('[data-summary-preview]');
        const fullEl = container.querySelector('[data-summary-full]');
        const isExpanded = container.getAttribute('data-expandable-summary') === 'expanded';
        if (isExpanded) {
          container.setAttribute('data-expandable-summary', 'collapsed');
          if (previewEl) previewEl.hidden = false;
          if (fullEl) fullEl.hidden = true;
        } else {
          container.setAttribute('data-expandable-summary', 'expanded');
          if (previewEl) previewEl.hidden = true;
          if (fullEl) fullEl.hidden = false;
        }
        break;
      }

      case 'toggle-customize-layout':
        state.isCustomizingLayout = !state.isCustomizingLayout;
        renderMain();
        break;

      case 'reset-dashboard-order':
        state.prefs.dashboardOrder = [];
        state.prefs.hiddenHomeBlockIds = [];
        state.prefs.pinnedHomeBlockIds = [];
        saveUserPrefs(state.prefs);
        renderMain();
        break;

      case 'hide-home-block': {
        const bid = btn.getAttribute('data-block-id') || '';
        const currentOrdered = getCurrentHomeOrderedIds();
        if (bid && currentOrdered.length > 1 && ALL_DASHBOARD_BLOCKS.some(b => b.id === bid)) {
          const hidden = new Set(state.prefs.hiddenHomeBlockIds || []);
          hidden.add(bid);
          state.prefs.hiddenHomeBlockIds = Array.from(hidden);
          state.prefs.pinnedHomeBlockIds = (state.prefs.pinnedHomeBlockIds || []).filter(
            id => id !== bid
          );
          state.prefs.dashboardOrder = currentOrdered.filter(id => id !== bid);
          saveUserPrefs(state.prefs);
          renderMain();
        }
        break;
      }

      case 'show-home-block': {
        const bid = btn.getAttribute('data-block-id') || '';
        const blockSpec = ALL_DASHBOARD_BLOCKS.find(b => b.id === bid);
        if (blockSpec) {
          const currentOrdered = getCurrentHomeOrderedIds();
          state.prefs.hiddenHomeBlockIds = (state.prefs.hiddenHomeBlockIds || []).filter(
            id => id !== bid
          );
          if (!blockSpec.defaultOnHome) {
            const pinned = new Set(state.prefs.pinnedHomeBlockIds || []);
            pinned.add(bid);
            state.prefs.pinnedHomeBlockIds = Array.from(pinned);
          }
          if (!currentOrdered.includes(bid)) {
            state.prefs.dashboardOrder = [...currentOrdered, bid];
          }
          saveUserPrefs(state.prefs);
          renderMain();
        }
        break;
      }

      case 'move-block-up':
        moveDashboardBlock(btn.getAttribute('data-block-id'), -1);
        break;

      case 'move-block-down':
        moveDashboardBlock(btn.getAttribute('data-block-id'), 1);
        break;

      case 'go-home':
        state.activeNavTab = 'home';
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderMain();
        break;

      case 'jump-view':
        state.activeNavTab = btn.getAttribute('data-target-tab') || 'home';
        window.scrollTo({ top: 0, behavior: 'instant' });
        if (state.activeNavTab === 'news' || state.activeNavTab === 'home') {
          triggerDailyTopNewsBriefSync();
        }
        renderMain();
        break;

      case 'jump-studio-sub':
        state.activeNavTab = 'audio';
        state.studioSubTab = btn.getAttribute('data-studio-sub') || 'beat_podcasts';
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderMain();
        break;

      case 'jump-roster-sub':
        state.activeNavTab = 'roster';
        state.rosterSubTab = btn.getAttribute('data-roster-sub') || 'roster';
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderMain();
        break;

      case 'jump-season-sub': {
        const rawNext = btn.getAttribute('data-season-sub') || 'matchup';
        const nextSeasonSub = rawNext === 'draft_class' ? 'draft_prep' : rawNext;
        if (rawNext === 'draft_class') state.draftSubTab = 'class';
        else if (rawNext === 'draft_prep') state.draftSubTab = 'prep';
        if (nextSeasonSub === 'schedule') state.schedulePrevExpanded = false;
        state.activeNavTab = 'season';
        state.seasonSubTab = nextSeasonSub;
        state.userPickedSeasonSubDuringLive = true;
        if (nextSeasonSub !== 'gamecast') {
          state.gamecastFromSchedule = false;
          stopGamecastLivePoller();
        }
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderMain();
        if (nextSeasonSub === 'gamecast') {
          ensureGamecastHydratedAndPolling({ forceRefresh: false });
        }
        break;
      }

      case 'open-gamecast-game': {
        const targetId = btn.getAttribute('data-game-id') || '';
        const fromSched = btn.getAttribute('data-from-schedule') === 'true';
        if (btn.getAttribute('data-close-sheet') === 'true' && state.sheetMode) {
          state.sheetMode = null;
          renderSheet();
        }
        openGamecastForGameId(targetId, { fromSchedule: fromSched });
        break;
      }

      case 'back-to-schedule-from-gamecast': {
        state.gamecastFromSchedule = false;
        state.seasonSubTab = 'schedule';
        state.schedulePrevExpanded = true;
        stopGamecastLivePoller();
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderMain();
        break;
      }

      case 'set-gamecast-tab': {
        const nextTab = btn.getAttribute('data-gamecast-tab') || 'pbp';
        if (['box', 'team', 'pbp'].includes(nextTab)) {
          state.gamecastTab = nextTab;
          state.activeGamecastClipKey = '';
          renderMain();
          // Re-tune poll interval immediately (2s on pbp vs 6s on box/team) without redundant immediate re-render
          ensureGamecastHydratedAndPolling({ forceRefresh: false, skipFetchIfLoaded: true });
        }
        break;
      }

      case 'set-gamecast-box-team': {
        const nextBoxTeam = btn.getAttribute('data-box-team') === 'opponent' ? 'opponent' : 'team';
        state.gamecastBoxTeam = nextBoxTeam;
        renderMain();
        break;
      }

      case 'set-gamecast-box-unit': {
        const nextUnit = btn.getAttribute('data-box-unit') || 'all';
        state.gamecastBoxUnit = ['all', 'offense', 'defense', 'special_teams'].includes(nextUnit) ? nextUnit : 'all';
        renderMain();
        break;
      }

      case 'set-gamecast-pbp-filter': {
        const nextFilter = btn.getAttribute('data-pbp-filter') || 'all';
        state.gamecastPbpFilter = ['all', 'scoring', 'key'].includes(nextFilter) ? nextFilter : 'all';
        renderMain();
        break;
      }

      case 'set-gamecast-pbp-quarter': {
        state.gamecastPbpQuarter = btn.getAttribute('data-pbp-quarter') || 'ALL';
        renderMain();
        break;
      }

      case 'toggle-gamecast-pbp-order': {
        state.gamecastPbpOrder = state.gamecastPbpOrder === 'newest' ? 'chrono' : 'newest';
        renderMain();
        break;
      }

      case 'step-gamecast-game': {
        const delta = Number(btn.getAttribute('data-step') || 0);
        const { listInfo, gameId } = getActiveGamecastTarget();
        if (listInfo?.games?.length && gameId && delta) {
          const idx = listInfo.games.findIndex(g => g.id === gameId);
          const nextGame = listInfo.games[idx + delta];
          if (nextGame) {
            state.gamecastGameId = nextGame.id;
            state.gamecastExpandedDrives = new Set();
            state.gamecastPbpQuarter = 'ALL';
            state.gamecastPbpFilter = 'all';
            state.activeGamecastClipKey = '';
            state.gamecastLastSituationFp = '';
            state.gamecastTab = nextGame.isLive ? 'pbp' : 'box';
            renderMain();
            ensureGamecastHydratedAndPolling({ forceRefresh: false });
          }
        }
        break;
      }

      case 'refresh-gamecast-now': {
        ensureGamecastHydratedAndPolling({ forceRefresh: true });
        break;
      }

      case 'play-gamecast-clip': {
        const clipKey = btn.getAttribute('data-clip-key') || '';
        if (clipKey) {
          state.activeGamecastClipKey = state.activeGamecastClipKey === clipKey ? '' : clipKey;
          renderGamecastPreservingScroll();
        }
        break;
      }

      case 'close-gamecast-clip': {
        state.activeGamecastClipKey = '';
        renderGamecastPreservingScroll();
        break;
      }

      case 'set-draft-sub': {
        const nextDraftSub = btn.getAttribute('data-draft-sub') === 'class' ? 'class' : 'prep';
        state.draftSubTab = nextDraftSub;
        renderMain();
        break;
      }

      case 'open-settings': {
        const focusSection = btn.getAttribute('data-settings-focus') || '';
        state.pushStatusNotice = '';
        state.sheetMode = 'settings';
        renderSheet();
        if (focusSection === 'sources') {
          requestAnimationFrame(() => {
            const targetEl = document.getElementById('settingsSourcesSection');
            if (targetEl) targetEl.scrollIntoView({ behavior: 'instant', block: 'start' });
          });
        }
        break;
      }

      case 'open-search':
        openUniversalSearchSheet({ seedFromActiveFeed: true });
        break;

      case 'fill-universal-search':
        state.universalSearchQuery = btn.getAttribute('data-search-query') || '';
        state.universalSearchForceLiteral = false;
        updateUniversalSearchLiveDom({ resetScroll: true, syncInputValue: true });
        focusUniversalSearchInput({ moveCursorToEnd: true });
        break;

      case 'search-apply-autocomplete':
        state.universalSearchQuery = btn.getAttribute('data-search-query') || '';
        state.universalSearchForceLiteral = false;
        updateUniversalSearchLiveDom({ resetScroll: true, syncInputValue: true });
        focusUniversalSearchInput({ moveCursorToEnd: true });
        break;

      case 'search-select-source': {
        const sourceKey = btn.getAttribute('data-source-key') || '';
        const sourceName = btn.getAttribute('data-source-name') || '';
        if (sourceName) {
          state.universalSearchSource = { key: sourceKey || normalizeSearchText(sourceName), name: sourceName };
          // If the typed query was just a prefix/match of the source name itself, clear the text input
          // so the user immediately sees all tweets & articles from that source and can type words to filter inside it.
          const qNorm = normalizeSearchText(state.universalSearchQuery.replace(/^@+/, ''));
          const sNorm = normalizeSearchText(sourceName);
          if (
            !qNorm ||
            sNorm.includes(qNorm) ||
            sNorm.split(/\s+/).some(w => w.startsWith(qNorm)) ||
            state.universalSearchQuery.trim().startsWith('@')
          ) {
            state.universalSearchQuery = '';
          }
          state.universalSearchForceLiteral = false;
          if (state.universalSearchScope === 'sources' || state.universalSearchScope === 'players') {
            state.universalSearchScope = 'all';
          }
          updateUniversalSearchLiveDom({ resetScroll: true, syncInputValue: true });
          focusUniversalSearchInput({ moveCursorToEnd: true });
        }
        break;
      }

      case 'search-clear-source':
        state.universalSearchSource = null;
        state.universalSearchForceLiteral = false;
        updateUniversalSearchLiveDom({ resetScroll: true, syncInputValue: false });
        focusUniversalSearchInput({ moveCursorToEnd: true });
        break;

      case 'search-set-scope': {
        const nextScope = btn.getAttribute('data-search-scope') || 'all';
        state.universalSearchScope = nextScope;
        updateUniversalSearchLiveDom({ resetScroll: true, syncInputValue: false });
        break;
      }

      case 'search-force-literal':
        state.universalSearchForceLiteral = true;
        updateUniversalSearchLiveDom({ resetScroll: true, syncInputValue: false });
        break;

      case 'search-clear-recent':
        clearRecentSearchTerms();
        updateUniversalSearchLiveDom({ resetScroll: false, syncInputValue: false });
        break;

      case 'clear-universal-search':
        state.universalSearchQuery = '';
        state.universalSearchSource = null;
        state.universalSearchScope = 'all';
        state.universalSearchForceLiteral = false;
        updateUniversalSearchLiveDom({ resetScroll: true, syncInputValue: true });
        focusUniversalSearchInput({ moveCursorToEnd: true });
        break;

      case 'search-open-player': {
        const pid = btn.getAttribute('data-player-id');
        const target = getPlayerById(pid);
        if (target) {
          if (state.universalSearchQuery.trim()) saveRecentSearchTerm(state.universalSearchQuery.trim());
          state.sheetRemoteContext = null;
          state.sheetMode = 'player';
          state.sheetPlayerId = target.id;
          state.sheetPlayerTab = 'overview';
          resetPlayerSheetTransientUx();
          state.sheetPlayerMentionsSort = 'top';
          renderSheet();
        }
        break;
      }

      case 'search-filter-news-feed': {
        const q = btn.getAttribute('data-search-query') || state.universalSearchQuery || '';
        const srcName = btn.getAttribute('data-source-name') || state.universalSearchSource?.name || '';
        const scopeAttr = btn.getAttribute('data-search-scope') || state.universalSearchScope || 'all';
        if (q.trim()) saveRecentSearchTerm(q.trim());
        state.sheetMode = null;
        renderSheet();
        saveCurrentTabScroll();
        state.activeNavTab = 'news';
        state.newsCategoryFilter =
          scopeAttr === 'tweets' || scopeAttr === 'articles' || scopeAttr === 'videos' ? scopeAttr : 'all';
        state.newsTopicFilter = 'all';
        state.newsSearchQuery = q.trim();
        state.newsSourceFilter = srcName ? { key: normalizeSearchText(srcName), name: srcName } : null;
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderMain();
        break;
      }

      case 'search-jump-audio': {
        const kind = btn.getAttribute('data-audio-kind') || 'beat_podcasts';
        const showId = btn.getAttribute('data-show-id') || '';
        if (state.universalSearchQuery.trim()) saveRecentSearchTerm(state.universalSearchQuery.trim());
        state.sheetMode = null;
        renderSheet();
        saveCurrentTabScroll();
        state.activeNavTab = 'audio';
        state.studioSubTab =
          kind === 'analysis' ? 'analysis' : kind === 'autopod' ? 'podcast' : 'beat_podcasts';
        if (kind === 'beat_podcast' && showId) {
          state.beatPodViewMode = 'date';
          state.beatPodShowFilter = showId;
        }
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderMain();
        break;
      }

      case 'search-jump-section': {
        const navTab = btn.getAttribute('data-nav-tab') || 'home';
        const subTab = btn.getAttribute('data-sub-tab') || '';
        if (state.universalSearchQuery.trim()) saveRecentSearchTerm(state.universalSearchQuery.trim());
        state.sheetMode = null;
        renderSheet();
        saveCurrentTabScroll();
        state.activeNavTab = navTab;
        if (navTab === 'season' && subTab) {
          if (subTab === 'draft_class') {
            state.seasonSubTab = 'draft_prep';
            state.draftSubTab = 'class';
          } else {
            state.seasonSubTab = subTab;
            if (subTab === 'draft_prep') state.draftSubTab = 'prep';
          }
          state.userPickedSeasonSubDuringLive = true;
        } else if (navTab === 'roster' && subTab) {
          state.rosterSubTab = subTab;
        } else if (navTab === 'audio' && subTab) {
          state.studioSubTab = subTab;
        }
        if (!(navTab === 'season' && state.seasonSubTab === 'gamecast')) {
          stopGamecastLivePoller();
        }
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderMain();
        if (navTab === 'season' && state.seasonSubTab === 'gamecast') {
          ensureGamecastHydratedAndPolling({ forceRefresh: false });
        }
        break;
      }

      case 'close-sheet':
        state.sheetMode = null;
        renderSheet();
        break;

      case 'apply-pending-news-refresh': {
        clearPendingNewsRefresh();
        if (state.activeNavTab === 'news') {
          renderMain();
          window.scrollTo({ top: 0, behavior: 'smooth' });
          state.tabScrollPositions[getActiveScrollMemoryKey()] = 0;
        }
        break;
      }

      case 'set-news-category': {
        const reqCat = btn.getAttribute('data-category') || 'all';
        state.newsCategoryFilter = VALID_NEWS_CATEGORIES.has(reqCat) ? reqCat : 'all';
        state.newsTopicFilter = 'all';
        state.newsVisibleLimit = 36;
        state.activeVideosSet.clear();
        renderMain();
        break;
      }

      case 'set-news-sort': {
        const nextSort = normalizeNewsSortMode(btn.getAttribute('data-sort-mode') || 'top');
        state.newsSortMode = nextSort;
        state.newsVisibleLimit = 36;
        state.prefs.newsSortMode = nextSort;
        saveUserPrefs(state.prefs);
        renderMain();
        break;
      }

      case 'load-more-news': {
        state.newsVisibleLimit = Math.min(120, Math.max(36, Number(state.newsVisibleLimit) || 36) + 36);
        renderMain({ preserveScrollAnchor: true });
        break;
      }

      case 'set-news-topic': {
        const nextTopic = btn.getAttribute('data-topic-key') || 'all';
        state.newsTopicFilter = state.newsTopicFilter === nextTopic ? 'all' : nextTopic;
        renderMain();
        break;
      }

      case 'set-news-video-sub': {
        const nextSub = btn.getAttribute('data-video-sub') || 'all';
        state.newsVideoSubFilter = ['all', 'highlights', 'pressers', 'micdup'].includes(nextSub) ? nextSub : 'all';
        renderMain();
        break;
      }

      case 'clear-news-search-filter':
        state.newsSearchQuery = '';
        state.newsSourceFilter = null;
        renderMain();
        break;

      case 'mark-all-caught-up':
        markAllCaughtUp();
        break;

      case 'set-feed-density': {
        const nextDensity = btn.getAttribute('data-density') === 'compact' ? 'compact' : 'rich';
        state.prefs.feedDensity = nextDensity;
        applyFeedDensity(nextDensity);
        saveUserPrefs(state.prefs);
        if (state.sheetMode === 'settings') renderSheet({ preserveScroll: true });
        renderMain();
        break;
      }

      case 'toggle-feed-density': {
        const nextDensity = state.prefs.feedDensity === 'compact' ? 'rich' : 'compact';
        state.prefs.feedDensity = nextDensity;
        applyFeedDensity(nextDensity);
        saveUserPrefs(state.prefs);
        renderMain();
        break;
      }

      case 'toggle-push-subscription':
        await toggleQuietPushAlerts();
        break;

      case 'test-quiet-alert':
        await sendTestQuietAlert();
        break;

      case 'toggle-feed-video-mute': {
        const stage = btn.closest('[data-autoplay-video]');
        if (stage) toggleFeedVideoMute(stage);
        break;
      }

      case 'maximize-feed-video': {
        const stage = btn.closest('[data-autoplay-video]');
        if (stage) maximizeFeedVideoStage(stage);
        break;
      }

      case 'play-inline-video': {
        const key = btn.getAttribute('data-vid-key');
        if (key) {
          state.activeVideosSet.clear();
          state.activeVideosSet.add(key);
          if (state.sheetMode === 'player') {
            renderSheet({ preserveScroll: true });
          } else {
            renderMain({ preserveScrollAnchor: true });
          }
          activateInlineVideoElement(key);
        }
        break;
      }

      case 'set-roster-sub':
        state.rosterSubTab = btn.getAttribute('data-roster-sub') || 'roster';
        renderMain();
        break;

      case 'set-roster-moves-filter':
        state.rosterMovesFilter = btn.getAttribute('data-moves-filter') || 'all';
        renderMain();
        break;

      case 'set-cap-view-mode':
        state.capViewMode = btn.getAttribute('data-cap-mode') === 'fa' ? 'fa' : 'sim';
        renderMain();
        break;

      case 'set-cap-fa-filter':
        state.capFaFilter = btn.getAttribute('data-fa-filter') || 'ALL';
        renderMain();
        break;

      case 'set-stats-sub': {
        const nextStatsSub = btn.getAttribute('data-stats-sub') || 'ranks';
        state.statsSubMode = ['ranks', 'players', 'snaps'].includes(nextStatsSub) ? nextStatsSub : 'ranks';
        renderMain();
        break;
      }

      case 'set-team-players-cat': {
        const nextCat = btn.getAttribute('data-players-cat') || 'rec';
        if (['pass', 'rush', 'rec', 'def'].includes(nextCat)) {
          state.teamPlayersCat = nextCat;
          state.teamPlayersSortKey = '';
          state.teamPlayersSortDir = 'desc';
          renderMain();
        }
        break;
      }

      case 'set-team-players-sort': {
        const nextKey = btn.getAttribute('data-sort-key') || '';
        if (nextKey) {
          const defaultKey = state.teamPlayersCat === 'def' ? 'tackles' : 'yards';
          const effectiveCurKey = state.teamPlayersSortKey || defaultKey;
          if (effectiveCurKey === nextKey) {
            state.teamPlayersSortKey = nextKey;
            state.teamPlayersSortDir = state.teamPlayersSortDir === 'desc' ? 'asc' : 'desc';
          } else {
            state.teamPlayersSortKey = nextKey;
            state.teamPlayersSortDir = 'desc';
          }
          renderMain();
        }
        break;
      }

      case 'set-snap-matrix-unit': {
        state.snapMatrixUnit = btn.getAttribute('data-snap-unit') === 'defense' ? 'defense' : 'offense';
        renderMain();
        break;
      }

      case 'set-roster-unit':
        state.rosterUnitFilter = btn.getAttribute('data-unit') || 'All';
        renderMain();
        break;

      case 'set-roster-pos':
        state.rosterPosFilter = btn.getAttribute('data-pos') || 'ALL';
        renderMain();
        break;

      case 'toggle-roster-sort-dir': {
        const cur = normalizeRosterSort(state.rosterSort, state.rosterSortDir);
        state.rosterSort = cur.field;
        state.rosterSortDir = cur.dir === 'asc' ? 'desc' : 'asc';
        renderMain();
        break;
      }

      case 'set-depth-mode':
        state.depthMode = btn.getAttribute('data-depth-mode') || 'projected';
        renderMain();
        break;

      case 'set-depth-view-mode':
        state.depthViewMode = btn.getAttribute('data-depth-view') === 'list' ? 'list' : 'field';
        renderMain();
        break;

      case 'select-depth-field-slot': {
        const slot = btn.getAttribute('data-slot-label') || '';
        state.depthSelectedSlot = state.depthSelectedSlot === slot ? '' : slot;
        renderMain({ preserveScrollAnchor: true });
        break;
      }

      case 'clear-depth-field-slot':
        state.depthSelectedSlot = '';
        renderMain({ preserveScrollAnchor: true });
        break;

      case 'set-cap-unit-filter': {
        const unit = btn.getAttribute('data-cap-unit') || 'ALL';
        state.capUnitFilter = state.capUnitFilter === unit ? 'ALL' : unit;
        renderMain({ preserveScrollAnchor: true });
        break;
      }

      case 'apply-cap-preset': {
        const presetId = btn.getAttribute('data-cap-preset') || 'max_space';
        const yr = state.capSelectedYear || '2026';
        const res = computeGmCapPresetMoves(state.appData?.cap, yr, presetId);
        setCapMovesForYear(yr, res.moves || {});
        const moveCnt = Object.keys(res.moves || {}).length;
        state.capPresetNotice = moveCnt > 0 ? `${res.label}: ${moveCnt} move${moveCnt === 1 ? '' : 's'} modeled` : `${res.label}: no eligible moves in ${yr}`;
        saveUserPrefs(state.prefs);
        renderMain();
        triggerSimDeltaPulse('[data-pulse-on-sim]');
        break;
      }

      case 'share-cap-plan': {
        const yr = state.capSelectedYear || '2026';
        const activeMoves = getCapMovesForYear(yr);
        const moveCount = Object.keys(activeMoves).length;
        const simRes = simulateCapScenario(state.appData?.cap, activeMoves, { baseYear: yr });
        const spaceNum = simRes?.summary?.updatedCapSpace ?? state.appData?.cap?.years?.[yr]?.teamCapSpace ?? 0;
        const spaceTxt = formatCompactDollars(spaceNum, true);
        const shareText = `${ACTIVE_TEAM.fullName} ${yr} Armchair GM Plan: ${spaceTxt} projected cap space (${moveCount} move${moveCount === 1 ? '' : 's'}) on ${ACTIVE_TEAM.domain}`;
        await shareItemNatively({
          title: `${ACTIVE_TEAM.nickname} ${yr} Cap Plan`,
          text: shareText,
          url: window.location.href
        });
        state.capShareCopied = true;
        renderMain({ preserveScrollAnchor: true });
        setTimeout(() => {
          state.capShareCopied = false;
          if (state.activeNavTab === 'roster' && state.rosterSubTab === 'cap') {
            requestBackgroundRender({ main: true });
          }
        }, 2100);
        break;
      }

      case 'set-cap-year': {
        const nextYr = btn.getAttribute('data-cap-year');
        if (nextYr && state.appData?.cap?.years?.[nextYr]) {
          state.capSelectedYear = String(nextYr);
          state.prefs.capSelectedYear = String(nextYr);
          saveUserPrefs(state.prefs);
          renderMain();
        }
        break;
      }

      case 'open-player-sheet': {
        const pid = btn.getAttribute('data-player-id');
        const player = getPlayerById(pid);
        if (player) {
          state.sheetRemoteContext = null;
          state.sheetMode = 'player';
          state.sheetPlayerId = player.id;
          state.sheetPlayerTab = btn.getAttribute('data-initial-tab') || 'overview';
          state.sheetPlayerStatsMode = '2026';
          state.sheetPlayerGameLogSub = 'games';
          state.sheetPlayerGameLogMetric = '';
          state.sheetPlayerGameLogMetricPickerOpen = false;
          resetPlayerSheetTransientUx();
          state.sheetPlayerMentionsSort = 'top';
          renderSheet();
        }
        break;
      }

      case 'open-opponent-player-sheet': {
        const teamAbbr = btn.getAttribute('data-opp-team') || '';
        const oppPid = btn.getAttribute('data-opp-player-id') || '';
        const oppName = btn.getAttribute('data-opp-player-name') || '';
        const oppPos = btn.getAttribute('data-opp-player-pos') || '';
        const oppEspnUrl = btn.getAttribute('data-opp-espn-url') || '';
        const initialTab = btn.getAttribute('data-initial-tab') || 'overview';
        void openOpponentPlayerSheet({
          teamAbbr,
          playerId: oppPid,
          playerName: oppName,
          position: oppPos,
          espnUrl: oppEspnUrl,
          initialTab
        });
        break;
      }

      case 'retry-remote-player-sheet': {
        const rc = state.sheetRemoteContext;
        if (rc?.teamMeta) {
          void openOpponentPlayerSheet({
            teamAbbr: rc.teamMeta.abbr,
            playerId: rc.query?.playerId || '',
            playerName: rc.query?.name || '',
            position: rc.query?.position || '',
            espnUrl: rc.query?.espnUrl || '',
            initialTab: state.sheetPlayerTab || 'overview',
            forceRefresh: true
          });
        }
        break;
      }

      case 'set-player-tab':
        state.sheetPlayerTab = btn.getAttribute('data-player-tab') || 'overview';
        renderSheet();
        break;

      case 'set-player-mentions-sort':
        state.sheetPlayerMentionsSort = normalizeNewsSortMode(btn.getAttribute('data-sort-mode') || 'top');
        renderSheet({ preserveScroll: true });
        break;

      case 'set-player-stats-mode':
        state.sheetPlayerStatsMode = btn.getAttribute('data-stats-mode') || '2026';
        state.sheetPlayerGameLogMetricPickerOpen = false;
        renderSheet();
        break;

      case 'set-player-gamelog-sub':
        state.sheetPlayerGameLogSub = btn.getAttribute('data-gamelog-sub') === 'splits' ? 'splits' : 'games';
        state.sheetPlayerGameLogMetricPickerOpen = false;
        renderSheet({ preserveScroll: true });
        break;

      case 'toggle-gamelog-metric-picker':
        state.sheetPlayerGameLogMetricPickerOpen = !state.sheetPlayerGameLogMetricPickerOpen;
        renderSheet({ preserveScroll: true });
        break;

      case 'set-player-gamelog-metric': {
        const nextMetric = btn.getAttribute('data-metric-key') || '';
        if (nextMetric) {
          state.sheetPlayerGameLogMetric = nextMetric;
          state.sheetPlayerGameLogMetricPickerOpen = false;
          renderSheet({ preserveScroll: true });
        }
        break;
      }

      case 'set-player-tx-scenario':
        state.sheetPlayerTxScenario = btn.getAttribute('data-tx') || 'cut';
        renderSheet();
        break;

      case 'select-gamelog-spark-wk': {
        const rawWk = btn.getAttribute('data-spark-wk') || '';
        const nextWk = rawWk ? Number(rawWk) : null;
        state.sheetPlayerGameLogSelectedWeek =
          nextWk != null && Number.isFinite(nextWk) && state.sheetPlayerGameLogSelectedWeek !== nextWk ? nextWk : null;
        renderSheet({ preserveScroll: true });
        break;
      }

      case 'clear-compare-player': {
        state.sheetCompareState = {
          ...(state.sheetCompareState || {}),
          playerB: null,
          playerBTeamAbbr: '',
          loading: false,
          shareCopied: false
        };
        renderSheet({ preserveScroll: true });
        break;
      }

      case 'select-compare-player': {
        const cmpId = btn.getAttribute('data-compare-id') || '';
        const cmpTeam = String(btn.getAttribute('data-compare-team') || ACTIVE_TEAM.abbr).toUpperCase();
        const cmpName = btn.getAttribute('data-compare-name') || '';
        const cmpPos = btn.getAttribute('data-compare-pos') || '';
        if (cmpTeam === ACTIVE_TEAM.abbr) {
          const found =
            (cmpId && getPlayerById(cmpId)) ||
            findPlayerInTeamRoster(state.appData?.roster?.players, { playerId: cmpId, name: cmpName, position: cmpPos });
          if (found) {
            state.sheetCompareState = {
              ...(state.sheetCompareState || {}),
              playerB: found,
              playerBTeamAbbr: ACTIVE_TEAM.abbr,
              loading: false,
              search: '',
              shareCopied: false
            };
            renderSheet({ preserveScroll: true });
          }
        } else {
          const teamMeta = resolveNflTeamMeta(cmpTeam);
          if (teamMeta) {
            const cached = getCachedRemoteTeamBundle(teamMeta);
            const resolveFromBundle = b =>
              findPlayerInTeamRoster(b?.appData?.roster?.players, { playerId: cmpId, name: cmpName, position: cmpPos }) ||
              buildOpponentSeedPlayer({ teamMeta, playerId: cmpId, playerName: cmpName, extraSeed: { id: cmpId, name: cmpName, position: cmpPos } });
            if (cached?.ok) {
              state.sheetCompareState = {
                ...(state.sheetCompareState || {}),
                playerB: resolveFromBundle(cached),
                playerBTeamAbbr: teamMeta.abbr,
                loading: false,
                search: '',
                shareCopied: false
              };
              renderSheet({ preserveScroll: true });
            } else {
              state.sheetCompareState = {
                ...(state.sheetCompareState || {}),
                playerB: null,
                playerBTeamAbbr: teamMeta.abbr,
                loading: true,
                search: '',
                shareCopied: false
              };
              renderSheet({ preserveScroll: true });
              const bundle = await fetchRemoteTeamBundle(teamMeta);
              if (state.sheetMode === 'player' && state.sheetPlayerTab === 'compare') {
                state.sheetCompareState = {
                  ...(state.sheetCompareState || {}),
                  playerB: resolveFromBundle(bundle),
                  playerBTeamAbbr: teamMeta.abbr,
                  loading: false,
                  search: '',
                  shareCopied: false
                };
                renderSheet({ preserveScroll: true });
              }
            }
          }
        }
        break;
      }

      case 'share-player-compare': {
        const pA = state.sheetRemoteContext?.remotePlayer || state.sheetRemoteContext?.seedPlayer || getPlayerById(state.sheetPlayerId);
        const pB = state.sheetCompareState?.playerB;
        if (pA && pB) {
          const txt = `${pA.name} (${pA.position}) vs ${pB.name} (${pB.position} · ${state.sheetCompareState?.playerBTeamAbbr || ACTIVE_TEAM.abbr}) 1v1 breakdown on ${ACTIVE_TEAM.domain}`;
          await shareItemNatively({
            title: `${pA.name} vs ${pB.name}`,
            text: txt,
            url: window.location.href
          });
          state.sheetCompareState = { ...(state.sheetCompareState || {}), shareCopied: true };
          renderSheet({ preserveScroll: true });
          setTimeout(() => {
            if (state.sheetCompareState) {
              state.sheetCompareState.shareCopied = false;
              if (state.sheetMode === 'player' && state.sheetPlayerTab === 'compare') {
                requestBackgroundRender({ sheet: true, preserveSheetScroll: true });
              }
            }
          }, 2100);
        }
        break;
      }

      case 'apply-ai-cap-blueprint': {
        const targetYr = state.capSelectedYear || '2026';
        const nextMoves = {};
        for (const r of (state.appData?.cap?.blueprint?.restructureCandidates || []).slice(0, 2)) {
          const p = (state.appData?.cap?.players || []).find(x => x.id === r.id);
          if (!p || p.contractsByYear?.[targetYr]?.transactions?.restructure?.capSavings > 0) {
            nextMoves[r.id] = 'restructure';
          }
        }
        if (Object.keys(nextMoves).length === 0) {
          state.capSelectedYear = '2026';
          state.prefs.capSelectedYear = '2026';
          for (const r of (state.appData?.cap?.blueprint?.restructureCandidates || []).slice(0, 2)) {
            nextMoves[r.id] = 'restructure';
          }
          setCapMovesForYear('2026', nextMoves);
        } else {
          setCapMovesForYear(targetYr, nextMoves);
        }
        saveUserPrefs(state.prefs);
        renderMain();
        break;
      }

      case 'reset-cap-moves': {
        const targetYr = state.capSelectedYear || '2026';
        setCapMovesForYear(targetYr, {});
        state.capPresetNotice = '';
        saveUserPrefs(state.prefs);
        renderMain();
        triggerSimDeltaPulse('[data-pulse-on-sim]');
        break;
      }

      case 'set-season-sub': {
        const rawNext = btn.getAttribute('data-season-sub') || 'matchup';
        const nextSeasonSub = rawNext === 'draft_class' ? 'draft_prep' : rawNext;
        if (rawNext === 'draft_class') state.draftSubTab = 'class';
        if (nextSeasonSub === 'schedule') state.schedulePrevExpanded = false;
        state.seasonSubTab = nextSeasonSub;
        state.userPickedSeasonSubDuringLive = true;
        if (nextSeasonSub !== 'gamecast') {
          state.gamecastFromSchedule = false;
          stopGamecastLivePoller();
        }
        if (nextSeasonSub === 'matchup') {
          triggerFastSharedKvMatchupHydration();
          triggerDailyMatchupIntelSync();
        }
        renderMain();
        if (nextSeasonSub === 'gamecast') {
          ensureGamecastHydratedAndPolling({ forceRefresh: false });
        }
        break;
      }

      case 'set-matchup-stats-unit': {
        const nextUnit = btn.getAttribute('data-unit-id') || 'offense';
        state.matchupStatsUnit = VALID_TEAM_STATS_UNITS.has(nextUnit) ? nextUnit : 'offense';
        renderMain();
        break;
      }

      case 'set-team-stats-unit': {
        const nextUnit = btn.getAttribute('data-unit-id') || 'offense';
        state.teamStatsUnit = VALID_TEAM_STATS_UNITS.has(nextUnit) ? nextUnit : 'offense';
        renderMain({ preserveScrollAnchor: true });
        break;
      }

      case 'set-stats-quadrant-mode': {
        state.statsQuadrantMode = btn.getAttribute('data-quad-mode') === 'ppg' ? 'ppg' : 'epa';
        renderMain({ preserveScrollAnchor: true });
        break;
      }

      case 'select-quadrant-team': {
        const abbr = String(btn.getAttribute('data-quad-team') || '').toUpperCase();
        state.statsQuadrantTeam = state.statsQuadrantTeam === abbr ? '' : abbr;
        renderMain({ preserveScrollAnchor: true });
        break;
      }

      case 'toggle-health-row-news': {
        const pid = btn.getAttribute('data-player-id') || '';
        if (pid) {
          if (state.expandedHealthPlayerIds.has(pid)) state.expandedHealthPlayerIds.delete(pid);
          else state.expandedHealthPlayerIds.add(pid);
          renderMain({ preserveScrollAnchor: true });
        }
        break;
      }

      case 'set-schedule-filter': {
        const nextF = btn.getAttribute('data-schedule-filter') || 'upcoming';
        state.scheduleFilter = ['upcoming', 'all', 'home', 'away', 'division'].includes(nextF) ? nextF : 'upcoming';
        renderMain();
        break;
      }

      case 'scroll-schedule-week': {
        const wk = btn.getAttribute('data-schedule-week');
        if (wk) {
          const escWk = CSS?.escape ? CSS.escape(wk) : wk;
          const findRow = () =>
            document.querySelector(`[data-schedule-game-row][data-schedule-week="${escWk}"]`) ||
            document.querySelector(`[data-schedule-row-week="${escWk}"]`) ||
            document.querySelector(`tr[data-schedule-week="${escWk}"]`);
          let row = findRow();
          const prevDet = row?.closest?.('details[data-schedule-previous-games]');
          if (prevDet && !prevDet.open) {
            prevDet.open = true;
            state.schedulePrevExpanded = true;
          } else if (!row && state.scheduleFilter !== 'all') {
            state.scheduleFilter = 'all';
            renderMain();
            row = findRow();
          }
          if (row) {
            row.scrollIntoView({ behavior: 'smooth', block: 'center' });
            row.classList.remove('is-pulsing');
            void row.offsetWidth;
            row.classList.add('is-pulsing');
            setTimeout(() => row.classList.remove('is-pulsing'), 900);
          }
        }
        break;
      }

      case 'set-big-board-lens': {
        const nextLens = normalizeBigBoardLens(btn.getAttribute('data-lens') || 'consensus');
        state.bigBoardLens = nextLens;
        state.bigBoardSortField = nextLens;
        state.bigBoardSortDir = 'asc';
        syncBigBoardUrlIfActive();
        renderMain();
        break;
      }

      case 'sort-big-board-col': {
        const colKey = btn.getAttribute('data-sort-col') || 'consensus';
        if (state.bigBoardSortField === colKey) {
          state.bigBoardSortDir = state.bigBoardSortDir === 'asc' ? 'desc' : 'asc';
        } else {
          const { field, dir } = normalizeBigBoardSort(colKey, '');
          state.bigBoardSortField = field;
          state.bigBoardSortDir = dir;
          if (field === 'consensus' || field === 'buzz' || field === 'pff') {
            state.bigBoardLens = field;
          }
        }
        syncBigBoardUrlIfActive();
        renderMain();
        break;
      }

      case 'toggle-big-board-sort-dir': {
        state.bigBoardSortDir = state.bigBoardSortDir === 'asc' ? 'desc' : 'asc';
        syncBigBoardUrlIfActive();
        renderMain();
        break;
      }

      case 'toggle-big-board-filter-drawer': {
        state.bigBoardFilterDrawerOpen = !state.bigBoardFilterDrawerOpen;
        renderMain();
        break;
      }

      case 'set-big-board-pos': {
        state.bigBoardPosFilter = btn.getAttribute('data-pos-group') || 'ALL';
        state.bigBoardPositions = [];
        syncBigBoardUrlIfActive();
        renderMain();
        break;
      }

      case 'toggle-big-board-pos-chip': {
        const pKey = String(btn.getAttribute('data-pos') || '').toUpperCase();
        if (pKey) {
          const cur = new Set(state.bigBoardPositions || []);
          if (cur.has(pKey)) cur.delete(pKey);
          else cur.add(pKey);
          state.bigBoardPositions = [...cur];
          if (state.bigBoardPosFilter !== 'OFF' && state.bigBoardPosFilter !== 'DEF') {
            state.bigBoardPosFilter = 'ALL';
          }
          syncBigBoardUrlIfActive();
          renderMain();
        }
        break;
      }

      case 'set-big-board-range': {
        state.bigBoardRange = btn.getAttribute('data-range') || 'all';
        syncBigBoardUrlIfActive();
        renderMain();
        break;
      }

      case 'set-big-board-agreement': {
        state.bigBoardAgreement = btn.getAttribute('data-agree') || 'all';
        syncBigBoardUrlIfActive();
        renderMain();
        break;
      }

      case 'toggle-big-board-ranked-only': {
        state.bigBoardRankedOnly = !state.bigBoardRankedOnly;
        syncBigBoardUrlIfActive();
        renderMain();
        break;
      }

      case 'reset-big-board-filters': {
        resetBigBoardState();
        syncBigBoardUrlIfActive();
        renderMain();
        break;
      }

      case 'share-big-board-url': {
        const shareSearch = buildBigBoardUrlSearch(window.location.search || '', {
          lens: state.bigBoardLens,
          sortField: state.bigBoardSortField,
          sortDir: state.bigBoardSortDir,
          positions: state.bigBoardPositions,
          posGroup: state.bigBoardPosFilter,
          range: state.bigBoardRange,
          agreement: state.bigBoardAgreement,
          rankedOnly: state.bigBoardRankedOnly,
          search: state.bigBoardSearch,
          includeDraftNav: true
        });
        let fullShareUrl = `${window.location.origin}${window.location.pathname}${shareSearch}`;
        if (isNflHubMode() && ACTIVE_TEAM?.domain) {
          const canonicalParams = new URLSearchParams(String(shareSearch || '').replace(/^\?/, ''));
          canonicalParams.delete('team');
          const canonicalQs = canonicalParams.toString();
          fullShareUrl = `https://${ACTIVE_TEAM.domain}/${canonicalQs ? `?${canonicalQs}` : ''}`;
        }
        try {
          window.history.replaceState(null, '', `${window.location.pathname}${shareSearch}${window.location.hash || ''}`);
        } catch {}
        try {
          await navigator.clipboard?.writeText?.(fullShareUrl);
        } catch {}
        state.bigBoardShareCopied = true;
        renderMain();
        setTimeout(() => {
          state.bigBoardShareCopied = false;
          if (state.activeNavTab === 'season' && state.seasonSubTab === 'draft_prep') {
            requestBackgroundRender({ main: true });
          }
        }, 1800);
        break;
      }

      case 'toggle-big-board-expand': {
        if (state.bigBoardExpanded || state.bigBoardShowAll) {
          state.bigBoardExpanded = false;
          state.bigBoardShowAll = false;
        } else {
          state.bigBoardExpanded = true;
        }
        renderMain();
        break;
      }

      case 'show-all-big-board': {
        state.bigBoardExpanded = true;
        state.bigBoardShowAll = true;
        renderMain();
        break;
      }

      case 'open-stat-rank-modal': {
        const scope = btn.getAttribute('data-rank-scope') || 'team';
        const key = btn.getAttribute('data-rank-key') || '';
        const playerId = btn.getAttribute('data-player-id') || state.sheetPlayerId || null;
        const focusTeamAbbr = btn.getAttribute('data-focus-team') || null;
        const sortBy = btn.getAttribute('data-rank-sort') || 'current';
        if (key) {
          closeJargonPopover();
          state.rankModal = { scope, key, playerId, focusTeamAbbr, sortBy };
          renderStatRankModal();
        }
        break;
      }

      case 'set-rank-modal-sort': {
        if (state.rankModal) {
          state.rankModal.sortBy = btn.getAttribute('data-rank-sort') === 'season_avg' ? 'season_avg' : 'current';
          renderStatRankModal();
        }
        break;
      }

      case 'close-stat-rank-modal':
        closeStatRankModal();
        break;

      case 'open-player-from-rank-modal': {
        const pid = btn.getAttribute('data-player-id');
        const targetPlayer = getPlayerById(pid);
        closeStatRankModal();
        if (targetPlayer) {
          state.sheetRemoteContext = null;
          state.sheetMode = 'player';
          state.sheetPlayerId = targetPlayer.id;
          state.sheetPlayerTab = 'stats';
          resetPlayerSheetTransientUx();
          state.sheetPlayerMentionsSort = 'top';
          renderSheet();
        }
        break;
      }

      case 'open-opponent-player-from-rank-modal': {
        const teamAbbr = btn.getAttribute('data-opp-team') || '';
        const oppName = btn.getAttribute('data-opp-player-name') || '';
        const oppPos = btn.getAttribute('data-opp-player-pos') || '';
        const oppEspnUrl = btn.getAttribute('data-opp-espn-url') || '';
        closeStatRankModal();
        void openOpponentPlayerSheet({
          teamAbbr,
          playerName: oppName,
          position: oppPos,
          espnUrl: oppEspnUrl,
          initialTab: 'stats'
        });
        break;
      }

      case 'toggle-playoff-winner': {
        const gid = btn.getAttribute('data-game-id');
        const side = btn.getAttribute('data-side');
        if (gid && (side === 'HOME' || side === 'AWAY')) {
          if (state.prefs.playoffForcedWinners[gid] === side) {
            delete state.prefs.playoffForcedWinners[gid];
          } else {
            state.prefs.playoffForcedWinners[gid] = side;
          }
          saveUserPrefs(state.prefs);
          renderMain({ preserveScrollAnchor: true });
          triggerSimDeltaPulse('[data-pulse-on-sim]');
        }
        break;
      }

      case 'reset-playoff-overrides':
        state.prefs.playoffForcedWinners = {};
        saveUserPrefs(state.prefs);
        renderMain({ preserveScrollAnchor: true });
        triggerSimDeltaPulse('[data-pulse-on-sim]');
        break;

      case 'toggle-playoff-standings-cols':
        state.playoffStandingsCompact = !state.playoffStandingsCompact;
        renderMain({ preserveScrollAnchor: true });
        break;

      case 'apply-playoff-preset': {
        const preset = btn.getAttribute('data-playoff-preset') || 'wins_out';
        const pp = state.appData?.seasonal?.playoffPicture;
        const baseRows = Array.isArray(pp?.rootingLeverage) ? pp.rootingLeverage : [];
        const remGames = Array.isArray(pp?.simulatorInputs?.remainingGames) ? pp.simulatorInputs.remainingGames : [];
        // `wins_out` forces ALL remaining regular-season games for the active club (not just the 2-week window);
        // `best_case` and `chalk` operate on the visible Rooting Guide games so every pick corresponds to a toggle.
        const combined =
          preset === 'wins_out'
            ? remGames.length > 0
              ? remGames
              : baseRows
            : baseRows.length > 0
              ? baseRows
              : remGames;
        const ratingsMap = new Map();
        for (const t of pp?.simulatorInputs?.conferenceTeams || pp?.simulatorInputs?.nfcTeams || []) {
          if (t?.abbr && Number.isFinite(Number(t.powerRating))) ratingsMap.set(String(t.abbr).toUpperCase(), Number(t.powerRating));
        }
        const otherR = pp?.simulatorInputs?.otherConferencePowerRatings || pp?.simulatorInputs?.afcRatings || {};
        for (const [k, v] of Object.entries(otherR)) {
          if (Number.isFinite(Number(v))) ratingsMap.set(String(k).toUpperCase(), Number(v));
        }
        const nextOverrides = computePlayoffScenarioPreset(combined, ACTIVE_TEAM.abbr, preset, ratingsMap);
        state.prefs.playoffForcedWinners = nextOverrides;
        saveUserPrefs(state.prefs);
        renderMain({ preserveScrollAnchor: true });
        triggerSimDeltaPulse('[data-pulse-on-sim]');
        break;
      }

      case 'share-playoff-sim': {
        const mcRes = getMonteCarloResult();
        const teamOdds = mcRes?.teamOdds || mcRes?.sfOdds || {};
        const poPct = teamOdds.makePlayoffsPct ?? 0;
        const divPct = teamOdds.winDivisionPct ?? 0;
        const byePct = teamOdds.seed1ByePct ?? 0;
        const cnt = Object.keys(state.prefs.playoffForcedWinners || {}).length;
        const txt = `${ACTIVE_TEAM.fullName} Playoff Sim (${cnt} picks): Make Playoffs ${Number(poPct).toFixed(1)}% · Win Div ${Number(divPct).toFixed(1)}% · #1 Seed ${Number(byePct).toFixed(1)}% on ${ACTIVE_TEAM.domain}`;
        await shareItemNatively({
          title: `${ACTIVE_TEAM.nickname} Playoff Scenario`,
          text: txt,
          url: window.location.href
        });
        state.playoffShareCopied = true;
        renderMain({ preserveScrollAnchor: true });
        setTimeout(() => {
          state.playoffShareCopied = false;
          if (state.activeNavTab === 'season' && state.seasonSubTab === 'playoffs') {
            requestBackgroundRender({ main: true });
          }
        }, 2100);
        break;
      }

      case 'set-playoff-standings-view': {
        const nextView = btn.getAttribute('data-standings-view') || 'picture';
        if (['picture', 'division', 'conference', 'league'].includes(nextView)) {
          state.playoffStandingsView = nextView;
          renderMain();
        }
        break;
      }

      case 'set-playoff-standings-conf': {
        const nextConf = String(btn.getAttribute('data-standings-conf') || 'NFC').toUpperCase();
        if (nextConf === 'NFC' || nextConf === 'AFC') {
          state.playoffStandingsConf = nextConf;
          renderMain();
        }
        break;
      }

      case 'toggle-playoff-seed-bars':
        state.playoffSeedBarsExpanded = !state.playoffSeedBarsExpanded;
        renderMain();
        break;

      case 'jump-to-playoff-standings': {
        const target = document.getElementById('playoffStandingsCard');
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        break;
      }

      case 'toggle-draft-spider': {
        const idx = Number(btn.getAttribute('data-draft-idx'));
        state.expandedDraftSpiderIdx = state.expandedDraftSpiderIdx === idx ? -1 : idx;
        renderMain();
        break;
      }

      case 'set-studio-sub':
        state.studioSubTab = btn.getAttribute('data-studio-sub') || 'podcast';
        state.jobStatus = null;
        renderMain();
        break;

      case 'set-beat-pod-view':
        state.beatPodViewMode = btn.getAttribute('data-pod-view') || 'date';
        renderMain();
        break;

      case 'set-beat-pod-show-filter':
        state.beatPodShowFilter = btn.getAttribute('data-show-id') || 'all';
        renderMain();
        break;

      case 'sync-live-wire-now': {
        const rc = state.sheetMode === 'player' ? state.sheetRemoteContext : null;
        if (rc?.teamMeta) {
          await Promise.allSettled([
            openOpponentPlayerSheet({
              teamAbbr: rc.teamMeta.abbr,
              playerId: rc.query?.playerId || '',
              playerName: rc.query?.name || '',
              position: rc.query?.position || '',
              espnUrl: rc.query?.espnUrl || '',
              initialTab: state.sheetPlayerTab || 'overview',
              forceRefresh: true
            }),
            pollLowLatencyTweetAndInjuryWire(true)
          ]);
        } else {
          await pollLowLatencyTweetAndInjuryWire(true);
        }
        break;
      }

      case 'set-pod-format': {
        const nextFmt = btn.getAttribute('data-format') === 'solo' ? 'solo' : 'two_host';
        state.podFormat = nextFmt;
        state.prefs.podFormat = nextFmt;
        saveUserPrefs(state.prefs);
        if (state.sheetMode === 'settings') renderSheet();
        renderMain();
        break;
      }

      case 'fill-pod-topic':
        state.podTopicDraft = btn.getAttribute('data-topic') || '';
        renderMain();
        break;

      case 'fill-analysis-prompt':
        state.analysisPromptDraft = btn.getAttribute('data-prompt') || '';
        renderMain();
        break;

      case 'analyze-topic-jump':
        state.activeNavTab = 'audio';
        state.studioSubTab = 'analysis';
        state.analysisPromptDraft = btn.getAttribute('data-prompt') || '';
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderMain();
        break;

      case 'toggle-mini-play': {
        audioController?.primeForUserGesture();
        await audioController?.togglePlayPause();
        if (state.activeNavTab === 'home' || state.activeNavTab === 'news' || (state.activeNavTab === 'audio' && state.studioSubTab === 'podcast')) {
          renderMain({ preserveScrollAnchor: true });
        }
        break;
      }

      case 'play-podcast-episode':
      case 'play-episode': {
        audioController?.primeForUserGesture();
        const epId = btn.getAttribute('data-episode-id');
        const ep =
          getAllEpisodes().find(x => x.id === epId) ||
          (state.audioState?.episode?.id === epId ? state.audioState.episode : null);
        if (ep) {
          if (state.sharedAudioPrep && !state.sharedAudioPrep.active && state.sharedAudioPrep.episodeId === ep.id) {
            state.sharedAudioPrep = null;
          }
          if (state.audioState?.episode?.id === ep.id) {
            await audioController.togglePlayPause();
          } else {
            await audioController.loadAndPlay(ep, 0);
          }
          if (state.activeNavTab === 'home' || state.activeNavTab === 'news' || (state.activeNavTab === 'audio' && state.studioSubTab === 'podcast')) {
            renderMain({ preserveScrollAnchor: true });
          }
        }
        break;
      }

      case 'retry-shared-audio': {
        audioController?.primeForUserGesture();
        const epId = btn.getAttribute('data-episode-id');
        const ep =
          getAllEpisodes().find(x => x.id === epId) ||
          (state.audioState?.episode?.id === epId ? state.audioState.episode : null);
        if (ep) {
          state.sharedAudioPrep = null;
          await audioController.loadAndPlay(ep, 0);
          if (state.activeNavTab === 'audio' && state.studioSubTab === 'podcast') {
            renderMain();
          }
        }
        break;
      }

      case 'play-device-voice': {
        audioController?.primeForUserGesture();
        const epId = btn.getAttribute('data-episode-id');
        const ep =
          getAllEpisodes().find(x => x.id === epId) ||
          (state.audioState?.episode?.id === epId ? state.audioState.episode : null);
        if (ep) {
          state.sharedAudioPrep = null;
          audioController?.playWithDeviceVoiceFallback(ep, 0);
          renderMain();
        }
        break;
      }

      case 'seek-podcast-turn': {
        audioController?.primeForUserGesture();
        const sec = Number(btn.getAttribute('data-seek-sec') || 0);
        const turnEpId = btn.getAttribute('data-episode-id');
        if (turnEpId && state.audioState?.episode?.id !== turnEpId) {
          const targetEp = getAllEpisodes().find(x => x.id === turnEpId);
          if (targetEp) {
            await audioController.loadAndPlay(targetEp, sec);
            if (state.activeNavTab === 'audio' && state.studioSubTab === 'podcast') {
              requestBackgroundRender({ main: true });
            }
            break;
          }
        }
        audioController?.seekTo(sec);
        break;
      }

      case 'toggle-podcast-transcript': {
        const epId = btn.getAttribute('data-episode-id');
        if (epId) {
          if (state.expandedTranscriptIds.has(epId)) {
            state.expandedTranscriptIds.delete(epId);
          } else {
            state.expandedTranscriptIds.add(epId);
          }
          renderMain();
        }
        break;
      }

      case 'share-podcast': {
        const epId = btn.getAttribute('data-episode-id');
        const ep =
          getAllEpisodes().find(x => x.id === epId) ||
          (state.audioState?.episode?.id === epId ? state.audioState.episode : null);
        if (ep) {
          if (!ep._sharedVoiceKey && inMemorySharedVoiceKeys.has(ep.id)) {
            ep._sharedVoiceKey = inMemorySharedVoiceKeys.get(ep.id);
          }
          const shareUrl = await buildShareablePodcastUrl(ep, window.location, state.prefs);
          window.__lastSharedUrl = shareUrl;
          const shareRes = await shareItemNatively({
            title: `${ACTIVE_TEAM.brandName} Podcast: ${ep.title}`,
            text: `Listen to "${ep.title}" (${formatTimeMmSs(ep.durationSec)}) on ${ACTIVE_TEAM.brandName}:`,
            url: shareUrl
          });
          if (shareRes.method === 'clipboard') {
            state.shareToastTargetId = ep.id;
            renderMain();
            setTimeout(() => {
              if (state.shareToastTargetId === ep.id) {
                state.shareToastTargetId = null;
                if (state.activeNavTab === 'audio') requestBackgroundRender({ main: true });
              }
            }, 2400);
          }
        }
        break;
      }

      case 'share-podcast-audio': {
        const epId = btn.getAttribute('data-episode-id');
        const ep =
          getAllEpisodes().find(x => x.id === epId) ||
          (state.audioState?.episode?.id === epId ? state.audioState.episode : null);
        if (ep) {
          const origHtml = btn.innerHTML;
          btn.disabled = true;
          btn.innerHTML = `${iconSvg('loader', 13, 'btn-spin-icon')}<span>MP3…</span>`;
          try {
            const audioFile = await exportEpisodeShareableAudioFile(ep, 48);
            if (audioFile) {
              await shareAudioFileNatively({
                file: audioFile,
                title: `${ACTIVE_TEAM.brandName} Podcast: ${ep.title}`,
                text: `${ep.title} (${formatTimeMmSs(ep.durationSec)}) — ${ACTIVE_TEAM.brandName}`
              });
            }
          } finally {
            btn.disabled = false;
            btn.innerHTML = origHtml;
          }
        }
        break;
      }

      case 'share-analysis': {
        const analysisId = btn.getAttribute('data-analysis-id');
        const rep = getAllAnalyses().find(x => x.id === analysisId);
        if (rep) {
          const shareUrl = await buildShareableAnalysisUrl(rep, window.location);
          window.__lastSharedUrl = shareUrl;
          const shareRes = await shareItemNatively({
            title: `${ACTIVE_TEAM.nickname} Scouting & Cap Brief: ${rep.title}`,
            text: `Read "${rep.title}" on ${ACTIVE_TEAM.brandName}:`,
            url: shareUrl
          });
          if (shareRes.method === 'clipboard') {
            state.shareToastTargetId = rep.id;
            renderMain();
            setTimeout(() => {
              if (state.shareToastTargetId === rep.id) {
                state.shareToastTargetId = null;
                if (state.activeNavTab === 'audio') requestBackgroundRender({ main: true });
              }
            }, 2400);
          }
        }
        break;
      }

      case 'toggle-gemini-key-guide': {
        const podInp = document.getElementById('podTopicInput');
        if (podInp) state.podTopicDraft = podInp.value;
        const anInp = document.getElementById('analysisPromptInput');
        if (anInp) state.analysisPromptDraft = anInp.value;
        state.showGeminiKeyGuide = !state.showGeminiKeyGuide;
        renderMain();
        break;
      }

      case 'focus-inline-gemini-key': {
        const keyInput = document.getElementById('inlineGeminiApiKeyInput');
        if (keyInput) {
          keyInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
          keyInput.focus();
        }
        break;
      }

      case 'save-inline-gemini-key': {
        e.preventDefault();
        if (btn.disabled) break;
        const keyInput = document.getElementById('inlineGeminiApiKeyInput');
        const rawKey = String(keyInput?.value || '').trim();
        if (!rawKey) {
          state.geminiKeyNotice = 'Paste your Gemini API Key from Google AI Studio first.';
          renderMain();
          document.getElementById('inlineGeminiApiKeyInput')?.focus();
          break;
        }
        btn.disabled = true;
        btn.innerHTML = `${iconSvg('loader', 14, 'btn-spin-icon')}<span>Verifying…</span>`;
        try {
          const verified = await verifyGeminiApiKey(rawKey, state.prefs.geminiApiBaseUrl);
          const published = await publishSharedGeminiApiKey({
            apiKey: rawKey,
            verifiedModel: verified.bestModel || '',
            updatedAt: state.prefs.geminiApiKeyUpdatedAt || 0,
            syncPasscode: state.prefs.groupPasscode || ''
          });
          state.prefs.geminiApiKey = published.apiKey;
          state.prefs.verifiedGeminiModel = published.verifiedModel;
          state.prefs.geminiApiKeyUpdatedAt = published.updatedAt;
          saveUserPrefs(state.prefs);
          state.geminiKeyNotice = '';
          state.passkeyNotice = '';
          state.showGeminiKeyGuide = false;
          if (isPasskeyPrfPotentiallySupported() && !state.prefs.passkeySyncEnabled) {
            state.showPasskeySyncOffer = true;
          }
          if (state.jobStatus?.error) state.jobStatus = null;
          triggerDailyMatchupIntelSync().finally(() => triggerDailyTopNewsBriefSync());
          renderMain();
        } catch (err) {
          state.geminiKeyNotice = err.message || 'Unable to verify Gemini API Key.';
          renderMain();
        }
        break;
      }

      case 'enable-passkey-sync': {
        if (state.passkeyBusy) break;
        const currentRec = state.prefs.geminiApiKey
          ? {
              v: 1,
              k: String(state.prefs.geminiApiKey).trim(),
              m: String(state.prefs.verifiedGeminiModel || '').trim(),
              t: Number(state.prefs.geminiApiKeyUpdatedAt) || Date.now(),
              c: 0
            }
          : readSameOriginSharedGeminiKey();
        if (!currentRec || currentRec.c === 1) {
          state.passkeyNotice = 'Add your Gemini API key first before enabling Face ID sync.';
          state.geminiKeyNotice = state.passkeyNotice;
          if (state.sheetMode === 'settings') renderSheet({ preserveScroll: true });
          renderMain();
          break;
        }
        // IMPORTANT: Invoke `enablePasskeyKeySync` synchronously BEFORE any `await` or DOM rebuild
        // that could interfere with iOS Safari's transient Face ID user activation!
        state.passkeyBusy = true;
        state.passkeyNotice = '';
        btn.disabled = true;
        const syncPromise = enablePasskeyKeySync({ record: currentRec });
        try {
          const res = await syncPromise;
          if (res.ok) {
            state.prefs.passkeySyncEnabled = true;
            if (res.record?.k) {
              state.prefs.geminiApiKey = res.record.k;
              state.prefs.verifiedGeminiModel = res.record.m || state.prefs.verifiedGeminiModel || '';
              state.prefs.geminiApiKeyUpdatedAt = res.record.t || state.prefs.geminiApiKeyUpdatedAt || Date.now();
            }
            saveUserPrefs(state.prefs);
            state.showPasskeySyncOffer = false;
            state.passkeyNeedsSecondTap = false;
            state.geminiKeyNotice = '';
            state.passkeyNotice =
              'Face ID Sync enabled! Open any other standalone team app and tap once for Face ID to unlock your key.';
          } else if (res.status === 'needs_verification_tap') {
            state.passkeyNeedsSecondTap = true;
            state.showPasskeySyncOffer = true;
            state.passkeyNotice = res.message || 'Passkey created! Tap Finish Face ID Sync once to complete.';
            state.geminiKeyNotice = state.passkeyNotice;
          } else if (res.status !== 'cancelled') {
            state.passkeyNotice = res.message || 'Unable to enable Face ID sync.';
            state.geminiKeyNotice = state.passkeyNotice;
          }
        } finally {
          state.passkeyBusy = false;
        }
        if (state.sheetMode === 'settings') renderSheet({ preserveScroll: true });
        renderMain();
        break;
      }

      case 'unlock-passkey-sync': {
        if (state.passkeyBusy) break;
        const localRec = state.prefs.geminiApiKey
          ? {
              v: 1,
              k: String(state.prefs.geminiApiKey).trim(),
              m: String(state.prefs.verifiedGeminiModel || '').trim(),
              t: Number(state.prefs.geminiApiKeyUpdatedAt) || Date.now(),
              c: 0
            }
          : readSameOriginSharedGeminiKey();
        // IMPORTANT: Invoke `unlockAndSyncWithPasskey` synchronously inside click gesture for iOS Safari!
        state.passkeyBusy = true;
        state.passkeyNotice = '';
        btn.disabled = true;
        const unlockPromise = unlockAndSyncWithPasskey({ localRecord: localRec });
        try {
          const res = await unlockPromise;
          if (res.ok && res.record?.k) {
            const prevKey = String(state.prefs.geminiApiKey || '').trim();
            state.prefs.geminiApiKey = res.record.k;
            state.prefs.verifiedGeminiModel = res.record.m || state.prefs.verifiedGeminiModel || '';
            state.prefs.geminiApiKeyUpdatedAt = res.record.t || Date.now();
            state.prefs.passkeySyncEnabled = true;
            saveUserPrefs(state.prefs);
            state.showPasskeySyncOffer = false;
            state.passkeyNeedsSecondTap = false;
            state.showGeminiKeyGuide = false;
            state.geminiKeyNotice = '';
            state.passkeyNotice =
              res.status === 'pushed'
                ? 'Face ID Sync complete! Your Gemini API key is ready across all 32 team apps.'
                : 'Synced with Face ID! Your Gemini API key is now active in this app.';
            if (state.jobStatus?.error) state.jobStatus = null;
            if (res.record.k !== prevKey) {
              checkAndAutoUpdateBestGeminiModel(state.prefs, () => {
                saveUserPrefs(state.prefs);
                if (state.activeNavTab === 'audio') requestBackgroundRender({ main: true });
              });
              triggerDailyMatchupIntelSync().finally(() => triggerDailyTopNewsBriefSync());
            }
          } else if (res.status !== 'cancelled') {
            state.passkeyNotice = res.message || 'Unable to sync key with Face ID.';
            state.geminiKeyNotice = state.passkeyNotice;
          }
        } finally {
          state.passkeyBusy = false;
        }
        if (state.sheetMode === 'settings') renderSheet({ preserveScroll: true });
        renderMain();
        break;
      }

      case 'dismiss-passkey-sync-offer': {
        state.showPasskeySyncOffer = false;
        state.passkeyNeedsSecondTap = false;
        renderMain();
        break;
      }

      case 'clear-gemini-key': {
        const cleared = await publishClearedSharedGeminiApiKey({
          updatedAt: state.prefs.geminiApiKeyUpdatedAt || 0,
          syncPasscode: state.prefs.groupPasscode || ''
        });
        state.prefs.geminiApiKey = '';
        state.prefs.verifiedGeminiModel = '';
        state.prefs.verifiedFastGeminiModel = '';
        state.prefs.geminiApiKeyUpdatedAt = cleared.updatedAt;
        saveUserPrefs(state.prefs);
        state.geminiKeyNotice = '';
        if (state.sheetMode === 'settings') {
          requestBackgroundRender({ sheet: true, preserveSheetScroll: true });
        }
        requestBackgroundRender({ main: true });
        break;
      }

      case 'delete-podcast': {
        const epId = btn.getAttribute('data-episode-id');
        if (epId) {
          const delSet = new Set(state.prefs.deletedEpisodeIds || []);
          delSet.add(epId);
          state.prefs.deletedEpisodeIds = Array.from(delSet);
          state.prefs.localCustomEpisodes = (state.prefs.localCustomEpisodes || []).filter(
            ep => ep.id !== epId
          );
          state.expandedTranscriptIds.delete(epId);
          inMemorySharedVoiceKeys.delete(epId);
          if (state.sharedAudioPrep?.episodeId === epId) {
            state.sharedAudioPrep = null;
          }
          if (state.audioState?.episode?.id === epId) {
            audioController?.closePlayer();
          }
          saveUserPrefs(state.prefs);
          await deleteEpisodeAudioBlob(epId);
          renderMain();
        }
        break;
      }

      case 'delete-analysis': {
        const analysisId = btn.getAttribute('data-analysis-id');
        if (analysisId) {
          const delSet = new Set(state.prefs.deletedAnalysisIds || []);
          delSet.add(analysisId);
          state.prefs.deletedAnalysisIds = Array.from(delSet);
          state.prefs.localCustomAnalyses = (state.prefs.localCustomAnalyses || []).filter(
            a => a.id !== analysisId
          );
          if (state.sharedAnalysisHighlightId === analysisId) {
            state.sharedAnalysisHighlightId = null;
          }
          saveUserPrefs(state.prefs);
          renderMain();
        }
        break;
      }

      case 'retry-load-feeds': {
        bootOrRecoverAppData({ manual: true });
        break;
      }

      case 'generate-autopodcast': {
        const inputEl = document.getElementById('podTopicInput');
        if (inputEl) state.podTopicDraft = inputEl.value;
        if (!String(state.podTopicDraft || '').trim()) {
          state.jobStatus = {
            active: false,
            kind: 'podcast',
            error: 'Please enter or select a podcast topic.'
          };
          renderMain();
          break;
        }
        audioController?.primeForUserGesture();
        const startedAtMs = Date.now();
        const waitEst = estimateGenerationWait({
          kind: 'podcast',
          durationMinutes: state.podDurationMin,
          prefs: state.prefs,
          appData: state.appData
        });
        const modelInfo = resolveActiveHighQualityModelLabel(state.appData, state.prefs);
        const elapsedTicker = setInterval(() => {
          const clockEl = document.getElementById('jobElapsedClock');
          if (clockEl) {
            const sec = Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000));
            clockEl.textContent = `Elapsed ${formatTimeMmSs(sec)}`;
          }
        }, 250);
        try {
          state.jobStatus = {
            active: true,
            kind: 'podcast',
            startedAtMs,
            stepIdx: 1,
            totalSteps: 3,
            stages: PODCAST_PIPELINE_STAGES,
            percent: 10,
            stagePercents: [10, 0, 0],
            stageElapsedSec: [0, 0, 0],
            estLabel: waitEst.estLabel,
            modelLabel: modelInfo.displayLabel,
            message: 'Step 1 of 3: Deep research on the topic…',
            subDetail: `Querying live ${ACTIVE_TEAM.nickname} beat wire, ESPN headlines & ${state.appData?.roster?.players?.length || 90}-player roster/EPA/cap ledger.`
          };
          renderMain();
          const episode = await generateOnDemandAutopodcast({
            topic: state.podTopicDraft,
            durationMinutes: state.podDurationMin,
            format: state.podFormat === 'solo' ? 'solo' : 'two_host',
            appData: state.appData,
            prefs: state.prefs,
            onProgress: p => {
              const prevStep = state.jobStatus?.stepIdx || 1;
              const nextStep = p.stepIdx || 1;
              state.jobStatus = {
                active: true,
                kind: 'podcast',
                startedAtMs,
                stepIdx: nextStep,
                totalSteps: p.totalSteps || 3,
                stages: p.stages || PODCAST_PIPELINE_STAGES,
                percent: p.percent || 30,
                stagePercents: p.stagePercents || [100, 0, 0],
                stageElapsedSec: p.stageElapsedSec || [0, 0, 0],
                estLabel: p.estLabel || waitEst.estLabel,
                modelLabel: p.modelLabel || modelInfo.displayLabel,
                message: p.message,
                subDetail: p.subDetail || ''
              };
              if (
                state.activeNavTab === 'audio' &&
                state.studioSubTab === 'podcast' &&
                !syncActiveJobBannerDomInPlace(state.jobStatus) &&
                !isPointerInteractionActive &&
                Date.now() >= postPointerClickGraceUntilMs
              ) {
                renderMain();
              }
            }
          });
          // Store clean metadata in localStorage (real WAV audio blob is persisted in IndexedDB)
          const persistableEpisode = {
            ...episode,
            audioUrl:
              typeof episode.audioUrl === 'string' && episode.audioUrl.startsWith('blob:')
                ? null
                : episode.audioUrl
          };
          state.prefs.deletedEpisodeIds = (state.prefs.deletedEpisodeIds || []).filter(
            id => id !== episode.id
          );
          state.prefs.localCustomEpisodes = [
            persistableEpisode,
            ...(state.prefs.localCustomEpisodes || []).filter(e => e.id !== episode.id)
          ].slice(0, 20);
          saveUserPrefs(state.prefs);
          // Collapse transcript by default on newly generated episodes
          state.expandedTranscriptIds.delete(episode.id);
          state.jobStatus = null;
          state.podTopicDraft = '';
          // Present episode cleanly in "Podcast Ready to Play" state with preloaded Stereo WAV!
          await audioController.loadEpisodeReady(episode);
          if (state.activeNavTab === 'audio') renderMain();
          else requestBackgroundRender({ main: true });
        } catch (err) {
          state.jobStatus = {
            active: false,
            kind: 'podcast',
            error: err.message || 'Failed to generate podcast.'
          };
          if (state.activeNavTab === 'audio') renderMain();
          else requestBackgroundRender({ main: true });
          if (err?.code === 'GEMINI_KEY_REQUIRED') {
            document.getElementById('inlineGeminiApiKeyInput')?.focus();
          }
        } finally {
          clearInterval(elapsedTicker);
        }
        break;
      }

      case 'set-analysis-mode': {
        const nextMode = btn.getAttribute('data-analysis-mode') === 'deep' ? 'deep' : 'fast';
        const areaEl = document.getElementById('analysisPromptInput');
        if (areaEl) state.analysisPromptDraft = areaEl.value;
        if (state.prefs.analysisMode !== nextMode) {
          state.prefs.analysisMode = nextMode;
          saveUserPrefs(state.prefs);
        }
        const previewBar = document.querySelector('[data-est-wait-preview="analysis"]');
        if (previewBar) {
          const waitEst = estimateGenerationWait({
            kind: 'analysis',
            mode: nextMode,
            prefs: state.prefs,
            appData: state.appData
          });
          const estEl = previewBar.querySelector('[data-analysis-est-text]');
          if (estEl) estEl.textContent = waitEst.summaryText;
          previewBar.querySelectorAll('[data-action="set-analysis-mode"]').forEach(optBtn => {
            const isSel = optBtn.getAttribute('data-analysis-mode') === nextMode;
            optBtn.classList.toggle('active', isSel);
            optBtn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
          });
          const runLbl = document.querySelector('[data-analysis-run-label]');
          if (runLbl && !state.jobStatus?.active) {
            runLbl.textContent = nextMode === 'deep' ? 'Run Deep Analysis' : 'Run Analysis';
          }
        } else {
          renderMain();
        }
        break;
      }

      case 'run-deep-analysis': {
        const areaEl = document.getElementById('analysisPromptInput');
        if (areaEl) state.analysisPromptDraft = areaEl.value;
        if (!String(state.analysisPromptDraft || '').trim()) {
          state.jobStatus = {
            active: false,
            kind: 'analysis',
            error: 'Please enter an analysis topic or question.'
          };
          renderMain();
          break;
        }
        const startedAtMs = Date.now();
        const analysisMode = state.prefs.analysisMode === 'deep' ? 'deep' : 'fast';
        const waitEst = estimateGenerationWait({
          kind: 'analysis',
          mode: analysisMode,
          prefs: state.prefs,
          appData: state.appData
        });
        const modeLabel = analysisMode === 'deep' ? 'Deep' : 'Fast';
        const elapsedTicker = setInterval(() => {
          const clockEl = document.getElementById('jobElapsedClock');
          if (clockEl) {
            const sec = Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000));
            clockEl.textContent = `Elapsed ${formatTimeMmSs(sec)}`;
          }
        }, 250);
        try {
          state.jobStatus = {
            active: true,
            kind: 'analysis',
            mode: analysisMode,
            phase: 'thinking',
            startedAtMs,
            estLabel: waitEst.estLabel,
            modelLabel: modeLabel,
            message: analysisMode === 'deep' ? 'Running deep analysis…' : 'Analyzing…',
            streamedText: ''
          };
          renderMain();
          const report = await runOnDemandDeepAnalysis({
            prompt: state.analysisPromptDraft,
            category: analysisMode === 'deep' ? 'Custom Deep Dive' : 'Scouting & Cap Analysis',
            mode: analysisMode,
            appData: state.appData,
            prefs: state.prefs,
            onProgress: p => {
              state.jobStatus = {
                active: true,
                kind: 'analysis',
                mode: p.mode || analysisMode,
                phase: p.phase || 'thinking',
                startedAtMs,
                estLabel: p.estLabel || waitEst.estLabel,
                modelLabel: p.modelLabel || modeLabel,
                message: p.message || (analysisMode === 'deep' ? 'Running deep analysis…' : 'Analyzing…'),
                streamedText: typeof p.streamedText === 'string' ? p.streamedText : state.jobStatus?.streamedText || ''
              };
              if (
                state.activeNavTab === 'audio' &&
                state.studioSubTab === 'analysis' &&
                !syncActiveJobBannerDomInPlace(state.jobStatus) &&
                !isPointerInteractionActive &&
                Date.now() >= postPointerClickGraceUntilMs
              ) {
                renderMain();
              }
            }
          });
          const prevStreamOut =
            state.activeNavTab === 'audio' && state.studioSubTab === 'analysis'
              ? document.querySelector('[data-analysis-stream-output]')
              : null;
          const prevStreamTop =
            prevStreamOut && !prevStreamOut.hidden && prevStreamOut.textContent?.trim()
              ? prevStreamOut.getBoundingClientRect().top
              : null;

          state.prefs.deletedAnalysisIds = (state.prefs.deletedAnalysisIds || []).filter(
            id => id !== report.id
          );
          state.prefs.localCustomAnalyses = [
            report,
            ...(state.prefs.localCustomAnalyses || []).filter(a => a.id !== report.id)
          ].slice(0, 25);
          saveUserPrefs(state.prefs);
          state.jobStatus = null;
          state.analysisPromptDraft = '';
          if (state.activeNavTab === 'audio') {
            renderMain();
            // Seamless reading-position handoff: keep the exact paragraph the user was reading
            // anchored at the same screen Y-offset when the live stream transitions into Saved Reports.
            if (prevStreamTop != null && typeof window !== 'undefined' && typeof window.scrollBy === 'function') {
              const newCardBody = document.querySelector(`[data-analysis-card-body="${CSS?.escape ? CSS.escape(report.id) : report.id}"]`);
              if (newCardBody) {
                const newTop = newCardBody.getBoundingClientRect().top;
                const deltaY = newTop - prevStreamTop;
                if (Number.isFinite(deltaY) && Math.abs(deltaY) > 2) {
                  window.scrollBy({ top: deltaY, behavior: 'instant' });
                }
              }
            }
          } else {
            requestBackgroundRender({ main: true });
          }
        } catch (err) {
          state.jobStatus = {
            active: false,
            kind: 'analysis',
            error: err.message || 'Analysis failed.'
          };
          if (state.activeNavTab === 'audio') renderMain();
          else requestBackgroundRender({ main: true });
          if (err?.code === 'GEMINI_KEY_REQUIRED') {
            document.getElementById('inlineGeminiApiKeyInput')?.focus();
          }
        } finally {
          clearInterval(elapsedTicker);
        }
        break;
      }

      case 'toggle-theme':
        state.prefs.theme = state.prefs.theme === 'light' ? 'dark' : 'light';
        applyTheme(state.prefs.theme);
        saveUserPrefs(state.prefs);
        renderSheet();
        break;

      case 'toggle-outlet': {
        const oid = btn.getAttribute('data-outlet-id');
        if (oid) {
          const set = new Set(state.prefs.disabledOutlets || []);
          if (set.has(oid)) set.delete(oid);
          else set.add(oid);
          state.prefs.disabledOutlets = Array.from(set);
          saveUserPrefs(state.prefs);
          renderSheet();
          renderMain();
        }
        break;
      }

      case 'enable-all-reporters':
        state.prefs.disabledReporterIds = [];
        state.prefs.disabledOutlets = [];
        saveUserPrefs(state.prefs);
        renderSheet();
        renderMain();
        break;

      case 'save-group-config': {
        const authEl = document.getElementById('prefAuthorInput');
        const passEl = document.getElementById('prefPasscodeInput');
        const urlEl = document.getElementById('prefWorkerUrlInput');
        const geminiKeyEl = document.getElementById('prefGeminiKeyInput');
        const prevPasscode = String(state.prefs.groupPasscode || '').trim();
        if (authEl) state.prefs.authorName = authEl.value.trim() || 'Josh';
        if (passEl) state.prefs.groupPasscode = passEl.value.trim();
        if (urlEl) state.prefs.workerBaseUrl = urlEl.value.trim();
        const nextPasscode = String(state.prefs.groupPasscode || '').trim();
        let didPublishExplicitKeyChange = false;
        if (geminiKeyEl) {
          const prevKey = String(state.prefs.geminiApiKey || '').trim();
          const nextKey = geminiKeyEl.value.trim();
          if (!nextKey) {
            state.prefs.geminiApiKey = '';
            state.prefs.verifiedGeminiModel = '';
            state.prefs.verifiedFastGeminiModel = '';
            if (prevKey) {
              const cleared = await publishClearedSharedGeminiApiKey({
                updatedAt: state.prefs.geminiApiKeyUpdatedAt || 0,
                syncPasscode: nextPasscode
              });
              state.prefs.geminiApiKeyUpdatedAt = cleared.updatedAt;
              didPublishExplicitKeyChange = true;
            }
          } else {
            let nextModel = nextKey === prevKey ? state.prefs.verifiedGeminiModel || '' : '';
            let nextFastModel = nextKey === prevKey ? state.prefs.verifiedFastGeminiModel || '' : '';
            try {
              const verified = await verifyGeminiApiKey(nextKey, state.prefs.geminiApiBaseUrl);
              nextModel = verified.bestModel || nextModel;
              nextFastModel = verified.fastCascade?.[0] || nextFastModel;
            } catch {
              // Keep user's key saved even if offline or verifying later
            }
            const published = await publishSharedGeminiApiKey({
              apiKey: nextKey,
              verifiedModel: nextModel,
              updatedAt: state.prefs.geminiApiKeyUpdatedAt || 0,
              syncPasscode: nextPasscode
            });
            state.prefs.geminiApiKey = published.apiKey;
            state.prefs.verifiedGeminiModel = published.verifiedModel;
            state.prefs.verifiedFastGeminiModel = nextFastModel;
            state.prefs.geminiApiKeyUpdatedAt = published.updatedAt;
            didPublishExplicitKeyChange = true;
          }
        }
        saveUserPrefs(state.prefs);
        // When an 8+ char E2EE Sync Passcode is newly entered or changed (especially on a fresh isolated
        // iOS Home Screen PWA without a key yet), immediately reconcile against the zero-knowledge cloud vault!
        if (
          isEligibleE2eeSyncPasscode(nextPasscode) &&
          (!didPublishExplicitKeyChange || nextPasscode !== prevPasscode || !state.prefs.geminiApiKey)
        ) {
          await syncSharedGeminiKeyAcrossTeams({ triggerBriefs: false, forceCloudSync: true });
        }
        clearDailyNewsBriefAttemptLock();
        clearDailyMatchupIntelAttemptLock();
        state.geminiKeyNotice = '';
        state.passkeyNotice = '';
        if (state.prefs.geminiApiKey && isPasskeyPrfPotentiallySupported() && !state.prefs.passkeySyncEnabled) {
          state.showPasskeySyncOffer = true;
        }
        if (state.jobStatus?.error) state.jobStatus = null;
        const shared = await fetchSharedWorkerFeed(state.prefs);
        if (shared) state.workerSharedFeed = shared;
        triggerDailyMatchupIntelSync().finally(() => triggerDailyTopNewsBriefSync());
        renderMain();
        btn.innerHTML = `${iconSvg('check', 14)}<span>Saved!</span>`;
        setTimeout(() => {
          if (state.sheetMode === 'settings') requestBackgroundRender({ sheet: true, preserveSheetScroll: true });
        }, 900);
        break;
      }
    }
  });

  // Prevent native full-page reload on iCloud Keychain / Apple Passwords credential forms
  document.addEventListener('submit', e => {
    const form = e.target;
    if (!form || !form.matches) return;
    if (form.matches('[data-inline-gemini-form="true"]')) {
      e.preventDefault();
      form.querySelector('[data-action="save-inline-gemini-key"]')?.click();
    } else if (form.matches('[data-settings-gemini-form="true"]')) {
      e.preventDefault();
      document.querySelector('[data-action="save-group-config"]')?.click();
    }
  });

  // Input & Select Change Listeners
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'rosterSearchInput') {
      state.rosterSearch = t.value;
      renderMain();
    } else if (t.id === 'combineSearchInput') {
      state.combineSearch = t.value;
      renderMain();
    } else if (t.id === 'bigBoardSearchInput') {
      state.bigBoardSearch = t.value;
      syncBigBoardUrlIfActive();
      renderMain();
    } else if (t.id === 'podDurationSlider') {
      const nextMins = Math.max(2, Math.min(20, Number(t.value || 3)));
      state.podDurationMin = nextMins;
      const badgeEl = document.getElementById('podDurationBadge');
      if (badgeEl) badgeEl.textContent = `${nextMins} min`;
      const waitEl = document.querySelector('[data-est-wait-preview="podcast"] span span');
      if (waitEl) {
        const waitEst = estimateGenerationWait({ kind: 'podcast', durationMinutes: nextMins, prefs: state.prefs });
        waitEl.textContent = waitEst.summaryText;
      }
      const genBtnSpan = document.querySelector('[data-action="generate-autopodcast"] span');
      if (genBtnSpan && !state.jobStatus) {
        genBtnSpan.textContent = `Generate ${nextMins}-Min Audio Briefing`;
      }
    } else if (t.id === 'prefPodDurationSlider') {
      const nextDur = Math.max(2, Math.min(20, Number(t.value || 3)));
      state.prefs.defaultPodDurationMin = nextDur;
      state.podDurationMin = nextDur;
      saveUserPrefs(state.prefs);
      const badgeEl = document.getElementById('prefPodDurationBadge');
      if (badgeEl) badgeEl.textContent = `${nextDur} min`;
      if (state.activeNavTab === 'audio') renderMain();
    } else if (t.id === 'podTopicInput') {
      state.podTopicDraft = t.value;
    } else if (t.id === 'analysisPromptInput') {
      state.analysisPromptDraft = t.value;
    } else if (t.id === 'reporterFilterSearchInput') {
      state.reporterSearch = t.value;
      renderSheet();
    } else if (t.id === 'universalSearchInput') {
      state.universalSearchQuery = t.value;
      state.universalSearchForceLiteral = false;
      updateUniversalSearchLiveDom({ resetScroll: true, syncInputValue: false });
    } else if (t.id === 'vsCompareSearchInput') {
      state.sheetCompareState = {
        ...(state.sheetCompareState || {}),
        search: t.value
      };
      renderSheet({ preserveScroll: true });
    }
  });

  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'rosterSortSelect') {
      const nextField = t.value;
      const def = ROSTER_SORT_FIELDS.find(f => f.key === nextField);
      state.rosterSort = nextField;
      if (def) state.rosterSortDir = def.defaultDir;
      renderMain();
    } else if (t.id === 'bigBoardSortSelect') {
      const nextField = t.value;
      const def = BIG_BOARD_SORT_FIELDS.find(f => f.key === nextField);
      state.bigBoardSortField = nextField;
      if (def) state.bigBoardSortDir = def.defaultDir;
      if (nextField === 'consensus' || nextField === 'buzz' || nextField === 'pff') {
        state.bigBoardLens = nextField;
      }
      syncBigBoardUrlIfActive();
      renderMain();
    } else if (t.classList.contains('gm-move-select')) {
      const pid = t.getAttribute('data-player-id');
      const yr = t.getAttribute('data-cap-year') || state.capSelectedYear || '2026';
      if (pid) {
        const curMoves = { ...getCapMovesForYear(yr) };
        if (t.value === 'none') delete curMoves[pid];
        else curMoves[pid] = t.value;
        setCapMovesForYear(yr, curMoves);
        state.capPresetNotice = '';
        saveUserPrefs(state.prefs);
        renderMain();
        triggerSimDeltaPulse('[data-pulse-on-sim]');
      }
    } else if (t.getAttribute('data-action') === 'toggle-pref-bool') {
      const key = t.getAttribute('data-pref-key');
      if (key) {
        state.prefs[key] = Boolean(t.checked);
        saveUserPrefs(state.prefs);
        renderMain();
      }
    } else if (t.getAttribute('data-action') === 'toggle-push-channel') {
      const ch = t.getAttribute('data-push-channel');
      if (ch && ['tier1Breaking', 'dailyBriefReady', 'practiceDowngrades'].includes(ch)) {
        if (!state.prefs.pushAlerts) {
          state.prefs.pushAlerts = {
            enabled: false,
            channels: { tier1Breaking: true, dailyBriefReady: true, practiceDowngrades: false },
            subscribedAt: null,
            endpoint: ''
          };
        }
        state.prefs.pushAlerts.channels = {
          ...(state.prefs.pushAlerts.channels || {}),
          [ch]: Boolean(t.checked)
        };
        saveUserPrefs(state.prefs);
      }
    } else if (t.getAttribute('data-action') === 'select-gamecast-game') {
      const nextId = String(t.value || '').trim();
      if (isNumericEspnGameId(nextId)) {
        state.gamecastGameId = nextId;
        state.gamecastExpandedDrives = new Set();
        state.gamecastPbpQuarter = 'ALL';
        state.gamecastPbpFilter = 'all';
        state.activeGamecastClipKey = '';
        state.gamecastLastSituationFp = '';
        const targetMeta = getActiveGamecastTarget().meta;
        state.gamecastTab = targetMeta?.isLive ? 'pbp' : 'box';
        renderMain();
        ensureGamecastHydratedAndPolling({ forceRefresh: false });
      }
    } else if (t.getAttribute('data-action') === 'toggle-reporter') {
      const rid = t.getAttribute('data-reporter-id');
      if (rid) {
        const set = new Set(state.prefs.disabledReporterIds || []);
        if (t.checked) set.delete(rid);
        else set.add(rid);
        state.prefs.disabledReporterIds = Array.from(set);
        saveUserPrefs(state.prefs);
        renderMain();
      }
    }
  });

  // Persist open/closed Gamecast Play-by-Play drive accordions across 2s live refreshes
  document.addEventListener(
    'toggle',
    e => {
      const el = e.target;
      if (!el || el.tagName !== 'DETAILS') return;
      const driveId = el.getAttribute('data-gamecast-drive-id');
      if (!driveId) return;
      if (!(state.gamecastExpandedDrives instanceof Set)) {
        state.gamecastExpandedDrives = new Set();
      }
      if (el.open) state.gamecastExpandedDrives.add(driveId);
      else state.gamecastExpandedDrives.delete(driveId);
    },
    true
  );

  // HTML5 Drag-and-Drop on Dashboard Cards when Layout Mode is active
  document.addEventListener('dragstart', e => {
    const card = e.target.closest('[data-dashboard-block]');
    if (!card || !state.isCustomizingLayout) return;
    state.draggedBlockId = card.getAttribute('data-dashboard-block');
    card.classList.add('dragging');
  });

  document.addEventListener('dragend', e => {
    const card = e.target.closest('[data-dashboard-block]');
    if (card) card.classList.remove('dragging');
    state.draggedBlockId = null;
  });

  document.addEventListener('dragover', e => {
    if (!state.isCustomizingLayout || !state.draggedBlockId) return;
    const overCard = e.target.closest('[data-dashboard-block]');
    if (overCard) e.preventDefault();
  });

  document.addEventListener('drop', e => {
    if (!state.isCustomizingLayout || !state.draggedBlockId) return;
    const targetCard = e.target.closest('[data-dashboard-block]');
    if (!targetCard) return;
    e.preventDefault();
    const targetId = targetCard.getAttribute('data-dashboard-block');
    reorderBlockBeforeTarget(state.draggedBlockId, targetId);
    state.draggedBlockId = null;
  });

  // Graceful fallback for any dynamic player headshot, team crest, or article photo
  document.addEventListener(
    'error',
    e => {
      const target = e.target;
      if (target && target.tagName === 'IMG') {
        const fallbackSrc = target.getAttribute('data-fallback-src');
        if (fallbackSrc && /^https:\/\//i.test(fallbackSrc) && target.src !== fallbackSrc) {
          target.removeAttribute('data-fallback-src');
          target.src = fallbackSrc;
          return;
        }
        const wrap = target.closest(
          '.player-avatar, .team-logo-wrap, .gc-ldr-avatar, .salient-hero-banner, .rich-feed-media-card, .quoted-post-media-link, .raw-item-thumb, .video-thumb-stage, .beat-podcast-art-wrap, .home-pod-art-item, .tweet-linked-article-media, .ncaa-mini-logo, .gemini-guide-gif-wrap'
        );
        if (wrap) wrap.classList.add('img-error');
        recordFailedImageUrl(target.getAttribute('src'));
      } else if (target && String(target.tagName || '').toLowerCase() === 'image') {
        const curHref = target.getAttribute('href') || '';
        const fallbackSrc = target.getAttribute('data-fallback-src');
        if (fallbackSrc && /^https:\/\//i.test(fallbackSrc) && curHref !== fallbackSrc) {
          target.removeAttribute('data-fallback-src');
          target.setAttribute('href', fallbackSrc);
          return;
        }
        const wrap = target.closest('.epa-quad-node');
        if (wrap) wrap.classList.add('img-error');
        recordFailedImageUrl(curHref);
      }
    },
    true
  );

  // Pull-to-refresh gesture at top of Home & News & Film (mobile ergonomics)
  let ptrStartY = null;
  let ptrDeltaY = 0;
  let ptrArmed = false;
  const ptrEl = document.getElementById('pullRefreshIndicator');
  const ptrLabel = document.getElementById('pullRefreshLabel');

  document.addEventListener(
    'touchstart',
    e => {
      if (
        (state.activeNavTab !== 'home' && state.activeNavTab !== 'news') ||
        state.sheetMode ||
        state.rankModal ||
        window.scrollY > 2 ||
        e.touches.length !== 1
      ) {
        ptrStartY = null;
        return;
      }
      ptrStartY = e.touches[0].clientY;
      ptrDeltaY = 0;
      ptrArmed = false;
    },
    { passive: true }
  );

  document.addEventListener(
    'touchmove',
    e => {
      if (ptrStartY === null || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - ptrStartY;
      if (dy <= 14 || window.scrollY > 2) {
        if (ptrEl && !ptrEl.hidden) ptrEl.hidden = true;
        ptrArmed = false;
        return;
      }
      ptrDeltaY = Math.min(96, dy);
      if (ptrDeltaY >= 24 && ptrEl && ptrLabel) {
        ptrEl.hidden = false;
        ptrArmed = ptrDeltaY >= 60;
        ptrEl.classList.toggle('armed', ptrArmed);
        ptrLabel.textContent = ptrArmed ? 'Release to sync live wire' : 'Pull to sync live wire';
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'touchend',
    () => {
      if (ptrStartY === null) return;
      const shouldSync = ptrArmed && !state.isSyncingWire;
      ptrStartY = null;
      ptrDeltaY = 0;
      ptrArmed = false;
      if (shouldSync && ptrEl && ptrLabel) {
        ptrEl.hidden = false;
        ptrEl.classList.add('armed');
        ptrLabel.textContent = 'Syncing live wire…';
        pollLowLatencyTweetAndInjuryWire(true).finally(() => {
          setTimeout(() => {
            if (ptrEl) {
              ptrEl.hidden = true;
              ptrEl.classList.remove('armed');
            }
          }, 400);
        });
      } else if (ptrEl) {
        ptrEl.hidden = true;
        ptrEl.classList.remove('armed');
      }
    },
    { passive: true }
  );
}

const GAME_LIVE_WIRE_POLL_MS = 8_000; // 8s ultra-low latency during live 49ers game windows
const STANDARD_WIRE_POLL_MS = 25_000; // 25s sub-minute latency year-round

let lastLiveCheckMs = 0;
let lastWirePollMs = 0;
let lastEspnOverlayPollMs = 0;
let wirePollCount = 0;
let isBackgroundSyncing = false;
let isWirePolling = false;
let queuedBackgroundRefresh = null;
let wirePollTimerId = null;
let activeWirePollPromise = null;
let activeWirePollMeta = { manual: false, focusPlayerId: null, startedAtMs: 0 };
let queuedManualSync = null; // { focusPlayerId: string | null }

function hasActivelyPlayingInlineMedia() {
  if (typeof document === 'undefined') return false;
  if (document.querySelector('.video-iframe-wrap iframe')) return true;
  const videos = document.querySelectorAll('.video-iframe-wrap video, .gc-inline-clip-stage video');
  for (const v of videos) {
    if (v.ended) {
      const k = v.getAttribute('data-vid-key');
      if (k) state.activeVideosSet.delete(k);
      continue;
    }
    if (!v.dataset.inlineFailed && !v.error) {
      return true;
    }
  }
  return false;
}

function mergeRuntimeStateIntoUpstreamBundle(prevData, nextData) {
  if (!prevData || !nextData) return nextData;
  // Preserve live in-game play-by-play / boxscore participation snapshots across upstream refreshes
  if (prevData._liveInGameParticipation && !nextData._liveInGameParticipation) {
    nextData._liveInGameParticipation = prevData._liveInGameParticipation;
  }
  if (prevData._liveInGameOppParticipation && !nextData._liveInGameOppParticipation) {
    nextData._liveInGameOppParticipation = prevData._liveInGameOppParticipation;
  }
  // Preserve live runtime tweets/highlights discovered in-browser that aren't yet in upstream JSON
  if (Array.isArray(prevData.news?.rawStream) && Array.isArray(nextData.news?.rawStream)) {
    const runtimeOnly = prevData.news.rawStream.filter(it => it && it.wireSource);
    if (runtimeOnly.length > 0) {
      nextData.news.rawStream = sortNewsWithBreakingPriority(
        filterOutCompletedGameAvailabilityItems(
          dedupeRawStreamAtomically([...runtimeOnly, ...nextData.news.rawStream]),
          nextData
        ),
        Date.now(),
        { appData: nextData }
      );
    }
  }
  // Preserve live-hydrated Roster Moves ledger when an older static upstream bundle reloads
  const prevTxSyncMs = Number(prevData.roster?._liveTxSyncedAtMs || 0);
  const nextRosterUpdatedMs = Date.parse(nextData.roster?.updatedAt || '') || 0;
  if (
    prevTxSyncMs > 0 &&
    prevTxSyncMs > nextRosterUpdatedMs &&
    Array.isArray(prevData.roster?.transactions) &&
    prevData.roster.transactions.length > 0 &&
    nextData.roster
  ) {
    nextData.roster.transactions = prevData.roster.transactions;
    if (Array.isArray(prevData.roster.psElevations)) {
      nextData.roster.psElevations = prevData.roster.psElevations;
    }
    nextData.roster._liveTxSyncedAtMs = prevTxSyncMs;
  }

  // Preserve a newer/non-stale live or KV Daily Brief whenever an older-cycle or non-canonical upstream JSON bundle reloads
  const prevBrief = prevData.news?.dailyTopNewsBrief;
  const nextBrief = nextData.news?.dailyTopNewsBrief;
  if (prevBrief?.generatedAt && nextData.news) {
    const mergedBrief = mergeDailyTopNewsBriefOnUpstreamRefresh(prevBrief, nextBrief, nextData, Date.now());
    if (mergedBrief) {
      nextData.news.dailyTopNewsBrief = mergedBrief;
    }
  }
  const nextLastCompGame = [...(nextData.scheduleMatchup?.schedule || [])]
    .reverse()
    .find(g => g && !g.isByeWeek && g.completed);
  const prevLastCompGame = [...(prevData.scheduleMatchup?.schedule || [])]
    .reverse()
    .find(g => g && !g.isByeWeek && g.completed);
  const nextLastCompWk = Number(nextLastCompGame?.week || 0);
  const prevLastCompWk = Number(prevLastCompGame?.week || 0);
  const sameCompletedWeek = !nextLastCompWk || !prevLastCompWk || nextLastCompWk === prevLastCompWk;

  if (sameCompletedWeek && Array.isArray(prevData._livePlayedPlayerIds) && !nextData._livePlayedPlayerIds) {
    nextData._livePlayedPlayerIds = prevData._livePlayedPlayerIds;
  }
  if (sameCompletedWeek && Array.isArray(prevData._liveDnpPlayerIds) && !nextData._liveDnpPlayerIds) {
    nextData._liveDnpPlayerIds = prevData._liveDnpPlayerIds;
  }
  if (
    prevData.health?._postGameInjurySnapshot &&
    nextData.health &&
    !nextData.health._postGameInjurySnapshot &&
    (!nextLastCompWk || Number(prevData.health._postGameInjurySnapshot.week || 0) === nextLastCompWk)
  ) {
    nextData.health._postGameInjurySnapshot = prevData.health._postGameInjurySnapshot;
  }
  if (
    prevData.health?.postGameInjuryReport &&
    nextData.health &&
    !nextData.health.postGameInjuryReport &&
    (!nextLastCompWk || Number(prevData.health.postGameInjuryReport.week || 0) === nextLastCompWk)
  ) {
    nextData.health.postGameInjuryReport = prevData.health.postGameInjuryReport;
  }
  const prevRecap = prevData.scheduleMatchup?.lastCompletedGameRecap;
  const nextRecap = nextData.scheduleMatchup?.lastCompletedGameRecap;
  if (
    prevRecap &&
    nextData.scheduleMatchup &&
    (!nextRecap || Number(prevRecap.week || 0) > Number(nextRecap.week || 0))
  ) {
    nextData.scheduleMatchup.lastCompletedGameRecap = prevRecap;
  }
  if (
    prevData.liveGameDay &&
    !nextData.liveGameDay &&
    Number(prevData.liveGameDay.week) === Number(nextData.scheduleMatchup?.upcomingMatchup?.week)
  ) {
    nextData.liveGameDay = prevData.liveGameDay;
  }
  const nextOppKey = `${Number(nextData.scheduleMatchup?.upcomingMatchup?.week || 0)}:${String(
    nextData.scheduleMatchup?.upcomingMatchup?.oppAbbr || ''
  ).toUpperCase()}`;
  if (Array.isArray(prevData._oppNewsWire) && prevData._oppNewsWire.length > 0 && prevData._oppNewsWireKey === nextOppKey) {
    nextData._oppNewsWire = prevData._oppNewsWire;
    nextData._oppNewsWireKey = prevData._oppNewsWireKey;
  }
  // Preserve live Gamecast / ESPN in-progress scores strictly for games still in `remainingGames`
  if (
    prevData.seasonal?.playoffPicture?.liveScoresByMatchup &&
    nextData.seasonal?.playoffPicture &&
    !nextData.seasonal.playoffPicture.liveScoresByMatchup
  ) {
    const nextCompletedSet = new Set(
      (nextData.seasonal.playoffPicture.simulatorInputs?.completedGames || [])
        .map(g => (g?.week && g?.away && g?.home ? `${g.week}_${g.away}_${g.home}` : ''))
        .filter(Boolean)
    );
    const filteredLive = {};
    for (const [k, v] of Object.entries(prevData.seasonal.playoffPicture.liveScoresByMatchup)) {
      const canonicalK = v?.week && v?.away && v?.home ? `${v.week}_${v.away}_${v.home}` : k;
      if (nextCompletedSet.has(canonicalK)) continue;
      filteredLive[k] = v;
    }
    if (Object.keys(filteredLive).length > 0) {
      nextData.seasonal.playoffPicture.liveScoresByMatchup = filteredLive;
    }
  }
  // Preserve live/KV AI Matchup Intel across upstream static bundle reloads when still targeting the same matchup
  const prevUm = prevData.scheduleMatchup?.upcomingMatchup;
  const nextUm = nextData.scheduleMatchup?.upcomingMatchup;
  if (
    prevUm?.aiMatchupMeta?.datePt &&
    prevUm.coachingMatchup &&
    !prevUm.coachingMatchup.isDeterministicFallback &&
    Array.isArray(prevUm.keyMatchupsMatrix) &&
    prevUm.keyMatchupsMatrix.length >= 4 &&
    nextUm &&
    Number(prevUm.week || 0) === Number(nextUm.week || 0) &&
    String(prevUm.oppAbbr || '').toUpperCase() === String(nextUm.oppAbbr || '').toUpperCase()
  ) {
    const nextAiDate = String(nextUm.aiMatchupMeta?.datePt || '');
    const prevAiDate = String(prevUm.aiMatchupMeta.datePt || '');
    const activeTeamMerge = getActiveTeamConfig();
    const oppMerge = String(nextUm.oppAbbr || '').toUpperCase();
    const coachMergeTxt = [
      prevUm.coachingMatchup.headline,
      prevUm.coachingMatchup.summary,
      ...(prevUm.coachingMatchup.bullets || [])
    ].join(' ');
    if (
      (!nextAiDate || prevAiDate >= nextAiDate) &&
      !hasCrossTeam49ersLeak(coachMergeTxt, activeTeamMerge, oppMerge) &&
      !hasCrossOpponentCoachLeak(coachMergeTxt, activeTeamMerge, oppMerge)
    ) {
      nextUm.coachingMatchup = prevUm.coachingMatchup;
      nextUm.keyMatchupsMatrix = prevUm.keyMatchupsMatrix;
      nextUm.aiMatchupMeta = prevUm.aiMatchupMeta;
    }
  }
  // Preserve live-hydrated IR Return Outlook across upstream reloads when the incoming bundle lacks one
  if (prevData.health?.irReturnOutlook?.inputHash && nextData.health && !nextData.health.irReturnOutlook?.inputHash) {
    nextData.health.irReturnOutlook = prevData.health.irReturnOutlook;
  }
  // Preserve strictly newer live-hydrated teamStats & powerRankings across older static bundle reloads
  const prevStatsMs = Date.parse(prevData._liveStatsSyncedAt || '') || 0;
  const nextStatsMs = Date.parse(nextData._liveStatsSyncedAt || nextData.meta?.updatedAt || '') || 0;
  if (prevStatsMs > 0 && prevStatsMs > nextStatsMs && prevData.scheduleMatchup && nextData.scheduleMatchup) {
    if (prevData.scheduleMatchup.teamStats) {
      nextData.scheduleMatchup.teamStats = prevData.scheduleMatchup.teamStats;
    }
    if (prevData.scheduleMatchup.powerRankings) {
      nextData.scheduleMatchup.powerRankings = prevData.scheduleMatchup.powerRankings;
    }
    nextData._liveStatsSyncedAt = prevData._liveStatsSyncedAt;
  }
  if (
    prevUm?.isGameInProgress &&
    nextUm &&
    !nextUm.isGameInProgress &&
    String(prevUm.gameId || '') === String(nextUm.gameId || '')
  ) {
    nextUm.sfScore = prevUm.sfScore;
    nextUm.oppScore = prevUm.oppScore;
    nextUm.liveState = prevUm.liveState;
    nextUm.isGameInProgress = prevUm.isGameInProgress;
    if (prevUm.statusDetail) nextUm.statusDetail = prevUm.statusDetail;
  }
  if (
    (Array.isArray(prevData.news?.rawStream) && prevData.news.rawStream.some(it => it && it.wireSource)) ||
    (Array.isArray(nextData._oppNewsWire) && nextData._oppNewsWire.length > 0)
  ) {
    reconcileRosterAndHealthWithNews(nextData);
  }
  return nextData;
}

function hasActiveLeagueNflGame(appData, nowMs = Date.now()) {
  const liveMap = appData?.seasonal?.playoffPicture?.liveScoresByMatchup || null;
  if (liveMap && typeof liveMap === 'object') {
    for (const entry of Object.values(liveMap)) {
      if (entry && (entry.isLive || String(entry.state || '').toLowerCase() === 'in')) {
        return true;
      }
    }
  }
  // Also recognize active NFL game-day windows (Thu/Mon 5:00-9:00 PM PT, Sun 9:30 AM-9:00 PM PT, Sat Dec/Jan)
  try {
    const dt = new Date(nowMs);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      weekday: 'short',
      hour: 'numeric',
      hour12: false
    }).formatToParts(dt);
    const wd = parts.find(p => p.type === 'weekday')?.value || '';
    const hr = Number(parts.find(p => p.type === 'hour')?.value || 0);
    if (wd === 'Sun' && hr >= 9 && hr <= 21) return true;
    if ((wd === 'Thu' || wd === 'Mon') && hr >= 17 && hr <= 21) return true;
  } catch {
    // ignore Intl edge cases
  }
  return false;
}

async function executeSingleWirePollPass({ manual = false, forceFresh = false, focusPlayerId = null } = {}) {
  if (!state.appData) return;
  const gameLive = is49ersGameLiveWindow(state.appData);
  const gameCtx = resolveGameNewsContext(state.appData, Date.now());
  wirePollCount += 1;
  const nowMs = Date.now();
  const viewingHealthSurface =
    (state.activeNavTab === 'season' && (state.seasonSubTab === 'health' || state.seasonSubTab === 'matchup')) ||
    state.sheetMode === 'player';
  const viewingPlayoffsSurface =
    state.activeNavTab === 'season' && state.seasonSubTab === 'playoffs';
  const leagueGameLive = viewingPlayoffsSurface && hasActiveLeagueNflGame(state.appData, nowMs);
  // Enforce balanced ESPN overlay cadence (24s during live 49ers game, 30s immediate post-game or
  // active NFL league-wide game window on Playoffs tab, 45s health/matchup/playoffs, 60s standard)
  const minEspnIntervalMs = gameLive
    ? 24_000
    : gameCtx.postGameImmediate || leagueGameLive
      ? 30_000
      : viewingHealthSurface || viewingPlayoffsSurface
        ? 45_000
        : 60_000;
  const shouldCheckEspn =
    manual ||
    forceFresh ||
    lastEspnOverlayPollMs === 0 ||
    nowMs - lastEspnOverlayPollMs >= minEspnIntervalMs;

  // Serialize `hydrateLiveEspnOverlay` BEFORE `hydrateLiveMultiSourceBeatWire` when due so `_livePlayedPlayerIds`,
  // `completed = true`, and `upcomingMatchup.week` advance atomically with zero concurrent mutation!
  // Pass `skipPostReconcile: true` because `hydrateLiveMultiSourceBeatWire` runs immediately next and reconciles once.
  const espnChanged = shouldCheckEspn
    ? await hydrateLiveEspnOverlay(state.appData, {
        skipPostReconcile: true,
        forceOfficialRefresh: Boolean(manual || forceFresh)
      })
    : false;
  if (shouldCheckEspn) lastEspnOverlayPollMs = Date.now();
  const wireResult = await hydrateLiveMultiSourceBeatWire(state.appData, {
    isGameLive: gameLive || Boolean(gameCtx.postGameImmediate),
    workerBaseUrl: state.prefs?.workerBaseUrl || '',
    focusPlayerId,
    manual,
    bypassCooldowns: Boolean(manual || forceFresh)
  });
  const addedTweets = Number(wireResult?.totalAdded || 0);
  const gameDayChanged = Boolean(wireResult?.gameDayChanged);
  state.lastWireSourceCounts = wireResult?.bySource || null;

  state.lastWireSyncAt = new Date().toISOString();
  lastWirePollMs = Date.now();
  if (state.appData) {
    state.appData._awaitingInitialLiveWireSync = false;
    syncHealthDeltaSnapshots(state.appData);
    if (addedTweets > 0 || espnChanged) {
      persistLiveBootSnapshot(state.appData);
    }
  }

  const briefChanged = hydrateCachedDailyTopNewsBrief(state.appData);
  const matchupChanged = hydrateCachedDailyMatchupIntel(state.appData);

  // Only invalidate Monte Carlo simulation caches when standings/schedule/scores actually mutated (`espnChanged`)
  if (espnChanged) {
    pruneStalePlayoffOverrides(state.appData);
    invalidateMonteCarloCaches();
  }
  renderHeader();

  const activeTag = document.activeElement?.tagName;
  const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
  const hasPlayingIframe = hasActivelyPlayingInlineMedia();

  if (
    (manual || addedTweets > 0 || espnChanged || briefChanged || matchupChanged || gameDayChanged) &&
    !isTyping &&
    !hasPlayingIframe &&
    !state.jobStatus?.active
  ) {
    requestBackgroundRender({
      main: true,
      sheet: state.sheetMode === 'player',
      preserveSheetScroll: true,
      forceNewsApply: Boolean(manual)
    });
  } else if (state.sheetMode === 'player') {
    syncLiveWireButtonsDom();
  }

  if (shouldTriggerDailyTopNewsBriefRefresh(state.appData, state.prefs)) {
    triggerDailyTopNewsBriefSync();
  }
  if (shouldTriggerDailyMatchupIntelRefresh(state.appData, state.prefs)) {
    triggerDailyMatchupIntelSync();
  }
}

async function pollLowLatencyTweetAndInjuryWire(manual = false, { forceFresh = false } = {}) {
  if (!state.appData) return;
  const requestedFocusPlayerId =
    state.sheetMode === 'player' && !state.sheetRemoteContext && state.sheetPlayerId
      ? String(state.sheetPlayerId)
      : null;

  if (isBackgroundSyncing) {
    if (manual) {
      state.isSyncingWire = true;
      queuedManualSync = {
        focusPlayerId: requestedFocusPlayerId || queuedManualSync?.focusPlayerId || null
      };
      syncLiveWireButtonsDom();
    }
    return;
  }

  // Coalesce furious manual clicks & background-poll overlaps safely with zero race conditions
  if (isWirePolling && activeWirePollPromise) {
    if (!manual) return activeWirePollPromise;
    state.isSyncingWire = true;
    syncLiveWireButtonsDom();
    const sameManualPassJustStarted =
      activeWirePollMeta.manual &&
      activeWirePollMeta.focusPlayerId === requestedFocusPlayerId &&
      Date.now() - activeWirePollMeta.startedAtMs < 650;
    if (!sameManualPassJustStarted) {
      queuedManualSync = {
        focusPlayerId: requestedFocusPlayerId || queuedManualSync?.focusPlayerId || null
      };
    }
    return activeWirePollPromise;
  }

  isWirePolling = true;
  if (manual) {
    state.isSyncingWire = true;
    syncLiveWireButtonsDom();
  }

  activeWirePollMeta = {
    manual,
    focusPlayerId: requestedFocusPlayerId,
    startedAtMs: Date.now()
  };

  activeWirePollPromise = (async () => {
    try {
      await executeSingleWirePollPass({
        manual,
        forceFresh,
        focusPlayerId: requestedFocusPlayerId
      });

      while (queuedManualSync && state.appData) {
        const nextReq = queuedManualSync;
        queuedManualSync = null;
        const effectiveFocus =
          nextReq.focusPlayerId ||
          (state.sheetMode === 'player' && !state.sheetRemoteContext && state.sheetPlayerId
            ? String(state.sheetPlayerId)
            : null);
        activeWirePollMeta = {
          manual: true,
          focusPlayerId: effectiveFocus,
          startedAtMs: Date.now()
        };
        await executeSingleWirePollPass({
          manual: true,
          focusPlayerId: effectiveFocus
        });
      }
    } catch {
      // Offline or transient network blip; keep serving existing cached state cleanly
    } finally {
      queuedManualSync = null;
      state.isSyncingWire = false;
      isWirePolling = false;
      activeWirePollPromise = null;
      syncLiveWireButtonsDom();
      if (queuedBackgroundRefresh && state.appData && !isBackgroundSyncing) {
        const pendingBg = queuedBackgroundRefresh;
        queuedBackgroundRefresh = null;
        refreshLiveFeedsInBackground(Boolean(pendingBg.forceFull));
      }
    }
  })();

  return activeWirePollPromise;
}

function stopAdaptiveSubMinuteWireLoop() {
  if (wirePollTimerId) {
    clearTimeout(wirePollTimerId);
    wirePollTimerId = null;
  }
}

function scheduleAdaptiveSubMinuteWireLoop() {
  stopAdaptiveSubMinuteWireLoop();
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  const nextIntervalMs = is49ersGameLiveWindow(state.appData)
    ? GAME_LIVE_WIRE_POLL_MS
    : STANDARD_WIRE_POLL_MS;

  wirePollTimerId = setTimeout(async () => {
    wirePollTimerId = null;
    if (document.visibilityState === 'visible') {
      await pollLowLatencyTweetAndInjuryWire(false);
      scheduleAdaptiveSubMinuteWireLoop();
    }
  }, nextIntervalMs);
}

async function refreshLiveFeedsInBackground(forceFull = false, { forceFresh = false } = {}) {
  if (!state.appData) return;
  if (isWirePolling) {
    queuedBackgroundRefresh = {
      forceFull: Boolean(forceFull || queuedBackgroundRefresh?.forceFull)
    };
    return;
  }
  if (isBackgroundSyncing) return;
  isBackgroundSyncing = true;
  try {
    let hasNewUpstreamData = false;
    const upstreamAnchorIso =
      state.appData.meta?._upstreamUpdatedAt || state.appData.meta?.updatedAt || '';

    const triggerQuietPaint = ({ affectedTabs = null } = {}) => {
      renderHeader();
      syncNavUnreadBadge();
      if (
        Array.isArray(affectedTabs) &&
        !affectedTabs.includes(state.activeNavTab) &&
        !state.sheetMode
      ) {
        return;
      }
      const curTag = document.activeElement?.tagName;
      const curTyping = curTag === 'INPUT' || curTag === 'TEXTAREA';
      if (!curTyping && !hasActivelyPlayingInlineMedia() && !state.jobStatus?.active) {
        requestBackgroundRender({
          main: !Array.isArray(affectedTabs) || affectedTabs.includes(state.activeNavTab),
          sheet: Boolean(state.sheetMode),
          preserveSheetScroll: true
        });
      }
    };

    // Wave 1A (Fast Lightweight Core): Fetch ESPN live scores/health/opponent-health & upstream `meta.json`
    // FIRST so Wave 1A finishes fast without contending against 60+ Bluesky/ESPN-player/podcast sockets!
    const bgGameCtx = resolveGameNewsContext(state.appData, Date.now());
    const espnAppDataRef = state.appData;
    const espnPromise = hydrateLiveEspnOverlay(espnAppDataRef, {
      skipPostReconcile: false,
      forceOfficialRefresh: Boolean(forceFull || forceFresh),
      deferRootingGuideRefresh: true,
      onRootingGuideReady: () => {
        if (state.appData !== espnAppDataRef) return;
        invalidateMonteCarloCaches();
        schedulePersistLiveBootSnapshotIdle(state.appData);
        if (state.activeNavTab === 'season' && state.seasonSubTab === 'playoffs') {
          triggerQuietPaint({ affectedTabs: ['season'] });
        }
      }
    }).catch(() => false);
    const upstreamPromise = (forceFull
      ? loadAll49ersData()
      : fetchFresherUpstreamData(upstreamAnchorIso)
    ).catch(() => null);

    // Flush Wave 1A (Health, Opponent Health, Matchup, Records, Playoffs) IMMEDIATELY (~0.6-1.2s)
    // and yield to main thread before starting heavy Wave 2 multi-channel wire/podcast/stats hydration!
    const espnMutated = await espnPromise;
    lastEspnOverlayPollMs = Date.now();
    if (espnMutated) {
      await yieldToMainThread();
      // Re-apply cached AI Matchup Intel immediately after Wave 1A week/opponent advancement (prevents boilerplate flash!)
      hydrateCachedDailyMatchupIntel(state.appData);
      syncHealthDeltaSnapshots(state.appData);
      pruneStalePlayoffOverrides(state.appData);
      invalidateMonteCarloCaches();
      schedulePersistLiveBootSnapshotIdle(state.appData);
      state.seasonState = evaluateSeasonState({
        now: new Date(),
        calendar: state.appData.meta?.calendar,
        teamStatus: state.appData.meta?.teamStatus
      });
      triggerQuietPaint();
      // Fast 0-credit Shared Worker KV check for the newly resolved active week/opponent (no waiting for Wave 2!)
      triggerFastSharedKvMatchupHydration();

      // If live ESPN overlay just detected kickoff while the user is on Gamecast, immediately upgrade Gamecast from `pre` -> `in`
      if (
        state.activeNavTab === 'season' &&
        state.seasonSubTab === 'gamecast' &&
        isActiveLiveGamePresent(state.appData)
      ) {
        const { gameId: liveGcId } = getActiveGamecastTarget();
        const curGcModel = liveGcId ? state.gamecastModelsById.get(liveGcId) || getCachedGamecastModel(liveGcId) : null;
        if (!curGcModel || curGcModel.isPre || !gamecastPollTimerId) {
          ensureGamecastHydratedAndPolling({ forceRefresh: true });
        }
      }
    }

    // Wave 2 (Staggered after Wave 1A): Kick off 7-channel beat wire, podcasts, and live stats/power rankings
    // after yielding to the browser so initial taps on Game & Season / News / Roster ALWAYS land instantly!
    await yieldToMainThread();
    const podsPromise = hydrateLive49ersPodcasts(state.appData).catch(() => false);
    const wireAppDataRef = state.appData;
    const wirePromise = hydrateLiveMultiSourceBeatWire(wireAppDataRef, {
      isGameLive: is49ersGameLiveWindow(wireAppDataRef) || Boolean(bgGameCtx.postGameImmediate),
      workerBaseUrl: state.prefs?.workerBaseUrl || '',
      bypassCooldowns: Boolean(forceFull || forceFresh),
      onHealthAligned: () => {
        if (state.appData !== wireAppDataRef) return;
        // Repaint Health/Matchup immediately once wire reconciliation finishes — do not stall
        // waiting on `hydrateLiveIrReturnOutlook`, `podsPromise`, or `upstreamPromise`!
        syncHealthDeltaSnapshots(state.appData);
        invalidateMonteCarloCaches();
        schedulePersistLiveBootSnapshotIdle(state.appData);
        hasNewUpstreamData = true;
        if (
          state.activeNavTab === 'home' ||
          (state.activeNavTab === 'season' &&
            (state.seasonSubTab === 'health' || state.seasonSubTab === 'matchup' || state.seasonSubTab === 'playoffs')) ||
          state.sheetMode === 'player'
        ) {
          triggerQuietPaint({ affectedTabs: ['home', 'season'] });
        }
      }
    }).catch(() => ({ totalAdded: 0, gameDayChanged: false, bySource: null }));

    const liveStatsAppDataRef = state.appData;
    const statsPromise = hydrateLiveStatsAndRankingsOverlay(liveStatsAppDataRef, {
      force: Boolean(forceFull),
      workerBaseUrl: state.prefs?.workerBaseUrl || '',
      standingsByAbbr: liveStatsAppDataRef?._liveStandingsMap || null,
      prefs: state.prefs
    })
      .then(statsRes => {
        if (!statsRes?.changed || state.appData !== liveStatsAppDataRef) return;
        invalidateMonteCarloCaches();
        schedulePersistLiveBootSnapshotIdle(state.appData);
        triggerQuietPaint({ affectedTabs: ['home', 'season'] });
      })
      .catch(() => {})
      .finally(() => {
        if (initialLiveStatsPromise === statsPromise) {
          initialLiveStatsPromise = null;
        }
      });
    initialLiveStatsPromise = statsPromise;

    const [fresherBundle, podsMutated, wireResult] = await Promise.all([
      upstreamPromise,
      podsPromise,
      wirePromise
    ]);

    if (fresherBundle) {
      await yieldToMainThread();
      state.appData = mergeRuntimeStateIntoUpstreamBundle(state.appData, fresherBundle);
      hydrateCachedDailyMatchupIntel(state.appData);
      hydrateCachedDailyTopNewsBrief(state.appData);
      invalidateMonteCarloCaches();
      // Re-apply live ESPN overlay onto the newly merged upstream bundle so fresher static files never regress live health/scores
      await hydrateLiveEspnOverlay(state.appData, {
        skipPostReconcile: false,
        forceOfficialRefresh: false
      }).catch(() => false);
      // Re-apply cached AI Matchup Intel & Daily Brief AFTER `hydrateLiveEspnOverlay` (which may advance the week and reset coachingMatchup!)
      hydrateCachedDailyMatchupIntel(state.appData);
      hydrateCachedDailyTopNewsBrief(state.appData);
      triggerFastSharedKvMatchupHydration();
      hasNewUpstreamData = true;
    }

    const addedLivePosts = Number(wireResult?.totalAdded || 0);
    const gameDayChanged = Boolean(wireResult?.gameDayChanged);
    state.lastWireSourceCounts = wireResult?.bySource || null;
    state.lastWireSyncAt = new Date().toISOString();
    lastWirePollMs = Date.now();
    state.appData._awaitingInitialLiveWireSync = false;
    await yieldToMainThread();
    syncHealthDeltaSnapshots(state.appData);
    if (espnMutated || addedLivePosts > 0 || hasNewUpstreamData || gameDayChanged) {
      schedulePersistLiveBootSnapshotIdle(state.appData);
    }

    const briefHydratedChanged = hydrateCachedDailyTopNewsBrief(state.appData);
    const anyWave2Delta = addedLivePosts > 0 || podsMutated || briefHydratedChanged || gameDayChanged;
    if (anyWave2Delta) {
      hasNewUpstreamData = true;
    }

    state.seasonState = evaluateSeasonState({
      now: new Date(),
      calendar: state.appData.meta?.calendar,
      teamStatus: state.appData.meta?.teamStatus
    });

    if (hasNewUpstreamData) {
      // Avoid interrupting unrelated tabs (e.g. Game & Season / Roster & Cap) when only news or podcasts updated
      let affectedTabs = null;
      if (!fresherBundle && !gameDayChanged) {
        const tabSet = new Set();
        if (addedLivePosts > 0 || briefHydratedChanged) {
          tabSet.add('home');
          tabSet.add('news');
          if (state.seasonSubTab === 'health' || state.seasonSubTab === 'matchup') tabSet.add('season');
        }
        if (podsMutated) {
          tabSet.add('home');
          tabSet.add('audio');
        }
        if (tabSet.size > 0) affectedTabs = [...tabSet];
      }
      triggerQuietPaint({ affectedTabs });
    } else {
      renderHeader();
    }

    if (shouldTriggerDailyTopNewsBriefRefresh(state.appData, state.prefs)) {
      triggerDailyTopNewsBriefSync();
    }
    if (shouldTriggerDailyMatchupIntelRefresh(state.appData, state.prefs)) {
      triggerDailyMatchupIntelSync();
    }

    // Ensure parallel live stats promise settles cleanly without blocking Wave 1/2 paints
    void statsPromise;

    lastLiveCheckMs = Date.now();
  } catch {
    // Offline or transient network blip; keep serving existing cached state cleanly
  } finally {
    if (state.appData) {
      state.appData._awaitingInitialLiveWireSync = false;
    }
    isBackgroundSyncing = false;
    if (queuedManualSync && state.appData) {
      const pendingFocus = queuedManualSync.focusPlayerId;
      queuedManualSync = null;
      if (pendingFocus && state.sheetMode === 'player' && !state.sheetRemoteContext) {
        state.sheetPlayerId = pendingFocus;
      }
      pollLowLatencyTweetAndInjuryWire(true);
    } else {
      state.isSyncingWire = false;
      syncLiveWireButtonsDom();
    }
  }
}

async function handleIncomingSharedLink(locationLike = window.location, { isInitialBoot = false } = {}) {
  try {
    if (!isInitialBoot) {
      const incomingRoute = parseIncomingDeepLinkRoute(locationLike?.search || '');
      if (incomingRoute.hasRoute) {
        const applied = applyDeepLinkRouteToState(incomingRoute, { openPlayerSheet: true });
        if (applied) {
          renderNavTabs();
          renderHeader();
          renderMain();
          if (state.sheetMode) renderSheet();
          if (state.activeNavTab === 'season' && state.seasonSubTab === 'gamecast') {
            ensureGamecastHydratedAndPolling({ forceRefresh: false });
          }
        }
      }
    }
  } catch {}

  const bbParams = parseBigBoardUrlParams(locationLike?.search || '');
  if (bbParams.hasBigBoardParams) {
    state.bigBoardLens = bbParams.lens;
    state.bigBoardSortField = bbParams.sortField;
    state.bigBoardSortDir = bbParams.sortDir;
    state.bigBoardPositions = bbParams.positions || [];
    state.bigBoardPosFilter = bbParams.posGroup || 'ALL';
    state.bigBoardRange = bbParams.range || 'all';
    state.bigBoardAgreement = bbParams.agreement || 'all';
    state.bigBoardRankedOnly = Boolean(bbParams.rankedOnly);
    state.bigBoardSearch = bbParams.search || '';
    if (bbParams.openDraftTab && !(isInitialBoot && userNavigatedSinceBoot)) {
      state.activeNavTab = 'season';
      state.seasonSubTab = 'draft_prep';
    }
    if (!(isInitialBoot && userNavigatedSinceBoot)) {
      renderMain();
    }
  }

  const sharedRoute = await extractIncomingSharedRoute(locationLike);
  if (!sharedRoute) return bbParams.hasBigBoardParams;
  if (isInitialBoot && userNavigatedSinceBoot) return false;

  if (sharedRoute.type === 'podcast') {
    state.activeNavTab = 'audio';
    state.studioSubTab = 'podcast';
    window.scrollTo({ top: 0, behavior: 'instant' });

    if (sharedRoute.id) {
      state.prefs.deletedEpisodeIds = (state.prefs.deletedEpisodeIds || []).filter(
        id => id !== sharedRoute.id
      );
    }

    if (sharedRoute.episode?._sharedVoiceKey && sharedRoute.id) {
      inMemorySharedVoiceKeys.set(sharedRoute.id, sharedRoute.episode._sharedVoiceKey);
    }

    let targetEp = getAllEpisodes().find(ep => ep.id === sharedRoute.id) || null;
    let readyEpisode = null;
    if (!targetEp && sharedRoute.episode) {
      targetEp = sharedRoute.episode;
      readyEpisode = targetEp;
      const { _sharedVoiceKey: _omitRelay, ...persistableSharedEp } = targetEp;
      state.prefs.localCustomEpisodes = [
        persistableSharedEp,
        ...(state.prefs.localCustomEpisodes || []).filter(e => e.id !== targetEp.id)
      ].slice(0, 20);
      saveUserPrefs(state.prefs);
    } else if (targetEp) {
      readyEpisode = sharedRoute.episode?.isSharedImport
        ? {
            ...targetEp,
            isSharedImport: true,
            ...(sharedRoute.episode._sharedVoiceKey
              ? { _sharedVoiceKey: sharedRoute.episode._sharedVoiceKey }
              : {})
          }
        : targetEp;
      saveUserPrefs(state.prefs);
    }

    requestBackgroundRender({ main: true });
    if (readyEpisode) {
      state.expandedTranscriptIds.delete(readyEpisode.id);
      if (state.sharedAudioPrep && state.sharedAudioPrep.episodeId !== readyEpisode.id) {
        state.sharedAudioPrep = null;
      }
      await audioController.loadEpisodeReady(readyEpisode);
      if (state.activeNavTab === 'audio' && state.studioSubTab === 'podcast') {
        requestBackgroundRender({ main: true });
      }
    }
    return true;
  }

  if (sharedRoute.type === 'analysis') {
    state.activeNavTab = 'audio';
    state.studioSubTab = 'analysis';
    window.scrollTo({ top: 0, behavior: 'instant' });

    if (sharedRoute.id) {
      state.prefs.deletedAnalysisIds = (state.prefs.deletedAnalysisIds || []).filter(
        id => id !== sharedRoute.id
      );
    }

    let targetReport = getAllAnalyses().find(a => a.id === sharedRoute.id) || null;
    if (!targetReport && sharedRoute.analysis) {
      targetReport = sharedRoute.analysis;
      state.prefs.localCustomAnalyses = [
        targetReport,
        ...(state.prefs.localCustomAnalyses || []).filter(a => a.id !== targetReport.id)
      ].slice(0, 25);
    }
    state.sharedAnalysisHighlightId = targetReport?.id || sharedRoute.id || null;
    saveUserPrefs(state.prefs);
    requestBackgroundRender({ main: true });
    return true;
  }

  return false;
}

function syncSharedAudioPrepDomInPlace(prep) {
  if (!prep?.active) return false;
  const box = document.querySelector('[data-shared-audio-prep="active"]');
  if (!box) return false;

  const pct = Math.max(8, Math.min(99, Math.round(Number(prep.percent || 12))));
  const barEl = box.querySelector('[data-shared-prep-bar]');
  if (barEl) barEl.style.width = `${pct}%`;

  const pctBadge = box.querySelector('[data-shared-prep-pct]');
  if (pctBadge) pctBadge.textContent = `${pct}%`;

  const msgEl = box.querySelector('[data-shared-prep-message]');
  if (msgEl && prep.message) msgEl.textContent = prep.message;

  const subEl = box.querySelector('[data-shared-prep-subdetail]');
  if (subEl && !state.audioState?.isAutoPlayQueued && prep.subDetail) {
    subEl.textContent = prep.subDetail;
  }
  return true;
}

function patchStreamingMarkdownDom(outEl, renderedHtml) {
  if (!outEl) return;
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    outEl.innerHTML = renderedHtml;
    return;
  }
  const tpl = document.createElement('template');
  tpl.innerHTML = renderedHtml;
  const nextNodes = Array.from(tpl.content.childNodes);
  const prevNodes = Array.from(outEl.childNodes);

  // Preserve unchanged leading blocks in place so streaming NEVER causes DOM teardown,
  // scroll jumps, or lost text selection while the user reads from the top at their own pace.
  let idx = 0;
  const commonLen = Math.min(prevNodes.length, nextNodes.length);
  while (idx < commonLen) {
    const prevNode = prevNodes[idx];
    const nextNode = nextNodes[idx];
    const sameElement =
      prevNode.nodeType === 1 &&
      nextNode.nodeType === 1 &&
      prevNode.tagName === nextNode.tagName &&
      prevNode.outerHTML === nextNode.outerHTML;
    const sameText =
      prevNode.nodeType === 3 &&
      nextNode.nodeType === 3 &&
      prevNode.textContent === nextNode.textContent;
    if (!sameElement && !sameText) break;
    idx++;
  }

  // Update the actively-streaming trailing block in place or replace divergent tail nodes
  for (let i = prevNodes.length - 1; i >= idx; i--) {
    outEl.removeChild(prevNodes[i]);
  }
  for (let i = idx; i < nextNodes.length; i++) {
    outEl.appendChild(nextNodes[i]);
  }
}

function syncActiveJobBannerDomInPlace(jobStatus) {
  if (!jobStatus?.active) return false;
  const banner = document.querySelector('[data-job-progress="active"]');
  if (!banner) return false;

  // Fast lightweight streaming analysis box (zero multi-stage wait bars)
  if (banner.hasAttribute('data-analysis-stream-box')) {
    const msgEl = banner.querySelector('[data-analysis-live-msg]');
    if (msgEl && jobStatus.message) {
      msgEl.textContent = jobStatus.message;
    }
    const streamed = String(jobStatus.streamedText || '');
    const hasText = streamed.trim().length > 0;
    const shimmerEl = banner.querySelector('[data-analysis-shimmer]');
    if (shimmerEl) shimmerEl.hidden = hasText;
    const outEl = banner.querySelector('[data-analysis-stream-output]');
    if (outEl) {
      const wasHidden = outEl.hidden;
      outEl.hidden = !hasText;
      if (hasText) {
        const prevWinY = typeof window !== 'undefined' ? window.scrollY : 0;
        const prevOutScrollTop = outEl.scrollTop;
        patchStreamingMarkdownDom(outEl, renderMarkdownSafe(streamed));
        // Never jump to the bottom! Keep top anchored on first token, and strictly follow
        // the user's own scroll position as additional text populates below.
        if (wasHidden && !outEl.dataset.streamAnchoredTop) {
          outEl.dataset.streamAnchoredTop = '1';
          const rect = banner.getBoundingClientRect?.();
          const vh = typeof window !== 'undefined' ? window.innerHeight || 800 : 800;
          if (rect && (rect.top < 0 || rect.top > vh - 120)) {
            banner.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
          }
        } else {
          if (outEl.scrollTop !== prevOutScrollTop) {
            outEl.scrollTop = prevOutScrollTop;
          }
          if (typeof window !== 'undefined' && Math.abs(window.scrollY - prevWinY) > 4) {
            window.scrollTo({ top: prevWinY, behavior: 'instant' });
          }
        }
      }
    }
    return true;
  }

  const overallFill = banner.querySelector('.job-progress-fill');
  if (overallFill) {
    const pct = Math.max(8, Math.min(99, Number(jobStatus.percent || 12)));
    overallFill.style.width = `${pct}%`;
  }
  const stepEl = banner.querySelector('.job-progress-step');
  if (stepEl && jobStatus.message) {
    stepEl.textContent = jobStatus.message;
  }
  const subEl = banner.querySelector('.job-progress-subdetail');
  if (subEl && jobStatus.subDetail) {
    subEl.textContent = jobStatus.subDetail;
  }

  const activeStep = Math.max(1, Math.min(3, Number(jobStatus.stepIdx || 1)));
  const stagePcts = Array.isArray(jobStatus.stagePercents) ? jobStatus.stagePercents : [];
  const stageSecs = Array.isArray(jobStatus.stageElapsedSec) ? jobStatus.stageElapsedSec : [];

  for (let s = 1; s <= 3; s++) {
    const rowEl = banner.querySelector(`[data-pipeline-step="${s}"]`);
    const barEl = banner.querySelector(`[data-stage-bar="${s}"]`);
    const statusEl = banner.querySelector(`[data-stage-status="${s}"]`);
    const iconEl = rowEl?.querySelector('.stage-step-icon');
    const secVal = Math.max(0, Math.floor(Number(stageSecs[s - 1] || 0)));
    const stepState = s < activeStep ? 'done' : s === activeStep ? 'current' : 'pending';
    if (rowEl) {
      rowEl.classList.remove('done', 'current', 'pending');
      rowEl.classList.add(stepState);
      rowEl.setAttribute('data-step-state', stepState);
    }
    if (iconEl) {
      iconEl.classList.remove('done', 'current', 'pending');
      iconEl.classList.add(stepState);
      if (stepState === 'done') {
        iconEl.innerHTML = iconSvg('check', 11);
      } else if (stepState === 'current') {
        iconEl.textContent = '';
      } else {
        iconEl.textContent = String(s);
      }
    }
    if (s < activeStep) {
      if (barEl) barEl.style.width = '100%';
      if (statusEl) statusEl.textContent = secVal > 0 ? `Done · ${secVal}s` : 'Done';
    } else if (s === activeStep) {
      const curPct = Math.max(8, Math.min(99, Math.round(Number(stagePcts[s - 1] || 12))));
      if (barEl) barEl.style.width = `${curPct}%`;
      if (statusEl) statusEl.textContent = `In progress · ${secVal}s`;
    } else {
      if (barEl) barEl.style.width = '0%';
      if (statusEl) statusEl.textContent = 'Queued';
    }
  }
  return true;
}

let isBootingAppData = false;
let hasCompletedBootLifecycle = false;
let bootRetryTimerId = null;
let bootFailureCount = 0;

function renderFeedLoadErrorState(err, { isRetrying = false } = {}) {
  const subStatus = document.getElementById('headerSubStatus');
  if (subStatus) {
    subStatus.innerHTML = isRetrying
      ? '<span class="header-live-sync"><span class="live-pulse-dot" aria-hidden="true"></span><span>Reconnecting…</span></span>'
      : '<span class="header-live-sync"><span class="live-pulse-dot is-error" aria-hidden="true"></span><span>Offline • Tap Retry</span></span>';
  }
  const mainEl = document.getElementById('mainView');
  if (!mainEl) return;
  const rawMsg = String(err?.message || 'Network connection interrupted');
  const friendlyDetail = /load failed|failed to fetch|networkerror|abort/i.test(rawMsg)
    ? 'Network connection dropped while loading feeds. The app will reconnect automatically as soon as signal returns, or tap Retry below.'
    : rawMsg;
  mainEl.innerHTML = `
    <div class="card" data-feed-error-card="true">
      <div class="card-eyebrow" style="color:var(--crimson)">Feed Connection Interrupted</div>
      <h2 class="card-title">Reconnecting ${esc(ACTIVE_TEAM.nickname)} Data Feeds</h2>
      <p style="font-size:13px;color:var(--text-secondary);margin:6px 0 12px">${esc(friendlyDetail)}</p>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn-primary" data-action="retry-load-feeds" ${isRetrying ? 'disabled' : ''}>
          ${iconSvg(isRetrying ? 'loader' : 'reset', 14, isRetrying ? 'btn-spin-icon' : '')}
          <span>${isRetrying ? 'Reconnecting…' : 'Retry Loading Feeds'}</span>
        </button>
      </div>
    </div>
  `;
}

async function bootOrRecoverAppData({ manual = false } = {}) {
  if (isBootingAppData || state.appData) return Boolean(state.appData);
  isBootingAppData = true;
  if (bootRetryTimerId) {
    clearTimeout(bootRetryTimerId);
    bootRetryTimerId = null;
  }
  if (manual && bootFailureCount > 0) {
    renderFeedLoadErrorState(null, { isRetrying: true });
  }

  try {
    state.appData = await loadAll49ersData();
    const effectiveFreshAnchorIso =
      state.appData?._liveBootSnapshotSavedAt || state.appData?.meta?.updatedAt || '';
    const upstreamAgeMs = effectiveFreshAnchorIso
      ? Date.now() - Date.parse(effectiveFreshAnchorIso)
      : Infinity;
    if (
      !Number.isFinite(upstreamAgeMs) ||
      upstreamAgeMs > 15 * 60_000 ||
      Boolean(state.appData?._restoredFromOfflineSnapshot)
    ) {
      state.appData._awaitingInitialLiveWireSync = true;
    }
    hydrateCachedDailyMatchupIntel(state.appData);
    hydrateCachedDailyTopNewsBrief(state.appData);
    bootFailureCount = 0;
    state.lastWireSyncAt = state.appData.meta?.updatedAt || new Date().toISOString();
    lastLiveCheckMs = Date.now();
    lastWirePollMs = Date.now();
    state.seasonState = evaluateSeasonState({
      now: new Date(),
      calendar: state.appData.meta?.calendar,
      teamStatus: state.appData.meta?.teamStatus
    });

    // Expose read-only diagnostics hook for live-wire telemetry & automated QA verification
    window.__49ersDiagnostics = {
      getLiveWireConfig: () => ({
        gameLivePollMs: GAME_LIVE_WIRE_POLL_MS,
        standardPollMs: STANDARD_WIRE_POLL_MS,
        isGameLive: is49ersGameLiveWindow(state.appData),
        lastWireSyncAt: state.lastWireSyncAt,
        sourcesPolled: LIVE_WIRE_SOURCE_LABELS,
        lastWireSourceCounts: state.lastWireSourceCounts || null
      }),
      getState: () => state,
      getCrossTeamReturnState: () => getActiveCrossTeamReturnState(ACTIVE_TEAM),
      openSharedUrl: loc => handleIncomingSharedLink(loc),
      openOpponentPlayerSheet: opts => openOpponentPlayerSheet(opts),
      clearRemoteTeamCache: () => clearRemoteTeamCache(),
      setRemoteTeamDataBaseOverride: override => {
        globalThis.__REMOTE_TEAM_DATA_BASE_OVERRIDE__ = override || null;
      },
      syncSharedGeminiKey: (opts = {}) => syncSharedGeminiKeyAcrossTeams({ triggerBriefs: false, ...opts }),
      requestBackgroundRender: opts => requestBackgroundRender(opts),
      renderMainBackground: opts => renderMain({ isBackground: true, ...(opts || {}) }),
      getPendingNewsRefresh: () => state.pendingNewsRefresh,
      isPointerInteractionActive: () => isPointerInteractionActive,
      getScrollMemoryKey: () => getActiveScrollMemoryKey(),
      getSwUpdateState: () => ({ ...swUpdateControllerState }),
      saveSessionNavSnapshot: opts => saveSessionNavSnapshot(opts),
      consumeSessionNavSnapshot: () => consumeSessionNavSnapshot(),
      forceRender: () => {
        renderMain();
        if (state.sheetMode) renderSheet();
      }
    };

    if (!state.lastWireSyncAt && state.appData?.meta?.updatedAt) {
      state.lastWireSyncAt = state.appData.meta.updatedAt;
    }

    if (INITIAL_DEEP_LINK_ROUTE.hasRoute && !userNavigatedSinceBoot) {
      applyDeepLinkRouteToState(INITIAL_DEEP_LINK_ROUTE, { openPlayerSheet: true });
    }

    captureDeltaSnapshotsOnBoot(state.appData);
    pruneStalePlayoffOverrides(state.appData);
    // Yield one macrotask right before initial renderMain() so any early tap on Game & Season / News / Roster
    // updates `state.activeNavTab` BEFORE we render Home (rendering the user's chosen tab on the very first paint!).
    await yieldToMainThread();
    renderNavTabs();
    renderHeader();
    renderMain();
    if (state.sheetMode) {
      renderSheet({ preserveScroll: true });
    }
    if (state.activeNavTab === 'season' && state.seasonSubTab === 'gamecast') {
      ensureGamecastHydratedAndPolling({ forceRefresh: false });
    }

    if (!hasCompletedBootLifecycle) {
      hasCompletedBootLifecycle = true;

      // Check if colleague arrived via a shared `?pod=...` / `#shared-pod=...` or `?analysis=...` deep link
      handleIncomingSharedLink(window.location, { isInitialBoot: true }).catch(() => {});
      window.addEventListener('hashchange', () => {
        handleIncomingSharedLink(window.location).catch(() => {});
      });

      // Real-time delta hydration (fresher GitHub Raw commits + live ESPN/Bluesky beat wire + 6 podcasts)
      // Deferred past the first animation frame (~40ms) so initial paint & immediate user tab taps NEVER contend with
      // 100+ background sockets on cold boot! Still tracked in `initialLiveHydrationPromise` for AI brief grounding.
      const bootRestoredOffline = Boolean(state.appData._restoredFromOfflineSnapshot);
      initialLiveHydrationPromise = new Promise(resolve => {
        const launchBackgroundWaves = () => {
          refreshLiveFeedsInBackground(bootRestoredOffline)
            .catch(() => {})
            .finally(resolve);
        };
        if (typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => setTimeout(launchBackgroundWaves, 40));
        } else {
          setTimeout(launchBackgroundWaves, 40);
        }
      }).finally(() => {
        initialLiveHydrationPromise = null;
      });

      // Start <1 min adaptive live tweet & in-game injury wire polling (8s in-game, 25s standard)
      scheduleAdaptiveSubMinuteWireLoop();

      // Non-blocking sync of shared Cloudflare Worker intelligence feed if configured
      fetchSharedWorkerFeed(state.prefs).then(shared => {
        if (shared) {
          state.workerSharedFeed = shared;
          if (state.activeNavTab === 'audio') requestBackgroundRender({ main: true });
        }
      });

      // Auto-update to newer, more capable free Gemini models in the background as Google releases them
      if (state.prefs.geminiApiKey) {
        checkAndAutoUpdateBestGeminiModel(state.prefs, () => {
          saveUserPrefs(state.prefs);
          if (state.activeNavTab === 'audio') requestBackgroundRender({ main: true });
        });
      }

      // Instant 0-credit Shared Worker KV hydration (runs immediately on boot, including during Game-Day Hold,
      // without waiting 15–60s behind live wire hydration or AI synthesis)
      triggerFastSharedKvBriefHydration();
      triggerFastSharedKvMatchupHydration();

      // Sequenced 1/day Gemini 4 Hydrogen (XHIGH) Matchup Intel + 5:00 PM PT Top News Brief refreshes (no split budget)
      triggerDailyMatchupIntelSync().finally(() => triggerDailyTopNewsBriefSync());
    }
    return true;
  } catch (err) {
    bootFailureCount += 1;
    renderFeedLoadErrorState(err, { isRetrying: false });
    if (bootFailureCount <= 4) {
      const retryDelayMs = Math.min(15_000, 2500 * bootFailureCount);
      bootRetryTimerId = setTimeout(() => {
        if (!state.appData && document.visibilityState !== 'hidden') {
          bootOrRecoverAppData({ manual: false });
        }
      }, retryDelayMs);
    }
    return false;
  } finally {
    isBootingAppData = false;
  }
}

let sharedGeminiKeySyncPromise = null;
let queuedForcedCloudKeySync = null;

async function syncSharedGeminiKeyAcrossTeams({
  triggerBriefs = true,
  vaultUrlOverride = '',
  cloudEndpointOverride = '',
  forceCloudSync = false
} = {}) {
  if (sharedGeminiKeySyncPromise) {
    if (forceCloudSync) {
      queuedForcedCloudKeySync = { triggerBriefs, vaultUrlOverride, cloudEndpointOverride, forceCloudSync: true };
    }
    return sharedGeminiKeySyncPromise;
  }
  sharedGeminiKeySyncPromise = (async () => {
    try {
      const res = await syncPrefsWithSharedGeminiKeyVault(state.prefs, {
        vaultUrlOverride,
        cloudEndpointOverride,
        syncPasscode: state.prefs.groupPasscode || '',
        forceCloudSync
      });
      if (res.changed) {
        saveUserPrefs(state.prefs);
        if (res.nextKey && res.nextKey !== res.prevKey) {
          state.geminiKeyNotice = '';
          state.showGeminiKeyGuide = false;
          if (state.jobStatus?.error) state.jobStatus = null;
          checkAndAutoUpdateBestGeminiModel(state.prefs, () => {
            saveUserPrefs(state.prefs);
            if (state.activeNavTab === 'audio') requestBackgroundRender({ main: true });
          });
          if (triggerBriefs && state.appData) {
            triggerDailyMatchupIntelSync().finally(() => triggerDailyTopNewsBriefSync());
          }
        }
        if (state.appData) {
          requestBackgroundRender({
            main: true,
            sheet: state.sheetMode === 'settings',
            preserveSheetScroll: true
          });
        } else if (state.sheetMode === 'settings') {
          requestBackgroundRender({ sheet: true, preserveSheetScroll: true });
        }
      }
      return res;
    } catch {
      return { action: 'noop', changed: false, prevKey: '', nextKey: '', vaultChecked: false, cloudChecked: false };
    } finally {
      sharedGeminiKeySyncPromise = null;
      if (queuedForcedCloudKeySync) {
        const nextArgs = queuedForcedCloudKeySync;
        queuedForcedCloudKeySync = null;
        syncSharedGeminiKeyAcrossTeams(nextArgs);
      }
    }
  })();
  return sharedGeminiKeySyncPromise;
}

async function init() {
  state.prefs = loadUserPrefs();
  applyTheme(state.prefs.theme);
  applyFeedDensity(state.prefs.feedDensity);
  state.newsSortMode = normalizeNewsSortMode(state.prefs.newsSortMode || 'top');
  // Start cross-subdomain NFL key vault sync immediately in parallel with app data boot
  loadCachedPasskeyVaultKeys()
    .then(cached => {
      if (cached && !state.prefs.passkeySyncEnabled) {
        state.prefs.passkeySyncEnabled = true;
        saveUserPrefs(state.prefs);
      }
    })
    .catch(() => {});
  syncSharedGeminiKeyAcrossTeams({ triggerBriefs: true });
  // Preserve prior visit watermark for the entire active session so "N new since …" stays stable
  state.sessionLastVisitedAt = state.prefs.lastVisitedAt || null;
  if (!state.prefs.lastVisitedAt) {
    state.prefs.lastVisitedAt = new Date().toISOString();
    saveUserPrefs(state.prefs);
  }
  const sessionBootMs = Date.now();
  if (state.prefs?.capSelectedYear) {
    state.capSelectedYear = String(state.prefs.capSelectedYear);
  }
  state.podFormat = state.prefs?.podFormat === 'solo' ? 'solo' : 'two_host';
  state.podDurationMin = Math.max(2, Math.min(20, Number(state.prefs?.defaultPodDurationMin || 3)));
  audioController = new PodcastAudioController(renderMiniPlayer, {
    onSynthesizeMissingAudio: async ep => {
      if (ep?.id && !ep._sharedVoiceKey && inMemorySharedVoiceKeys.has(ep.id)) {
        ep._sharedVoiceKey = inMemorySharedVoiceKeys.get(ep.id);
      }
      const startedAtMs = Date.now();
      state.sharedAudioPrep = {
        active: true,
        episodeId: ep.id,
        startedAtMs,
        percent: 12,
        message: 'Preparing smooth human studio voices (~20–30 sec)…',
        subDetail:
          'Tap "Play When Ready" below to start automatically when ready, or tap "Show Transcript" to read now.',
        error: ''
      };
      const elapsedTicker = setInterval(() => {
        const clockEl = document.getElementById('sharedAudioElapsedClock');
        if (clockEl) {
          const sec = Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000));
          clockEl.textContent = `Elapsed ${formatTimeMmSs(sec)}`;
        }
      }, 250);

      if (state.activeNavTab === 'audio' && state.studioSubTab === 'podcast') {
        requestBackgroundRender({ main: true });
      }
      try {
        const renderedUrl = await synthesizeMissingEpisodeAudio(
          ep,
          p => {
            const pct = Math.max(
              state.sharedAudioPrep?.percent || 12,
              Math.min(99, Math.round(Number(p.subPercent ?? p.percent ?? 22)))
            );
            state.sharedAudioPrep = {
              ...state.sharedAudioPrep,
              active: true,
              episodeId: ep.id,
              startedAtMs,
              percent: pct,
              message: p.message || state.sharedAudioPrep?.message || 'Preparing smooth human studio voices…',
              subDetail: p.subDetail || state.sharedAudioPrep?.subDetail || '',
              error: ''
            };
            if (
              state.activeNavTab === 'audio' &&
              state.studioSubTab === 'podcast' &&
              !syncSharedAudioPrepDomInPlace(state.sharedAudioPrep) &&
              !isPointerInteractionActive &&
              Date.now() >= postPointerClickGraceUntilMs
            ) {
              renderMain({ preserveScrollAnchor: true });
            }
          },
          state.prefs
        );
        if (state.sharedAudioPrep?.episodeId === ep.id) {
          state.sharedAudioPrep = null;
        }
        return renderedUrl;
      } catch (err) {
        if (!state.sharedAudioPrep || state.sharedAudioPrep.episodeId === ep.id) {
          state.sharedAudioPrep = {
            active: false,
            episodeId: ep.id,
            startedAtMs,
            percent: 0,
            message: '',
            subDetail: '',
            error:
              err?.message ||
              'Unable to prepare studio audio right now. Tap Retry Studio Audio or Listen Now (Device Voice).'
          };
        }
        return null;
      } finally {
        clearInterval(elapsedTicker);
        if (state.activeNavTab === 'audio') requestBackgroundRender({ main: true });
      }
    }
  });
  bindEvents();

  // Apply incoming cross-team deep-link route immediately (before data boot) so first paint lands directly on the target tab;
  // otherwise restore exact navigation tab, sub-tab & scroll memory if a deferred background-resume SW update reload just occurred.
  const restoredSessionNav = consumeSessionNavSnapshot();
  if (INITIAL_DEEP_LINK_ROUTE.hasRoute) {
    applyDeepLinkRouteToState(INITIAL_DEEP_LINK_ROUTE, { openPlayerSheet: false });
    renderNavTabs();
    renderHeader();
  } else if (restoredSessionNav) {
    applyRestoredSessionNavSnapshot(restoredSessionNav);
    renderNavTabs();
    renderHeader();
  }

  // Capture any early tap queued by `index.html` while ES modules were still parsing on cold boot.
  // Apply nav-tab selection BEFORE initial data boot so first paint lands directly on the tapped tab,
  // and replay overlay triggers (search/settings) cleanly AFTER `bootOrRecoverAppData()` settles.
  pendingEarlyBootTap = null;
  if (typeof window !== 'undefined' && window.__earlyBootTapAction) {
    pendingEarlyBootTap = window.__earlyBootTapAction;
    window.__earlyBootTapAction = null;
    if (pendingEarlyBootTap.type === 'nav-tab' && VALID_NAV_TABS.has(pendingEarlyBootTap.tab)) {
      userNavigatedSinceBoot = true;
      state.activeNavTab = pendingEarlyBootTap.tab;
      renderNavTabs();
      renderHeader();
    }
  }

  // Coalesce visibilitychange + focus + pageshow triple-triggers on iOS PWA / tab resume
  // Track full vs light resume timestamps independently so an early `focus` event NEVER swallows
  // a `visibilitychange` or bfcache `pageshow` full refresh!
  let lastLightResumeMs = 0;
  let lastFullResumeMs = 0;
  let resumeHiddenAtMs = 0;
  const runForegroundResumeCheck = ({ includeFullRefresh = false, forceFresh = false } = {}) => {
    const now = Date.now();
    if (includeFullRefresh) {
      if (now - lastFullResumeMs < 250) return;
      lastFullResumeMs = now;
      lastLightResumeMs = now;
    } else {
      if (now - lastLightResumeMs < 250) return;
      lastLightResumeMs = now;
    }
    syncSharedGeminiKeyAcrossTeams({ triggerBriefs: true });
    if (!state.appData) {
      bootOrRecoverAppData({ manual: false });
      return;
    }
    if (includeFullRefresh) {
      triggerFastSharedKvBriefHydration();
      triggerFastSharedKvMatchupHydration();
    }
    if (includeFullRefresh && (forceFresh || now - lastLiveCheckMs >= 90_000)) {
      refreshLiveFeedsInBackground(false, { forceFresh });
    } else if (forceFresh || now - lastWirePollMs >= 15_000) {
      pollLowLatencyTweetAndInjuryWire(false, { forceFresh });
    } else if (shouldTriggerDailyTopNewsBriefRefresh(state.appData, state.prefs)) {
      triggerDailyTopNewsBriefSync();
    }
  };

  // Register recovery & live-sync listeners unconditionally so even an offline cold boot self-heals automatically
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      resumeHiddenAtMs = Date.now();
      stopGamecastLivePoller();
      stopAdaptiveSubMinuteWireLoop();
      // Advance persisted visit watermark cleanly after active session (>=15s) so next visit highlights new items
      if (Date.now() - sessionBootMs >= 15_000) {
        state.prefs.lastVisitedAt = new Date().toISOString();
        saveUserPrefs(state.prefs);
        commitPendingWeekSnapshotRollover();
      }
      return;
    }
    if (document.visibilityState === 'visible') {
      const hiddenForMs = resumeHiddenAtMs > 0 ? Date.now() - resumeHiddenAtMs : 0;
      resumeHiddenAtMs = 0;
      if (state.appData && !wirePollTimerId) {
        scheduleAdaptiveSubMinuteWireLoop();
      }
      if (state.appData && state.activeNavTab === 'season' && state.seasonSubTab === 'gamecast') {
        ensureGamecastHydratedAndPolling({ forceRefresh: hiddenForMs >= 30_000 });
      }
      runForegroundResumeCheck({
        includeFullRefresh: true,
        forceFresh: hiddenForMs >= 45_000
      });
    }
  });
  window.addEventListener('focus', () => {
    runForegroundResumeCheck({ includeFullRefresh: false });
  });
  window.addEventListener('pageshow', event => {
    const isBfcacheRestore = Boolean(event?.persisted);
    runForegroundResumeCheck({
      includeFullRefresh: isBfcacheRestore,
      forceFresh: isBfcacheRestore
    });
  });
  window.addEventListener('storage', e => {
    if (e.key === SHARED_GEMINI_KEY_STORAGE_KEY) {
      syncSharedGeminiKeyAcrossTeams({ triggerBriefs: true });
    }
  });
  window.addEventListener('online', () => {
    syncSharedGeminiKeyAcrossTeams({ triggerBriefs: true });
    if (!state.appData) {
      bootOrRecoverAppData({ manual: true });
    } else {
      refreshLiveFeedsInBackground(false);
    }
  });

  // Live relative timestamp ticker (every 60s while tab is visible)
  setInterval(() => {
    if (document.visibilityState === 'hidden' || !state.appData) return;
    state.seasonState = evaluateSeasonState({
      now: new Date(),
      calendar: state.appData.meta?.calendar,
      teamStatus: state.appData.meta?.teamStatus
    });
    renderHeader();
    syncVisibleRelativeAgesInPlace(document.getElementById('mainView'));
  }, 60_000);

  // Periodic background check for full upstream JSON bundles & podcasts every 5 minutes
  setInterval(() => {
    if (document.visibilityState === 'visible') {
      if (!state.appData) {
        bootOrRecoverAppData({ manual: false });
      } else {
        refreshLiveFeedsInBackground(false);
      }
    }
  }, 5 * 60_000);

  await bootOrRecoverAppData({ manual: false });

  if (restoredSessionNav && state.appData && !userNavigatedSinceBoot) {
    if (state.activeNavTab === 'season' && state.seasonSubTab === 'gamecast') {
      ensureGamecastHydratedAndPolling({ forceRefresh: false });
    }
    const targetRestoreY = Number(restoredSessionNav.scrollY || 0);
    if (Number.isFinite(targetRestoreY) && targetRestoreY > 0 && (window.scrollY || 0) <= 4) {
      requestAnimationFrame(() => {
        if (!userNavigatedSinceBoot && (window.scrollY || 0) <= 4) {
          const maxY = Math.max(0, (document.documentElement?.scrollHeight || 0) - (window.innerHeight || 0));
          window.scrollTo({ top: Math.min(targetRestoreY, maxY), behavior: 'instant' });
        }
      });
    }
  }

  if (pendingEarlyBootTap && state.appData) {
    const tapToReplay = pendingEarlyBootTap;
    pendingEarlyBootTap = null;
    try {
      if (tapToReplay.type === 'search') {
        document.getElementById('openSearchBtn')?.click();
      } else if (tapToReplay.type === 'settings') {
        document.getElementById('openSettingsBtn')?.click();
      } else if (
        tapToReplay.type === 'nav-tab' &&
        tapToReplay.tab === 'season' &&
        state.activeNavTab === 'season' &&
        state.seasonSubTab === 'gamecast'
      ) {
        ensureGamecastHydratedAndPolling({ forceRefresh: false });
      }
    } catch {}
  }

  // Register Offline-Ready Service Worker AFTER initial boot attempt.
  // CRITICAL INVARIANTS:
  // 1. Always register the canonical, non-versioned `./sw.js` with `{ updateViaCache: 'none' }` — NEVER append `?v=N`
  //    to the SW script URL (changing the script URL forces a duplicate second SW install + `controllerchange` right
  //    after the first reload!).
  // 2. NEVER call `window.location.reload()` during an active foreground session (not immediately on `controllerchange`
  //    and never via a retry `setInterval`!). The running ES module graph is already self-consistent in memory.
  // 3. Only apply a deferred SW reload when the user returns to the foreground after being backgrounded for >= 60s,
  //    and ALWAYS persist the user's exact tab, sub-tab, filters & scroll position to `sessionStorage` beforehand.
  if ('serviceWorker' in navigator) {
    let refreshingSw = false;
    let pendingSwReload = false;
    let activeSwReg = null;
    let lastSwUpdateCheckMs = Date.now();
    let hiddenSinceMs = 0;
    const hadController = Boolean(navigator.serviceWorker.controller);
    swUpdateControllerState = {
      registerUrl: './sw.js',
      hadController,
      pendingSwReload: false,
      hiddenSinceMs: 0,
      reloadCount: 0
    };
    const tryReloadForUpdatedSw = ({ allowOnlyAfterBackgroundResume = true, hiddenDurationMs = 0 } = {}) => {
      if (!pendingSwReload || !hadController || refreshingSw) return false;
      if (allowOnlyAfterBackgroundResume && hiddenDurationMs < SW_BACKGROUND_RESUME_RELOAD_MIN_HIDDEN_MS) {
        return false;
      }
      const activeTag = document.activeElement?.tagName;
      const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA';
      const now = Date.now();
      const recentlyInteracted =
        (lastUserInteractionMs > 0 && now - lastUserInteractionMs < 3000) ||
        (lastScrollEventMs > 0 && now - lastScrollEventMs < 3000);
      if (
        isBootingAppData ||
        !state.appData ||
        isPointerInteractionActive ||
        recentlyInteracted ||
        isTyping ||
        Boolean(state.sheetMode) ||
        Boolean(state.rankModal) ||
        state.jobStatus?.active ||
        state.sharedAudioPrep?.active ||
        state.audioState?.isPlaying ||
        hasActivelyPlayingInlineMedia()
      ) {
        return false;
      }
      refreshingSw = true;
      pendingSwReload = false;
      swUpdateControllerState.pendingSwReload = false;
      swUpdateControllerState.reloadCount += 1;
      saveSessionNavSnapshot({ reason: 'sw_reload' });
      window.location.reload();
      return true;
    };
    const domAppScriptV = (() => {
      try {
        const s = document.querySelector('script[src*="src/app.js?v="]');
        return String(s?.getAttribute('src') || '').match(/[?&]v=(\d+)/)?.[1] || '';
      } catch {
        return '';
      }
    })();
    const hasStaleSwBundleMismatch = Boolean(domAppScriptV && domAppScriptV !== RUNNING_APP_ASSET_VERSION);
    swUpdateControllerState.hasStaleSwBundleMismatch = hasStaleSwBundleMismatch;
    if (hasStaleSwBundleMismatch && hadController) {
      // Fresh HTML requested a newer `app.js?v=N` while an older SW served a stale cached JS bundle:
      // immediately ask the controlling SW to purge stale `/src/*` cache & mark deferred reload ready!
      pendingSwReload = true;
      swUpdateControllerState.pendingSwReload = true;
      try {
        navigator.serviceWorker.controller?.postMessage?.({ type: 'PURGE_STALE_SRC_CACHE' });
      } catch {}
    }
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || refreshingSw) return;
      // Record that a newer SW has taken control, but NEVER interrupt or kick the user out of their active session!
      pendingSwReload = true;
      swUpdateControllerState.pendingSwReload = true;
    });
    const registerSw = () => {
      navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then(reg => {
          activeSwReg = reg;
          if (reg.waiting) {
            try {
              reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            } catch {}
          }
          return reg.update().catch(() => {});
        })
        .catch(() => {});
    };
    const triggerSwResumeUpdateCheck = ({ forceCheck = false } = {}) => {
      if (!activeSwReg) return;
      if (activeSwReg.waiting) {
        try {
          activeSwReg.waiting.postMessage({ type: 'SKIP_WAITING' });
        } catch {}
      }
      const now = Date.now();
      if (forceCheck || now - lastSwUpdateCheckMs >= 30_000) {
        lastSwUpdateCheckMs = now;
        activeSwReg.update().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        hiddenSinceMs = Date.now();
        swUpdateControllerState.hiddenSinceMs = hiddenSinceMs;
        return;
      }
      if (document.visibilityState !== 'visible') return;
      const wasHiddenMs = hiddenSinceMs > 0 ? Date.now() - hiddenSinceMs : 0;
      hiddenSinceMs = 0;
      swUpdateControllerState.hiddenSinceMs = 0;
      if (
        pendingSwReload &&
        tryReloadForUpdatedSw({ allowOnlyAfterBackgroundResume: true, hiddenDurationMs: wasHiddenMs })
      ) {
        return;
      }
      triggerSwResumeUpdateCheck({ forceCheck: wasHiddenMs >= 45_000 });
    });
    window.addEventListener('pageshow', event => {
      if (event?.persisted) {
        if (pendingSwReload && tryReloadForUpdatedSw({ allowOnlyAfterBackgroundResume: false })) {
          return;
        }
        triggerSwResumeUpdateCheck({ forceCheck: true });
      }
    });
    // Register & check for newer Service Worker immediately (never wait behind slow mobile images on `window.load`)
    registerSw();
  }
}

init();
