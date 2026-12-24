/**
 * Data Loader, Sub-Minute Live Wire Hydrator & Resilient LocalStorage User Preferences Manager
 */

import { scoreContentSignal, cleanSensationalistText } from '../engine/antiFluffFilter.js';
import { formatVideoDurationDisplay } from '../engine/digestExperienceEngine.js';
import { syncLiveDraftPickSlotsFromStandings } from '../engine/liveStatsSyncEngine.js';
import { hydrateCachedLiveStatsOnBoot } from './liveStatsService.js';
import {
  buildWeeklyImpactHealthModel,
  computeOpponentImpactWeightedHealthScore
} from '../engine/rosterHealthTrendEngine.js';
import { normalizeScheduleGameItem, resolveCompleteScheduleModel } from '../engine/seasonStateMachine.js';
import {
  extractLiveScoreboardMap,
  mergeTransactionsLedgers
} from '../engine/teamDeepDiveEngine.js';
import {
  analyzeIrReturnTransactions,
  buildOfficialClubInjuryReportUrls,
  canonicalInjuryPlayerKey,
  classifyIrAndReserveTimeline,
  collapseInitialDots,
  computeOpponentPriorDayPlayProbability,
  computePlayerPlayProbability,
  computeTeamHealthSummary,
  doesClauseMentionPlayer,
  evaluateCorroboratedNewsInjurySignal,
  evaluateRecentIrInjuryReportWindow,
  extractDepthChartSnapPctMap,
  extractInjuryBodyPartFromProse,
  extractIrPlacementMapFromLedger,
  extractPracticeDaysFromText,
  hasAffirmativePlayOrActivationSignal,
  buildOfficialInjuryReportFromLeaguePayload,
  hasConfirmedOpen21DayIrWindowSignal,
  hasDefiniteIrNonActivationOrWindowClosedSignal,
  hasPlacedOnIrSignal,
  isBareStatusPlaceholderComment,
  isMidWeekHealthyAdditionRow,
  isPlayerEligibleForInjuryNews,
  isPracticeSlotCausallyOpen,
  isRestOrPersonalInjuryLabel,
  lookupAuthoritativeIrPlacement,
  mergeLiveIrReturnAnalysis,
  parseNflComLeagueInjuryReportHtml,
  parseOfficialClubInjuryReportHtml,
  pickMeaningfulInjuryComment,
  rankAppDataIrTrackerEntries,
  reconcileIrTimelinesFromTransactions,
  reconcileRosterAndHealthWithNews,
  resolveOfficialReportGameStatus,
  select22OffDefStartersFromDepthChart,
  sortIrTrackerPriority
} from '../engine/injuryProbabilityModel.js';
import {
  IR_RETURN_OUTLOOK_SCHEMA_VERSION,
  computeIrOutlookInputHash,
  extractRelevantIrNewsSnippets,
  isSeasonEndingIrEntry
} from '../engine/irReturnRankingEngine.js';
import {
  canonicalPlayoffGameKey,
  runPlayoffMonteCarlo,
  getRecommendedPlayoffIterations,
  computeCalibratedTeamPowerRating,
  computeLeaguePowerRatings,
  estimateTeamInjurySpreadAdjustments,
  reconcileLiveScoreboardIntoPlayoffGames,
  pruneStalePlayoffRemainingGames,
  isRootingLeverageStale,
  computeRootingGuideLeverage,
  computeRootingGuideLeverageAsync,
  reconcileAndDedupePlayoffGames,
  normalizeEspnClincherCode,
  projectSeedPathCardsForOdds,
  PLAYOFF_MODEL_VERSION,
  ROOTING_SELECTION_VERSION
} from '../engine/playoffMonteCarlo.js';
import {
  MAX_TRIAGE_BATCH_SIZE,
  SEMANTIC_TRIAGE_SCHEMA_VERSION,
  computeTriageItemHash,
  needsSemanticTriage
} from '../engine/semanticTriageEngine.js';
import {
  SHORT_TWEET_FULL_TEXT_LIMIT,
  WIRE_ARTICLE_EXCERPT_MAX_CHARS,
  WIRE_BLURB_SUMMARY_MAX_CHARS,
  buildBoundedWireSummary,
  sanitizeOversizedDirectArticleSummary,
  classifyBreakingItem,
  classifyNewsItemCategory,
  extractBlueskyBestExternalLink,
  extractBlueskyInlineLinks,
  extractBlueskyQuotedPost,
  promoteLinkDropTweetToArticle,
  reconcileLinkDropTweetsWithArticles,
  sortNewsWithBreakingPriority,
  formatTweetBodyForDisplay,
  isStaleCompletedGameAvailabilityItem,
  filterOutCompletedGameAvailabilityItems,
  isOpposingTeamSubjectLead,
  isOpposingTeamOnlyInjuryOrRosterStory,
  filterOutOpposingTeamInjuryItems,
  filterAndCleanSynthesisClusters,
  stripRedundantAuthorBoilerplate
} from '../engine/breakingClassifier.js';
import {
  ESPN_NFL_TEAM_IDS,
  NFL_TEAM_OFFICIAL_RSS_URLS,
  POST_GAME_INJURY_WINDOW_MS,
  POST_GAME_SNAPSHOT_VERSION,
  evaluateGameDayWindow,
  evaluatePostGameInjuryWindow,
  computePostGameInjuryFingerprint,
  resolveTeamPostGameInjuryModel,
  isBeforeWeeklyPracticeWindow,
  discoverOfficialClubInactivesRssItem,
  parseOfficialClubInactivesArticle,
  parseEspnCoreEventRosterInactives,
  extractSleeperGameDaySignals,
  extractLiveGameParticipationFromSummary,
  extractLiveInGameInjurySignals,
  isRetrospectivePriorWeekOrPregameClearedBlurb,
  extractMedicalInjuryFromNotes,
  isNonMedicalScratchReason,
  buildTeamGameDayRosterModel,
  resolveGameDayInjuryRows,
  classifyRosterUnit,
  resolveEarlyWeekRolloverInput,
  resolveChronicMultiWeekCarryover,
  rolloverPracticeReportForUpcomingWeek,
  normalizeLookupName,
  extractCompletedGameRecapSummary
} from '../engine/gameDayRosterEngine.js';
import { fetchGeminiFallbackGameDayInactives, resolveReadOnlyPlatformApiBase } from './aiWorkerClient.js';
import {
  buildFallbackGamecastFromSchedule,
  extractFastSituationFingerprint,
  isNumericEspnGameId,
  parseEspnSummaryToGamecast
} from '../engine/gamecastEngine.js';
import {
  AMBIGUOUS_PLAYER_SURNAMES,
  buildEspnPlayerNewsAnchorUrl,
  buildEspnPlayerUrl,
  buildEspnTeamInjuriesUrl,
  buildEspnTeamLogoUrl,
  buildPfrHeadToHeadUrl,
  decodeHtmlEntities,
  extractBlueskyEmbedImages,
  hasExplicit49ersEntity,
  hasSafeStandaloneSurnameMatch,
  is49ersRelevantWireItem,
  isCommercialFantasyOrBettingFiller,
  isGenericLeagueWideRoundupWithoutTeam,
  isLeagueWideFilmAnalyticsTweet,
  isLocalBeatPostOffTopicForTeam,
  isCompatiblePositionToken,
  isOffTopicLeagueFiller,
  isOpaqueShortenerUrl,
  isPromotionalAdvertisement,
  normalizeMultilineSocialText,
  sanitizeExternalUrl,
  sanitizePlayerDisplayName,
  stripAggregatorBoilerplate,
  stripHistoricalSfBioSentences,
  stripHtmlAndDecodeEntities
} from '../engine/linkIntegrity.js';
import {
  configureBeatAttributionForTeam,
  extractBeatAttributionFromText,
  isDirectSocialPostUrl,
  isEspnPlayerProfileUrl,
  isPodiumSubjectId,
  resolveItemAuthorProfileUrl,
  resolveReporterFromNameOrHandle,
  resolveOriginalTweetUrl
} from '../engine/beatAttributionEngine.js';
import { refreshLiveStandingsMetricsInTeamStats } from '../engine/statsLeaderboardEngine.js';
import { selectBestEspnArticleImage } from '../engine/salientMediaEngine.js';
import {
  buildDeterministicCoachingMatchup,
  getActiveTeamConfig,
  hasCrossOpponentCoachLeak,
  isNflHubMode,
  normalizeAnyTeamAbbr,
  resolveTeamConfig,
  resolveTeamDataBasePath
} from '../config/teamRegistry.js';
import { reconcilePrefsWithSameOriginSharedKey } from './sharedApiKeyStore.js';

function getTeamStorageKeys() {
  return getActiveTeamConfig().storageKeys;
}
const STORAGE_KEY = 'joshal_49ers_hq_prefs_v1';
const LEGACY_WEEKLY_PRACTICE_CACHE_KEY = 'joshal_49ers_weekly_practice_v1';
const LEGACY_WEEKLY_PRACTICE_V2_CACHE_KEY = 'joshal_49ers_weekly_practice_v2';
const LEGACY_WEEKLY_PRACTICE_V3_CACHE_KEY = 'joshal_49ers_weekly_practice_v3';
const LEGACY_WEEKLY_PRACTICE_V4_CACHE_KEY = 'joshal_49ers_weekly_practice_v4';
const LEGACY_WEEKLY_PRACTICE_V5_CACHE_KEY = 'joshal_49ers_weekly_practice_v5';
const LEGACY_WEEKLY_PRACTICE_V6_CACHE_KEY = 'joshal_49ers_weekly_practice_v6';
const WEEKLY_PRACTICE_CACHE_KEY = 'joshal_49ers_weekly_practice_v7';
const WEEKLY_PRACTICE_CACHE_SCHEMA_VERSION = 7;
const ESTIMATED_PRACTICE_SLOT_TTL_MS = 18 * 3_600_000;
const GAMEDAY_INACTIVES_CACHE_KEY = 'joshal_49ers_gameday_inactives_v1';
const GAMEDAY_INACTIVES_CACHE_SCHEMA_VERSION = 2;
const LEGACY_POST_GAME_INJURIES_CACHE_KEY = 'joshal_49ers_postgame_injuries_v1';
const POST_GAME_INJURIES_CACHE_KEY = 'joshal_49ers_postgame_injuries_v2';
const GITHUB_RAW_DATA_BASE = 'https://raw.githubusercontent.com/joshal7/49ers/main/data';

export const LIVE_WIRE_SOURCE_LABELS = [
  'ESPN X-Beat Player Wire',
  'RotoWire Live NFL Beat',
  'Official Team Transactions',
  'ESPN Rapid Beat & Injury Desk',
  'Beat Social Mirrors',
  'Live Game Highlights & Scoring Plays',
  'Edge Live Beat & X Wire'
];

export const LIVE_BLUESKY_NATIONAL_FILM_ACCOUNTS = [
  {
    actor: 'tednguyen.bsky.social',
    reporterId: 'ted_nguyen',
    reporterName: 'Ted Nguyen',
    authorHandle: '@FB_FilmAnalysis',
    outletId: 'national_film',
    outletName: 'The Athletic Film',
    isNationalInsider: true,
    allowLeagueWideFilmCharts: true
  },
  {
    actor: 'sethwalder.bsky.social',
    reporterId: 'seth_walder',
    reporterName: 'Seth Walder',
    authorHandle: '@SethWalder',
    outletId: 'espn_national',
    outletName: 'ESPN Analytics',
    isNationalInsider: true,
    allowLeagueWideFilmCharts: true
  },
  {
    actor: 'danpizzuta.bsky.social',
    reporterId: 'dan_pizzuta',
    reporterName: 'Dan Pizzuta',
    authorHandle: '@DanPizzuta',
    outletId: 'national_film',
    outletName: 'The 33rd Team',
    isNationalInsider: true,
    allowLeagueWideFilmCharts: true
  },
  {
    actor: 'rbsdm.com',
    reporterId: 'ben_baldwin',
    reporterName: 'Ben Baldwin',
    authorHandle: '@benbbaldwin',
    outletId: 'national_film',
    outletName: 'rbsdm / NFL Analytics',
    isNationalInsider: true,
    allowLeagueWideFilmCharts: true
  },
  {
    actor: 'sheilkapadia.bsky.social',
    reporterId: 'sheil_kapadia',
    reporterName: 'Sheil Kapadia',
    authorHandle: '@SheilKapadia',
    outletId: 'national_film',
    outletName: 'The Ringer NFL',
    isNationalInsider: true,
    allowLeagueWideFilmCharts: true
  },
  {
    actor: 'billbarnwell.com',
    reporterId: 'bill_barnwell',
    reporterName: 'Bill Barnwell',
    authorHandle: '@billbarnwell',
    outletId: 'espn_national',
    outletName: 'ESPN NFL Analytics',
    isNationalInsider: true
  },
  {
    actor: 'minakimes.bsky.social',
    reporterId: 'mina_kimes',
    reporterName: 'Mina Kimes',
    authorHandle: '@minakimes',
    outletId: 'espn',
    outletName: 'ESPN NFL',
    isNationalInsider: true
  },
  {
    actor: 'natetice.bsky.social',
    reporterId: 'nate_tice',
    reporterName: 'Nate Tice',
    authorHandle: '@Nate_Tice',
    outletId: 'national_film',
    outletName: 'Yahoo Sports NFL',
    isNationalInsider: true
  },
  {
    actor: 'benjaminsolak.bsky.social',
    reporterId: 'ben_solak',
    reporterName: 'Ben Solak',
    authorHandle: '@BenjaminSolak',
    outletId: 'espn',
    outletName: 'ESPN NFL',
    isNationalInsider: true
  },
  {
    actor: 'robertmays.bsky.social',
    reporterId: 'robert_mays',
    reporterName: 'Robert Mays',
    authorHandle: '@robertmays',
    outletId: 'national_film',
    outletName: 'The Athletic Football Show',
    isNationalInsider: true
  }
];

export const LIVE_BLUESKY_NATIONAL_INSIDER_ACCOUNTS = [
  {
    actor: 'adamscheftermirror.bsky.social',
    reporterId: 'adam_schefter',
    reporterName: 'Adam Schefter',
    authorHandle: '@AdamSchefter',
    outletId: 'espn',
    outletName: 'ESPN NFL Insider',
    isNationalInsider: true
  },
  {
    actor: 'rapsheet.bsky.social',
    reporterId: 'ian_rapoport',
    reporterName: 'Ian Rapoport',
    authorHandle: '@RapSheet',
    outletId: 'nfl_network',
    outletName: 'NFL Network',
    isNationalInsider: true
  },
  {
    actor: 'tompelissero.bsky.social',
    reporterId: 'tom_pelissero',
    reporterName: 'Tom Pelissero',
    authorHandle: '@TomPelissero',
    outletId: 'nfl_network',
    outletName: 'NFL Network',
    isNationalInsider: true
  },
  {
    actor: 'diannarussini.bsky.social',
    reporterId: 'dianna_russini',
    reporterName: 'Dianna Russini',
    authorHandle: '@DMRussini',
    outletId: 'nfl_network',
    outletName: 'The Russini Report',
    isNationalInsider: true
  },
  {
    actor: 'profootballtalk.bsky.social',
    reporterId: 'mike_florio',
    reporterName: 'ProFootballTalk',
    authorHandle: '@ProFootballTalk',
    authorProfileUrl: 'https://x.com/ProFootballTalk',
    outletId: 'nfl_network',
    outletName: 'NBC ProFootballTalk',
    isNationalInsider: true
  },
  {
    actor: 'nfltraderumors.bsky.social',
    reporterId: null,
    reporterName: 'NFL Trade Rumors',
    authorHandle: '@nfltrade_rumors',
    authorProfileUrl: 'https://x.com/nfltrade_rumors',
    outletId: 'nfl_trade_rumors',
    outletName: 'NFL Trade Rumors',
    isNationalInsider: true
  },
  {
    actor: 'rotowire.bsky.social',
    reporterId: null,
    reporterName: 'RotoWire NFL',
    authorHandle: '@RotoWireNFL',
    authorProfileUrl: 'https://x.com/RotoWireNFL',
    outletId: 'rotowire',
    outletName: 'RotoWire NFL',
    isNationalInsider: true
  },
  {
    actor: 'insidenflnews.bsky.social',
    reporterId: null,
    reporterName: 'NFL Insider Wire',
    authorHandle: '@NFL',
    authorProfileUrl: 'https://x.com/NFL',
    outletId: 'nfl_network',
    outletName: 'NFL Insider Wire',
    isNationalInsider: true
  },
  {
    actor: 'nflnewsposter.bsky.social',
    reporterId: null,
    reporterName: 'NFL News Wire',
    authorHandle: '@NFL',
    authorProfileUrl: 'https://x.com/NFL',
    outletId: 'nfl_network',
    outletName: 'NFL News Wire',
    isNationalInsider: true
  },
  {
    actor: 'nflnewsreposterbot.bsky.social',
    reporterId: null,
    reporterName: 'NFL Beat & Insider Wire',
    authorHandle: '@NFL',
    authorProfileUrl: 'https://x.com/NFL',
    outletId: 'nfl_network',
    outletName: 'NFL Insider Wire',
    isNationalInsider: true
  }
];

export const LIVE_BLUESKY_BEAT_ACCOUNTS = [
  {
    actor: 'mattmaiocco.bsky.social',
    reporterId: 'matt_maiocco',
    reporterName: 'Matt Maiocco',
    authorHandle: '@MaioccoNBCS',
    outletId: 'nbcsba',
    outletName: 'NBC Sports Bay Area',
    isNationalInsider: false
  },
  {
    actor: 'mattbarrows.bsky.social',
    reporterId: 'matt_barrows',
    reporterName: 'Matt Barrows',
    authorHandle: '@mattbarrows',
    outletId: 'athletic',
    outletName: 'The Athletic',
    isNationalInsider: false
  },
  {
    actor: 'jenniferleechan.bsky.social',
    reporterId: 'jennifer_lee_chan',
    reporterName: 'Jennifer Lee Chan',
    authorHandle: '@jenniferleechan',
    outletId: 'nbcsba',
    outletName: 'NBC Sports Bay Area',
    isNationalInsider: false
  },
  {
    actor: 'eric-branch.bsky.social',
    reporterId: 'eric_branch',
    reporterName: 'Eric Branch',
    authorHandle: '@Eric_Branch',
    outletId: 'sf_chronicle',
    outletName: 'SF Chronicle',
    isNationalInsider: false
  },
  {
    actor: 'statsonfire.bsky.social',
    reporterId: 'rob_guerrera',
    reporterName: 'Rob "Stats" Guerrera',
    authorHandle: '@StatsOnFire',
    outletId: 'youtube_film',
    outletName: 'The Gold Standard',
    isNationalInsider: false
  },
  {
    actor: 'timkawakami.bsky.social',
    reporterId: 'tim_kawakami',
    reporterName: 'Tim Kawakami',
    authorHandle: '@timkawakami',
    outletId: 'sf_standard',
    outletName: 'The SF Standard',
    isNationalInsider: true
  },
  {
    actor: 'nbcs49ers.bsky.social',
    reporterId: null,
    reporterName: '49ers on NBCSBA',
    authorHandle: '@NBCS49ers',
    outletId: 'nbcsba',
    outletName: 'NBC Sports Bay Area',
    isNationalInsider: false
  },
  {
    actor: 'nbcsportsbayarea.com',
    reporterId: null,
    reporterName: 'NBC Sports Bay Area',
    authorHandle: '@NBCSAuthentic',
    outletId: 'nbcsba',
    outletName: 'NBC Sports Bay Area',
    isNationalInsider: true
  },
  {
    actor: '49erswebzone.bsky.social',
    reporterId: null,
    reporterName: '49ers Webzone',
    authorHandle: '@49erswebzone',
    outletId: '49ers_webzone',
    outletName: '49ers Webzone',
    isNationalInsider: false
  },
  {
    actor: 'victafur.bsky.social',
    reporterId: 'vic_tafur',
    reporterName: 'Vic Tafur',
    authorHandle: '@VicTafur',
    outletId: 'athletic',
    outletName: 'The Athletic Bay Area',
    isNationalInsider: true
  },
  ...LIVE_BLUESKY_NATIONAL_FILM_ACCOUNTS,
  ...LIVE_BLUESKY_NATIONAL_INSIDER_ACCOUNTS
];

export const FLAGSHIP_PODCAST_SHOWS_CLIENT = [
  {
    id: 'the_gold_standard',
    collectionId: 1524313515,
    name: 'The Gold Standard',
    hosts: 'Rob "Stats" Guerrera & Levin Black',
    network: 'Audacy / Bleav',
    feedUrl: 'https://rss.amperwave.net/v2/feed/audacynetwork/927bb572b427ed0168d252cd464a874b',
    appleShowUrl: 'https://podcasts.apple.com/us/podcast/the-gold-standard-san-francisco-49ers-podcast-network/id1524313515'
  },
  {
    id: '49ers_talk',
    collectionId: 1153457233,
    name: '49ers Talk',
    hosts: 'Matt Maiocco & Jennifer Lee Chan',
    network: 'NBC Sports Bay Area',
    feedUrl: 'https://feeds.simplecast.com/SCmnvidR',
    appleShowUrl: 'https://podcasts.apple.com/us/podcast/49ers-talk-a-san-francisco-49ers-podcast/id1153457233'
  },
  {
    id: '49ers_plus_minus',
    collectionId: 1827546443,
    name: '49ers +/-',
    hosts: 'Tim Kawakami & Matt Barrows',
    network: 'The San Francisco Standard / Audacy',
    feedUrl: 'https://rss.amperwave.net/v2/feed/audacynetwork/49ers-plus-minus',
    appleShowUrl: 'https://podcasts.apple.com/us/podcast/49ers-plus-minus/id1827546443'
  },
  {
    id: 'dieter_and_hutch',
    collectionId: 1530087532,
    name: 'Dieter and Hutch',
    hosts: 'Dieter Kurtenbach & Jake Hutchinson',
    network: 'Bay Area News Group / KNBR',
    feedUrl: 'https://feeds.castos.com/85z8',
    appleShowUrl: 'https://podcasts.apple.com/us/podcast/dieter-and-hutch/id1530087532'
  },
  {
    id: 'locked_on_49ers',
    collectionId: 1143358718,
    name: 'Locked On 49ers',
    hosts: 'Brian Peacock & Eric Crocker',
    network: 'Locked On Podcast Network',
    feedUrl: 'https://rss.pdrl.fm/f9f75c/feeds.simplecast.com/P83yLSb_',
    appleShowUrl: 'https://podcasts.apple.com/us/podcast/locked-on-49ers-daily-podcast-on-the-san-francisco-49ers/id1143358718'
  },
  {
    id: 'lombardi_lounge',
    collectionId: 1757355831,
    name: 'Lombardi Lounge',
    hosts: 'David Lombardi',
    network: 'The SF Standard / Lombardi',
    feedUrl: 'https://feeds.megaphone.fm/NSM7362508743',
    appleShowUrl: 'https://podcasts.apple.com/us/podcast/the-david-lombardi-lounge/id1757355831'
  }
];

export const DEFAULT_USER_PREFS = {
  theme: 'light', // 'light' = '94 Throwback White & Gold (Default) | 'dark' = Levi's Night Game
  themeDefaultVersion: 2,
  dashboardOrder: [],
  hiddenHomeBlockIds: [],
  pinnedHomeBlockIds: [],
  dashboardOrderVersion: 3,
  disabledReporterIds: [],
  disabledOutlets: [],
  muteHotTakePersonalities: false,
  strictAnalyticsFilmOnly: false,
  newsSortMode: 'top', // 'top' (default) | 'latest'
  groupSimilarStories: true, // Google News-style clustering when sorted by Top (Latest stays chronological)
  feedDensity: 'rich', // 'rich' (default) | 'compact'
  lastVisitedAt: null, // ISO watermark of prior session / caught-up timestamp
  readItemKeys: [], // bounded array (<=400) of opened/read wire item IDs or URLs
  pushAlerts: {
    enabled: false,
    channels: {
      tier1Breaking: true,
      dailyBriefReady: true,
      practiceDowngrades: false
    },
    subscribedAt: null,
    endpoint: ''
  },
  deltaSnapshots: {
    week: null,
    healthWeek: null,
    healthByPlayer: {},
    oppHealthKey: null,
    oppHealthByPlayer: {},
    statsByKey: {},
    playoffBaseline: null
  },
  groupPasscode: '',
  authorName: 'Josh',
  podFormat: 'two_host', // 'two_host' | 'solo'
  defaultPodDurationMin: 3, // 2..20
  workerBaseUrl: '',
  geminiApiKey: '',
  geminiApiKeyUpdatedAt: 0,
  passkeySyncEnabled: false,
  geminiNewsApiKey: '',
  verifiedGeminiModel: '',
  verifiedFastGeminiModel: '',
  geminiApiBaseUrl: '',
  capSelectedYear: null,
  capMoves: {}, // playerId -> action (primary year backward-compatible)
  capMovesByYear: {}, // year -> { playerId -> action }
  playoffForcedWinners: {}, // gameId -> 'HOME' | 'AWAY'
  localCustomAnalyses: [],
  localCustomEpisodes: [],
  deletedEpisodeIds: [],
  deletedAnalysisIds: []
};

export function loadUserPrefs() {
  try {
    const key = getTeamStorageKeys().prefs || STORAGE_KEY;
    const raw = window.localStorage.getItem(key);
    let prefs = structuredCloneFallback(DEFAULT_USER_PREFS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const orderIsV3 = parsed.dashboardOrderVersion === 3;
        const themeIsV2 = parsed.themeDefaultVersion === 2;
        prefs = {
          ...prefs,
          ...parsed,
          theme: themeIsV2 && (parsed.theme === 'dark' || parsed.theme === 'light') ? parsed.theme : 'light',
          themeDefaultVersion: 2,
          dashboardOrderVersion: 3,
          dashboardOrder: orderIsV3 && Array.isArray(parsed.dashboardOrder) ? parsed.dashboardOrder : [],
          hiddenHomeBlockIds:
            orderIsV3 && Array.isArray(parsed.hiddenHomeBlockIds) ? parsed.hiddenHomeBlockIds : [],
          pinnedHomeBlockIds:
            orderIsV3 && Array.isArray(parsed.pinnedHomeBlockIds) ? parsed.pinnedHomeBlockIds : [],
          disabledReporterIds: Array.isArray(parsed.disabledReporterIds) ? parsed.disabledReporterIds : [],
          disabledOutlets: Array.isArray(parsed.disabledOutlets) ? parsed.disabledOutlets : [],
          geminiApiKey: typeof parsed.geminiApiKey === 'string' ? parsed.geminiApiKey.trim() : '',
          geminiApiKeyUpdatedAt:
            Number.isFinite(Number(parsed.geminiApiKeyUpdatedAt)) && Number(parsed.geminiApiKeyUpdatedAt) > 0
              ? Math.floor(Number(parsed.geminiApiKeyUpdatedAt))
              : 0,
          passkeySyncEnabled: Boolean(parsed.passkeySyncEnabled),
          geminiNewsApiKey: typeof parsed.geminiNewsApiKey === 'string' ? parsed.geminiNewsApiKey.trim() : '',
          podFormat: parsed.podFormat === 'solo' ? 'solo' : 'two_host',
          defaultPodDurationMin:
            Number.isFinite(Number(parsed.defaultPodDurationMin)) && Number(parsed.defaultPodDurationMin) >= 2
              ? Math.min(20, Math.round(Number(parsed.defaultPodDurationMin)))
              : 3,
          verifiedGeminiModel:
            typeof parsed.verifiedGeminiModel === 'string' ? parsed.verifiedGeminiModel.trim() : '',
          verifiedFastGeminiModel:
            typeof parsed.verifiedFastGeminiModel === 'string' ? parsed.verifiedFastGeminiModel.trim() : '',
          geminiApiBaseUrl:
            typeof parsed.geminiApiBaseUrl === 'string' ? parsed.geminiApiBaseUrl.trim() : '',
          capSelectedYear: typeof parsed.capSelectedYear === 'string' ? parsed.capSelectedYear : null,
          capMoves: parsed.capMoves && typeof parsed.capMoves === 'object' ? parsed.capMoves : {},
          capMovesByYear:
            parsed.capMovesByYear && typeof parsed.capMovesByYear === 'object' && !Array.isArray(parsed.capMovesByYear)
              ? parsed.capMovesByYear
              : {},
          playoffForcedWinners:
            parsed.playoffForcedWinners && typeof parsed.playoffForcedWinners === 'object'
              ? parsed.playoffForcedWinners
              : {},
          localCustomAnalyses: Array.isArray(parsed.localCustomAnalyses) ? parsed.localCustomAnalyses : [],
          localCustomEpisodes: Array.isArray(parsed.localCustomEpisodes) ? parsed.localCustomEpisodes : [],
          deletedEpisodeIds: Array.isArray(parsed.deletedEpisodeIds) ? parsed.deletedEpisodeIds : [],
          deletedAnalysisIds: Array.isArray(parsed.deletedAnalysisIds) ? parsed.deletedAnalysisIds : [],
          newsSortMode: parsed.newsSortMode === 'latest' ? 'latest' : 'top',
          groupSimilarStories: parsed.groupSimilarStories !== false,
          feedDensity: parsed.feedDensity === 'compact' ? 'compact' : 'rich',
          lastVisitedAt:
            typeof parsed.lastVisitedAt === 'string' && !Number.isNaN(Date.parse(parsed.lastVisitedAt))
              ? parsed.lastVisitedAt
              : null,
          readItemKeys: Array.isArray(parsed.readItemKeys)
            ? parsed.readItemKeys.filter(k => typeof k === 'string' && k.length > 0).slice(-400)
            : [],
          pushAlerts: {
            enabled: Boolean(parsed.pushAlerts?.enabled),
            channels: {
              tier1Breaking: parsed.pushAlerts?.channels?.tier1Breaking !== false,
              dailyBriefReady: parsed.pushAlerts?.channels?.dailyBriefReady !== false,
              practiceDowngrades: Boolean(parsed.pushAlerts?.channels?.practiceDowngrades)
            },
            subscribedAt: typeof parsed.pushAlerts?.subscribedAt === 'string' ? parsed.pushAlerts.subscribedAt : null,
            endpoint: typeof parsed.pushAlerts?.endpoint === 'string' ? parsed.pushAlerts.endpoint : ''
          },
          deltaSnapshots:
            parsed.deltaSnapshots && typeof parsed.deltaSnapshots === 'object' && !Array.isArray(parsed.deltaSnapshots)
              ? {
                  week: Number.isFinite(Number(parsed.deltaSnapshots.week)) ? Number(parsed.deltaSnapshots.week) : null,
                  healthWeek: Number.isFinite(Number(parsed.deltaSnapshots.healthWeek))
                    ? Number(parsed.deltaSnapshots.healthWeek)
                    : Number.isFinite(Number(parsed.deltaSnapshots.week))
                      ? Number(parsed.deltaSnapshots.week)
                      : null,
                  healthByPlayer:
                    parsed.deltaSnapshots.healthByPlayer && typeof parsed.deltaSnapshots.healthByPlayer === 'object'
                      ? parsed.deltaSnapshots.healthByPlayer
                      : {},
                  oppHealthKey:
                    typeof parsed.deltaSnapshots.oppHealthKey === 'string' ? parsed.deltaSnapshots.oppHealthKey : null,
                  oppHealthByPlayer:
                    parsed.deltaSnapshots.oppHealthByPlayer && typeof parsed.deltaSnapshots.oppHealthByPlayer === 'object'
                      ? parsed.deltaSnapshots.oppHealthByPlayer
                      : {},
                  statsByKey:
                    parsed.deltaSnapshots.statsByKey && typeof parsed.deltaSnapshots.statsByKey === 'object'
                      ? parsed.deltaSnapshots.statsByKey
                      : {},
                  playoffBaseline:
                    parsed.deltaSnapshots.playoffBaseline && typeof parsed.deltaSnapshots.playoffBaseline === 'object'
                      ? parsed.deltaSnapshots.playoffBaseline
                      : null
                }
              : {
                  week: null,
                  healthWeek: null,
                  healthByPlayer: {},
                  oppHealthKey: null,
                  oppHealthByPlayer: {},
                  statsByKey: {},
                  playoffBaseline: null
                }
        };
      }
    }

    // Synchronously reconcile against same-origin shared Gemini API key storage (`?team=` routes & multi-tab mirror)
    const syncRes = reconcilePrefsWithSameOriginSharedKey(prefs);
    if (syncRes.changed && raw) {
      saveUserPrefs(prefs);
    } else if (syncRes.changed && prefs.geminiApiKey) {
      saveUserPrefs(prefs);
    }
    return prefs;
  } catch {
    return structuredCloneFallback(DEFAULT_USER_PREFS);
  }
}

function getSafeLocalStorage() {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage || null;
  } catch {
    return null;
  }
}

function evictExpendableLocalStorageCaches(store, activePrefsKey) {
  if (!store || typeof store.length !== 'number' || typeof store.key !== 'function') return;
  const expendable = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (!k || k === activePrefsKey || k.includes('shared_gemini_key')) continue;
    if (/_gamecast_cache_v\d+$/.test(k) || /_live_boot_snap_v\d+$/.test(k)) {
      expendable.push({ k, prio: 1 });
    } else if (/_daily_(?:news_brief|matchup)_/.test(k)) {
      expendable.push({ k, prio: 2 });
    } else if (/_weekly_practice_|_gameday_inactives_/.test(k)) {
      expendable.push({ k, prio: 3 });
    }
  }
  expendable.sort((a, b) => a.prio - b.prio);
  for (const item of expendable) {
    try {
      store.removeItem(item.k);
    } catch {}
  }
}

export function saveUserPrefs(prefs) {
  const store = getSafeLocalStorage();
  if (!store || !prefs || typeof prefs !== 'object') return false;
  // Cap unbounded deleted-ID / analysis arrays so shared `nfl.joshal.com` 5 MB origin never overflows
  if (Array.isArray(prefs.localCustomAnalyses) && prefs.localCustomAnalyses.length > 25) {
    prefs.localCustomAnalyses = prefs.localCustomAnalyses.slice(0, 25);
  }
  if (Array.isArray(prefs.deletedEpisodeIds) && prefs.deletedEpisodeIds.length > 100) {
    prefs.deletedEpisodeIds = prefs.deletedEpisodeIds.slice(-100);
  }
  if (Array.isArray(prefs.deletedAnalysisIds) && prefs.deletedAnalysisIds.length > 100) {
    prefs.deletedAnalysisIds = prefs.deletedAnalysisIds.slice(-100);
  }
  const key = getTeamStorageKeys().prefs || STORAGE_KEY;
  try {
    store.setItem(key, JSON.stringify(prefs));
    return true;
  } catch {
    // Progressive QuotaExceededError recovery: clear expendable Gamecast / non-active brief caches & retry
    try {
      evictExpendableLocalStorageCaches(store, key);
      store.setItem(key, JSON.stringify(prefs));
      return true;
    } catch {
      try {
        if (Array.isArray(prefs.readItemKeys) && prefs.readItemKeys.length > 120) {
          prefs.readItemKeys = prefs.readItemKeys.slice(-120);
        }
        store.setItem(key, JSON.stringify(prefs));
        return true;
      } catch {
        return false;
      }
    }
  }
}

function structuredCloneFallback(obj) {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(obj);
    } catch {}
  }
  return JSON.parse(JSON.stringify(obj));
}

function yieldToMainLoop() {
  if (typeof globalThis?.scheduler?.yield === 'function') {
    return globalThis.scheduler.yield().catch(() => {});
  }
  return new Promise(resolve => setTimeout(resolve, 0));
}

/**
 * Clones only the subtrees of `rawFiles` that `hydrateBundlePostLoad` mutates in place,
 * sharing immutable multi-megabyte read-only payloads (`peerDirectory`, `positionalLeaderboards`,
 * `draftPrep2027`, `draftClass2026`, `teamStats`, `cap`, `depthChart`, `reporters`, `podcastIndex`)
 * by reference to cut synchronous pre-first-paint cloning by >80% across all 32 teams.
 */
function cloneMutableRawBundleForIdb(rawFiles) {
  if (!rawFiles || typeof rawFiles !== 'object') return rawFiles;
  const cloneRoster = rawFiles.roster
    ? {
        ...rawFiles.roster,
        players: Array.isArray(rawFiles.roster.players)
          ? structuredCloneFallback(rawFiles.roster.players)
          : rawFiles.roster.players
      }
    : rawFiles.roster;
  const cloneScheduleMatchup = rawFiles.scheduleMatchup
    ? {
        ...rawFiles.scheduleMatchup,
        schedule: Array.isArray(rawFiles.scheduleMatchup.schedule)
          ? structuredCloneFallback(rawFiles.scheduleMatchup.schedule)
          : rawFiles.scheduleMatchup.schedule,
        upcomingMatchup: rawFiles.scheduleMatchup.upcomingMatchup
          ? structuredCloneFallback(rawFiles.scheduleMatchup.upcomingMatchup)
          : rawFiles.scheduleMatchup.upcomingMatchup
      }
    : rawFiles.scheduleMatchup;
  const cloneSeasonal = rawFiles.seasonal
    ? {
        ...rawFiles.seasonal,
        playoffPicture: rawFiles.seasonal.playoffPicture
          ? structuredCloneFallback(rawFiles.seasonal.playoffPicture)
          : rawFiles.seasonal.playoffPicture,
        completedTrades: Array.isArray(rawFiles.seasonal.completedTrades)
          ? structuredCloneFallback(rawFiles.seasonal.completedTrades)
          : rawFiles.seasonal.completedTrades,
        tradeWarRoom: rawFiles.seasonal.tradeWarRoom
          ? structuredCloneFallback(rawFiles.seasonal.tradeWarRoom)
          : rawFiles.seasonal.tradeWarRoom
      }
    : rawFiles.seasonal;
  return {
    ...rawFiles,
    meta: rawFiles.meta ? structuredCloneFallback(rawFiles.meta) : rawFiles.meta,
    roster: cloneRoster,
    news: rawFiles.news ? structuredCloneFallback(rawFiles.news) : rawFiles.news,
    scheduleMatchup: cloneScheduleMatchup,
    health: rawFiles.health ? structuredCloneFallback(rawFiles.health) : rawFiles.health,
    seasonal: cloneSeasonal,
    beatPodcasts: rawFiles.beatPodcasts ? structuredCloneFallback(rawFiles.beatPodcasts) : rawFiles.beatPodcasts
  };
}

const LIVE_BOOT_SNAPSHOT_TTL_MS = 48 * 3_600_000;
const LIVE_BOOT_SNAPSHOT_MAX_ITEMS = 42;
const LIVE_BOOT_SNAPSHOT_VERSION = 3;

function compactHealthRowForBootSnapshot(r) {
  if (!r || !r.name) return null;
  const out = {
    playerId: r.playerId ?? r.id ?? null,
    name: String(r.name),
    position: r.position || '',
    jersey: r.jersey ?? null,
    headshotUrl: r.headshotUrl || '',
    injuryType: r.injuryType || '',
    gameStatus: r.gameStatus || r.status || '',
    status: r.status || r.gameStatus || '',
    wed: r.wed || '-',
    thu: r.thu || '-',
    fri: r.fri || '-',
    playProbabilityPct: Number.isFinite(Number(r.playProbabilityPct)) ? Number(r.playProbabilityPct) : null,
    priorDayPlayProbabilityPct:
      r.priorDayPlayProbabilityPct != null && Number.isFinite(Number(r.priorDayPlayProbabilityPct))
        ? Number(r.priorDayPlayProbabilityPct)
        : null,
    playBadgeLabel: r.playBadgeLabel || '',
    isStarter: Boolean(r.isStarter),
    isIrReturnWindow: Boolean(r.isIrReturnWindow),
    isRecentIrPlacement: Boolean(r.isRecentIrPlacement),
    rosterBucket: r.rosterBucket || 'active'
  };
  if (r.snapPct != null) out.snapPct = Number(r.snapPct);
  if (r.depthSlot) out.depthSlot = r.depthSlot;
  if (r.espnUrl) out.espnUrl = r.espnUrl;
  if (r.estimatedSlots && Object.keys(r.estimatedSlots).length > 0) out.estimatedSlots = r.estimatedSlots;
  if (r._officialSlots && Object.keys(r._officialSlots).length > 0) out._officialSlots = r._officialSlots;
  if (r.sustainedInLastGame) out.sustainedInLastGame = true;
  if (r.sustainedInWeek) out.sustainedInWeek = Number(r.sustainedInWeek);
  const note = String(r.beatComment || r.shortComment || '').trim();
  if (note) out.beatComment = note.slice(0, 180);
  if (Array.isArray(r.factors) && r.factors.length > 0) out.factors = r.factors.slice(0, 4);
  return out;
}

function compactIrRowForBootSnapshot(r) {
  if (!r || !r.name) return null;
  const out = {
    playerId: r.playerId ?? r.id ?? null,
    name: String(r.name),
    position: r.position || '',
    jersey: r.jersey ?? null,
    headshotUrl: r.headshotUrl || '',
    injuryType: r.injuryType || '',
    status: r.status || r.gameStatus || 'IR',
    rosterBucket: r.rosterBucket || 'ir',
    isSeasonEnding: Boolean(r.isSeasonEnding),
    isIrReturnWindow: Boolean(r.isIrReturnWindow),
    isPracticeWindowOpen: Boolean(r.isPracticeWindowOpen),
    isPracticeWindowExpected: Boolean(r.isPracticeWindowExpected),
    wed: r.wed || '-',
    thu: r.thu || '-',
    fri: r.fri || '-',
    placedBeforeWeek: r.placedBeforeWeek ?? null,
    earliestEligibleWeek: r.earliestEligibleWeek ?? null,
    projectedReturnWeek: r.projectedReturnWeek ?? null,
    byeWeekNote: String(r.byeWeekNote || '').slice(0, 140),
    eligibleReturnWeek: r.eligibleReturnWeek ?? null,
    placedWeek: r.placedWeek ?? null,
    placedDate: r.placedDate || null,
    gamesMissed: r.gamesMissed ?? null,
    playProbabilityPct: Number.isFinite(Number(r.playProbabilityPct)) ? Number(r.playProbabilityPct) : 0,
    playBadgeLabel: r.playBadgeLabel || (r.isSeasonEnding ? '0% • Out for Season' : '0% • IR'),
    statusNote: String(r.statusNote || '').slice(0, 140)
  };
  if (r.beatNote) out.beatNote = String(r.beatNote).slice(0, 220);
  return out;
}

function getLiveBootSnapshotStorageKey(teamInput = null) {
  const team = resolveTeamConfig(teamInput || getActiveTeamConfig());
  return team.abbr === 'SF' ? 'joshal_49ers_live_boot_snap_v1' : `joshal_${team.slug}_live_boot_snap_v1`;
}

function compactWireItemForBootSnapshot(it) {
  if (!it || typeof it !== 'object') return null;
  const out = {
    id: String(it.id || ''),
    type: it.type || 'article',
    title: String(it.title || '').slice(0, 320),
    publishedAt: it.publishedAt || '',
    url: it.url || '',
    author: it.author || '',
    outletName: it.outletName || ''
  };
  if (it.fullText && it.fullText !== it.title) out.fullText = String(it.fullText).slice(0, 360);
  if (it.isFullTweet) out.isFullTweet = true;
  if (it.summary) out.summary = String(it.summary).slice(0, 260);
  if (it.externalUrl) out.externalUrl = it.externalUrl;
  if (it.externalTitle) out.externalTitle = String(it.externalTitle).slice(0, 180);
  if (it.externalDomain) out.externalDomain = it.externalDomain;
  if (Array.isArray(it.inlineLinks) && it.inlineLinks.length > 0) {
    out.inlineLinks = it.inlineLinks
      .filter(l => l && typeof l.url === 'string' && /^https:\/\//i.test(l.url))
      .slice(0, 4)
      .map(l => ({ text: String(l.text || '').slice(0, 120), url: l.url }));
  }
  if (it.repostedBy) out.repostedBy = String(it.repostedBy).slice(0, 80);
  if (it.quotedPost && typeof it.quotedPost === 'object') {
    const qp = it.quotedPost;
    const compactQp = {
      ...(qp.author ? { author: String(qp.author).slice(0, 80) } : {}),
      ...(qp.authorHandle ? { authorHandle: String(qp.authorHandle).slice(0, 60) } : {}),
      ...(qp.text ? { text: String(qp.text).slice(0, 260) } : {}),
      ...(qp.url ? { url: String(qp.url) } : {}),
      ...(qp.externalUrl ? { externalUrl: String(qp.externalUrl) } : {}),
      ...(qp.externalTitle ? { externalTitle: String(qp.externalTitle).slice(0, 140) } : {}),
      ...(qp.imageUrl ? { imageUrl: String(qp.imageUrl) } : {}),
      ...(Array.isArray(qp.inlineLinks) && qp.inlineLinks.length > 0
        ? {
            inlineLinks: qp.inlineLinks
              .filter(l => l && typeof l.url === 'string' && /^https:\/\//i.test(l.url))
              .slice(0, 3)
              .map(l => ({ text: String(l.text || '').slice(0, 100), url: l.url }))
          }
        : {})
    };
    if (compactQp.text || compactQp.externalUrl || compactQp.imageUrl) {
      out.quotedPost = compactQp;
    }
  }
  if (it.imageUrl) out.imageUrl = it.imageUrl;
  if (Array.isArray(it.imageUrls) && it.imageUrls.length > 0) {
    out.imageUrls = it.imageUrls.filter(u => typeof u === 'string' && /^https:\/\//i.test(u)).slice(0, 4);
  }
  if (it.hasInlineChartImage) out.hasInlineChartImage = true;
  if (it.authorHandle) out.authorHandle = it.authorHandle;
  if (it.authorProfileUrl) out.authorProfileUrl = it.authorProfileUrl;
  if (it.outletId) out.outletId = it.outletId;
  if (it.reporterId) out.reporterId = it.reporterId;
  if (it.reporterName) out.reporterName = it.reporterName;
  if (it.trustTier != null) out.trustTier = it.trustTier;
  if (it.wireSource) out.wireSource = it.wireSource;
  if (it.breakingBadge) out.breakingBadge = it.breakingBadge;
  if (it.category) out.category = it.category;
  if (it.videoId) out.videoId = it.videoId;
  if (it.videoStreamUrl) out.videoStreamUrl = it.videoStreamUrl;
  if (it.externalVideoUrl) out.externalVideoUrl = it.externalVideoUrl;
  if (it.isAnimatedGif) out.isAnimatedGif = true;
  if (it.duration) out.duration = it.duration;
  if (it.inlineVideoUrl) out.inlineVideoUrl = it.inlineVideoUrl;
  if (Array.isArray(it.mentionedPlayers) && it.mentionedPlayers.length > 0) {
    out.mentionedPlayers = it.mentionedPlayers.slice(0, 5);
  }
  return out;
}

/**
 * Persists a lightweight (~30 KB) team-scoped snapshot of freshly hydrated live wire items,
 * completed game results, team record, and matchup lines so subsequent app opens paint
 * today's live state immediately on T=0ms instead of flashing a multi-day-old static JSON bundle.
 */
export function persistLiveBootSnapshot(appData, nowMs = Date.now()) {
  const store = getSafeLocalStorage();
  if (!store || !appData?.meta) return false;
  const activeTeam = resolveTeamConfig(appData.meta.teamAbbr || getActiveTeamConfig());
  const key = getLiveBootSnapshotStorageKey(activeTeam);
  const upstreamMs = Date.parse(appData.meta._upstreamUpdatedAt || appData.meta.updatedAt || '') || 0;
  const rawStream = Array.isArray(appData.news?.rawStream) ? appData.news.rawStream : [];

  const freshWireItems = rawStream
    .filter(it => {
      if (!it || it.isClickbait || it.isAd || isPromotionalAdvertisement(it)) return false;
      const pMs = Date.parse(it.publishedAt || '');
      if (!Number.isFinite(pMs)) return false;
      return !upstreamMs || pMs >= upstreamMs - 2 * 3_600_000;
    })
    .sort((a, b) => (Date.parse(b.publishedAt || '') || 0) - (Date.parse(a.publishedAt || '') || 0))
    .slice(0, LIVE_BOOT_SNAPSHOT_MAX_ITEMS)
    .map(compactWireItemForBootSnapshot)
    .filter(Boolean);

  const completedGamesById = {};
  for (const g of appData.scheduleMatchup?.schedule || []) {
    if (!g || !g.id || g.isByeWeek || !g.completed) continue;
    completedGamesById[String(g.id)] = {
      completed: true,
      completedAt: g.completedAt || null,
      statusState: g.statusState || 'post',
      statusDetail: g.statusDetail || 'Final',
      sfScore: g.sfScore != null ? Number(g.sfScore) : null,
      oppScore: g.oppScore != null ? Number(g.oppScore) : null,
      result: g.result || null,
      oppRecord: g.opponent?.record || ''
    };
  }

  // Persist compact 32-team live W-L(-T) records (~450 bytes) so T=0ms boot has exact post-game
  // opponent & standings records (e.g. NYG 7-4-1) before ESPN standings fetch completes.
  const liveTeamRecordsByAbbr = {};
  if (appData._liveStandingsHydrated) {
    const simInSnap = appData.seasonal?.playoffPicture?.simulatorInputs || null;
    for (const nt of [
      ...(Array.isArray(simInSnap?.conferenceTeams) ? simInSnap.conferenceTeams : []),
      ...(Array.isArray(simInSnap?.nfcTeams) ? simInSnap.nfcTeams : [])
    ]) {
      const ab = normalizeTeamAbbrClient(nt?.abbr || '');
      if (ab && (nt.wins != null || nt.losses != null)) {
        const t = Number(nt.ties || 0);
        liveTeamRecordsByAbbr[ab] = t > 0 ? `${Number(nt.wins || 0)}-${Number(nt.losses || 0)}-${t}` : `${Number(nt.wins || 0)}-${Number(nt.losses || 0)}`;
      }
    }
    for (const [rawAb, st] of Object.entries(simInSnap?.otherConferenceStandings || simInSnap?.afcStandings || {})) {
      const ab = normalizeTeamAbbrClient(rawAb);
      if (ab && st && (st.wins != null || st.losses != null)) {
        const t = Number(st.ties || 0);
        liveTeamRecordsByAbbr[ab] = t > 0 ? `${Number(st.wins || 0)}-${Number(st.losses || 0)}-${t}` : `${Number(st.wins || 0)}-${Number(st.losses || 0)}`;
      }
    }
    if (appData.meta.teamRecord) {
      liveTeamRecordsByAbbr[activeTeam.abbr] = appData.meta.teamRecord;
    }
  }

  const um = appData.scheduleMatchup?.upcomingMatchup || null;
  const formatBootVenue = v =>
    typeof v === 'string'
      ? v
      : [v?.name, v?.city ? `(${v.city})` : ''].filter(Boolean).join(' ') + (v?.surface ? ` • ${v.surface}` : '');
  const recapSnap = appData.scheduleMatchup?.lastCompletedGameRecap || null;
  const latestCompForSnap = (appData.scheduleMatchup?.schedule || [])
    .filter(g => g && g.completed && !g.isByeWeek)
    .sort((a, b) => (Date.parse(b.dateIso || '') || 0) - (Date.parse(a.dateIso || '') || 0))[0] || null;
  const impactScoresByAbbr = {};
  const benchCurMap = appData.health?.leagueHealthBenchmark?.teamScoresCurrent;
  if (benchCurMap && typeof benchCurMap === 'object') {
    const ownScoreVal = Number(benchCurMap[activeTeam.abbr]);
    if (Number.isFinite(ownScoreVal) && ownScoreVal > 0) {
      impactScoresByAbbr[activeTeam.abbr] = Math.round(ownScoreVal * 10) / 10;
    }
    const oppAbbrSnap = normalizeTeamAbbrClient(um?.oppAbbr || '');
    if (oppAbbrSnap && Number.isFinite(Number(benchCurMap[oppAbbrSnap])) && Number(benchCurMap[oppAbbrSnap]) > 0) {
      impactScoresByAbbr[oppAbbrSnap] = Math.round(Number(benchCurMap[oppAbbrSnap]) * 10) / 10;
    }
  }
  if (um?.opponentHealth?.impactWeightedHealthScore != null && Number.isFinite(Number(um.opponentHealth.impactWeightedHealthScore))) {
    const oppAbbrSnap = normalizeTeamAbbrClient(um.oppAbbr || um.opponentHealth.teamAbbr || '');
    if (oppAbbrSnap) {
      impactScoresByAbbr[oppAbbrSnap] = Math.round(Number(um.opponentHealth.impactWeightedHealthScore) * 10) / 10;
    }
  }

  const ownHealthSnapshot = appData.health && !appData.health.gameDayRoster?.isActive
    ? {
        week: Number(appData.health.week || 0) || null,
        practiceReport: (Array.isArray(appData.health.practiceReport) ? appData.health.practiceReport : [])
          .slice(0, 28)
          .map(compactHealthRowForBootSnapshot)
          .filter(Boolean),
        irAndReserveTracker: (Array.isArray(appData.health.irAndReserveTracker) ? appData.health.irAndReserveTracker : [])
          .slice(0, 24)
          .map(compactIrRowForBootSnapshot)
          .filter(Boolean),
        impactScoresByAbbr
      }
    : null;

  const ohForSnap = um?.opponentHealth || null;
  const opponentHealthSnapshot =
    ohForSnap &&
    !ohForSnap._needsHydrationForOpp &&
    !ohForSnap.gameDayRoster?.isActive &&
    (ohForSnap._liveHealthOverlayApplied ||
      (Array.isArray(ohForSnap.injuryReport) && ohForSnap.injuryReport.length > 0) ||
      (Array.isArray(ohForSnap.irReserve) && ohForSnap.irReserve.length > 0) ||
      ohForSnap.impactWeightedHealthScore != null)
      ? {
          teamAbbr: normalizeTeamAbbrClient(um?.oppAbbr || ohForSnap.teamAbbr || ''),
          teamName: um?.oppName || ohForSnap.teamName || '',
          week: Number(um?.week || 0) || null,
          injuryReport: (Array.isArray(ohForSnap.injuryReport) ? ohForSnap.injuryReport : [])
            .slice(0, 24)
            .map(compactHealthRowForBootSnapshot)
            .filter(Boolean),
          irReserve: (Array.isArray(ohForSnap.irReserve) ? ohForSnap.irReserve : [])
            .slice(0, 20)
            .map(compactIrRowForBootSnapshot)
            .filter(Boolean),
          summary: ohForSnap.summary ? { ...ohForSnap.summary } : null,
          impactWeightedHealthScore:
            ohForSnap.impactWeightedHealthScore != null && Number.isFinite(Number(ohForSnap.impactWeightedHealthScore))
              ? Math.round(Number(ohForSnap.impactWeightedHealthScore) * 10) / 10
              : null
        }
      : null;

  const ppForSnap = appData.seasonal?.playoffPicture || null;
  const baseSimSnap = ppForSnap?.baselineSimulation || null;
  const baseTeamOddsSnap = baseSimSnap?.teamOdds || baseSimSnap?.sfOdds || null;
  const playoffSnapshot =
    baseTeamOddsSnap && ppForSnap?.lastSimulatedAt
      ? {
          lastSimulatedAt: ppForSnap.lastSimulatedAt,
          rootingSelectionVersion: ppForSnap.rootingSelectionVersion ?? ROOTING_SELECTION_VERSION,
          sfOdds: { ...baseTeamOddsSnap },
          teamOdds: { ...baseTeamOddsSnap },
          seedProbabilities: baseSimSnap.seedProbabilities ? { ...baseSimSnap.seedProbabilities } : null,
          rootingLeverage: Array.isArray(ppForSnap.rootingLeverage)
            ? ppForSnap.rootingLeverage.slice(0, 16).map(g => ({ ...g }))
            : null
        }
      : null;

  const pwrForSnap = appData.scheduleMatchup?.powerRankings || null;
  const tsForSnap = appData.scheduleMatchup?.teamStats || null;
  const statsSnapshot =
    pwrForSnap || tsForSnap
      ? {
          updatedAt: tsForSnap?.updatedAt || pwrForSnap?.updatedAt || new Date(nowMs).toISOString(),
          powerRankings: pwrForSnap
            ? {
                consensusRank: pwrForSnap.consensusRank ?? null,
                previousRank: pwrForSnap.previousRank ?? null,
                rangeShort: pwrForSnap.rangeShort || '',
                latestCompletedWeek: pwrForSnap.latestCompletedWeek ?? null
              }
            : null,
          unitsOverall: Array.isArray(tsForSnap?.units)
            ? tsForSnap.units.map(u => ({
                id: u.id,
                rank: u.overall?.rank ?? null,
                displayValue: u.overall?.displayValue || ''
              }))
            : null,
          keyStats: tsForSnap?.flatByKey
            ? {
                off_pts_game: tsForSnap.flatByKey.off_pts_game
                  ? { rank: tsForSnap.flatByKey.off_pts_game.rank, displayValue: tsForSnap.flatByKey.off_pts_game.displayValue }
                  : null,
                def_pts_allowed_game: tsForSnap.flatByKey.def_pts_allowed_game
                  ? { rank: tsForSnap.flatByKey.def_pts_allowed_game.rank, displayValue: tsForSnap.flatByKey.def_pts_allowed_game.displayValue }
                  : null,
                margin_turnover_diff: tsForSnap.flatByKey.margin_turnover_diff
                  ? { rank: tsForSnap.flatByKey.margin_turnover_diff.rank, displayValue: tsForSnap.flatByKey.margin_turnover_diff.displayValue }
                  : null
              }
            : null
        }
      : null;

  const payload = {
    snapshotVersion: LIVE_BOOT_SNAPSHOT_VERSION,
    savedAt: new Date(nowMs).toISOString(),
    teamAbbr: activeTeam.abbr,
    upstreamAnchorAt: appData.meta._upstreamUpdatedAt || appData.meta.updatedAt || '',
    meta: {
      teamRecord: appData.meta.teamRecord || '',
      standingSummary: appData.meta.standingSummary || '',
      currentWeek: appData.meta.currentWeek || null
    },
    completedGamesById,
    ...(Object.keys(liveTeamRecordsByAbbr).length >= 16 ? { liveTeamRecordsByAbbr } : {}),
    lastCompletedGameRecap:
      recapSnap && Number(recapSnap.week || 0) > 0 && Number(recapSnap.sfTeamStats?.totalYards || 0) > 0
        ? recapSnap
        : null,
    livePlayedWeek: Number(latestCompForSnap?.week || 0) || null,
    livePlayedGameId: latestCompForSnap?.id ? String(latestCompForSnap.id) : null,
    livePlayedPlayerIds: Array.isArray(appData._livePlayedPlayerIds)
      ? appData._livePlayedPlayerIds.slice(0, 65)
      : [],
    liveDnpPlayerIds: Array.isArray(appData._liveDnpPlayerIds)
      ? appData._liveDnpPlayerIds.slice(0, 20)
      : [],
    upcomingMatchupPatch: um
      ? {
          week: um.week || null,
          gameId: um.gameId || '',
          gameUrl: um.gameUrl || '',
          oppAbbr: um.oppAbbr || '',
          oppName: um.oppName || '',
          oppLogoUrl: um.oppLogoUrl || '',
          homeAway: um.homeAway || 'home',
          oppRecord: um.oppRecord || '',
          sfRecord: um.sfRecord || '',
          dateIso: um.dateIso || null,
          kickoffIso: um.kickoffIso || um.dateIso || null,
          kickoffDisplay: um.kickoffDisplay || '',
          venue: formatBootVenue(um.venue),
          broadcast: um.broadcast || '',
          completed: Boolean(um.completed),
          isGameInProgress: Boolean(um.isGameInProgress),
          statusDetail: um.statusDetail || '',
          betting: um.betting ? { ...um.betting } : null
        }
      : null,
    ownHealthSnapshot,
    opponentHealthSnapshot,
    playoffSnapshot,
    statsSnapshot,
    freshWireItems
  };

  try {
    store.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    try {
      evictExpendableLocalStorageCaches(store, getTeamStorageKeys(activeTeam).prefs || STORAGE_KEY);
      store.setItem(key, JSON.stringify({ ...payload, freshWireItems: freshWireItems.slice(0, 18) }));
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Synchronously merges the last-known live-hydrated wire & schedule delta snapshot into a freshly
 * loaded static bundle BEFORE first paint so returning daily users never see multi-day-old news.
 */
export function hydrateLiveBootSnapshotOnBoot(appData, nowMs = Date.now()) {
  const store = getSafeLocalStorage();
  if (!store || !appData?.meta) return false;
  const activeTeam = resolveTeamConfig(appData.meta.teamAbbr || getActiveTeamConfig());
  const key = getLiveBootSnapshotStorageKey(activeTeam);
  let snap = null;
  try {
    const raw = store.getItem(key);
    if (!raw) return false;
    snap = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!snap || typeof snap !== 'object' || snap.teamAbbr !== activeTeam.abbr) return false;
  const savedMs = Date.parse(snap.savedAt || '');
  if (!Number.isFinite(savedMs) || nowMs - savedMs > LIVE_BOOT_SNAPSHOT_TTL_MS) {
    try {
      store.removeItem(key);
    } catch {}
    return false;
  }

  const upstreamMs = Date.parse(appData.meta._upstreamUpdatedAt || appData.meta.updatedAt || '') || 0;
  let mutated = false;

  // Only patch meta/schedule when snapshot is strictly newer than the loaded static JSON bundle
  if (savedMs > upstreamMs + 60_000) {
    const countGamesInWlt = recStr => {
      const m = String(recStr || '').trim().match(/^(\d{1,2})-(\d{1,2})(?:-(\d))?$/);
      return m ? Number(m[1]) + Number(m[2]) + Number(m[3] || 0) : -1;
    };
    if (
      snap.meta?.teamRecord &&
      snap.meta.teamRecord !== appData.meta.teamRecord &&
      countGamesInWlt(snap.meta.teamRecord) >= countGamesInWlt(appData.meta.teamRecord)
    ) {
      appData.meta.teamRecord = snap.meta.teamRecord;
      mutated = true;
    }
    if (snap.meta?.standingSummary && snap.meta.standingSummary !== appData.meta.standingSummary) {
      appData.meta.standingSummary = snap.meta.standingSummary;
      mutated = true;
    }
    if (snap.meta?.currentWeek && Number(snap.meta.currentWeek) > Number(appData.meta.currentWeek || 0)) {
      appData.meta.currentWeek = Number(snap.meta.currentWeek);
      mutated = true;
    }
    const parseSimpleWlt = str => {
      const m = String(str || '').trim().match(/^(\d{1,2})-(\d{1,2})(?:-(\d))?$/);
      if (!m) return null;
      return { w: Number(m[1]), l: Number(m[2]), t: m[3] != null ? Number(m[3]) : 0 };
    };
    const formatSimpleWlt = r => (r.t > 0 ? `${r.w}-${r.l}-${r.t}` : `${r.w}-${r.l}`);
    const applyLiveRecordToSimInputs = (abbrRaw, recStr) => {
      const ab = normalizeTeamAbbrClient(abbrRaw || '');
      const parsedRec = parseSimpleWlt(recStr);
      if (!ab || !parsedRec) return;
      const simIn = appData.seasonal?.playoffPicture?.simulatorInputs;
      if (!simIn) return;
      for (const list of [simIn.conferenceTeams, simIn.nfcTeams]) {
        if (!Array.isArray(list)) continue;
        for (const nt of list) {
          if (normalizeTeamAbbrClient(nt?.abbr || '') === ab) {
            nt.wins = parsedRec.w;
            nt.losses = parsedRec.l;
            nt.ties = parsedRec.t;
          }
        }
      }
      for (const mapObj of [simIn.otherConferenceStandings, simIn.afcStandings]) {
        if (mapObj && typeof mapObj === 'object' && mapObj[ab]) {
          mapObj[ab].wins = parsedRec.w;
          mapObj[ab].losses = parsedRec.l;
          mapObj[ab].ties = parsedRec.t;
        }
      }
    };

    if (snap.liveTeamRecordsByAbbr && typeof snap.liveTeamRecordsByAbbr === 'object') {
      const recEntries = Object.entries(snap.liveTeamRecordsByAbbr);
      if (recEntries.length >= 16) {
        for (const [ab, recStr] of recEntries) {
          applyLiveRecordToSimInputs(ab, recStr);
        }
        for (const g of appData.scheduleMatchup?.schedule || []) {
          const oppAb = normalizeTeamAbbrClient(g?.opponent?.abbr || '');
          if (oppAb && snap.liveTeamRecordsByAbbr[oppAb] && g.opponent) {
            g.opponent.record = snap.liveTeamRecordsByAbbr[oppAb];
          }
        }
        appData._liveStandingsHydrated = true;
        mutated = true;
      }
    }

    if (snap.completedGamesById && Array.isArray(appData.scheduleMatchup?.schedule)) {
      for (const g of appData.scheduleMatchup.schedule) {
        if (!g || !g.id || g.completed) continue;
        const patch = snap.completedGamesById[String(g.id)];
        if (patch && patch.completed) {
          g.completed = true;
          if (patch.completedAt) g.completedAt = patch.completedAt;
          g.statusState = patch.statusState || 'post';
          g.statusDetail = patch.statusDetail || 'Final';
          if (patch.sfScore != null) g.sfScore = Number(patch.sfScore);
          if (patch.oppScore != null) g.oppScore = Number(patch.oppScore);
          if (patch.result) g.result = patch.result;
          // Ensure newly-completed game's opponent record reflects the Final result immediately on T=0ms boot
          // (e.g. NYG 7-3-1 + SF win -> 7-4-1) even before ESPN live standings finish loading!
          const oppAb = normalizeTeamAbbrClient(g.opponent?.abbr || '');
          if (oppAb && g.opponent) {
            const explicitOppRec = (snap.liveTeamRecordsByAbbr && snap.liveTeamRecordsByAbbr[oppAb]) || patch.oppRecord || '';
            if (explicitOppRec && parseSimpleWlt(explicitOppRec)) {
              g.opponent.record = explicitOppRec;
              applyLiveRecordToSimInputs(oppAb, explicitOppRec);
            } else if (g.opponent.record && patch.result && !(snap.liveTeamRecordsByAbbr && snap.liveTeamRecordsByAbbr[oppAb])) {
              const prevOppWlt = parseSimpleWlt(g.opponent.record);
              if (prevOppWlt) {
                const nextOppWlt = { ...prevOppWlt };
                if (patch.result === 'W') nextOppWlt.l += 1;
                else if (patch.result === 'L') nextOppWlt.w += 1;
                else if (patch.result === 'T') nextOppWlt.t += 1;
                const nextRecStr = formatSimpleWlt(nextOppWlt);
                g.opponent.record = nextRecStr;
                applyLiveRecordToSimInputs(oppAb, nextRecStr);
              }
            }
          }
          mutated = true;
        }
      }
    }
    // Reconcile simulatorInputs.remainingGames and rootingLeverage immediately on boot so T=0ms
    // never flashes completed prior-week games (e.g. Week 14 after Week 14 is Final) and ensures
    // hydrateLiveEspnOverlay runs a full two-week Monte Carlo resync even when live ESPN standings
    // match the boot snapshot's already-patched W-L-T records.
    const bootPp = appData.seasonal?.playoffPicture;
    const bootSimIn = bootPp?.simulatorInputs;
    if (bootSimIn) {
      const remWeeksBeforeBootPrune = new Set(
        (bootSimIn.remainingGames || []).map(rg => Number(rg?.week || 0)).filter(wk => wk >= 1 && wk <= 18)
      );
      const bootPrune = pruneStalePlayoffRemainingGames(bootSimIn, {
        activeTeamAbbr: activeTeam.abbr,
        scheduleGames: appData.scheduleMatchup?.schedule || []
      });
      if (bootPrune.prunedCount > 0) {
        const remWeeksAfterBootPrune = new Set(
          (bootSimIn.remainingGames || []).map(rg => Number(rg?.week || 0)).filter(wk => wk >= 1 && wk <= 18)
        );
        const droppedPriorWeeks = [...remWeeksBeforeBootPrune].filter(wk => !remWeeksAfterBootPrune.has(wk));
        if (droppedPriorWeeks.length > 0) {
          bootSimIn._prunedPriorWeeks = [
            ...new Set([...(Array.isArray(bootSimIn._prunedPriorWeeks) ? bootSimIn._prunedPriorWeeks : []), ...droppedPriorWeeks])
          ];
        }
        const remKeySet = new Set(
          (bootSimIn.remainingGames || []).map(rg => canonicalPlayoffGameKey(rg)).filter(Boolean)
        );
        if (Array.isArray(bootPp.rootingLeverage) && remKeySet.size > 0) {
          bootPp.rootingLeverage = bootPp.rootingLeverage.filter(g => {
            const ck = canonicalPlayoffGameKey(g);
            return !ck || remKeySet.has(ck);
          });
        }
        bootSimIn._needsPlayoffResync = true;
        mutated = true;
      }
    }
    if (
      snap.lastCompletedGameRecap &&
      Number(snap.lastCompletedGameRecap.week || 0) > Number(appData.scheduleMatchup?.lastCompletedGameRecap?.week || 0) &&
      appData.scheduleMatchup
    ) {
      appData.scheduleMatchup.lastCompletedGameRecap = snap.lastCompletedGameRecap;
      mutated = true;
    }
    const latestCompWeekOnBoot = (appData.scheduleMatchup?.schedule || [])
      .filter(g => g && g.completed && !g.isByeWeek)
      .reduce((mx, g) => Math.max(mx, Number(g.week || 0)), 0);
    const snapPlayedWeekValid = !snap.livePlayedWeek || !latestCompWeekOnBoot || Number(snap.livePlayedWeek) >= latestCompWeekOnBoot;
    if (snapPlayedWeekValid && Array.isArray(snap.livePlayedPlayerIds) && snap.livePlayedPlayerIds.length > 0) {
      appData._livePlayedPlayerIds = snap.livePlayedPlayerIds.map(String);
    }
    if (snapPlayedWeekValid && Array.isArray(snap.liveDnpPlayerIds) && snap.liveDnpPlayerIds.length > 0) {
      appData._liveDnpPlayerIds = snap.liveDnpPlayerIds.map(String);
    }

    const um = appData.scheduleMatchup?.upcomingMatchup;
    const umPatch = snap.upcomingMatchupPatch;
    const schedList = Array.isArray(appData.scheduleMatchup?.schedule) ? appData.scheduleMatchup.schedule : [];
    const umSchedRow = um?.gameId
      ? schedList.find(g => g && String(g.id) === String(um.gameId))
      : schedList.find(g => g && Number(g.week) === Number(um?.week) && (g.seasonType || 'REG') === (um?.seasonType || 'REG'));
    const umNowCompletedOnSched = Boolean(umSchedRow?.completed);
    const umPatchAdvancedWeek = Boolean(
      um &&
        umPatch &&
        (Number(umPatch.week || 0) > Number(um.week || 0) ||
          (umPatch.gameId && um.gameId && String(umPatch.gameId) !== String(um.gameId)))
    );

    if (um && (umPatchAdvancedWeek || umNowCompletedOnSched)) {
      const prevUmOppAbbr = normalizeTeamAbbrClient(um.oppAbbr || '');
      const prevUmGameId = String(um.gameId || '');
      const nextUnfinished = schedList.find(g => g && !g.completed && !g.isByeWeek) || null;
      const targetWk = Number(umPatch?.week || nextUnfinished?.week || appData.meta.currentWeek || um.week);
      const nextOppAbbr = normalizeTeamAbbrClient(
        (umPatchAdvancedWeek ? umPatch.oppAbbr : '') || nextUnfinished?.opponent?.abbr || um.oppAbbr || ''
      );
      const nextOppName =
        (umPatchAdvancedWeek ? umPatch.oppName : '') || nextUnfinished?.opponent?.name || nextOppAbbr || um.oppName;
      const nextIsTbdOpp = !nextOppAbbr || nextOppAbbr === 'TBD' || nextOppAbbr === 'BYE';
      const nextDateIso = (umPatchAdvancedWeek ? umPatch.dateIso : null) || nextUnfinished?.dateIso || um.dateIso;
      const formatSchedVenue = v =>
        typeof v === 'string'
          ? v
          : [v?.name, v?.city ? `(${v.city})` : ''].filter(Boolean).join(' ') + (v?.surface ? ` • ${v.surface}` : '');
      const nextVenueStr =
        (umPatchAdvancedWeek && umPatch.venue ? umPatch.venue : '') ||
        (nextUnfinished?.venue ? formatSchedVenue(nextUnfinished.venue) : formatSchedVenue(um.venue));
      const dtNext = nextDateIso ? new Date(nextDateIso) : null;
      const tz = activeTeam.timezone || 'America/Los_Angeles';
      const tzShort = tz === 'America/Los_Angeles' ? 'PT' : tz === 'America/New_York' || tz === 'America/Detroit' ? 'ET' : tz === 'America/Chicago' ? 'CT' : tz === 'America/Denver' ? 'MT' : 'ET';
      const nextKickoffDisp =
        (umPatchAdvancedWeek && umPatch.kickoffDisplay) ||
        (dtNext && !Number.isNaN(dtNext.getTime())
          ? `${dtNext.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: tz })} • ${dtNext.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz })} ${tzShort} (${nextUnfinished?.broadcast || umPatch?.broadcast || 'NFL'})`
          : nextUnfinished?.statusDetail || um.kickoffDisplay || '');

      um.week = targetWk;
      if (umPatchAdvancedWeek && umPatch.gameId) um.gameId = umPatch.gameId;
      else if (nextUnfinished?.id) um.gameId = nextUnfinished.id;
      if (umPatchAdvancedWeek && umPatch.gameUrl) um.gameUrl = umPatch.gameUrl;
      else if (nextUnfinished?.gameUrl) um.gameUrl = nextUnfinished.gameUrl;
      if (nextOppAbbr) um.oppAbbr = nextOppAbbr;
      if (nextOppName) um.oppName = nextOppName;
      if (umPatchAdvancedWeek && umPatch.oppLogoUrl) um.oppLogoUrl = umPatch.oppLogoUrl;
      else if (nextUnfinished?.opponent?.logoUrl) um.oppLogoUrl = nextUnfinished.opponent.logoUrl;
      else if (!nextIsTbdOpp) um.oppLogoUrl = buildEspnTeamLogoUrl(nextOppAbbr);
      um.homeAway = (umPatchAdvancedWeek && umPatch.homeAway) || nextUnfinished?.homeAway || um.homeAway;
      if (umPatchAdvancedWeek && umPatch.oppRecord) um.oppRecord = umPatch.oppRecord;
      else if (nextUnfinished?.opponent?.record) um.oppRecord = nextUnfinished.opponent.record;
      if (umPatch?.sfRecord) um.sfRecord = umPatch.sfRecord;
      if (nextDateIso) {
        um.dateIso = nextDateIso;
        um.kickoffIso = nextDateIso;
      }
      if (nextKickoffDisp) um.kickoffDisplay = nextKickoffDisp;
      if (nextVenueStr) um.venue = nextVenueStr;
      um.broadcast = (umPatchAdvancedWeek && umPatch.broadcast) || nextUnfinished?.broadcast || '';
      um.completed = false;
      um.isGameInProgress = false;
      um.liveState = 'pre';
      um.sfScore = null;
      um.oppScore = null;
      um.result = null;
      um.weather = null;
      um.statusDetail = (umPatchAdvancedWeek && umPatch.statusDetail) || nextUnfinished?.statusDetail || '';
      // Never spread prior-week `um.betting` into Week N+1 — cleanly replace with new-week patch or TBD!
      um.betting =
        umPatchAdvancedWeek && umPatch.betting && Number(umPatch.week || 0) === targetWk
          ? { ...umPatch.betting }
          : {
              spread: 'TBD',
              overUnder: null,
              impliedScore: 'TBD',
              openingSpread: '',
              moneyline: '',
              restAdvantage: ''
            };

      // Atomically purge prior-game coaching matchup, key matchups, franchise history, and opponentHealth
      // (including consecutive-week rematches like Wk 18 -> Wild Card against the same opponent!)
      const oppChangedOnBoot = Boolean(nextOppAbbr && nextOppAbbr !== prevUmOppAbbr);
      const gameChangedOnBoot = Boolean(umPatchAdvancedWeek || umNowCompletedOnSched || (um.gameId && String(um.gameId) !== prevUmGameId));
      if (gameChangedOnBoot || oppChangedOnBoot || hasCrossOpponentCoachLeak(um.coachingMatchup?.headline || '', activeTeam, nextOppAbbr)) {
        um.aiMatchupMeta = null;
        um.coachingMatchup = buildDeterministicCoachingMatchup({
          team: activeTeam,
          metaCoaches: appData.meta?.coaches || null,
          week: targetWk,
          oppAbbr: nextOppAbbr,
          oppName: um.oppName,
          sfRecord: um.sfRecord || appData.meta?.teamRecord || '',
          oppRecord: um.oppRecord,
          oppCoachName: nextUnfinished?.opponent?.coach || '',
          homeAway: um.homeAway || 'home',
          teamStats: appData.scheduleMatchup?.teamStats || null,
          betting: um.betting || null
        });
        um.keyMatchupsMatrix = [];
        if (um.franchiseHistory) {
          if (nextIsTbdOpp) {
            um.franchiseHistory = {
              ...(um.franchiseHistory || {}),
              allTimeRecord: `${activeTeam.nickname} vs. Opponent TBD`,
              recentRecord: '',
              lastMeetingNote: 'Awaiting official opponent confirmation.',
              recentGames: []
            };
          } else {
            um.franchiseHistory = resolveLiveFranchiseHistoryForOpponent(um.franchiseHistory, {
              teamAbbr: activeTeam.abbr,
              teamNickname: activeTeam.nickname,
              oppAbbr: nextOppAbbr,
              oppShortName: nextUnfinished?.opponent?.shortName || um.oppName,
              scheduleGames: schedList,
              pfrQueryUrl: buildPfrHeadToHeadUrl(activeTeam.abbr, nextOppAbbr),
              keepExistingGames: false
            });
          }
        }
      }
      if (um.opponentHealth && (gameChangedOnBoot || oppChangedOnBoot || normalizeTeamAbbrClient(um.opponentHealth.teamAbbr || '') !== nextOppAbbr)) {
        um.opponentHealth.teamAbbr = nextOppAbbr;
        um.opponentHealth.teamName = um.oppName;
        um.opponentHealth.teamInjuriesUrl = nextIsTbdOpp
          ? 'https://www.espn.com/nfl/injuries'
          : buildEspnTeamInjuriesUrl(nextOppAbbr);
        um.opponentHealth.gameDayRoster = null;
        um.opponentHealth.liveInGameInjuries = [];
        um.opponentHealth._hasLiveOfficialCurrentWeekReport = false;
        um.opponentHealth._officialCoveredSlots = {};
        um.opponentHealth._hasOfficialGameDesignations = false;
        um.opponentHealth._liveHealthOverlayApplied = false;
        delete um.opponentHealth._preGameInjuryReport;
        delete um.opponentHealth._preGameKeyStartersHealthy;
        um.opponentHealth.injuryReport = [];
        um.opponentHealth.keyStartersHealthy = [];
        um.opponentHealth.irReserve = [];
        um.opponentHealth.activeRoster = [];
        um.opponentHealth.summary = computeTeamHealthSummary({
          injuryReport: [],
          irReserve: [],
          totalStarters: 22
        });
        um.opponentHealth._needsHydrationForOpp = nextOppAbbr;
      }
      appData.liveGameDay = null;
      appData._oppNewsWire = [];

      if (appData.meta.currentWeek && targetWk > Number(appData.meta.currentWeek)) {
        appData.meta.currentWeek = targetWk;
      }
      if (appData.depthChart && targetWk > Number(appData.depthChart.week || 0)) {
        appData.depthChart.week = targetWk;
      }
      // Roll stale static pre-game health forward on boot so prior-week DNP/LP rows AND two-week-old
      // `sustainedInLastGame` flags (e.g. Week 12 Seahawks injuries on a Week 13 static bundle) never bleed into Week 14!
      if (appData.health && Number(appData.health.week || 0) < targetWk) {
        const priorHealthWk = Number(appData.health.week || 0);
        const justCompletedWk = targetWk - 1;
        appData.health.week = targetWk;
        appData.health.gameDayRoster = null;
        delete appData.health._preGamePracticeReport;
        delete appData.health._liveSustainedInGameRows;

        // Purge stale `sustainedInLastGame` / `exitedPriorGameWithoutReturn` / `INACTIVE` flags from static roster
        // that belonged to an earlier week (`priorHealthWk - 1`, NOT the just-completed `justCompletedWk`!).
        for (const rp of appData.roster?.players || []) {
          if (!rp?.health) continue;
          const sustWk = Number(rp.health.sustainedInWeek || 0);
          if (rp.health.sustainedInLastGame && (!sustWk || sustWk < justCompletedWk)) {
            rp.health.sustainedInLastGame = false;
            rp.health.exitedPriorGameWithoutReturn = false;
          }
          if (rp.rosterBucket === 'active') {
            if (priorHealthWk > 0 && priorHealthWk < justCompletedWk && !rp.health.sustainedInLastGame) {
              rp.health.isOnPracticeReport = false;
            }
            rp.health.wed = '-';
            rp.health.thu = '-';
            rp.health.fri = '-';
            rp.health._estimatedSlots = {};
            rp.health._officialSlots = {};
            if (String(rp.health.fantasyStatusAbbr || '').toUpperCase() === 'INACTIVE') {
              rp.health.fantasyStatusAbbr = '';
            }
            if (/^inactive$/i.test(String(rp.health.shortComment || '').trim())) {
              rp.health.shortComment = '';
            }
            if (/^inactive$/i.test(String(rp.health.longComment || '').trim())) {
              rp.health.longComment = '';
            }
          }
        }

        const playedSet = new Set((appData._livePlayedPlayerIds || []).map(String));
        const prevRows = Array.isArray(appData.health.practiceReport) ? appData.health.practiceReport : [];
        const filteredRows = prevRows
          .map(r => {
            if (!r) return null;
            const sustWk = Number(r.sustainedInWeek || 0);
            const isStalePriorSustained = Boolean(r.sustainedInLastGame) && (!sustWk || sustWk < justCompletedWk);
            if (!isStalePriorSustained) return r;
            return {
              ...r,
              sustainedInLastGame: false,
              exitedPriorGameWithoutReturn: false
            };
          })
          .filter(r => {
            if (!r) return false;
            if (r.isInGameInjury || (r.sustainedInLastGame && Number(r.sustainedInWeek || 0) >= justCompletedWk)) {
              return true;
            }
            const pid = String(r.playerId || '');
            if (pid && playedSet.has(pid)) return false;
            // Without played-ID confirmation, drop players who had Vet Rest / cleared status
            if (/vet\s*rest|not\s+injury\s+related|\bnir\b/i.test(`${r.injuryType || ''} ${r.wed || ''} ${r.thu || ''} ${r.fri || ''}`)) {
              return false;
            }
            // Drop rows whose static `priorHealthWk` is older than the just-completed week unless still confirmed
            if (priorHealthWk > 0 && priorHealthWk < justCompletedWk) return false;
            return true;
          });
        appData.health.practiceReport = rolloverPracticeReportForUpcomingWeek(filteredRows, {
          clearPracticeDays: true,
          upcomingWeek: targetWk,
          schedule: appData.scheduleMatchup?.schedule || []
        });
      }
      mutated = true;
    } else if (um && umPatch && umPatch.gameId && String(umPatch.gameId) === String(um.gameId)) {
      if (umPatch.betting && um.betting) {
        um.betting = { ...um.betting, ...umPatch.betting };
        mutated = true;
      }
      if (umPatch.sfRecord) um.sfRecord = umPatch.sfRecord;
      if (umPatch.oppRecord) um.oppRecord = umPatch.oppRecord;
      if (umPatch.completed && !um.completed) {
        um.completed = true;
        um.statusDetail = umPatch.statusDetail || 'Final';
        mutated = true;
      }
    }

    // Restore live own-team health snapshot synchronously at T=0ms (prevents 92% -> 90% jump!)
    const ownHSnap = snap.ownHealthSnapshot;
    const activeHealthWk = Number(appData.health?.week || appData.meta?.currentWeek || 0);
    if (
      ownHSnap &&
      appData.health &&
      (!ownHSnap.week || !activeHealthWk || Number(ownHSnap.week) >= activeHealthWk)
    ) {
      if (ownHSnap.week && Number(ownHSnap.week) > Number(appData.health.week || 0)) {
        appData.health.week = Number(ownHSnap.week);
      }
      if (Array.isArray(ownHSnap.practiceReport)) {
        appData.health.practiceReport = ownHSnap.practiceReport.map(r => ({ ...r }));
        mutated = true;
      }
      if (Array.isArray(ownHSnap.irAndReserveTracker) && ownHSnap.irAndReserveTracker.length > 0) {
        appData.health.irAndReserveTracker = ownHSnap.irAndReserveTracker.map(r => ({ ...r }));
        mutated = true;
      }
      if (ownHSnap.impactScoresByAbbr && typeof ownHSnap.impactScoresByAbbr === 'object') {
        if (!appData.health.leagueHealthBenchmark) appData.health.leagueHealthBenchmark = {};
        if (!appData.health.leagueHealthBenchmark.teamScoresCurrent) {
          appData.health.leagueHealthBenchmark.teamScoresCurrent = {};
        }
        for (const [ab, val] of Object.entries(ownHSnap.impactScoresByAbbr)) {
          if (Number.isFinite(Number(val)) && Number(val) > 0) {
            appData.health.leagueHealthBenchmark.teamScoresCurrent[normalizeTeamAbbrClient(ab)] = Number(val);
          }
        }
        mutated = true;
      }
      // Sync restored live probabilities onto roster players so buildWeeklyImpactHealthModel matches at T=0ms
      const prById = new Map();
      const prByKey = new Map();
      for (const r of appData.health.practiceReport || []) {
        if (r?.playerId) prById.set(String(r.playerId), r);
        const ck = canonicalInjuryPlayerKey(r?.name || '');
        if (ck) prByKey.set(ck, r);
      }
      const irById = new Map();
      const irByKey = new Map();
      for (const r of appData.health.irAndReserveTracker || []) {
        if (r?.playerId) irById.set(String(r.playerId), r);
        const ck = canonicalInjuryPlayerKey(r?.name || '');
        if (ck) irByKey.set(ck, r);
      }
      for (const p of appData.roster?.players || []) {
        if (!p) continue;
        const pid = String(p.id || '');
        const ck = canonicalInjuryPlayerKey(p.name || '');
        const prHit = (pid && prById.get(pid)) || (ck && prByKey.get(ck)) || null;
        const irHit = (pid && irById.get(pid)) || (ck && irByKey.get(ck)) || null;
        if (prHit) {
          p.health = {
            ...(p.health || {}),
            isOnPracticeReport: true,
            injuryType: prHit.injuryType || p.health?.injuryType || '',
            status: prHit.gameStatus || prHit.status || p.health?.status || 'Questionable',
            playProbabilityPct: prHit.playProbabilityPct ?? p.health?.playProbabilityPct ?? 75,
            playBadgeLabel: prHit.playBadgeLabel || p.health?.playBadgeLabel || '',
            wed: prHit.wed || '-',
            thu: prHit.thu || '-',
            fri: prHit.fri || '-',
            ...(prHit.estimatedSlots && typeof prHit.estimatedSlots === 'object'
              ? { _estimatedSlots: { ...prHit.estimatedSlots } }
              : {}),
            ...(prHit._officialSlots && typeof prHit._officialSlots === 'object'
              ? { _officialSlots: { ...prHit._officialSlots } }
              : {}),
            ...(prHit.isIrReturnWindow ? { isPracticeWindowOpen: true } : {}),
            ...(prHit.isRecentIrPlacement ? { isRecentIrPlacement: true } : {})
          };
          if (prHit.isIrReturnWindow) p.rosterBucket = 'ir';
          else if (p.rosterBucket === 'ir' && prHit.rosterBucket === 'active') p.rosterBucket = 'active';
        } else if (irHit) {
          p.rosterBucket = 'ir';
          const preservedStatus =
            irHit.status ||
            (irHit.isSeasonEnding || p.health?.isSeasonEnding ? 'Season-Ending IR' : p.health?.status || 'IR');
          const preservedBadge =
            irHit.playBadgeLabel ||
            (irHit.isSeasonEnding || p.health?.isSeasonEnding ? '0% • Out for Season' : p.health?.playBadgeLabel || '0% • IR');
          p.health = {
            ...(p.health || {}),
            isOnPracticeReport: Boolean(
              irHit.isRecentIrPlacement ||
                (Boolean(irHit.isPracticeWindowOpen || p.health?.isPracticeWindowOpen) &&
                  Number(irHit.playProbabilityPct) > 0)
            ),
            status: preservedStatus,
            isSeasonEnding: Boolean(irHit.isSeasonEnding || p.health?.isSeasonEnding),
            playProbabilityPct: Number.isFinite(Number(irHit.playProbabilityPct)) ? Number(irHit.playProbabilityPct) : 0,
            playBadgeLabel: preservedBadge
          };
        } else if (p.rosterBucket === 'active' && p.health) {
          p.health.isOnPracticeReport = false;
          p.health.status = 'Active';
          p.health.playProbabilityPct = 98;
          p.health.playBadgeLabel = '98% • Full Go';
          p.health.wed = '-';
          p.health.thu = '-';
          p.health.fri = '-';
        }
      }
    }

    // Restore live opponent health snapshot synchronously at T=0ms (prevents 5s blank Chiefs health on Home & Matchup!)
    const oppHSnap = snap.opponentHealthSnapshot;
    const curOppAbbrBoot = normalizeTeamAbbrClient(um?.oppAbbr || um?.opponentHealth?.teamAbbr || '');
    if (
      oppHSnap &&
      um?.opponentHealth &&
      curOppAbbrBoot &&
      normalizeTeamAbbrClient(oppHSnap.teamAbbr || '') === curOppAbbrBoot &&
      (!oppHSnap.week || !um.week || Number(oppHSnap.week) === Number(um.week))
    ) {
      um.opponentHealth.teamAbbr = curOppAbbrBoot;
      if (oppHSnap.teamName) um.opponentHealth.teamName = oppHSnap.teamName;
      um.opponentHealth.injuryReport = Array.isArray(oppHSnap.injuryReport)
        ? oppHSnap.injuryReport.map(r => ({ ...r }))
        : [];
      um.opponentHealth.irReserve = Array.isArray(oppHSnap.irReserve)
        ? oppHSnap.irReserve.map(r => ({ ...r }))
        : [];
      um.opponentHealth.summary = oppHSnap.summary
        ? { ...oppHSnap.summary }
        : computeTeamHealthSummary({
            injuryReport: um.opponentHealth.injuryReport,
            irReserve: um.opponentHealth.irReserve,
            totalStarters: 22
          });
      if (oppHSnap.impactWeightedHealthScore != null && Number.isFinite(Number(oppHSnap.impactWeightedHealthScore))) {
        um.opponentHealth.impactWeightedHealthScore = Number(oppHSnap.impactWeightedHealthScore);
        if (appData.health?.leagueHealthBenchmark?.teamScoresCurrent) {
          appData.health.leagueHealthBenchmark.teamScoresCurrent[curOppAbbrBoot] = Number(oppHSnap.impactWeightedHealthScore);
        }
      }
      um.opponentHealth._liveHealthOverlayApplied = true;
      delete um.opponentHealth._needsHydrationForOpp;
      mutated = true;
    }

    // Restore live Playoff Odds baseline snapshot synchronously at T=0ms
    const pSnap = snap.playoffSnapshot;
    const ppBoot = appData.seasonal?.playoffPicture;
    if ((pSnap?.teamOdds || pSnap?.sfOdds) && ppBoot?.baselineSimulation) {
      const snapSimMs = Date.parse(pSnap.lastSimulatedAt || '') || 0;
      const staticSimMs = Date.parse(ppBoot.lastSimulatedAt || '') || 0;
      const snapOdds = pSnap.teamOdds || pSnap.sfOdds;
      if (!staticSimMs || snapSimMs > staticSimMs) {
        const mergedOdds = {
          ...(ppBoot.baselineSimulation.teamOdds || ppBoot.baselineSimulation.sfOdds || {}),
          ...snapOdds
        };
        ppBoot.baselineSimulation.sfOdds = mergedOdds;
        ppBoot.baselineSimulation.teamOdds = mergedOdds;
        if (Array.isArray(ppBoot.baselineSimulation.allTeamOdds) && mergedOdds.abbr) {
          const normMergedAbbr = normalizeTeamAbbrClient(mergedOdds.abbr);
          ppBoot.baselineSimulation.allTeamOdds = ppBoot.baselineSimulation.allTeamOdds.map(row =>
            normalizeTeamAbbrClient(row?.abbr) === normMergedAbbr ? { ...row, ...mergedOdds } : row
          );
        }
        if (pSnap.seedProbabilities) {
          ppBoot.baselineSimulation.seedProbabilities = { ...pSnap.seedProbabilities };
        }
        if (
          Array.isArray(pSnap.rootingLeverage) &&
          pSnap.rootingLeverage.length > 0 &&
          pSnap.rootingSelectionVersion === ROOTING_SELECTION_VERSION
        ) {
          const remKeysBoot = new Set(
            (ppBoot.simulatorInputs?.remainingGames || []).map(rg => canonicalPlayoffGameKey(rg)).filter(Boolean)
          );
          const validSnapRooting = pSnap.rootingLeverage.filter(g => {
            const ck = canonicalPlayoffGameKey(g);
            return !ck || remKeysBoot.size === 0 || remKeysBoot.has(ck);
          });
          if (validSnapRooting.length > 0) {
            ppBoot.rootingLeverage = validSnapRooting;
            ppBoot.rootingSelectionVersion = ROOTING_SELECTION_VERSION;
          }
        }
        if (Array.isArray(ppBoot.seedPathCards)) {
          ppBoot.seedPathCards = projectSeedPathCardsForOdds(ppBoot.seedPathCards, mergedOdds);
        }
        if (pSnap.lastSimulatedAt) ppBoot.lastSimulatedAt = pSnap.lastSimulatedAt;
        if (ppBoot.simulatorInputs) ppBoot.simulatorInputs._needsPlayoffResync = true;
        mutated = true;
      }
    }

    // Restore compact live Power Rankings & Team Stats summary synchronously at T=0ms
    const stSnap = snap.statsSnapshot;
    if (stSnap && appData.scheduleMatchup) {
      const snapStMs = Date.parse(stSnap.updatedAt || '') || 0;
      const staticStMs = Date.parse(appData.scheduleMatchup.teamStats?.updatedAt || appData.meta?.updatedAt || '') || 0;
      if (snapStMs > staticStMs) {
        if (stSnap.powerRankings && appData.scheduleMatchup.powerRankings) {
          const pr = appData.scheduleMatchup.powerRankings;
          if (stSnap.powerRankings.consensusRank != null) pr.consensusRank = stSnap.powerRankings.consensusRank;
          if (stSnap.powerRankings.previousRank != null) pr.previousRank = stSnap.powerRankings.previousRank;
          if (stSnap.powerRankings.rangeShort) pr.rangeShort = stSnap.powerRankings.rangeShort;
          if (stSnap.powerRankings.latestCompletedWeek != null) pr.latestCompletedWeek = stSnap.powerRankings.latestCompletedWeek;
        }
        if (Array.isArray(stSnap.unitsOverall) && Array.isArray(appData.scheduleMatchup.teamStats?.units)) {
          const uMap = new Map(stSnap.unitsOverall.map(u => [u.id, u]));
          for (const u of appData.scheduleMatchup.teamStats.units) {
            const hit = uMap.get(u.id);
            if (hit && u.overall) {
              if (hit.rank != null) u.overall.rank = hit.rank;
              if (hit.displayValue) u.overall.displayValue = hit.displayValue;
            }
          }
        }
        if (stSnap.keyStats && appData.scheduleMatchup.teamStats?.flatByKey) {
          for (const [k, v] of Object.entries(stSnap.keyStats)) {
            if (v && appData.scheduleMatchup.teamStats.flatByKey[k]) {
              if (v.rank != null) appData.scheduleMatchup.teamStats.flatByKey[k].rank = v.rank;
              if (v.displayValue) appData.scheduleMatchup.teamStats.flatByKey[k].displayValue = v.displayValue;
            }
          }
        }
        mutated = true;
      }
    }
  }

  if (Array.isArray(snap.freshWireItems) && snap.freshWireItems.length > 0 && appData.news) {
    const existingStream = Array.isArray(appData.news.rawStream) ? appData.news.rawStream : [];
    const existingMaxMs = existingStream.reduce((mx, it) => {
      const p = Date.parse(it?.publishedAt || '');
      return Number.isFinite(p) && p > mx ? p : mx;
    }, 0);
    const newerItems = snap.freshWireItems.filter(it => {
      if (!it || !it.url || !it.title || it.isClickbait || it.isAd || isPromotionalAdvertisement(it)) return false;
      const p = Date.parse(it.publishedAt || '');
      return Number.isFinite(p) && nowMs - p <= 72 * 3_600_000 && p >= existingMaxMs - 2 * 3_600_000;
    });
    if (newerItems.length > 0) {
      const merged = dedupeRawStreamAtomically([...newerItems, ...existingStream]);
      appData.news.rawStream = sortNewsWithBreakingPriority(
        filterOutOpposingTeamInjuryItems(filterOutCompletedGameAvailabilityItems(merged, appData, nowMs), appData),
        nowMs,
        { appData }
      );
      mutated = true;
    }
  }

  if (mutated) {
    appData._liveBootSnapshotSavedAt = snap.savedAt;
  }
  return mutated;
}

/**
 * Pure deterministic betting & rest enrichment helper shared across all 32 NFL teams.
 * Guarantees Implied Score, Opening Spread, Moneyline, and Rest Advantage are never blank
 * even when static team bundles or live ESPN pickcenter only include Spread + O/U.
 */
export function computeMatchupBettingFields({
  teamAbbr = 'SF',
  oppAbbr = 'OPP',
  isHome = true,
  spreadRaw = '',
  overUnderRaw = null,
  openingSpreadRaw = '',
  moneylineRaw = '',
  restAdvantageRaw = '',
  restAdvantageDays = null,
  pickcenter = null,
  schedule = [],
  nextGame = null,
  completedGames = []
} = {}) {
  const normAbbr = a => {
    const c = String(a || '').trim().toUpperCase();
    const m = { LA: 'LAR', STL: 'LAR', WSH: 'WAS', JAC: 'JAX', OAK: 'LV', SD: 'LAC' };
    return m[c] || c;
  };
  const dispTeam = String(teamAbbr || 'SF').trim().toUpperCase();
  const dispOpp = String(oppAbbr || 'OPP').trim().toUpperCase();
  const canonTeam = normAbbr(dispTeam);
  const canonOpp = normAbbr(dispOpp);

  const parseSignedSpread = raw => {
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    const s = String(raw || '').trim();
    if (!s || /^(?:tbd|check espn|n\/a|—|-)$/i.test(s)) return null;
    if (/^(?:pk|pick|even)$/i.test(s)) return 0;
    const m = s.match(/^([A-Z]{2,4})\s*([+-]?\d+(?:\.\d+)?)$/i);
    if (m) {
      const fav = normAbbr(m[1]);
      const val = Number(m[2]);
      if (!Number.isFinite(val)) return null;
      if (fav === canonTeam) return val <= 0 ? val : val;
      if (fav === canonOpp) return val <= 0 ? Math.abs(val) : -val;
      // Reject stale prior-opponent spread strings (e.g. "NYG +3.5" on a Rams matchup)
      return null;
    }
    const bare = Number(s);
    return Number.isFinite(bare) ? bare : null;
  };

  let teamSpreadNum = null;
  if (pickcenter?.details) {
    teamSpreadNum = parseSignedSpread(pickcenter.details);
  }
  if (teamSpreadNum == null && pickcenter?.spread != null && Number.isFinite(Number(pickcenter.spread))) {
    // ESPN pickcenter.spread is signed for home team (negative = home favored)
    const homeSp = Number(pickcenter.spread);
    teamSpreadNum = isHome ? homeSp : -homeSp;
  }
  if (teamSpreadNum == null) {
    teamSpreadNum = parseSignedSpread(spreadRaw);
  }
  if (teamSpreadNum == null && nextGame?.spreadLineSf != null && Number.isFinite(Number(nextGame.spreadLineSf))) {
    teamSpreadNum = Number(nextGame.spreadLineSf);
  }
  if (teamSpreadNum == null && nextGame?.spreadLine != null && Number.isFinite(Number(nextGame.spreadLine))) {
    teamSpreadNum = Number(nextGame.spreadLine);
  }

  let ouNum = null;
  for (const cand of [pickcenter?.overUnder, overUnderRaw, nextGame?.totalLine]) {
    const n = Number(cand);
    if (Number.isFinite(n) && n >= 20 && n <= 85) {
      ouNum = Math.round(n * 2) / 2;
      break;
    }
  }

  let spreadDisplay = String(pickcenter?.details || '').trim();
  if (!spreadDisplay) {
    if (teamSpreadNum != null) {
      spreadDisplay =
        teamSpreadNum === 0
          ? 'PK'
          : teamSpreadNum < 0
            ? `${dispTeam} ${teamSpreadNum.toFixed(1)}`
            : `${dispTeam} +${teamSpreadNum.toFixed(1)}`;
    } else {
      const cleanRaw = String(spreadRaw || '').trim();
      const rawAbbrM = cleanRaw.match(/^([A-Z]{2,4})\s*[+-]?\d/i);
      const isStaleOtherTeamSpread =
        Boolean(rawAbbrM) && normAbbr(rawAbbrM[1]) !== canonTeam && normAbbr(rawAbbrM[1]) !== canonOpp;
      spreadDisplay = cleanRaw && !/^check espn/i.test(cleanRaw) && !isStaleOtherTeamSpread ? cleanRaw : 'TBD';
    }
  }

  const overUnderDisplay = ouNum != null ? ouNum : 'TBD';

  const impliedScore =
    teamSpreadNum != null && ouNum != null
      ? `${dispTeam} ${((ouNum - teamSpreadNum) / 2).toFixed(1)} – ${dispOpp} ${((ouNum + teamSpreadNum) / 2).toFixed(1)}`
      : 'TBD';

  const fmtMl = v => {
    const n = Number(v);
    if (!Number.isFinite(n) || n === 0) return null;
    return n > 0 ? `+${Math.round(n)}` : `${Math.round(n)}`;
  };
  const teamMlRaw = isHome ? pickcenter?.homeTeamOdds?.moneyLine : pickcenter?.awayTeamOdds?.moneyLine;
  const oppMlRaw = isHome ? pickcenter?.awayTeamOdds?.moneyLine : pickcenter?.homeTeamOdds?.moneyLine;
  let moneyline = '';
  if (teamMlRaw != null && oppMlRaw != null && fmtMl(teamMlRaw) && fmtMl(oppMlRaw)) {
    moneyline = `${dispTeam} ${fmtMl(teamMlRaw)} | ${dispOpp} ${fmtMl(oppMlRaw)}`;
  } else if (moneylineRaw && String(moneylineRaw).trim() && !/^tbd$/i.test(String(moneylineRaw).trim())) {
    moneyline = String(moneylineRaw).trim();
  } else if (teamSpreadNum != null) {
    if (Math.abs(teamSpreadNum) < 0.25) {
      moneyline = `${dispTeam} -110 | ${dispOpp} -110`;
    } else {
      // Calibrated NFL spread-to-moneyline conversion (logistic scale 4.2 pts, ~4.5% standard vig)
      const pTeam = Math.max(0.06, Math.min(0.94, 1 / (1 + Math.exp(teamSpreadNum / 4.2))));
      const pOpp = 1 - pTeam;
      const toAmer = p => {
        const raw = p >= 0.5 ? -((p / (1 - p)) * 100) : ((1 - p) / p) * 100;
        const snapped = Math.round(raw / 5) * 5;
        return snapped === 0 ? -110 : snapped;
      };
      const tMl = toAmer(Math.min(0.95, pTeam * 1.022));
      const oMl = toAmer(Math.min(0.95, pOpp * 1.022));
      moneyline = `${dispTeam} ${fmtMl(tMl)} | ${dispOpp} ${fmtMl(oMl)}`;
    }
  } else {
    moneyline = 'TBD';
  }

  const openSpreadLine = isHome
    ? pickcenter?.pointSpread?.home?.open?.line
    : pickcenter?.pointSpread?.away?.open?.line;
  let openingSpread = '';
  if (openSpreadLine != null && String(openSpreadLine).trim()) {
    const prov = String(pickcenter?.provider?.name || 'Sportsbook Consensus').trim();
    openingSpread = `Opened ${dispTeam} ${openSpreadLine} (${prov})`;
  } else if (openingSpreadRaw && String(openingSpreadRaw).trim()) {
    openingSpread = String(openingSpreadRaw).trim();
  } else if (spreadDisplay && spreadDisplay !== 'TBD') {
    openingSpread = `Consensus ${spreadDisplay}`;
  } else {
    openingSpread = 'Consensus Line TBD';
  }

  // Compute Rest Advantage (prefer explicit nflverse `restAdvantageDays`, else derive from schedule + league games)
  let resolvedRestDelta =
    restAdvantageDays != null && Number.isFinite(Number(restAdvantageDays))
      ? Number(restAdvantageDays)
      : nextGame?.restAdvantageDays != null && Number.isFinite(Number(nextGame.restAdvantageDays))
        ? Number(nextGame.restAdvantageDays)
        : null;

  let teamOffBye = false;
  let oppOffBye = false;
  if (resolvedRestDelta == null && nextGame?.dateIso && Array.isArray(schedule) && schedule.length > 0) {
    const nextKoMs = Date.parse(nextGame.dateIso);
    const nextWk = Number(nextGame.week || 0);
    if (Number.isFinite(nextKoMs) && nextWk > 1) {
      const prevTeamGame = [...schedule]
        .filter(
          g =>
            g &&
            !g.isByeWeek &&
            (g.seasonType || 'REG') === 'REG' &&
            Number(g.week || 0) < nextWk &&
            g.dateIso &&
            Number.isFinite(Date.parse(g.dateIso))
        )
        .sort((a, b) => Number(b.week || 0) - Number(a.week || 0))[0];
      if (prevTeamGame) {
        const teamRestDays = Math.max(3, Math.min(16, Math.round((nextKoMs - Date.parse(prevTeamGame.dateIso)) / 86_400_000)));
        teamOffBye = Number(prevTeamGame.week) <= nextWk - 2;
        let oppRestDays = 7;
        if (Array.isArray(completedGames) && completedGames.length > 0) {
          const prevOppGames = completedGames
            .filter(
              cg =>
                cg &&
                Number(cg.week || 0) < nextWk &&
                (normAbbr(cg.home) === canonOpp || normAbbr(cg.away) === canonOpp)
            )
            .sort((a, b) => Number(b.week || 0) - Number(a.week || 0));
          const prevOpp = prevOppGames[0];
          if (prevOpp) {
            oppOffBye = Number(prevOpp.week) <= nextWk - 2;
            if (prevOpp.dateIso && Number.isFinite(Date.parse(prevOpp.dateIso))) {
              oppRestDays = Math.max(3, Math.min(16, Math.round((nextKoMs - Date.parse(prevOpp.dateIso)) / 86_400_000)));
            } else if (oppOffBye) {
              oppRestDays = 14;
            }
          }
        }
        resolvedRestDelta = teamRestDays - oppRestDays;
      }
    }
  }

  // Prefer freshly computed numeric `resolvedRestDelta` over potentially stale `restAdvantageRaw` text
  let restAdvantage = '';
  if (resolvedRestDelta != null && resolvedRestDelta > 0) {
    restAdvantage = `+${resolvedRestDelta} Days Rest Advantage${teamOffBye ? ` (${dispTeam} off Bye)` : ''}`;
  } else if (resolvedRestDelta != null && resolvedRestDelta < 0) {
    restAdvantage = `${resolvedRestDelta} Days Rest Differential (${dispOpp} ${oppOffBye ? 'off Bye' : 'extra rest'})`;
  } else if (resolvedRestDelta === 0) {
    restAdvantage = 'Even Rest (Standard Prep Week)';
  } else {
    restAdvantage = String(restAdvantageRaw || '').trim() || 'Even Rest (Standard Prep Week)';
  }

  return {
    spread: spreadDisplay,
    overUnder: overUnderDisplay,
    impliedScore,
    openingSpread,
    moneyline,
    restAdvantage
  };
}

/**
 * Single source of truth for Upcoming Matchup betting & rest advantage fields shared across
 * both Home (`homeView.js`) and Matchup (`seasonMatchupView.js`) for all 32 NFL teams.
 */
export function resolveUpcomingMatchupBetting(appData, activeTeam = getActiveTeamConfig()) {
  const um = appData?.scheduleMatchup?.upcomingMatchup || {};
  const bet = um.betting || {};
  const umStNorm = String(um.seasonType || '').toUpperCase();
  const sched = Array.isArray(appData?.scheduleMatchup?.schedule) ? appData.scheduleMatchup.schedule : [];
  const matchedSchedGame = sched.find(
    g =>
      g &&
      !g.isByeWeek &&
      ((um.gameId && String(g.id) === String(um.gameId)) ||
        (Number(g.week) === Number(um.week) &&
          (!umStNorm || String(g.seasonType || 'REG').toUpperCase() === umStNorm)))
  );
  return computeMatchupBettingFields({
    teamAbbr: activeTeam?.abbr || 'SF',
    oppAbbr: um.oppAbbr || matchedSchedGame?.opponent?.abbr || 'OPP',
    isHome: (um.homeAway || matchedSchedGame?.homeAway || 'home') !== 'away',
    spreadRaw: bet.spread || '',
    overUnderRaw: bet.overUnder ?? null,
    openingSpreadRaw: bet.openingSpread || '',
    moneylineRaw: bet.moneyline || '',
    restAdvantageRaw: bet.restAdvantage || '',
    restAdvantageDays: matchedSchedGame?.restAdvantageDays ?? null,
    schedule: sched,
    nextGame: matchedSchedGame || um,
    completedGames: appData?.seasonal?.playoffPicture?.simulatorInputs?.completedGames || []
  });
}

const ESPN_EVENT_SUMMARY_CACHE_TTL_MS = 90_000;
const espnEventSummaryCache = new Map();

/**
 * Deduplicating in-memory cache (90s TTL + in-flight promise sharing) for ESPN
 * `summary?event=<gameId>` requests shared between `hydrateLiveEspnOverlay` and
 * `liveStatsService.js`, eliminating duplicate boxscore/pickcenter network fetches on boot.
 */
export async function fetchCachedEspnEventSummary(gameId, { timeoutMs = 8000, force = false } = {}) {
  const gid = String(gameId || '').trim();
  if (!gid || gid.startsWith('post_')) return null;
  const now = Date.now();
  const cached = espnEventSummaryCache.get(gid);
  if (!force && cached) {
    if (cached.promise) return cached.promise;
    if (now - cached.ts < ESPN_EVENT_SUMMARY_CACHE_TTL_MS) return cached.data;
  }
  const url = `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${encodeURIComponent(gid)}`;
  const promise = fetchSingleWithTimeout(url, { cache: 'no-store' }, timeoutMs)
    .then(async res => {
      if (!res || !res.ok) return null;
      return parseJsonSafeResponse(res);
    })
    .catch(() => null)
    .then(data => {
      if (data) {
        espnEventSummaryCache.set(gid, { ts: Date.now(), data, promise: null });
        if (espnEventSummaryCache.size > 24) {
          const oldestKey = espnEventSummaryCache.keys().next().value;
          if (oldestKey) espnEventSummaryCache.delete(oldestKey);
        }
      } else {
        espnEventSummaryCache.delete(gid);
      }
      return data;
    });
  espnEventSummaryCache.set(gid, { ts: now, data: null, promise });
  return promise;
}

const OFFLINE_BUNDLE_IDB_NAME = '49ers_faithful_data_cache_v1';
const OFFLINE_BUNDLE_STORE = 'bundles';
const OFFLINE_BUNDLE_KEY = 'latest_v1';

function getOfflineBundleKey(teamInput = null) {
  const team = resolveTeamConfig(teamInput || getActiveTeamConfig());
  return team.abbr === 'SF' ? OFFLINE_BUNDLE_KEY : `${team.slug}_${OFFLINE_BUNDLE_KEY}`;
}

function openOfflineBundleDb() {
  if (typeof indexedDB === 'undefined' || !indexedDB) return Promise.resolve(null);
  return new Promise(resolve => {
    let settled = false;
    const finish = val => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), 3000);
    try {
      const req = indexedDB.open(OFFLINE_BUNDLE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(OFFLINE_BUNDLE_STORE)) {
          db.createObjectStore(OFFLINE_BUNDLE_STORE);
        }
      };
      req.onsuccess = () => finish(req.result);
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

const lastPersistedBundleUpdatedAtByKey = new Map();

function isRawBundleAlreadyPersisted(rawFiles) {
  const bundleKey = getOfflineBundleKey(rawFiles?.meta?.teamAbbr || getActiveTeamConfig());
  const nextUpdatedAt = String(rawFiles?.meta?.updatedAt || '');
  if (!nextUpdatedAt) return false;
  if (lastPersistedBundleUpdatedAtByKey.get(bundleKey) === nextUpdatedAt) return true;
  const store = getSafeLocalStorage();
  if (store) {
    try {
      if (store.getItem(`joshal_idb_bundle_stamp_${bundleKey}`) === nextUpdatedAt) {
        lastPersistedBundleUpdatedAtByKey.set(bundleKey, nextUpdatedAt);
        return true;
      }
    } catch {}
  }
  return false;
}

async function saveLastKnownGoodRawBundle(rawFiles) {
  const bundleKey = getOfflineBundleKey(rawFiles?.meta?.teamAbbr || getActiveTeamConfig());
  const nextUpdatedAt = String(rawFiles?.meta?.updatedAt || '');
  if (nextUpdatedAt && lastPersistedBundleUpdatedAtByKey.get(bundleKey) === nextUpdatedAt) {
    return true;
  }
  const store = getSafeLocalStorage();
  const stampKey = `joshal_idb_bundle_stamp_${bundleKey}`;
  if (nextUpdatedAt && store) {
    try {
      if (store.getItem(stampKey) === nextUpdatedAt) {
        lastPersistedBundleUpdatedAtByKey.set(bundleKey, nextUpdatedAt);
        return true;
      }
    } catch {}
  }
  const db = await openOfflineBundleDb();
  if (!db) return false;
  return new Promise(resolve => {
    let settled = false;
    const finish = ok => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        db.close();
      } catch {}
      if (ok && nextUpdatedAt) {
        lastPersistedBundleUpdatedAtByKey.set(bundleKey, nextUpdatedAt);
        if (store) {
          try {
            store.setItem(stampKey, nextUpdatedAt);
          } catch {}
        }
      }
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 3500);
    try {
      const tx = db.transaction(OFFLINE_BUNDLE_STORE, 'readwrite');
      tx.objectStore(OFFLINE_BUNDLE_STORE).put(
        { savedAt: new Date().toISOString(), updatedAt: nextUpdatedAt, files: rawFiles },
        bundleKey
      );
      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

async function loadLastKnownGoodRawBundle() {
  const db = await openOfflineBundleDb();
  if (!db) return null;
  const bundleKey = getOfflineBundleKey(getActiveTeamConfig());
  return new Promise(resolve => {
    let settled = false;
    const finish = val => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        db.close();
      } catch {}
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), 3000);
    try {
      const tx = db.transaction(OFFLINE_BUNDLE_STORE, 'readonly');
      const req = tx.objectStore(OFFLINE_BUNDLE_STORE).get(bundleKey);
      req.onsuccess = () => finish(req.result?.files || null);
      req.onerror = () => finish(null);
      tx.onabort = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

function sleepMs(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function fetchSingleWithTimeout(url, fetchInit = {}, timeoutMs = 8000) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    return await fetch(url, {
      ...fetchInit,
      ...(ctrl ? { signal: ctrl.signal } : {})
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function matchJsonFromCacheStorage(pathUrl) {
  if (typeof caches === 'undefined' || !caches?.match) return null;
  try {
    const cachedRes = await caches.match(pathUrl, { ignoreSearch: true });
    if (cachedRes && cachedRes.ok) {
      return await cachedRes.json();
    }
  } catch {}
  return null;
}

async function parseJsonSafeResponse(res) {
  if (!res || !res.ok) return null;
  const ct = String(res.headers?.get?.('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) {
    throw new Error('Unexpected HTML response where JSON was expected');
  }
  if (typeof res.text === 'function') {
    const text = await res.text();
    const trimmed = String(text || '').trimStart();
    if (!trimmed || trimmed.startsWith('<')) {
      throw new Error('Unexpected non-JSON payload');
    }
    return JSON.parse(trimmed);
  }
  if (typeof res.json === 'function') {
    return await res.json();
  }
  return null;
}

async function mapWithConcurrency(items = [], limit = 6, mapper = async () => {}) {
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return [];
  const cap = Math.max(1, Math.min(limit, list.length));
  const results = new Array(list.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < list.length) {
      const idx = cursor++;
      results[idx] = await mapper(list[idx], idx);
    }
  };
  await Promise.all(Array.from({ length: cap }, worker));
  return results;
}

export async function fetchJsonSafe(
  pathUrl,
  { maxAttempts = 3, timeoutMs = 8000, allowGithubRawFallback = null, forceNoStore = false } = {}
) {
  let lastErr = null;
  const retryableStatuses = new Set([408, 425, 429, 500, 502, 503, 504]);

  // Consume one-shot speculative prefetch started by `index.html` while ES modules were downloading
  if (!forceNoStore && typeof window !== 'undefined' && window.__EARLY_DATA_FETCHES__ && window.__EARLY_DATA_FETCHES__[pathUrl]) {
    const earlyPromise = window.__EARLY_DATA_FETCHES__[pathUrl];
    delete window.__EARLY_DATA_FETCHES__[pathUrl];
    try {
      const earlyRes = await Promise.race([
        earlyPromise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('Early prefetch timeout')), timeoutMs))
      ]);
      if (earlyRes && earlyRes.ok) {
        return await parseJsonSafeResponse(earlyRes);
      }
    } catch {
      // Fall through cleanly to normal retry + CacheStorage + GitHub Raw fallback path
    }
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      // First attempt checks fresh network (`no-store` when refreshing upstream, `no-cache` on boot);
      // retries allow HTTP/SW cache (`default`) to survive iOS socket drops (`Load failed`)
      const cacheMode = attempt === 1 ? (forceNoStore ? 'no-store' : 'no-cache') : 'default';
      const attemptTimeout = attempt === 1 ? timeoutMs : Math.round(timeoutMs * 1.25);
      const res = await fetchSingleWithTimeout(pathUrl, { cache: cacheMode }, attemptTimeout);
      if (res.ok) {
        return await parseJsonSafeResponse(res);
      }
      lastErr = new Error(`Failed to load ${pathUrl} (HTTP ${res.status})`);
      if (!retryableStatuses.has(res.status)) {
        break;
      }
    } catch (err) {
      lastErr = err;
      if (/Unexpected (?:HTML|non-JSON)/i.test(String(err?.message || ''))) {
        break;
      }
    }
    if (attempt < maxAttempts) {
      await sleepMs(260 * attempt);
    }
  }

  // Fallback 1: Direct CacheStorage read (handles iOS PWA wake before SW claims client or offline reloads)
  const cachedJson = await matchJsonFromCacheStorage(pathUrl);
  if (cachedJson) return cachedJson;

  // Fallback 2: Cross-origin GitHub Raw mirror when hosted in production (`*.joshal.com` / `github.io`)
  const useRawFallback =
    allowGithubRawFallback !== null ? Boolean(allowGithubRawFallback) : isProductionHostedOrigin();
  const relMatch = String(pathUrl || '').match(/(?:^|\/)data\/(.+)$/);
  if (useRawFallback && relMatch && !String(pathUrl).startsWith(GITHUB_RAW_DATA_BASE)) {
    try {
      const rawUrl = `${GITHUB_RAW_DATA_BASE}/${relMatch[1].replace(/\?.*$/, '')}`;
      const rawRes = await fetchSingleWithTimeout(rawUrl, { cache: 'no-store' }, timeoutMs);
      if (rawRes.ok) {
        return await parseJsonSafeResponse(rawRes);
      }
    } catch {}
  }

  throw lastErr || new Error(`Failed to load ${pathUrl}`);
}

function isRealMedicalInjuryLabel(label = '') {
  const s = String(label || '').trim();
  if (!s) return false;
  if (isRestOrPersonalInjuryLabel(s)) return false;
  if (isNonMedicalScratchReason(s)) return false;
  return !/^(?:cleared|undisclosed|coach'?s decision|healthy scratch|none|n\/a)\b/i.test(s);
}

function isEspnHealthyScratchEntry({
  rawStatusLower = '',
  bodyPart = '',
  shortC = '',
  longC = '',
  wasPreviouslyOnReport = false
} = {}) {
  if (wasPreviouslyOnReport) return false;
  if (rawStatusLower !== 'out' && rawStatusLower !== 'inactive') return false;
  if (isRealMedicalInjuryLabel(bodyPart)) return false;
  if (extractMedicalInjuryFromNotes(`${shortC} ${longC}`)) return false;
  return true;
}

function sanitizeAndDedupeHealthReportRows(rows = []) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const out = [];
  const idxByKey = new Map();
  for (const raw of rows) {
    if (!raw || typeof raw !== 'object') continue;
    const cleanName = sanitizePlayerDisplayName(raw.name || '');
    const k = canonicalInjuryPlayerKey(cleanName);
    if (!k || !cleanName) continue;
    const cleanRow = raw.name === cleanName ? { ...raw } : { ...raw, name: cleanName };
    const existingIdx = idxByKey.get(k);
    if (existingIdx == null) {
      idxByKey.set(k, out.length);
      out.push(cleanRow);
      continue;
    }
    const prev = out[existingIdx];
    const prevRealMed = isRealMedicalInjuryLabel(prev.injuryType);
    const nextRealMed = isRealMedicalInjuryLabel(cleanRow.injuryType);
    const preferNext =
      (!prev.headshotUrl && Boolean(cleanRow.headshotUrl)) ||
      (!prevRealMed && nextRealMed) ||
      (prev.jersey == null && cleanRow.jersey != null);
    const primary = preferNext ? { ...cleanRow } : { ...prev };
    const secondary = preferNext ? prev : cleanRow;
    for (const slot of ['wed', 'thu', 'fri']) {
      if ((!primary[slot] || primary[slot] === '-' || primary[slot] === '—') && secondary[slot] && secondary[slot] !== '-' && secondary[slot] !== '—') {
        primary[slot] = secondary[slot];
      }
    }
    if (!primary.headshotUrl && secondary.headshotUrl) primary.headshotUrl = secondary.headshotUrl;
    if (primary.jersey == null && secondary.jersey != null) primary.jersey = secondary.jersey;
    if (!primary.beatComment && secondary.beatComment) primary.beatComment = secondary.beatComment;
    if (!primary.shortComment && secondary.shortComment) primary.shortComment = secondary.shortComment;
    if (!primary.longComment && secondary.longComment) primary.longComment = secondary.longComment;
    if (!primary.isStarter && secondary.isStarter) primary.isStarter = true;
    out[existingIdx] = primary;
  }
  return out;
}

function mergeNonDestructivePreGameRows(existingPreRows = [], latestRows = []) {
  const cleanExisting = sanitizeAndDedupeHealthReportRows(existingPreRows);
  const cleanLatest = sanitizeAndDedupeHealthReportRows(latestRows);
  if (cleanLatest.length === 0) return cleanExisting;
  if (cleanExisting.length === 0) {
    return cleanLatest
      .filter(r => !r?.isHealthyScratch && String(r?.playTier || r?.tier || '').toUpperCase() !== 'HEALTHY_SCRATCH')
      .map(r => ({ ...r }));
  }
  const latestByKey = new Map(cleanLatest.map(r => [canonicalInjuryPlayerKey(r.name), r]));
  const seenKeys = new Set();
  const merged = cleanExisting.map(prev => {
    const k = canonicalInjuryPlayerKey(prev.name);
    seenKeys.add(k);
    const fresh = latestByKey.get(k);
    if (!fresh) return { ...prev };
    const next = { ...prev };
    const nextEst = { ...(prev.estimatedSlots || {}) };
    for (const slot of ['wed', 'thu', 'fri']) {
      if (fresh[slot] && fresh[slot] !== '-') {
        next[slot] = fresh[slot];
        nextEst[slot] = Boolean(fresh.estimatedSlots?.[slot]);
      }
    }
    next.estimatedSlots = nextEst;
    if (isRealMedicalInjuryLabel(fresh.injuryType)) {
      next.injuryType = fresh.injuryType;
    } else if (!next.injuryType && fresh.injuryType) {
      next.injuryType = fresh.injuryType;
    }
    // Only update pre-game probability/status when `fresh` has not been overridden by game-day In/Out/Scratch badges
    const freshBadge = String(fresh.playBadgeLabel || '');
    if (!/in \(active\)|out \(inactive\)|healthy scratch|3rd qb/i.test(freshBadge) && !fresh.isHealthyScratch) {
      if (fresh.gameStatus) next.gameStatus = fresh.gameStatus;
      if (Number.isFinite(fresh.playProbabilityPct)) next.playProbabilityPct = fresh.playProbabilityPct;
      if (Number.isFinite(fresh.priorDayPlayProbabilityPct)) {
        next.priorDayPlayProbabilityPct = fresh.priorDayPlayProbabilityPct;
      }
      if (typeof fresh.hasPreReportPracticeReturnDelta === 'boolean') {
        next.hasPreReportPracticeReturnDelta = fresh.hasPreReportPracticeReturnDelta;
      }
      if (typeof fresh.isMidWeekAdditionDelta === 'boolean') {
        next.isMidWeekAdditionDelta = fresh.isMidWeekAdditionDelta;
      }
      if (fresh.playBadgeLabel) next.playBadgeLabel = fresh.playBadgeLabel;
      if (fresh.playTier) next.playTier = fresh.playTier;
      if (Array.isArray(fresh.factors) && fresh.factors.length > 0) next.factors = fresh.factors;
      if (fresh.beatComment) next.beatComment = fresh.beatComment;
    }
    return next;
  });
  for (const [k, fresh] of latestByKey.entries()) {
    if (seenKeys.has(k)) continue;
    const freshBadge = String(fresh.playBadgeLabel || '');
    if (!/in \(active\)|out \(inactive\)|healthy scratch|3rd qb/i.test(freshBadge) && !fresh.isHealthyScratch) {
      merged.push({ ...fresh });
    }
  }
  return merged;
}

function bufferOpponentNewsWireItem(appData, oppItem = null) {
  if (!appData || !oppItem) return false;
  const um = appData.scheduleMatchup?.upcomingMatchup || {};
  const oppAbbr = normalizeTeamAbbrClient(um.oppAbbr || '');
  const wk = Number(um.week || appData.meta?.currentWeek || 0);
  if (!oppAbbr || oppAbbr === 'TBD' || oppAbbr === 'BYE') return false;

  if (
    !Array.isArray(appData._oppNewsWire) ||
    appData._oppNewsWireKey !== `${wk}:${oppAbbr}`
  ) {
    appData._oppNewsWire = [];
    appData._oppNewsWireKey = `${wk}:${oppAbbr}`;
  }
  const leadKey = String(oppItem.fullText || oppItem.title || '').toLowerCase().slice(0, 90);
  if (!leadKey) return false;
  if (
    appData._oppNewsWire.some(
      w => (oppItem.id && w.id === oppItem.id) || String(w.fullText || w.title || '').toLowerCase().slice(0, 90) === leadKey
    )
  ) {
    return false;
  }
  appData._oppNewsWire.unshift(oppItem);
  if (appData._oppNewsWire.length > 80) {
    appData._oppNewsWire = appData._oppNewsWire
      .sort((a, b) => (Date.parse(b.publishedAt || '') || 0) - (Date.parse(a.publishedAt || '') || 0))
      .slice(0, 80);
  }
  return true;
}

export function persistWeeklyPracticeSnapshot(appData, { replaceEstimatedFromFreshSync = false } = {}) {
  const store = getSafeLocalStorage();
  if (!store || !appData) return;
  try {
    const nowMs = Date.now();
    const um = appData.scheduleMatchup?.upcomingMatchup || {};
    const seasonYear = Number(appData.meta?.seasonYear || 2026);
    const week = Number(appData.health?.week || um.week || appData.meta?.currentWeek || 0);
    const oppAbbr = normalizeTeamAbbrClient(um.oppAbbr || '');
    const kickoffIso = um.kickoffIso || um.dateIso || '';
    if (!week || isBeforeWeeklyPracticeWindow(kickoffIso)) return;

    const sfSourceRows = Array.isArray(appData.health?._preGamePracticeReport)
      ? appData.health._preGamePracticeReport
      : Array.isArray(appData.health?.practiceReport)
        ? appData.health.practiceReport
        : [];
    const oppSourceRows = Array.isArray(um.opponentHealth?._preGameInjuryReport)
      ? um.opponentHealth._preGameInjuryReport
      : Array.isArray(um.opponentHealth?.injuryReport)
        ? um.opponentHealth.injuryReport
        : [];

    // Non-destructively seed from existing same-week cache so a transient Saturday blank slot
    // or lagging feed can NEVER erase verified earlier-in-the-week OFFICIAL Wed/Thu/Fri practice slots!
    // Provisional ESTIMATED slots expire after 18h and are NEVER resurrected over a completed fresh live sync.
    const teamStorageKeys = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig()).storageKeys;
    const weeklyPracticeKey = teamStorageKeys?.weeklyPractice || WEEKLY_PRACTICE_CACHE_KEY;
    let prevSf = {};
    let prevOpp = {};
    let prevSavedAtMs = 0;
    try {
      const existingRaw = window.localStorage.getItem(weeklyPracticeKey);
      if (existingRaw) {
        const prevParsed = JSON.parse(existingRaw);
        const prevFresh =
          prevParsed &&
          Number(prevParsed.schemaVersion || 0) === WEEKLY_PRACTICE_CACHE_SCHEMA_VERSION &&
          nowMs - Number(prevParsed.savedAtMs || 0) <= 6.5 * 86_400_000;
        if (prevFresh && Number(prevParsed.seasonYear) === seasonYear && Number(prevParsed.week) === week) {
          prevSavedAtMs = Number(prevParsed.savedAtMs || 0);
          if (prevParsed.sf && typeof prevParsed.sf === 'object') prevSf = prevParsed.sf;
          if (prevParsed.oppAbbr === oppAbbr && prevParsed.opp && typeof prevParsed.opp === 'object') {
            prevOpp = prevParsed.opp;
          }
        }
      }
    } catch {}

    const mergeCacheEntries = (prevMap, rows, { pruneOmittedKeys = false, officialCoveredSlots = {} } = {}) => {
      const merged = {};
      const activeKeys = new Set();
      for (const r of rows) {
        const k = canonicalInjuryPlayerKey(r?.name || '');
        if (k) activeKeys.add(k);
      }
      for (const [k, rec] of Object.entries(prevMap || {})) {
        if (rec && typeof rec === 'object' && (!pruneOmittedKeys || activeKeys.has(k))) {
          const cleanRec = {
            ...rec,
            estimatedSlots: { ...(rec.estimatedSlots || {}) },
            estSavedAtMs: { ...(rec.estSavedAtMs || {}) },
            slotPubMs: { ...(rec.slotPubMs || {}) }
          };
          for (const slot of ['wed', 'thu', 'fri']) {
            const wasEst = Boolean(cleanRec.estimatedSlots?.[slot]);
            const oldEstTs = Number(cleanRec.estSavedAtMs?.[slot] || prevSavedAtMs || 0);
            const estExpired = wasEst && oldEstTs > 0 && nowMs - oldEstTs > ESTIMATED_PRACTICE_SLOT_TTL_MS;
            if (wasEst && (officialCoveredSlots?.[slot] || estExpired || (replaceEstimatedFromFreshSync && !activeKeys.has(k)))) {
              cleanRec[slot] = '-';
              cleanRec.estimatedSlots[slot] = false;
              cleanRec.estSavedAtMs[slot] = 0;
              cleanRec.slotPubMs[slot] = 0;
            }
          }
          if (cleanRec.wed !== '-' || cleanRec.thu !== '-' || cleanRec.fri !== '-') {
            merged[k] = cleanRec;
          }
        }
      }
      for (const r of rows) {
        const k = canonicalInjuryPlayerKey(r?.name || '');
        if (!k) continue;
        const oldRec = merged[k] || {};
        const pickSlot = slot => {
          const curVal = r[slot] && r[slot] !== '-' ? r[slot] : '-';
          const curEst = Boolean(r.estimatedSlots?.[slot] || r._estimatedSlots?.[slot]);
          const curPubMs = Number(r._slotPubMs?.[slot] || 0);
          const oldVal = oldRec[slot] && oldRec[slot] !== '-' ? oldRec[slot] : '-';
          const oldEst = Boolean(oldRec.estimatedSlots?.[slot]);
          const oldEstTs = Number(oldRec.estSavedAtMs?.[slot] || prevSavedAtMs || 0);
          const oldPubMs = Number(oldRec.slotPubMs?.[slot] || 0);
          const oldEstExpired = oldEst && oldEstTs > 0 && nowMs - oldEstTs > ESTIMATED_PRACTICE_SLOT_TTL_MS;
          if (curVal !== '-') {
            if (officialCoveredSlots?.[slot] && curEst) {
              return { val: '-', est: false, estSavedAtMs: 0, slotPubMs: 0 };
            }
            const nextEstTs = curEst
              ? curVal === oldVal && oldEst && oldEstTs > 0 && !oldEstExpired
                ? oldEstTs
                : nowMs
              : 0;
            return {
              val: curVal,
              est: curEst,
              estSavedAtMs: nextEstTs,
              slotPubMs: curPubMs || (curVal === oldVal ? oldPubMs : 0)
            };
          }
          // Never resurrect an earlier provisional Est slot when explicitly superseded, expired, or after a fresh sync!
          if (oldEst && (replaceEstimatedFromFreshSync || r._supersededEstSlots?.[slot] || officialCoveredSlots?.[slot] || oldEstExpired)) {
            return { val: '-', est: false, estSavedAtMs: 0, slotPubMs: 0 };
          }
          if (oldVal !== '-' && !(officialCoveredSlots?.[slot] && oldEst)) {
            return { val: oldVal, est: oldEst, estSavedAtMs: oldEst ? oldEstTs : 0, slotPubMs: oldPubMs };
          }
          return { val: '-', est: false, estSavedAtMs: 0, slotPubMs: 0 };
        };
        const w = pickSlot('wed');
        const t = pickSlot('thu');
        const f = pickSlot('fri');
        if (w.val !== '-' || t.val !== '-' || f.val !== '-') {
          merged[k] = {
            wed: w.val,
            thu: t.val,
            fri: f.val,
            estimatedSlots: { wed: w.est, thu: t.est, fri: f.est },
            estSavedAtMs: { wed: w.estSavedAtMs, thu: t.estSavedAtMs, fri: f.estSavedAtMs },
            slotPubMs: { wed: w.slotPubMs, thu: t.slotPubMs, fri: f.slotPubMs },
            injuryType: isRealMedicalInjuryLabel(r.injuryType) ? r.injuryType : oldRec.injuryType || '',
            gameStatus:
              r.gameStatus && !/in \(active\)|inactive/i.test(String(r.gameStatus))
                ? r.gameStatus
                : oldRec.gameStatus || ''
          };
        }
      }
      return merged;
    };

    const sfHasAuthoritativeReport = Boolean(
      appData.health?._hasLiveOfficialCurrentWeekSfReport && !appData.health?.gameDayRoster?.isActive
    );
    const oppHasAuthoritativeReport = Boolean(
      um.opponentHealth?._hasLiveOfficialCurrentWeekReport && !um.opponentHealth?.gameDayRoster?.isActive
    );
    const sfEntries = mergeCacheEntries(prevSf, sfSourceRows, {
      pruneOmittedKeys: sfHasAuthoritativeReport,
      officialCoveredSlots: appData.health?._officialCoveredSlots || {}
    });
    const oppEntries = mergeCacheEntries(prevOpp, oppSourceRows, {
      pruneOmittedKeys: oppHasAuthoritativeReport,
      officialCoveredSlots: um.opponentHealth?._officialCoveredSlots || {}
    });
    if (Object.keys(sfEntries).length === 0 && Object.keys(oppEntries).length === 0) return;

    window.localStorage.setItem(
      weeklyPracticeKey,
      JSON.stringify({
        schemaVersion: WEEKLY_PRACTICE_CACHE_SCHEMA_VERSION,
        seasonYear,
        week,
        oppAbbr,
        kickoffIso: kickoffIso || '',
        savedAtMs: nowMs,
        sf: sfEntries,
        opp: oppEntries
      })
    );
  } catch {}
}

export function persistGameDayInactivesSnapshot(appData, windowState = null) {
  const store = getSafeLocalStorage();
  if (!store || !appData) return;
  try {
    const teamStorageKeys = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig()).storageKeys;
    const gdInactivesKey = teamStorageKeys?.gamedayInactives || GAMEDAY_INACTIVES_CACHE_KEY;
    if (!windowState || !windowState.isActive) {
      window.localStorage.removeItem(gdInactivesKey);
      return;
    }
    const sfPosted = Boolean(appData.liveGameDay?.sf?.officialPosted && appData.liveGameDay.sf.inactives?.length >= 3);
    const oppPosted = Boolean(appData.liveGameDay?.opp?.officialPosted && appData.liveGameDay.opp.inactives?.length >= 3);
    if (!sfPosted && !oppPosted) return;

    const seasonYear = Number(appData.meta?.seasonYear || 2026);
    const oppAbbr = normalizeTeamAbbrClient(windowState.oppAbbr || appData.scheduleMatchup?.upcomingMatchup?.oppAbbr || '');
    window.localStorage.setItem(
      gdInactivesKey,
      JSON.stringify({
        schemaVersion: GAMEDAY_INACTIVES_CACHE_SCHEMA_VERSION,
        seasonYear,
        week: Number(windowState.week || 0),
        oppAbbr,
        savedAtMs: Date.now(),
        sf: sfPosted ? appData.liveGameDay.sf : null,
        opp: oppPosted ? appData.liveGameDay.opp : null
      })
    );
  } catch {}
}

export function persistPostGameInjurySnapshot(appData, postGameModel = null, nowMs = Date.now()) {
  const store = getSafeLocalStorage();
  if (!store || !appData) return;
  try {
    const teamStorageKeys = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig()).storageKeys;
    const pgKey = teamStorageKeys?.postGameInjuries || POST_GAME_INJURIES_CACHE_KEY;
    if (!postGameModel || !postGameModel.isActive) {
      window.localStorage.removeItem(pgKey);
      return;
    }
    const seasonYear = Number(appData.meta?.seasonYear || 2026);
    const payload = {
      snapshotVersion: POST_GAME_SNAPSHOT_VERSION,
      seasonYear,
      gameId: postGameModel.gameId || null,
      week: Number(postGameModel.week || 0) || null,
      completedAtMs: Number(postGameModel.completedAtMs || 0) || null,
      expiresAtMs: Number(postGameModel.expiresAtMs || 0) || null,
      savedAtMs: Number.isFinite(nowMs) ? nowMs : Date.now(),
      pregameInactiveKeys: Array.isArray(postGameModel.pregameInactiveKeys)
        ? postGameModel.pregameInactiveKeys.slice(0, 32)
        : [],
      entries: (postGameModel.entries || []).slice(0, 24).map(e => ({
        key: e.key,
        playerId: e.playerId || '',
        name: e.name,
        position: e.position || 'ATH',
        jersey: e.jersey ?? null,
        unit: e.unit || '',
        headshotUrl: e.headshotUrl || '',
        espnUrl: e.espnUrl || '',
        isStarter: Boolean(e.isStarter),
        snapPct: e.snapPct ?? null,
        injuryType: e.injuryType || 'In-Game Injury',
        returnOutcome: e.returnOutcome || 'postgame_reported',
        diagnosticLabel: e.diagnosticLabel || '',
        diagnosticTone: e.diagnosticTone || 'neutral',
        hasPostGameUpdate: Boolean(e.hasPostGameUpdate),
        latestSummary: e.latestSummary || '',
        latestUpdatedAt: e.latestUpdatedAt || null,
        latestUpdatedMs: Number(e.latestUpdatedMs || 0),
        latestSourceName: e.latestSourceName || '',
        latestSourceHandle: e.latestSourceHandle || '',
        latestSourceUrl: e.latestSourceUrl || '',
        updates: Array.isArray(e.updates) ? e.updates.slice(0, 5) : []
      }))
    };
    window.localStorage.setItem(pgKey, JSON.stringify(payload));
  } catch {}
}

export function hydrateCachedPostGameInjurySnapshot(appData, nowMs = Date.now()) {
  const store = getSafeLocalStorage();
  if (!store || !appData?.health) return;
  try {
    const teamStorageKeys = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig()).storageKeys;
    const legacyPgKey = teamStorageKeys?.postGameInjuriesLegacy || LEGACY_POST_GAME_INJURIES_CACHE_KEY;
    const pgKey = teamStorageKeys?.postGameInjuries || POST_GAME_INJURIES_CACHE_KEY;
    try {
      window.localStorage.removeItem(legacyPgKey);
    } catch {}
    const rawPg = window.localStorage.getItem(pgKey);
    if (!rawPg) return;
    const parsed = JSON.parse(rawPg);
    const ts = Number.isFinite(nowMs) ? nowMs : Date.now();
    const seasonYear = Number(appData.meta?.seasonYear || 2026);
    const winState = evaluatePostGameInjuryWindow(
      appData.scheduleMatchup?.schedule || [],
      appData.scheduleMatchup?.upcomingMatchup || null,
      ts
    );
    const effectiveExpiresAtMs =
      Number.isFinite(Number(parsed?.completedAtMs)) && Number(parsed.completedAtMs) > 0
        ? Number(parsed.completedAtMs) + POST_GAME_INJURY_WINDOW_MS
        : Number(parsed?.expiresAtMs || 0);
    const isExpired =
      !parsed ||
      Number(parsed.snapshotVersion || 0) < POST_GAME_SNAPSHOT_VERSION ||
      Number(parsed.seasonYear) !== seasonYear ||
      (effectiveExpiresAtMs > 0 && ts > effectiveExpiresAtMs) ||
      ts - Number(parsed.savedAtMs || 0) > POST_GAME_INJURY_WINDOW_MS + 3_600_000;
    if (isExpired || !winState.isActive) {
      if (isExpired && !appData._awaitingInitialLiveWireSync) {
        try {
          window.localStorage.removeItem(pgKey);
        } catch {}
      }
      return;
    }
    const matchesGame =
      (winState.gameId && parsed.gameId && String(parsed.gameId) === String(winState.gameId)) ||
      (winState.week && Number(parsed.week) === Number(winState.week));
    if (!matchesGame) return;
    appData.health._postGameInjurySnapshot = parsed;
  } catch {}
}

export function syncPostGameInjuryReport(appData, nowMs = Date.now()) {
  if (!appData?.health) return false;
  const ts = Number.isFinite(nowMs) ? nowMs : Date.now();
  const prevFp = computePostGameInjuryFingerprint(appData.health.postGameInjuryReport || null);
  const nextModel = resolveTeamPostGameInjuryModel(appData, { nowMs: ts });
  if (!nextModel?.isActive) {
    appData.health.postGameInjuryReport = null;
    if (appData.health._postGameInjurySnapshot) {
      delete appData.health._postGameInjurySnapshot;
    }
    persistPostGameInjurySnapshot(appData, null, ts);
    return prevFp !== 'inactive';
  }
  appData.health.postGameInjuryReport = nextModel;
  appData.health._postGameInjurySnapshot = {
    snapshotVersion: POST_GAME_SNAPSHOT_VERSION,
    seasonYear: Number(appData.meta?.seasonYear || 2026),
    gameId: nextModel.gameId || null,
    week: nextModel.week || null,
    completedAtMs: nextModel.completedAtMs || null,
    expiresAtMs: nextModel.expiresAtMs || null,
    savedAtMs: ts,
    pregameInactiveKeys: nextModel.pregameInactiveKeys || [],
    entries: nextModel.entries || []
  };
  persistPostGameInjurySnapshot(appData, nextModel, ts);
  const nextFp = computePostGameInjuryFingerprint(nextModel);
  return nextFp !== prevFp;
}

export function hydrateCachedWeeklyPracticeAndInactives(appData) {
  const store = getSafeLocalStorage();
  if (!store || !appData) return;
  const teamStorageKeys = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig()).storageKeys;
  const legacyWeeklyPracticeKey = teamStorageKeys?.weeklyPracticeLegacy || LEGACY_WEEKLY_PRACTICE_CACHE_KEY;
  const legacyWeeklyPracticeV2Key = teamStorageKeys?.weeklyPracticeLegacyV2 || LEGACY_WEEKLY_PRACTICE_V2_CACHE_KEY;
  const legacyWeeklyPracticeV3Key = teamStorageKeys?.weeklyPracticeLegacyV3 || LEGACY_WEEKLY_PRACTICE_V3_CACHE_KEY;
  const legacyWeeklyPracticeV4Key = teamStorageKeys?.weeklyPracticeLegacyV4 || LEGACY_WEEKLY_PRACTICE_V4_CACHE_KEY;
  const legacyWeeklyPracticeV5Key = teamStorageKeys?.weeklyPracticeLegacyV5 || LEGACY_WEEKLY_PRACTICE_V5_CACHE_KEY;
  const legacyWeeklyPracticeV6Key = teamStorageKeys?.weeklyPracticeLegacyV6 || LEGACY_WEEKLY_PRACTICE_V6_CACHE_KEY;
  const weeklyPracticeKey = teamStorageKeys?.weeklyPractice || WEEKLY_PRACTICE_CACHE_KEY;
  const gdInactivesKey = teamStorageKeys?.gamedayInactives || GAMEDAY_INACTIVES_CACHE_KEY;
  const um = appData.scheduleMatchup?.upcomingMatchup || {};
  const seasonYear = Number(appData.meta?.seasonYear || 2026);
  const week = Number(appData.health?.week || um.week || appData.meta?.currentWeek || 0);
  const oppAbbr = normalizeTeamAbbrClient(um.oppAbbr || '');
  const kickoffIso = um.kickoffIso || um.dateIso || '';

  try {
    try {
      window.localStorage.removeItem(legacyWeeklyPracticeKey);
      window.localStorage.removeItem(legacyWeeklyPracticeV2Key);
      window.localStorage.removeItem(legacyWeeklyPracticeV3Key);
      window.localStorage.removeItem(legacyWeeklyPracticeV4Key);
      window.localStorage.removeItem(legacyWeeklyPracticeV5Key);
      window.localStorage.removeItem(legacyWeeklyPracticeV6Key);
    } catch {}
    const rawPrac = window.localStorage.getItem(weeklyPracticeKey);
    const hydrateNowMs = Date.now();
    const koMsCheck = kickoffIso ? Date.parse(kickoffIso) : NaN;
    if (rawPrac) {
      const parsed = JSON.parse(rawPrac);
      const schemaMatches = Number(parsed?.schemaVersion || 0) === WEEKLY_PRACTICE_CACHE_SCHEMA_VERSION;
      const isFresh = parsed && hydrateNowMs - Number(parsed.savedAtMs || 0) <= 6.5 * 86_400_000;
      const storedKoMs = parsed?.kickoffIso ? Date.parse(parsed.kickoffIso) : NaN;
      const kickoffAligned =
        !Number.isFinite(storedKoMs) ||
        !Number.isFinite(koMsCheck) ||
        Math.abs(storedKoMs - koMsCheck) <= 36 * 3_600_000;
      const savedBeforeElapsedGame =
        Number.isFinite(koMsCheck) &&
        hydrateNowMs > koMsCheck + 3.5 * 3_600_000 &&
        Number(parsed?.savedAtMs || 0) > 0 &&
        Number(parsed.savedAtMs) < koMsCheck;
      const umAlreadyCompletedOrStarted = Boolean(
        um.completed || /\bfinal\b/i.test(String(um.statusDetail || '')) || savedBeforeElapsedGame
      );
      const matchesWeek =
        isFresh &&
        !umAlreadyCompletedOrStarted &&
        week > 0 &&
        !isBeforeWeeklyPracticeWindow(kickoffIso) &&
        Number(parsed.seasonYear) === seasonYear &&
        Number(parsed.week) === week &&
        kickoffAligned;
      if (!matchesWeek && parsed && (Number(parsed.week || 0) < week || !isFresh)) {
        try {
          window.localStorage.removeItem(weeklyPracticeKey);
        } catch {}
      }
      if (matchesWeek) {
        const slotAllowed = {
          wed: isPracticeSlotCausallyOpen('wed', kickoffIso, hydrateNowMs),
          thu: isPracticeSlotCausallyOpen('thu', kickoffIso, hydrateNowMs),
          fri: isPracticeSlotCausallyOpen('fri', kickoffIso, hydrateNowMs)
        };
        const isCachedEstimatedSlotUsable = (rec, slot) => {
          if (!rec?.estimatedSlots?.[slot]) return true;
          if (!schemaMatches) return false;
          const estTs = Number(rec.estSavedAtMs?.[slot] || parsed.savedAtMs || 0);
          return estTs > 0 && hydrateNowMs - estTs <= ESTIMATED_PRACTICE_SLOT_TTL_MS;
        };
        const sfCache = parsed.sf || {};
        for (const p of appData.roster?.players || []) {
          if (!p?.health || !p.name) continue;
          const rec = sfCache[canonicalInjuryPlayerKey(p.name)];
          if (!rec) continue;
          for (const slot of ['wed', 'thu', 'fri']) {
            if (
              slotAllowed[slot] &&
              (!p.health[slot] || p.health[slot] === '-') &&
              rec[slot] &&
              rec[slot] !== '-' &&
              isCachedEstimatedSlotUsable(rec, slot)
            ) {
              const isEst = Boolean(rec.estimatedSlots?.[slot]);
              p.health[slot] = rec[slot];
              if (!p.health._estimatedSlots || typeof p.health._estimatedSlots !== 'object') {
                p.health._estimatedSlots = {};
              }
              p.health._estimatedSlots[slot] = isEst;
              if (isEst) {
                if (!p.health._estimatedFromCache || typeof p.health._estimatedFromCache !== 'object') {
                  p.health._estimatedFromCache = {};
                }
                p.health._estimatedFromCache[slot] = true;
              }
              if (Number(rec.slotPubMs?.[slot] || 0) > 0) {
                if (!p.health._slotPubMs || typeof p.health._slotPubMs !== 'object') {
                  p.health._slotPubMs = { wed: 0, thu: 0, fri: 0 };
                }
                p.health._slotPubMs[slot] = Number(rec.slotPubMs[slot]);
              }
              p.health._practiceRestoredFromCache = true;
            }
          }
          if (!isRealMedicalInjuryLabel(p.health.injuryType) && isRealMedicalInjuryLabel(rec.injuryType)) {
            p.health.injuryType = rec.injuryType;
            p.health._practiceRestoredFromCache = true;
          }
          if (
            p.rosterBucket === 'active' &&
            rec.gameStatus &&
            ['Out', 'Doubtful', 'Questionable'].includes(rec.gameStatus) &&
            (!p.health.status || p.health.status === 'Active')
          ) {
            p.health.status = rec.gameStatus;
            p.health.isOnPracticeReport = true;
            p.health._practiceRestoredFromCache = true;
          }
        }
        for (const row of appData.health?.practiceReport || []) {
          const rec = sfCache[canonicalInjuryPlayerKey(row?.name || '')];
          if (!rec) continue;
          for (const slot of ['wed', 'thu', 'fri']) {
            if (
              slotAllowed[slot] &&
              (!row[slot] || row[slot] === '-') &&
              rec[slot] &&
              rec[slot] !== '-' &&
              isCachedEstimatedSlotUsable(rec, slot)
            ) {
              const isEst = Boolean(rec.estimatedSlots?.[slot]);
              row[slot] = rec[slot];
              if (!row.estimatedSlots || typeof row.estimatedSlots !== 'object') {
                row.estimatedSlots = {};
              }
              row.estimatedSlots[slot] = isEst;
              if (isEst) {
                if (!row._estimatedFromCache || typeof row._estimatedFromCache !== 'object') {
                  row._estimatedFromCache = {};
                }
                row._estimatedFromCache[slot] = true;
              }
            }
          }
          if (!isRealMedicalInjuryLabel(row.injuryType) && isRealMedicalInjuryLabel(rec.injuryType)) {
            row.injuryType = rec.injuryType;
          }
        }
        if (parsed.oppAbbr === oppAbbr && Array.isArray(um.opponentHealth?.injuryReport)) {
          const oppCache = parsed.opp || {};
          for (const row of um.opponentHealth.injuryReport) {
            const rec = oppCache[canonicalInjuryPlayerKey(row?.name || '')];
            if (!rec) continue;
            for (const slot of ['wed', 'thu', 'fri']) {
              if (
                slotAllowed[slot] &&
                (!row[slot] || row[slot] === '-') &&
                rec[slot] &&
                rec[slot] !== '-' &&
                isCachedEstimatedSlotUsable(rec, slot)
              ) {
                const isEst = Boolean(rec.estimatedSlots?.[slot]);
                row[slot] = rec[slot];
                if (!row.estimatedSlots || typeof row.estimatedSlots !== 'object') {
                  row.estimatedSlots = {};
                }
                row.estimatedSlots[slot] = isEst;
                if (isEst) {
                  if (!row._estimatedFromCache || typeof row._estimatedFromCache !== 'object') {
                    row._estimatedFromCache = {};
                  }
                  row._estimatedFromCache[slot] = true;
                }
                if (Number(rec.slotPubMs?.[slot] || 0) > 0) {
                  if (!row._slotPubMs || typeof row._slotPubMs !== 'object') {
                    row._slotPubMs = { wed: 0, thu: 0, fri: 0 };
                  }
                  row._slotPubMs[slot] = Number(rec.slotPubMs[slot]);
                }
              }
            }
            if (!isRealMedicalInjuryLabel(row.injuryType) && isRealMedicalInjuryLabel(rec.injuryType)) {
              row.injuryType = rec.injuryType;
            }
            const prob = computePlayerPlayProbability({
              name: row.name,
              position: row.position || 'ATH',
              snapPct: row.snapPct ?? null,
              gameStatus: row.gameStatus || 'Questionable',
              rosterBucket: row.isIrReturnQuestionable ? 'ir' : 'active',
              isIrReturnQuestionable: Boolean(row.isIrReturnQuestionable),
              injuryType: row.injuryType || '',
              wed: row.wed || '-',
              thu: row.thu || '-',
              fri: row.fri || '-',
              kickoffIso: um.kickoffIso || um.dateIso || '',
              beatNote: `${row.shortComment || ''} ${row.longComment || ''}`.trim()
            });
            row.playProbabilityPct = prob.probabilityPct;
            row.playTier = prob.tier;
            row.playBadgeLabel = prob.badgeLabel;
            row.factors = prob.factors || [];
          }
          um.opponentHealth.injuryReport.sort((a, b) => a.playProbabilityPct - b.playProbabilityPct);
          um.opponentHealth.summary = computeTeamHealthSummary({
            injuryReport: um.opponentHealth.injuryReport,
            irReserve: um.opponentHealth.irReserve || [],
            totalStarters: um.opponentHealth.summary?.totalStarters || 22
          });
        }
      }
    }
  } catch {}

  try {
    const rawGd = window.localStorage.getItem(gdInactivesKey);
    if (rawGd) {
      const parsedGd = JSON.parse(rawGd);
      const winState = evaluateGameDayWindow(appData.scheduleMatchup?.schedule || [], um, Date.now());
      const gdSchemaMatches = Number(parsedGd?.schemaVersion || 0) === GAMEDAY_INACTIVES_CACHE_SCHEMA_VERSION;
      if (
        winState.isActive &&
        parsedGd &&
        gdSchemaMatches &&
        Number(parsedGd.seasonYear) === seasonYear &&
        Number(parsedGd.week) === Number(winState.week) &&
        Date.now() - Number(parsedGd.savedAtMs || 0) <= 12 * 3_600_000
      ) {
        appData.liveGameDay = {
          week: winState.week,
          sf: parsedGd.sf || null,
          opp: parsedGd.oppAbbr === oppAbbr ? parsedGd.opp || null : null,
          oppWireItems: []
        };
      } else if (!winState.isActive || !gdSchemaMatches) {
        try {
          window.localStorage.removeItem(gdInactivesKey);
        } catch {}
      }
    }
  } catch {}

  hydrateCachedPostGameInjurySnapshot(appData);
  syncPostGameInjuryReport(appData);
}

function sanitizeCachedHealthAndGameDayData(appData) {
  if (!appData || typeof appData !== 'object') return;
  const isDirtyGameDayModel = gd => {
    if (!gd || typeof gd !== 'object') return false;
    if (gd.officialPosted && Number(gd.activeCount ?? gd.totalActives ?? 0) > 48) return true;
    const all = [
      ...(gd.inactives || []),
      ...Object.values(gd.activeByUnit || gd.activesByUnit || {}).flat()
    ];
    return all.some(p => {
      const nm = String(p?.name || '');
      return nm.includes('<') || nm.includes('if IE');
    });
  };
  if (appData.health) {
    if (Array.isArray(appData.health.practiceReport)) {
      appData.health.practiceReport = sanitizeAndDedupeHealthReportRows(appData.health.practiceReport);
    }
    if (Array.isArray(appData.health._preGamePracticeReport)) {
      appData.health._preGamePracticeReport = sanitizeAndDedupeHealthReportRows(appData.health._preGamePracticeReport);
    }
    if (isDirtyGameDayModel(appData.health.gameDayRoster)) {
      appData.health.gameDayRoster = null;
    }
  }
  const oh = appData.scheduleMatchup?.upcomingMatchup?.opponentHealth;
  if (oh) {
    if (Array.isArray(oh.injuryReport)) {
      oh.injuryReport = sanitizeAndDedupeHealthReportRows(oh.injuryReport);
    }
    if (Array.isArray(oh._preGameInjuryReport)) {
      oh._preGameInjuryReport = sanitizeAndDedupeHealthReportRows(oh._preGameInjuryReport);
    }
    if (isDirtyGameDayModel(oh.gameDayRoster)) {
      oh.gameDayRoster = null;
    }
  }
}

function applyCachedGameDayRostersOnBoot(appData) {
  sanitizeCachedHealthAndGameDayData(appData);
  if (!appData?.liveGameDay) return;
  const um = appData.scheduleMatchup?.upcomingMatchup || null;
  const windowState = evaluateGameDayWindow(appData.scheduleMatchup?.schedule || [], um, Date.now());
  if (!windowState.isActive) return;

  const sfActivePlayers = (appData.roster?.players || []).filter(p => p.rosterBucket === 'active');
  if (appData.health && appData.liveGameDay.sf?.officialPosted) {
    if (!Array.isArray(appData.health._preGamePracticeReport) && Array.isArray(appData.health.practiceReport)) {
      appData.health._preGamePracticeReport = sanitizeAndDedupeHealthReportRows(appData.health.practiceReport);
    }
    const activeTeamBoot = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
    const baseSf = appData.health._preGamePracticeReport || appData.health.practiceReport || [];
    const sfModel = buildTeamGameDayRosterModel({
      teamAbbr: activeTeamBoot.abbr,
      teamName: activeTeamBoot.fullName,
      activeRosterPlayers: sfActivePlayers,
      allRosterPlayers: appData.roster?.players || [],
      injuryReport: baseSf,
      irReserve: appData.health.irAndReserveTracker || [],
      newsItems: appData.news?.rawStream || [],
      liveFeedData: appData.liveGameDay.sf,
      livePlayedPlayerIds: appData._liveInGamePlayedPlayerIds || [],
      windowState
    });
    appData.health.gameDayRoster = sfModel;
    appData.health.practiceReport = resolveGameDayInjuryRows(baseSf, sfModel, {
      activeRosterPlayers: sfActivePlayers
    });
    const byName = new Map(appData.health.practiceReport.map(r => [normalizeLookupName(r.name), r]));
    const inactByKey = new Map((sfModel.inactives || []).map(x => [normalizeLookupName(x.name), x]));
    for (const p of sfActivePlayers) {
      if (!p.health) continue;
      if (!p._preGameHealthSnapshot) p._preGameHealthSnapshot = { ...p.health };
      const k = normalizeLookupName(p.name);
      const inact = inactByKey.get(k);
      const rep = byName.get(k);
      if (inact) {
        const isHs = Boolean(inact.isHealthyScratch);
        const isEmQb = Boolean(inact.isEmergencyQb);
        p.health.status = isHs
          ? isEmQb
            ? 'Healthy Scratch (3rd QB)'
            : 'Healthy Scratch'
          : 'Inactive';
        p.health.injuryType = isHs
          ? isEmQb
            ? 'Emergency 3rd QB'
            : "Coach's Decision"
          : inact.injuryType || p.health.injuryType || 'Injury (Out)';
        p.health.isHealthyScratch = isHs;
        p.health.playProbabilityPct = 0;
        p.health.playTier = isHs ? 'HEALTHY_SCRATCH' : 'OUT';
        p.health.playBadgeLabel = isHs
          ? isEmQb
            ? 'Inactive • 3rd QB'
            : 'Healthy Scratch'
          : '0% • Out (Inactive)';
      } else if (rep) {
        p.health.status = rep.gameStatus || p.health.status;
        p.health.playProbabilityPct = rep.playProbabilityPct;
        p.health.playTier = rep.playTier || rep.tier || p.health.playTier;
        p.health.playBadgeLabel = rep.playBadgeLabel || p.health.playBadgeLabel;
      } else if (sfModel.officialPosted) {
        p.health.status = 'Active';
        p.health.playProbabilityPct = Math.max(95, Number(p.health.playProbabilityPct || 95));
        p.health.playTier = 'ACTIVE';
        if (!/full go|in \(active\)/i.test(String(p.health.playBadgeLabel || ''))) {
          p.health.playBadgeLabel = '99% • In (Active)';
        }
      }
    }
    synchronizeDepthChartForGameDay(appData);
  }

  const ohBoot = um?.opponentHealth;
  const oppAbbrBoot = normalizeTeamAbbrClient(um?.oppAbbr || '');
  if (ohBoot && oppAbbrBoot && appData.liveGameDay.opp?.officialPosted) {
    if (!Array.isArray(ohBoot._preGameInjuryReport) && Array.isArray(ohBoot.injuryReport)) {
      ohBoot._preGameInjuryReport = sanitizeAndDedupeHealthReportRows(ohBoot.injuryReport);
    }
    const baseOpp = ohBoot._preGameInjuryReport || ohBoot.injuryReport || [];
    const oppPoolBoot =
      Array.isArray(ohBoot.activeRoster) && ohBoot.activeRoster.length >= 30
        ? ohBoot.activeRoster
        : [...(ohBoot.activeRoster || []), ...(ohBoot.keyStartersHealthy || []), ...baseOpp];
    const oppModel = buildTeamGameDayRosterModel({
      teamAbbr: oppAbbrBoot,
      teamName: um?.oppName || oppAbbrBoot,
      activeRosterPlayers: oppPoolBoot,
      injuryReport: baseOpp,
      irReserve: ohBoot.irReserve || [],
      newsItems: appData.news?.rawStream || [],
      liveFeedData: appData.liveGameDay.opp,
      windowState
    });
    ohBoot.gameDayRoster = oppModel;
    ohBoot.injuryReport = resolveGameDayInjuryRows(baseOpp, oppModel, {
      activeRosterPlayers: oppPoolBoot
    });
  }
}

const ITEM_ENTITY_TEXT_FIELDS = [
  'title',
  'fullText',
  'summary',
  'headline',
  'description',
  'externalTitle',
  'externalDescription',
  'author',
  'reporterName',
  'outletName',
  'imageAlt',
  'notes',
  'shortComment',
  'longComment',
  'latestBeatNote',
  'showName',
  'label'
];

function decodeItemHtmlEntitiesInPlace(item) {
  if (!item || typeof item !== 'object') return item;
  let next = item;
  for (const key of ITEM_ENTITY_TEXT_FIELDS) {
    const val = item[key];
    if (typeof val === 'string' && val.includes('&')) {
      const dec = decodeHtmlEntities(val);
      if (dec !== val) {
        if (next === item) next = { ...item };
        next[key] = dec;
      }
    }
  }
  for (const nestedListKey of ['confirmingReports', 'relatedStories']) {
    if (Array.isArray(item[nestedListKey]) && item[nestedListKey].length > 0) {
      let listMutated = false;
      const decodedList = item[nestedListKey].map(sub => {
        const subDec = decodeItemHtmlEntitiesInPlace(sub);
        if (subDec !== sub) listMutated = true;
        return subDec;
      });
      if (listMutated) {
        if (next === item) next = { ...item };
        next[nestedListKey] = decodedList;
      }
    }
  }
  if (item.playerSnippets && typeof item.playerSnippets === 'object' && !Array.isArray(item.playerSnippets)) {
    let snipMutated = false;
    const nextSnips = { ...item.playerSnippets };
    for (const [k, v] of Object.entries(nextSnips)) {
      if (typeof v === 'string' && v.includes('&')) {
        const dec = decodeHtmlEntities(v);
        if (dec !== v) {
          nextSnips[k] = dec;
          snipMutated = true;
        }
      }
    }
    if (snipMutated) {
      if (next === item) next = { ...item };
      next.playerSnippets = nextSnips;
    }
  }
  return next;
}

/**
 * Normalizes media/video wire items (including cached or legacy static JSON bundles) so that:
 * 1) Every item has a deterministic non-empty `id` (preventing `raw_undefined` video-key collisions).
 * 2) Generic `"<Team> Beat"` fallbacks never overwrite real creator/channel names (`item.channel` / `outletName`).
 * 3) Valid `publishedAtIso` timestamps override stale build-time `publishedAt` stamps so sorting & ages stay exact.
 */
export function normalizeWireMediaMetadata(item, { bundleUpdatedAt = '', activeTeam = null } = {}) {
  if (!item || typeof item !== 'object') return item;
  const team = activeTeam || getActiveTeamConfig();
  const genericBeatLower = `${team?.nickname || '49ers'} beat`.toLowerCase();
  const isGenericBeat = v => {
    const s = String(v || '').trim().toLowerCase();
    return !s || s === genericBeatLower || s === '49ers beat' || s === 'nfl beat';
  };

  let next = item;
  const ensureCopy = () => {
    if (next === item) next = { ...item };
    return next;
  };

  // 1. Deterministic non-empty id
  if (!String(item.id || '').trim()) {
    const fallbackId = item.videoId
      ? `yt_${String(item.videoId).trim()}`
      : `item_${hashWireKey(item.url || item.videoStreamUrl || item.title || '')}`;
    ensureCopy().id = fallbackId;
  }

  // 2. Recover real creator/channel attribution when author fell back to generic "<Team> Beat"
  const rawChannel = String(item.channel || '').trim();
  const rawAuthor = String(item.author || '').trim();
  const rawReporter = String(item.reporterName || '').trim();
  const rawOutlet = String(item.outletName || '').trim();
  if (isGenericBeat(rawAuthor)) {
    const betterCreator =
      (!isGenericBeat(rawReporter) ? rawReporter : '') ||
      (!isGenericBeat(rawChannel) ? rawChannel : '') ||
      (!isGenericBeat(rawOutlet) ? rawOutlet : '');
    if (betterCreator) {
      const c = ensureCopy();
      c.author = betterCreator;
      if (isGenericBeat(c.reporterName)) c.reporterName = betterCreator;
      if (isGenericBeat(c.outletName)) c.outletName = betterCreator;
    }
  } else if (rawChannel && !rawOutlet) {
    ensureCopy().outletName = rawChannel;
  }

  // 3. Recover true publication timestamp if `publishedAtIso` is valid and `publishedAt` was stamped at build time
  const isoCandidate = String(item.publishedAtIso || '').trim();
  if (isoCandidate) {
    const isoMs = Date.parse(isoCandidate);
    const pubMs = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
    const buildMs = bundleUpdatedAt ? Date.parse(bundleUpdatedAt) : NaN;
    const pubMatchesBuild =
      Number.isFinite(pubMs) &&
      Number.isFinite(buildMs) &&
      Math.abs(pubMs - buildMs) <= 120_000;
    const pubLooksNewerThanExactIso = Number.isFinite(pubMs) && pubMs - isoMs > 60_000;
    if (Number.isFinite(isoMs) && (!Number.isFinite(pubMs) || pubMatchesBuild || pubLooksNewerThanExactIso)) {
      ensureCopy().publishedAt = new Date(isoMs).toISOString();
    }
  }

  // 4. Thumbnail fallback
  if (!next.imageUrl && item.thumbnailUrl && /^https:\/\//i.test(String(item.thumbnailUrl))) {
    ensureCopy().imageUrl = String(item.thumbnailUrl).trim();
  }

  // 5. Avoid raw YouTube watch URL as authorProfileUrl when a real channel/creator profile exists
  if (
    !next.authorProfileUrl ||
    /^https?:\/\/(?:www\.)?youtube\.com\/watch\?/i.test(String(next.authorProfileUrl))
  ) {
    const resolvedProf = resolveItemAuthorProfileUrl(next, null);
    if (resolvedProf && resolvedProf !== next.authorProfileUrl) {
      ensureCopy().authorProfileUrl = resolvedProf;
    }
  }

  return next;
}

function hydrateBundlePostLoad(rawFiles) {
  const {
    meta,
    roster,
    depthChart,
    cap,
    reporters,
    news,
    scheduleMatchup,
    health,
    seasonal,
    podcastIndex,
    beatPodcasts
  } = rawFiles;

  const activeTeamCfg = resolveTeamConfig(meta?.teamAbbr || getActiveTeamConfig());
  const bundleUpdatedAt = news?.updatedAt || meta?.updatedAt || '';
  const bootCtxStub = { meta, scheduleMatchup };
  const directPosts = Array.isArray(news?.rawStream)
    ? news.rawStream.filter(
        it => (it?.type === 'tweet' || it?.type === 'social') && isDirectSocialPostUrl(String(it?.url || ''))
      )
    : [];
  const promotedSocialMap = new Map();
  if (news && Array.isArray(news.rawStream)) {
    const mappedStream = reconcileLinkDropTweetsWithArticles(
      news.rawStream
        .filter(
          it =>
            !isOffTopicLeagueFiller({
              url: it?.externalUrl || it?.url || '',
              title: it?.title || it?.fullText || '',
              summary: it?.summary || it?.externalDescription || '',
              hasRosterMatch: Array.isArray(it?.mentionedPlayers) && it.mentionedPlayers.length > 0
            })
        )
        .map(rawIt => {
          const it = normalizeWireMediaMetadata(
            sanitizeOversizedDirectArticleSummary(decodeItemHtmlEntitiesInPlace(rawIt)),
            { bundleUpdatedAt, activeTeam: activeTeamCfg }
          );
          const isSoc =
            it?.type === 'tweet' || it?.type === 'social' || /^https?:\/\/bsky\.app\//i.test(String(it?.url || ''));
          if (!isSoc) return it;
          const promoted = promoteLinkDropTweetToArticle(it);
          if (promoted !== it && promoted.type === 'article') {
            return promoted;
          }
          return {
            ...it,
            url: resolveOriginalTweetUrl(it, directPosts),
            authorProfileUrl: resolveItemAuthorProfileUrl(it, null)
          };
        })
    );
    for (const it of mappedStream) {
      if (it?.promotedFromSocialUrl && it?.url) {
        promotedSocialMap.set(String(it.promotedFromSocialUrl).trim(), it);
      }
    }
    const dedupedByUrl = dedupeRawStreamAtomically(mappedStream);
    // Defer `sortNewsWithBreakingPriority` until AFTER `hydrateLiveBootSnapshotOnBoot` below so cold boot
    // never runs two full 350-item classifier passes synchronously back-to-back!
    news.rawStream = dedupedByUrl;
    // Repair any generic "<Team> Beat" labels in dailyTopNewsBrief / synthesisBriefs sources from normalized rawStream
    const streamByLowerUrl = new Map();
    for (const it of news.rawStream) {
      if (it?.url) streamByLowerUrl.set(String(it.url).trim().toLowerCase(), it);
    }
    const genericBeatLower = `${activeTeamCfg?.nickname || '49ers'} beat`.toLowerCase();
    const repairSourceList = list => {
      if (!Array.isArray(list)) return;
      for (const s of list) {
        if (!s || !s.url) continue;
        const matched = streamByLowerUrl.get(String(s.url).trim().toLowerCase());
        if (!matched) continue;
        const realCreator = String(matched.author || matched.channel || matched.outletName || '').trim();
        if (!realCreator || realCreator.toLowerCase() === genericBeatLower) continue;
        if (!s.label || String(s.label).trim().toLowerCase() === genericBeatLower) s.label = realCreator;
        if (!s.author || String(s.author).trim().toLowerCase() === genericBeatLower) s.author = realCreator;
        if (!s.outlet || String(s.outlet).trim().toLowerCase() === genericBeatLower) s.outlet = realCreator;
        if (matched.publishedAt) s.publishedAt = matched.publishedAt;
      }
    };
    repairSourceList(news.dailyTopNewsBrief?.sources);
    if (Array.isArray(news.synthesisBriefs)) {
      for (const b of news.synthesisBriefs) repairSourceList(b?.sources);
    }
  }
  if (roster && Array.isArray(roster.players)) {
    for (const p of roster.players) {
      if (Array.isArray(p.recentNews)) {
        const seenMentionUrls = new Set();
        p.recentNews = p.recentNews
          .filter(rn => {
            if (String(rn?.id || '').startsWith('espn_pwire_')) {
              const ownerId = String(rn.id).split('_')[2] || '';
              if (ownerId && /^\d+$/.test(ownerId) && /^\d+$/.test(String(p.id || '')) && ownerId !== String(p.id)) {
                return false;
              }
            }
            const body = `${rn?.fullText || ''} ${rn?.title || ''} ${rn?.headline || ''} ${rn?.summary || ''} ${rn?.externalDescription || ''}`.trim();
            return body && doesClauseMentionPlayer(body, p.name, { allowSurname: true });
          })
          .map(rawRn => {
            const rn = sanitizeOversizedDirectArticleSummary(decodeItemHtmlEntitiesInPlace(rawRn));
            const isSoc =
              rn?.type === 'tweet' || rn?.type === 'social' || /^https?:\/\/bsky\.app\//i.test(String(rn?.url || ''));
            if (!isSoc) return rn;
            const promoted = promoteLinkDropTweetToArticle(rn);
            if (promoted !== rn && promoted.type === 'article') {
              return promoted;
            }
            const mappedFromStream = rn?.url ? promotedSocialMap.get(String(rn.url).trim()) : null;
            if (mappedFromStream && mappedFromStream.type === 'article' && mappedFromStream.url) {
              return {
                ...rn,
                type: 'article',
                url: mappedFromStream.url,
                promotedFromSocialUrl: rn.url,
                headline: mappedFromStream.title || rn.headline || rn.title,
                title: mappedFromStream.title || rn.title || rn.headline,
                fullText: undefined,
                isFullTweet: false,
                summary: rn.summary || mappedFromStream.summary || '',
                externalUrl: null,
                externalTitle: null
              };
            }
            return {
              ...rn,
              url: resolveOriginalTweetUrl(
                { ...rn, type: rn.type || 'tweet', primaryPlayer: p, title: rn.title || rn.headline || '' },
                directPosts
              )
            };
          })
          .filter(rn => {
            const u = String(rn?.url || '').trim().replace(/\/+$/, '');
            if (!u || u.includes('x.com/search?') || u.includes('#:~:text=')) return true;
            if (seenMentionUrls.has(u)) return false;
            seenMentionUrls.add(u);
            return true;
          });
      }
    }
  }
  if (news && Array.isArray(news.clusteredBriefs)) {
    news.clusteredBriefs = filterAndCleanSynthesisClusters(
      news.clusteredBriefs.map(cl => {
        if (!Array.isArray(cl?.sourceLinks)) return cl;
        return {
          ...cl,
          sourceLinks: cl.sourceLinks.map(sl => {
            const promotedHit = sl?.url ? promotedSocialMap.get(String(sl.url).trim()) : null;
            if (promotedHit && promotedHit.type === 'article' && promotedHit.url) {
              return {
                ...sl,
                type: 'article',
                url: promotedHit.url,
                title: promotedHit.title || sl.title
              };
            }
            return sl && /^https?:\/\/bsky\.app\//i.test(String(sl.url || ''))
              ? {
                  ...sl,
                  url: resolveOriginalTweetUrl(
                    {
                      type: 'tweet',
                      url: sl.url,
                      author: sl.author || sl.label || sl.outlet || '',
                      authorHandle: sl.authorHandle || '',
                      title: sl.title || '',
                      fullText: sl.title || '',
                      publishedAt: sl.publishedAt || cl.publishedAt || ''
                    },
                    directPosts
                  )
                }
              : sl;
          })
        };
      }),
      bootCtxStub
    );
  }

  for (const briefKey of ['dailyBrief', 'dailyTopNewsBrief']) {
    if (news?.[briefKey] && typeof news[briefKey] === 'object') {
      const db = news[briefKey];
      if (typeof db.headline === 'string' && db.headline.includes('&')) db.headline = decodeHtmlEntities(db.headline);
      if (typeof db.summary === 'string' && db.summary.includes('&')) db.summary = decodeHtmlEntities(db.summary);
      if (Array.isArray(db.bullets)) {
        db.bullets = db.bullets.map(b => (typeof b === 'string' && b.includes('&') ? decodeHtmlEntities(b) : b));
      }
      if (Array.isArray(db.sources)) {
        db.sources = db.sources.map(s => decodeItemHtmlEntitiesInPlace(s));
      }
    }
  }
  if (Array.isArray(seasonal?.completedTrades)) {
    seasonal.completedTrades = seasonal.completedTrades.map(t => decodeItemHtmlEntitiesInPlace(t));
  }
  if (Array.isArray(seasonal?.tradeWarRoom?.completed2026Moves)) {
    seasonal.tradeWarRoom.completed2026Moves = seasonal.tradeWarRoom.completed2026Moves.map(t =>
      decodeItemHtmlEntitiesInPlace(t)
    );
  }
  if (Array.isArray(beatPodcasts?.episodes)) {
    beatPodcasts.episodes = beatPodcasts.episodes.map(ep => decodeItemHtmlEntitiesInPlace(ep));
  }
  for (const healthListKey of ['injuryReport', 'practiceReport', 'irAndReserveTracker']) {
    if (Array.isArray(health?.[healthListKey])) {
      health[healthListKey] = health[healthListKey].map(row => decodeItemHtmlEntitiesInPlace(row));
    }
  }
  if (Array.isArray(roster?.players)) {
    for (const p of roster.players) {
      if (!p?.health || typeof p.health !== 'object') continue;
      for (const hk of ['shortComment', 'longComment', 'irBeatNote', 'beatComment']) {
        if (typeof p.health[hk] === 'string' && p.health[hk].includes('&')) {
          p.health[hk] = decodeHtmlEntities(p.health[hk]);
        }
      }
    }
  }

  if (meta && typeof meta === 'object' && meta.updatedAt && !meta._upstreamUpdatedAt) {
    meta._upstreamUpdatedAt = meta.updatedAt;
  }

  // Self-heal any stale/cached playoff simulator inputs or rooting leverage containing duplicate or already-completed matchups
  const pp = seasonal?.playoffPicture;
  const simInBoot = pp?.simulatorInputs;
  if (simInBoot && (Array.isArray(simInBoot.completedGames) || Array.isArray(simInBoot.remainingGames))) {
    const prevCompLen = Array.isArray(simInBoot.completedGames) ? simInBoot.completedGames.length : 0;
    const prevRemLen = Array.isArray(simInBoot.remainingGames) ? simInBoot.remainingGames.length : 0;
    const rec = reconcileAndDedupePlayoffGames(simInBoot.completedGames, simInBoot.remainingGames);
    const hadDupOrOverlap = rec.completedGames.length !== prevCompLen || rec.remainingGames.length !== prevRemLen;
    if (hadDupOrOverlap) {
      simInBoot.completedGames = rec.completedGames;
      simInBoot.remainingGames = rec.remainingGames;
    }
    let rootingHadDups = false;
    if (Array.isArray(pp.rootingLeverage)) {
      const seenRootKeys = new Set();
      const dedupedRooting = [];
      for (const g of pp.rootingLeverage) {
        const key = canonicalPlayoffGameKey(g);
        if (key && seenRootKeys.has(key)) {
          rootingHadDups = true;
          continue;
        }
        if (key) seenRootKeys.add(key);
        dedupedRooting.push(g);
      }
      if (rootingHadDups) {
        pp.rootingLeverage = dedupedRooting;
      }
    }
    const needsBootModelUpgrade = simInBoot.modelVersion !== PLAYOFF_MODEL_VERSION;
    const needsMarginalRootingUpgrade =
      Array.isArray(pp.rootingLeverage) &&
      pp.rootingLeverage.length > 0 &&
      (pp.rootingSelectionVersion !== ROOTING_SELECTION_VERSION ||
        pp.rootingLeverage.some(g => typeof g?.primaryLossDeltaPct !== 'number'));
    if (hadDupOrOverlap || rootingHadDups || needsBootModelUpgrade || needsMarginalRootingUpgrade) {
      try {
        const bootTeam = getActiveTeamConfig();
        if (needsBootModelUpgrade) {
          const confListBoot =
            Array.isArray(simInBoot.conferenceTeams) && simInBoot.conferenceTeams.length > 0
              ? simInBoot.conferenceTeams
              : simInBoot.nfcTeams || [];
          const otherStBoot =
            simInBoot.otherConferenceStandings && Object.keys(simInBoot.otherConferenceStandings).length > 0
              ? simInBoot.otherConferenceStandings
              : simInBoot.afcStandings || {};
          const stBoot = {};
          const epaBoot = {};
          for (const nt of confListBoot) {
            const ab = normalizeTeamAbbrClient(nt.abbr);
            stBoot[ab] = { wins: nt.wins, losses: nt.losses, ties: nt.ties, pointDiff: nt.pointDiff, pointsFor: nt.pointsFor, pointsAgainst: nt.pointsAgainst, netEpaPerGame: nt.netEpaPerGame ?? null };
            if (nt.netEpaPerGame != null) epaBoot[ab] = { netEpaPerGame: Number(nt.netEpaPerGame) };
          }
          for (const [rab, st] of Object.entries(otherStBoot)) {
            const ab = normalizeTeamAbbrClient(rab);
            stBoot[ab] = { wins: st.wins, losses: st.losses, ties: st.ties, pointDiff: st.pointDiff, pointsFor: st.pointsFor, pointsAgainst: st.pointsAgainst, netEpaPerGame: st.netEpaPerGame ?? null };
            if (st.netEpaPerGame != null) epaBoot[ab] = { netEpaPerGame: Number(st.netEpaPerGame) };
          }
          const bootRatings = computeLeaguePowerRatings({
            completedGames: simInBoot.completedGames || [],
            remainingGames: simInBoot.remainingGames || [],
            preseasonPriors: simInBoot.preseasonPriors || {},
            weeklyTeamStats: simInBoot.weeklyTeamStats || null,
            teamAggregateEpa: Object.keys(epaBoot).length > 0 ? epaBoot : null,
            standingsByAbbr: stBoot,
            injuryAdjustmentsByTeam: simInBoot.injuryAdjustmentsByTeam || null,
            currentWeek: Number(meta?.currentWeek || 0) || null
          }).byAbbr;
          for (const list of [confListBoot, ...(simInBoot.nfcTeams && simInBoot.nfcTeams !== confListBoot ? [simInBoot.nfcTeams] : [])]) {
            for (const nt of list) {
              const lr = bootRatings[normalizeTeamAbbrClient(nt.abbr)];
              if (!lr) continue;
              nt.powerRating = lr.powerRating;
              nt.preseasonPriorSpread = lr.preseasonPriorSpread;
              nt.preseasonPriorElo = lr.preseasonPriorElo;
              nt.sosSpreadAdj = lr.sosSpreadAdj;
              nt.remainingSosSpread = lr.remainingSosSpread;
              nt.remainingSosRank = lr.remainingSosRank;
              nt.qbInjuryEloAdj = lr.qbInjuryEloAdj;
              nt.nonQbInjuryEloAdj = lr.nonQbInjuryEloAdj;
              nt.nextGameEloDelta = lr.nextGameEloDelta;
              if (lr.qbStatusNote) nt.qbStatusNote = lr.qbStatusNote;
            }
          }
          if (!simInBoot.otherConferenceNextGameDeltas) simInBoot.otherConferenceNextGameDeltas = {};
          for (const rab of Object.keys(otherStBoot)) {
            const ab = normalizeTeamAbbrClient(rab);
            const lr = bootRatings[ab];
            if (!lr) continue;
            if (simInBoot.afcRatings) simInBoot.afcRatings[ab] = lr.powerRating;
            if (simInBoot.afcPowerRatings) simInBoot.afcPowerRatings[ab] = lr.powerRating;
            if (simInBoot.otherConferencePowerRatings) simInBoot.otherConferencePowerRatings[ab] = lr.powerRating;
            simInBoot.otherConferenceNextGameDeltas[ab] = lr.nextGameEloDelta;
          }
          simInBoot.modelVersion = PLAYOFF_MODEL_VERSION;
        }
        const bootIters = getRecommendedPlayoffIterations((simInBoot.remainingGames || []).length);
        const freshBootMc = runPlayoffMonteCarlo({
          ...simInBoot,
          targetTeam: simInBoot.targetTeam || bootTeam.abbr,
          conference: simInBoot.conference || bootTeam.conference,
          iterations: bootIters,
          seed: 492026
        });
        if (freshBootMc?.sfOdds) {
          pp.baselineSimulation = freshBootMc;
          pp.lastSimulatedAt = pp.lastSimulatedAt || meta?.updatedAt || new Date().toISOString();
          if (Array.isArray(pp.seedPathCards)) {
            pp.seedPathCards = projectSeedPathCardsForOdds(pp.seedPathCards, freshBootMc.teamOdds || freshBootMc.sfOdds);
          }
        }
        pp.rootingLeverage = computeRootingGuideLeverage(
          {
            ...simInBoot,
            targetTeam: simInBoot.targetTeam || bootTeam.abbr,
            conference: simInBoot.conference || bootTeam.conference
          },
          null,
          { currentSim: freshBootMc, iterations: freshBootMc?.iterations || bootIters, seed: 492026 }
        ).map(g => ({
          ...g,
          awayLogoUrl: g.awayLogoUrl || buildEspnTeamLogoUrl(g.away),
          homeLogoUrl: g.homeLogoUrl || buildEspnTeamLogoUrl(g.home)
        }));
        pp.rootingSelectionVersion = ROOTING_SELECTION_VERSION;
      } catch {
        // Keep deduplicated arrays even if recompute fails
      }
    }
  }

  const loadedBundle = {
    meta,
    roster,
    depthChart,
    cap,
    reporters,
    news,
    scheduleMatchup,
    health,
    seasonal,
    podcastIndex,
    beatPodcasts
  };
  hydrateLiveBootSnapshotOnBoot(loadedBundle);
  // Re-filter news, clusters, and player recentNews AFTER `hydrateLiveBootSnapshotOnBoot` marks completed games
  // so stale pre-game availability/preview items and expired `LIVE INJURY UPDATE` badges never survive cold boot!
  const postBootNowMs = Date.now();
  const isLiveGameNowBoot = Boolean(evaluateGameDayWindow(loadedBundle.scheduleMatchup?.schedule || [], loadedBundle.scheduleMatchup?.upcomingMatchup || null, postBootNowMs)?.isActive);
  if (loadedBundle.news && Array.isArray(loadedBundle.news.rawStream)) {
    loadedBundle.news.rawStream = sortNewsWithBreakingPriority(
      filterOutOpposingTeamInjuryItems(
        filterOutCompletedGameAvailabilityItems(loadedBundle.news.rawStream, loadedBundle, postBootNowMs),
        loadedBundle
      ),
      postBootNowMs,
      { appData: loadedBundle }
    );
  }
  if (loadedBundle.news && Array.isArray(loadedBundle.news.clusteredBriefs)) {
    loadedBundle.news.clusteredBriefs = filterAndCleanSynthesisClusters(
      loadedBundle.news.clusteredBriefs,
      loadedBundle,
      postBootNowMs
    );
  }
  if (loadedBundle.roster && Array.isArray(loadedBundle.roster.players)) {
    for (const p of loadedBundle.roster.players) {
      if (Array.isArray(p.recentNews) && p.recentNews.length > 0) {
        p.recentNews = filterOutCompletedGameAvailabilityItems(p.recentNews, loadedBundle, postBootNowMs).map(rn => {
          if (!isLiveGameNowBoot && (rn?.isInGameInjury || /^live injury update$/i.test(String(rn?.breakingBadge || '')))) {
            return {
              ...rn,
              isInGameInjury: false,
              breakingBadge: /^live injury update$/i.test(String(rn?.breakingBadge || '')) ? 'INJURY UPDATE' : rn.breakingBadge
            };
          }
          return rn;
        });
      }
    }
  }
  hydrateCachedWeeklyPracticeAndInactives(loadedBundle);
  selfHealEarlyWeekStaleOutRowsOnBoot(loadedBundle);
  reconcileRosterAndHealthWithNews(loadedBundle);
  applyCachedGameDayRostersOnBoot(loadedBundle);
  return loadedBundle;
}

/**
 * Self-heals stale prior-week `0% • Out` / `Inactive` active-roster & opponent injury rows
 * on cold boot / PWA wake / cached JSON load during the early-week rollover window
 * (`isBeforeWeeklyPracticeWindow === true`, before Wednesday's first official practice report).
 * Runs synchronously across all 32 teams so stale ESPN carryover statuses never flash `0% • Out`
 * while waiting for live ESPN telemetry (or while offline).
 */
export function selfHealEarlyWeekStaleOutRowsOnBoot(appData, nowMs = Date.now()) {
  if (!appData?.scheduleMatchup || !appData?.health) return false;
  const ts = Number.isFinite(nowMs) ? nowMs : Date.now();
  const sched = Array.isArray(appData.scheduleMatchup.schedule) ? appData.scheduleMatchup.schedule : [];
  const upcoming = appData.scheduleMatchup.upcomingMatchup || null;
  const nextUnplayed =
    sched.find(g => g && !g.completed && !g.isByeWeek && g.dateIso) || null;
  const nextKickoffIso = upcoming?.dateIso || nextUnplayed?.dateIso || '';
  if (!nextKickoffIso) return false;
  const nextKickoffMs = Date.parse(nextKickoffIso);
  // Allow early-week rollover before Wednesday practice OR for any game >36h out whose rows still have blank W/T/F
  // (e.g., Thursday Night Football teams on Monday/Tuesday before their official practice report is issued).
  const isBeforePractice = isBeforeWeeklyPracticeWindow(nextKickoffIso, ts);
  const isPreDesignationWindow = Number.isFinite(nextKickoffMs) && nextKickoffMs - ts > 36 * 3_600_000;
  if (!isBeforePractice && !isPreDesignationWindow) return false;
  if (evaluateGameDayWindow(sched, upcoming, ts)?.isActive) return false;

  const latestCompletedGame =
    [...sched]
      .filter(g => g && g.completed && !g.isByeWeek && g.dateIso)
      .sort((a, b) => Date.parse(b.dateIso || '') - Date.parse(a.dateIso || ''))[0] || null;
  const lastCompletedWeek = Number(latestCompletedGame?.week || 0) || null;
  const lastCompletedGameKickoffMs = latestCompletedGame?.dateIso
    ? Date.parse(latestCompletedGame.dateIso)
    : null;
  const upcomingWeek = Number(upcoming?.week || nextUnplayed?.week || appData.health?.week || 0) || null;
  const isBlankPractice = v => {
    const s = String(v || '').trim();
    return !s || s === '-' || s === '—';
  };

  let mutated = false;
  const practiceReport = Array.isArray(appData.health.practiceReport) ? appData.health.practiceReport : [];
  const prById = new Map();
  const prByKey = new Map();
  for (const pr of practiceReport) {
    if (!pr) continue;
    if (pr.playerId) prById.set(String(pr.playerId), pr);
    if (pr.name) prByKey.set(canonicalInjuryPlayerKey(pr.name), pr);
  }

  const skippedKeys = new Set();
  const updatedByKey = new Map();
  const touchedPlayerKeys = new Set();
  const players = Array.isArray(appData.roster?.players) ? appData.roster.players : [];

  for (const rp of players) {
    if (!rp || rp.rosterBucket !== 'active' || !rp.health || rp.health.isSeasonEnding) continue;
    if (!isBlankPractice(rp.health.wed) || !isBlankPractice(rp.health.thu) || !isBlankPractice(rp.health.fri)) {
      continue;
    }
    const ck = canonicalInjuryPlayerKey(rp.name || '');
    const prRow = (rp.id && prById.get(String(rp.id))) || (ck ? prByKey.get(ck) : null) || null;
    const rawStatus = String(rp.health.status || prRow?.gameStatus || '').trim();
    const rawLower = rawStatus.toLowerCase();
    const needsRolloverCheck =
      rp.health.isOnPracticeReport ||
      rawLower === 'out' ||
      rawLower === 'inactive' ||
      rawLower === 'doubtful' ||
      rawLower === 'questionable' ||
      rp.health.playProbabilityPct === 0;
    if (!needsRolloverCheck) continue;

    touchedPlayerKeys.add(ck);
    const injuryType = rp.health.injuryType || prRow?.injuryType || '';
    const shortComment = rp.health.shortComment || '';
    const longComment = rp.health.longComment || prRow?.beatComment || '';
    const earlyRoll = resolveEarlyWeekRolloverInput({
      playerName: rp.name,
      rawStatus,
      injuryType,
      shortComment,
      longComment,
      upcomingWeek,
      lastCompletedWeek,
      blurbDateIso: rp.health.blurbDateIso || null,
      lastCompletedGameKickoffMs
    });

    if (earlyRoll?.skip) {
      rp.health.isOnPracticeReport = false;
      rp.health.status = 'Active';
      rp.health.injuryType = '';
      rp.health.shortComment = '';
      rp.health.longComment = '';
      rp.health.wed = '-';
      rp.health.thu = '-';
      rp.health.fri = '-';
      rp.health.playProbabilityPct = 95;
      rp.health.playTier = 'ACTIVE';
      rp.health.playBadgeLabel = '95% • Full Go';
      rp.health.factors = [];
      rp.health.sustainedInLastGame = false;
      rp.health.exitedPriorGameWithoutReturn = false;
      if (ck) skippedKeys.add(ck);
      mutated = true;
      continue;
    }

    const nextSustained = earlyRoll.missedPriorGame
      ? false
      : Boolean(earlyRoll.sustainedInLastGame || rp.health.sustainedInLastGame);
    const nextExitedNoReturn = earlyRoll.missedPriorGame
      ? false
      : Boolean(earlyRoll.exitedWithoutReturn || rp.health.exitedPriorGameWithoutReturn);

    const playProb = computePlayerPlayProbability({
      name: rp.name,
      position: rp.position,
      experienceYears: rp.experienceYears ?? null,
      snapPct: rp.primarySnapPct ?? null,
      rosterBucket: 'active',
      isSeasonEnding: false,
      isPracticeWindowOpen: false,
      kickoffIso: nextKickoffIso,
      schedule: sched,
      upcomingOppName: upcoming?.oppName || upcoming?.opponent?.name || '',
      upcomingOppAbbr: upcoming?.oppAbbr || upcoming?.opponent?.abbr || '',
      blurbDateIso: rp.health.blurbDateIso || null,
      lastCompletedGameKickoffMs,
      fantasyStatusAbbr: rp.health.fantasyStatusAbbr || '',
      gameStatus: earlyRoll.effectiveStatus,
      priorWeekStatus: rawStatus,
      missedPriorGame: earlyRoll.missedPriorGameKnown ? earlyRoll.missedPriorGame : undefined,
      priorWeekPracticed: earlyRoll.priorWeekPracticed,
      sustainedInLastGame: nextSustained,
      exitedPriorGameWithoutReturn: nextExitedNoReturn,
      weeklyHistory: rp.health.weeklyHistory2026 || [],
      weeklyLog: rp.weeklyLog2026 || [],
      currentWeek: upcomingWeek,
      byeWeek: appData.health?.byeWeek ?? null,
      injuryType,
      wed: '-',
      thu: '-',
      fri: '-',
      beatNote: earlyRoll.beatNoteForModel
    });

    const changed =
      rp.health.status !== earlyRoll.effectiveStatus ||
      rp.health.playProbabilityPct !== playProb.probabilityPct ||
      rp.health.playBadgeLabel !== playProb.badgeLabel ||
      Boolean(rp.health.sustainedInLastGame) !== nextSustained ||
      Boolean(rp.health.exitedPriorGameWithoutReturn) !== nextExitedNoReturn;

    if (changed || (prRow && (prRow.gameStatus !== earlyRoll.effectiveStatus || prRow.playProbabilityPct !== playProb.probabilityPct))) {
      rp.health.status = earlyRoll.effectiveStatus;
      rp.health.wed = '-';
      rp.health.thu = '-';
      rp.health.fri = '-';
      rp.health.playProbabilityPct = playProb.probabilityPct;
      rp.health.playTier = playProb.tier;
      rp.health.playBadgeLabel = playProb.badgeLabel;
      rp.health.factors = playProb.factors || [];
      rp.health.sustainedInLastGame = nextSustained;
      rp.health.exitedPriorGameWithoutReturn = nextExitedNoReturn;
      if (earlyRoll.missedPriorGameKnown) {
        rp.health.missedPriorGame = Boolean(earlyRoll.missedPriorGame);
      }
      if (earlyRoll.priorWeekPracticed != null) {
        rp.health.priorWeekPracticed = earlyRoll.priorWeekPracticed;
      }
      if (ck) {
        updatedByKey.set(ck, {
          gameStatus: earlyRoll.effectiveStatus,
          playProbabilityPct: playProb.probabilityPct,
          playBadgeLabel: playProb.badgeLabel,
          factors: playProb.factors || [],
          sustainedInLastGame: nextSustained,
          wed: '-',
          thu: '-',
          fri: '-'
        });
      }
      mutated = true;
    }
  }

  // Sync health.practiceReport rows (including any standalone rows not present in roster.players)
  if (practiceReport.length > 0) {
    const nextPr = [];
    for (const pr of practiceReport) {
      if (!pr) continue;
      const ck = canonicalInjuryPlayerKey(pr.name || '');
      if (ck && skippedKeys.has(ck)) {
        mutated = true;
        continue;
      }
      if (ck && updatedByKey.has(ck)) {
        const upd = updatedByKey.get(ck);
        nextPr.push({
          ...pr,
          gameStatus: upd.gameStatus,
          playProbabilityPct: upd.playProbabilityPct,
          playBadgeLabel: upd.playBadgeLabel,
          factors: upd.factors,
          sustainedInLastGame: upd.sustainedInLastGame,
          wed: '-',
          thu: '-',
          fri: '-'
        });
        continue;
      }
      const isIrRow =
        pr.rosterBucket === 'ir' ||
        pr.isIrReturnWindow ||
        /injured reserve|reserve|pup|nfi|ir\b/i.test(String(pr.gameStatus || ''));
      if (
        !isIrRow &&
        (!ck || !touchedPlayerKeys.has(ck)) &&
        isBlankPractice(pr.wed) &&
        isBlankPractice(pr.thu) &&
        isBlankPractice(pr.fri)
      ) {
        const rawStatus = String(pr.gameStatus || '').trim();
        const rawLower = rawStatus.toLowerCase();
        if (
          rawLower === 'out' ||
          rawLower === 'inactive' ||
          rawLower === 'doubtful' ||
          rawLower === 'questionable' ||
          pr.playProbabilityPct === 0
        ) {
          const earlyRoll = resolveEarlyWeekRolloverInput({
            playerName: pr.name,
            rawStatus,
            injuryType: pr.injuryType || '',
            shortComment: pr.beatComment || '',
            longComment: '',
            upcomingWeek,
            lastCompletedWeek,
            lastCompletedGameKickoffMs
          });
          if (earlyRoll?.skip) {
            mutated = true;
            continue;
          }
          const nextSustained = earlyRoll.missedPriorGame
            ? false
            : Boolean(earlyRoll.sustainedInLastGame || pr.sustainedInLastGame);
          const playProb = computePlayerPlayProbability({
            name: pr.name,
            position: pr.position || 'ATH',
            rosterBucket: 'active',
            kickoffIso: nextKickoffIso,
            schedule: sched,
            upcomingOppName: upcoming?.oppName || upcoming?.opponent?.name || '',
            upcomingOppAbbr: upcoming?.oppAbbr || upcoming?.opponent?.abbr || '',
            lastCompletedGameKickoffMs,
            gameStatus: earlyRoll.effectiveStatus,
            priorWeekStatus: rawStatus,
            missedPriorGame: earlyRoll.missedPriorGameKnown ? earlyRoll.missedPriorGame : undefined,
            priorWeekPracticed: earlyRoll.priorWeekPracticed,
            sustainedInLastGame: nextSustained,
            exitedPriorGameWithoutReturn: earlyRoll.missedPriorGame ? false : Boolean(earlyRoll.exitedWithoutReturn),
            currentWeek: upcomingWeek,
            byeWeek: appData.health?.byeWeek ?? null,
            injuryType: pr.injuryType || '',
            wed: '-',
            thu: '-',
            fri: '-',
            beatNote: earlyRoll.beatNoteForModel
          });
          if (
            pr.gameStatus !== earlyRoll.effectiveStatus ||
            pr.playProbabilityPct !== playProb.probabilityPct ||
            Boolean(pr.sustainedInLastGame) !== nextSustained
          ) {
            mutated = true;
            nextPr.push({
              ...pr,
              gameStatus: earlyRoll.effectiveStatus,
              playProbabilityPct: playProb.probabilityPct,
              playBadgeLabel: playProb.badgeLabel,
              factors: playProb.factors || [],
              sustainedInLastGame: nextSustained,
              wed: '-',
              thu: '-',
              fri: '-'
            });
            continue;
          }
        }
      }
      nextPr.push(pr);
    }
    if (mutated) {
      appData.health.practiceReport = nextPr;
    }
  }

  // Sync depthChart availability & starter promotions when any active player's probability healed
  if (mutated && Array.isArray(appData.depthChart?.units) && players.length > 0) {
    const byId = new Map(players.map(p => [String(p.id || ''), p]));
    const byKey = new Map(players.map(p => [canonicalInjuryPlayerKey(p.name || ''), p]));
    for (const unit of appData.depthChart.units) {
      for (const row of unit?.rows || []) {
        if (!Array.isArray(row?.baselineChain) || row.baselineChain.length === 0) continue;
        row.baselineChain = row.baselineChain.map(slot => {
          const matched =
            (slot.playerId && byId.get(String(slot.playerId))) ||
            (slot.name && byKey.get(canonicalInjuryPlayerKey(slot.name))) ||
            null;
          if (!matched || matched.rosterBucket !== 'active') return slot;
          const probVal = matched.health?.playProbabilityPct ?? slot.playProbabilityPct ?? 95;
          return {
            ...slot,
            playProbabilityPct: probVal,
            statusBadge: matched.health?.playBadgeLabel || `${probVal}% • Full Go`,
            isAvailable: probVal >= 40
          };
        });
        row.projectedActiveChain = [
          ...row.baselineChain.filter(x => x.isAvailable),
          ...row.baselineChain.filter(x => !x.isAvailable).map(x => ({ ...x, demotedDueToInjury: true }))
        ];
        row.starterPromoted =
          row.baselineChain.length > 1 &&
          row.projectedActiveChain[0]?.playerId !== row.baselineChain[0]?.playerId;
      }
    }
  }

  // Heal upcoming opponent injury report rows too (all 32 teams)
  const oppHealth =
    appData.scheduleMatchup?.upcomingMatchup?.opponentHealth ||
    appData.scheduleMatchup?.opponentHealth;
  if (oppHealth && Array.isArray(oppHealth.injuryReport) && oppHealth.injuryReport.length > 0) {
    let oppMutated = false;
    const nextOpp = [];
    for (const row of oppHealth.injuryReport) {
      if (!row) continue;
      const rawStatus = String(row.gameStatus || row.status || '').trim();
      const rawLower = rawStatus.toLowerCase();
      const isOppIr =
        row.isSeasonEnding || /injured reserve|reserve|pup|nfi/i.test(rawStatus);
      const hasPriorWtf =
        !isBlankPractice(row.wed) || !isBlankPractice(row.thu) || !isBlankPractice(row.fri);
      if (isOppIr || (hasPriorWtf && !isBeforePractice)) {
        nextOpp.push(row);
        continue;
      }
      if (
        hasPriorWtf ||
        rawLower === 'out' ||
        rawLower === 'inactive' ||
        rawLower === 'doubtful' ||
        rawLower === 'questionable' ||
        row.playProbabilityPct === 0
      ) {
        const oppRoll = resolveEarlyWeekRolloverInput({
          playerName: row.name,
          rawStatus,
          injuryType: row.injuryType || '',
          shortComment: row.shortComment || row.beatComment || '',
          longComment: row.longComment || '',
          upcomingWeek,
          lastCompletedWeek,
          lastCompletedGameKickoffMs
        });
        if (oppRoll?.skip) {
          oppMutated = true;
          continue;
        }
        const oppProb = computePlayerPlayProbability({
          name: row.name,
          position: row.position || 'ATH',
          rosterBucket: 'active',
          kickoffIso: nextKickoffIso,
          lastCompletedGameKickoffMs,
          gameStatus: oppRoll.effectiveStatus,
          priorWeekStatus: rawStatus,
          missedPriorGame: oppRoll.missedPriorGameKnown ? oppRoll.missedPriorGame : undefined,
          priorWeekPracticed: oppRoll.priorWeekPracticed,
          sustainedInLastGame: oppRoll.missedPriorGame ? false : Boolean(oppRoll.sustainedInLastGame),
          exitedPriorGameWithoutReturn: oppRoll.missedPriorGame ? false : Boolean(oppRoll.exitedWithoutReturn),
          currentWeek: upcomingWeek,
          injuryType: row.injuryType || 'Injury',
          wed: '-',
          thu: '-',
          fri: '-',
          beatNote: oppRoll.beatNoteForModel
        });
        if (
          hasPriorWtf ||
          rawStatus !== oppRoll.effectiveStatus ||
          row.playProbabilityPct !== oppProb.probabilityPct
        ) {
          oppMutated = true;
          nextOpp.push({
            ...row,
            gameStatus: oppRoll.effectiveStatus,
            status: oppRoll.effectiveStatus,
            wed: '-',
            thu: '-',
            fri: '-',
            shortComment: oppRoll.beatNoteForModel || '',
            longComment: oppRoll.beatNoteForModel || '',
            beatComment: oppRoll.beatNoteForModel || '',
            playProbabilityPct: oppProb.probabilityPct,
            playBadgeLabel: oppProb.badgeLabel,
            factors:
              Array.isArray(oppProb.factors) && oppProb.factors.length > 0
                ? oppProb.factors
                : [oppRoll.effectiveStatus || 'Monitor weekly practice progression']
          });
          continue;
        }
      }
      nextOpp.push(row);
    }
    if (oppMutated) {
      oppHealth.injuryReport = nextOpp;
      if (oppHealth.summary && typeof oppHealth.summary === 'object') {
        const irCnt = Array.isArray(oppHealth.irReserve) ? oppHealth.irReserve.length : oppHealth.summary.irCount || 0;
        oppHealth.summary.injuredCount = nextOpp.length;
        oppHealth.summary.text = `${nextOpp.length} on injury report, ${irCnt} on IR/Reserve`;
      }
      mutated = true;
    }
  }

  return mutated;
}

export async function loadAll49ersData(basePrefix = null, { forceNoStore = false } = {}) {
  const activeTeam = getActiveTeamConfig();
  const cleanBase = String(basePrefix || resolveTeamDataBasePath(activeTeam)).replace(/\/+$/, '');
  const fetchOpts = forceNoStore ? { forceNoStore: true } : {};
  const fallbackShows =
    activeTeam.abbr !== 'SF' && Array.isArray(activeTeam.beatPodcastShows) && activeTeam.beatPodcastShows.length > 0
      ? activeTeam.beatPodcastShows
      : FLAGSHIP_PODCAST_SHOWS_CLIENT;
  try {
    const [
      meta,
      roster,
      depthChart,
      cap,
      reporters,
      news,
      scheduleMatchup,
      health,
      seasonal,
      podcastIndex,
      beatPodcasts
    ] = await Promise.all([
      fetchJsonSafe(`${cleanBase}/meta.json`, fetchOpts),
      fetchJsonSafe(`${cleanBase}/roster.json`, fetchOpts),
      fetchJsonSafe(`${cleanBase}/depth-chart.json`, fetchOpts),
      fetchJsonSafe(`${cleanBase}/cap.json`, fetchOpts),
      fetchJsonSafe(`${cleanBase}/reporters.json`, fetchOpts).catch(() => ({ reporters: [], outlets: [] })),
      fetchJsonSafe(`${cleanBase}/news.json`, fetchOpts),
      fetchJsonSafe(`${cleanBase}/schedule-matchup.json`, fetchOpts),
      fetchJsonSafe(`${cleanBase}/health.json`, fetchOpts),
      fetchJsonSafe(`${cleanBase}/seasonal.json`, fetchOpts),
      fetchJsonSafe(`${cleanBase}/podcasts/index.json`, fetchOpts).catch(() => ({ episodes: [], sharedAnalyses: [] })),
      fetchJsonSafe(`${cleanBase}/beat-podcasts.json`, fetchOpts).catch(() => ({
        updatedAt: '',
        windowDays: 7,
        shows: fallbackShows,
        episodes: []
      }))
    ]);

    configureBeatAttributionForTeam(activeTeam, reporters, meta?.coaches || activeTeam.coachesSeed);

    const rawFiles = {
      meta,
      roster,
      depthChart,
      cap,
      reporters,
      news,
      scheduleMatchup,
      health,
      seasonal,
      podcastIndex,
      beatPodcasts
    };
    // Clone only mutable subtrees for IndexedDB persistence when `meta.updatedAt` changed
    // (avoids cloning 3.5+ MB of read-only peerDirectory/draft/teamStats before first paint!)
    // Yield once before synchronous bundle hydration so any early tap (e.g., Game & Season) lands first.
    await yieldToMainLoop();
    const needsIdbPersist =
      typeof indexedDB !== 'undefined' && indexedDB && !isRawBundleAlreadyPersisted(rawFiles);
    const pristineRawClone = needsIdbPersist ? cloneMutableRawBundleForIdb(rawFiles) : null;
    const hydrated = hydrateBundlePostLoad(rawFiles);
    if (typeof indexedDB !== 'undefined' && indexedDB) {
      await Promise.race([
        hydrateCachedLiveStatsOnBoot(hydrated).catch(() => false),
        new Promise(resolve => setTimeout(resolve, 320))
      ]);
    }
    if (pristineRawClone) {
      const persistBundle = () => {
        saveLastKnownGoodRawBundle(pristineRawClone).catch(() => {});
      };
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(persistBundle, { timeout: 4500 });
      } else {
        const idbTimer = setTimeout(persistBundle, 2800);
        if (typeof idbTimer?.unref === 'function') idbTimer.unref();
      }
    }
    return hydrated;
  } catch (primaryErr) {
    const fallbackRaw = await loadLastKnownGoodRawBundle();
    if (fallbackRaw?.meta && fallbackRaw?.roster && fallbackRaw?.scheduleMatchup) {
      const restored = hydrateBundlePostLoad(structuredCloneFallback(fallbackRaw));
      restored._restoredFromOfflineSnapshot = true;
      return restored;
    }
    throw primaryErr;
  }
}

function isProductionHostedOrigin() {
  if (typeof window === 'undefined' || !window.location) return false;
  const host = String(window.location.hostname || '').toLowerCase();
  return host.endsWith('joshal.com') || host.endsWith('github.io');
}

/**
 * Checks both same-origin `./data/meta.json` (or `./data/teams/<slug>/meta.json`) and (in production) GitHub's
 * CORS-enabled `raw.githubusercontent.com/joshal7/49ers/main/data/.../meta.json` so automated commits
 * propagate within seconds across all 32 teams.
 */
export async function fetchFresherUpstreamData(currentUpdatedAt = '') {
  const activeTeam = getActiveTeamConfig();
  const basePath = resolveTeamDataBasePath(activeTeam);
  const curMs = Date.parse(currentUpdatedAt || '') || 0;
  const candidates = [basePath];
  if (isProductionHostedOrigin()) {
    const rawFallbackBase = `${GITHUB_RAW_DATA_BASE}/teams/${activeTeam.slug}`;
    candidates.push(rawFallbackBase);
  }

  let bestPrefix = null;
  let bestMs = curMs;

  await Promise.all(
    candidates.map(async prefix => {
      try {
        const res = await fetchSingleWithTimeout(`${prefix}/meta.json?t=${Date.now()}`, { cache: 'no-store' }, 6500);
        if (!res.ok) return;
        const meta = await parseJsonSafeResponse(res);
        const ts = Date.parse(meta?.updatedAt || '') || 0;
        if (ts > bestMs) {
          bestMs = ts;
          bestPrefix = prefix;
        }
      } catch {
        // Ignore transient offline / network errors
      }
    })
  );

  if (!bestPrefix) return null;
  return loadAll49ersData(bestPrefix, { forceNoStore: true });
}

function decodeXmlEntitiesClient(str = '') {
  return stripHtmlAndDecodeEntities(str);
}

function hashWireKey(str = '') {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function escapeClientRegex(s = '') {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const ROSTER_MATCH_INDEX_CACHE = new WeakMap();

function getCompiledRosterMatchIndex(rosterPlayers) {
  const len = rosterPlayers.length;
  const firstId = String(rosterPlayers[0]?.id || rosterPlayers[0]?.name || '');
  const lastId = String(rosterPlayers[len - 1]?.id || rosterPlayers[len - 1]?.name || '');
  const cached = ROSTER_MATCH_INDEX_CACHE.get(rosterPlayers);
  if (cached && cached.len === len && cached.firstId === firstId && cached.lastId === lastId) {
    return cached;
  }

  const surnameCounts = new Map();
  for (const p of rosterPlayers) {
    const cleanParts = String(p?.name || '')
      .replace(/\s+(?:sr\.?|jr\.?|ii|iii|iv|v)$/i, '')
      .trim()
      .split(/\s+/);
    const sLower = (cleanParts[cleanParts.length - 1] || '').toLowerCase();
    if (sLower) surnameCounts.set(sLower, (surnameCounts.get(sLower) || 0) + 1);
  }

  const entries = [];
  for (const p of rosterPlayers) {
    const fullLower = String(p?.name || '').replace(/[’‘]/g, "'").toLowerCase().trim();
    if (!fullLower) continue;
    const strippedLower = fullLower.replace(/\s+(?:sr\.?|jr\.?|ii|iii|iv|v)$/i, '').trim();
    const collapsedStripped = collapseInitialDots(strippedLower);
    const cleanParts = String(p.name || '')
      .replace(/\s+(?:sr\.?|jr\.?|ii|iii|iv|v)$/i, '')
      .trim()
      .split(/\s+/);
    const surname = cleanParts[cleanParts.length - 1] || p.name;
    const surnameLower = surname.toLowerCase();
    const isUniqueSurname = surnameLower.length >= 4 && surnameCounts.get(surnameLower) === 1;
    const escSurname = escapeClientRegex(surnameLower);

    entries.push({
      player: p,
      surname,
      surnameLower,
      isDeebo: /^deebo samuel\b/i.test(p.name),
      isCmc: /^christian mccaffrey$/i.test(p.name),
      fullRe: new RegExp(`(?<![a-z0-9])${escapeClientRegex(fullLower)}(?![a-z0-9])`, 'i'),
      strippedRe:
        strippedLower.length >= 5 && strippedLower.includes(' ')
          ? new RegExp(`(?<![a-z0-9])${escapeClientRegex(strippedLower)}(?![a-z0-9])`, 'i')
          : null,
      collapsedRe:
        collapsedStripped.length >= 5 && collapsedStripped.includes(' ')
          ? new RegExp(`(?<![a-z0-9])${escapeClientRegex(collapsedStripped)}(?![a-z0-9])`, 'i')
          : null,
      posPrefixRe: isUniqueSurname
        ? new RegExp(
            `\\b(qb|rb|fb|wr|te|lt|lg|c|rg|rt|ot|og|ol|dt|de|dl|nt|edge|lb|ilb|olb|mlb|cb|nb|db|s|fs|ss|saf|k|pk|p|ls)s?\\s+${escSurname}\\b`,
            'i'
          )
        : null,
      injParenRe: isUniqueSurname
        ? new RegExp(`\\b${escSurname}\\s*\\([a-z /,-]{3,28}\\)`, 'i')
        : null,
      uniqueSurnameRe:
        isUniqueSurname && !AMBIGUOUS_PLAYER_SURNAMES.has(surnameLower)
          ? new RegExp(`\\b${escSurname}\\b`, 'i')
          : null
    });
  }

  const built = { len, firstId, lastId, entries };
  ROSTER_MATCH_INDEX_CACHE.set(rosterPlayers, built);
  return built;
}

export function matchPlayersClient(
  text = '',
  rosterPlayers = [],
  max = 12,
  { allowUniqueSurnames = true } = {}
) {
  const rawText = String(text || '').replace(/[’‘]/g, "'");
  const hay = rawText.toLowerCase();
  if (!hay || !Array.isArray(rosterPlayers) || rosterPlayers.length === 0) return [];
  const hayCollapsed = collapseInitialDots(hay);
  const { entries } = getCompiledRosterMatchIndex(rosterPlayers);

  const hits = [];
  for (const e of entries) {
    if (hits.length >= max) break;
    if (
      e.surnameLower.length >= 3 &&
      !hay.includes(e.surnameLower) &&
      !hayCollapsed.includes(e.surnameLower) &&
      !(e.isDeebo && hay.includes('deebo')) &&
      !(e.isCmc && hay.includes('cmc'))
    ) {
      continue;
    }

    const matchedFull =
      e.fullRe.test(hay) ||
      (e.strippedRe !== null && e.strippedRe.test(hay)) ||
      (e.collapsedRe !== null && e.collapsedRe.test(hayCollapsed)) ||
      (e.isDeebo && /\bdeebo\b/i.test(hay)) ||
      (e.isCmc && /\bcmc\b/i.test(hay));

    let matchedContextualSurname = false;
    if (!matchedFull && allowUniqueSurnames) {
      if (e.posPrefixRe !== null) {
        const posMatch = hayCollapsed.match(e.posPrefixRe);
        if (posMatch && isCompatiblePositionToken(posMatch[1], e.player.position)) {
          matchedContextualSurname = true;
        }
      }
      if (!matchedContextualSurname && e.injParenRe !== null && e.injParenRe.test(hayCollapsed)) {
        matchedContextualSurname = hasSafeStandaloneSurnameMatch(rawText, e.surname, e.player.name);
      }
    }

    const matchedUniqueSurname =
      !matchedFull &&
      !matchedContextualSurname &&
      allowUniqueSurnames &&
      e.uniqueSurnameRe !== null &&
      e.uniqueSurnameRe.test(hay) &&
      hasSafeStandaloneSurnameMatch(rawText, e.surname, e.player.name);

    if (matchedFull || matchedContextualSurname || matchedUniqueSurname) {
      const p = e.player;
      hits.push({
        id: p.id,
        name: p.name,
        shortName: p.shortName || `${p.name[0]}. ${e.surname}`,
        position: p.position,
        jersey: p.jersey,
        headshotUrl: p.headshotUrl || ''
      });
    }
  }
  return hits;
}

function propagateLiveItemsToPlayerMentions(newItems = [], rosterPlayers = [], appData = null) {
  if (!newItems.length || !rosterPlayers.length) return;
  const byId = new Map(rosterPlayers.map(p => [String(p.id), p]));
  const sevenDaysMs = 7 * 86_400_000;
  const nowMs = Date.now();

  for (const it of newItems) {
    const pubMs = new Date(it.publishedAt || 0).getTime() || 0;
    if (nowMs - pubMs > sevenDaysMs) continue;
    const pwireMatch = String(it.id || '').match(/^(?:espn|[a-z0-9]{2,4})_pwire_(\d+)_/i);
    const isPlayerWireBlurb = Boolean(pwireMatch) || it.wireSource === 'espn_player_wire';
    const primaryOwnerId = isPlayerWireBlurb
      ? pwireMatch
        ? pwireMatch[1] || ''
        : String(it.mentionedPlayers?.[0]?.id || '')
      : '';
    const mentioned = it.mentionedPlayers || [];
    for (const mp of mentioned) {
      if (isPlayerWireBlurb && primaryOwnerId && String(mp.id) !== primaryOwnerId) {
        continue;
      }
      const rp = byId.get(String(mp.id));
      if (!rp) continue;
      const pSnippet = String(it.playerSnippet || it.playerSnippets?.[String(rp.id)] || '').trim();
      const checkText = [it.fullText, it.title, it.summary, it.externalTitle, it.externalDescription, pSnippet]
        .filter(Boolean)
        .join('. ')
        .trim();
      if (!doesClauseMentionPlayer(checkText, rp.name, { allowSurname: true, isPrimaryOwner: isPlayerWireBlurb && String(mp.id) === primaryOwnerId })) continue;
      if (!Array.isArray(rp.recentNews)) rp.recentNews = [];
      if (rp.recentNews.some(existing => (it.id && existing.id === it.id) || existing.url === it.url)) continue;

      const isTw = it.type === 'tweet' || it.type === 'social';
      const tweetFmt = isTw
        ? formatTweetBodyForDisplay(it.fullText || it.title, SHORT_TWEET_FULL_TEXT_LIMIT)
        : null;

      rp.recentNews.unshift({
        id: it.id || undefined,
        type: it.type || 'article',
        wireSource: it.wireSource || null,
        headline: isTw ? tweetFmt.text : it.title,
        fullText: isTw ? it.fullText || it.title : undefined,
        isFullTweet: isTw ? tweetFmt.isFullTweet : undefined,
        summary: isTw ? it.externalTitle || '' : pSnippet || it.summary || it.externalDescription || '',
        playerSnippet: pSnippet || undefined,
        author: it.author || it.reporterName || it.outletName || `${resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig()).nickname} Beat`,
        reporterId: it.reporterId || null,
        outletId: it.outletId || null,
        authorHandle: it.authorHandle || '',
        authorProfileUrl: it.authorProfileUrl || '',
        outletName: it.outletName || `${resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig()).nickname} Beat`,
        trustTier: it.trustTier || null,
        publishedAt: it.publishedAt,
        url: it.url,
        externalUrl: it.externalUrl || null,
        externalTitle: it.externalTitle || null,
        externalDescription: it.externalDescription || null,
        imageUrl: it.imageUrl || '',
        isBreaking: Boolean(it.isBreaking),
        isInGameInjury: Boolean(it.isInGameInjury),
        breakingBadge: it.breakingBadge || null,
        breakingPriority: it.breakingPriority || 0
      });

      const prunedPlayerNews = appData
        ? filterOutCompletedGameAvailabilityItems(rp.recentNews, appData, nowMs)
        : rp.recentNews;
      rp.recentNews = sortNewsWithBreakingPriority(prunedPlayerNews, nowMs, { appData }).slice(0, 16);
    }
  }
}

const CLIENT_SHORTENER_EXPAND_CACHE = new Map();

async function expandShortenerUrlsViaWorker(shortUrls = [], workerBaseUrl = '') {
  const unique = [...new Set((shortUrls || []).map(u => String(u || '').trim()).filter(u => isOpaqueShortenerUrl(u)))];
  if (unique.length === 0) return {};

  const out = {};
  const toFetch = [];
  for (const u of unique) {
    if (CLIENT_SHORTENER_EXPAND_CACHE.has(u)) {
      const cached = CLIENT_SHORTENER_EXPAND_CACHE.get(u);
      if (cached) out[u] = cached;
    } else {
      toFetch.push(u);
    }
  }
  if (toFetch.length === 0) return out;

  let effectiveBase = String(workerBaseUrl || '').trim();
  if (!effectiveBase && typeof window !== 'undefined') {
    try {
      effectiveBase = resolveReadOnlyPlatformApiBase(loadUserPrefs());
    } catch {}
  }
  if (!effectiveBase || !/^https?:\/\//i.test(effectiveBase)) return out;

  try {
    const cleanBase = effectiveBase.replace(/\/+$/, '');
    const res = await fetchSingleWithTimeout(
      `${cleanBase}/api/expand-urls`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls: toFetch.slice(0, 12) }),
        cache: 'no-store'
      },
      3500
    );
    if (!res.ok) return out;
    const payload = await res.json();
    const expanded = payload?.expanded && typeof payload.expanded === 'object' ? payload.expanded : {};
    for (const u of toFetch.slice(0, 12)) {
      const resolved = sanitizeExternalUrl(expanded[u], null);
      if (CLIENT_SHORTENER_EXPAND_CACHE.size >= 300) {
        const oldest = CLIENT_SHORTENER_EXPAND_CACHE.keys().next().value;
        CLIENT_SHORTENER_EXPAND_CACHE.delete(oldest);
      }
      CLIENT_SHORTENER_EXPAND_CACHE.set(u, resolved || '');
      if (resolved) out[u] = resolved;
    }
  } catch {
    // Graceful no-op when offline or Worker unreachable
  }
  return out;
}

function getTeamEntityRegex(appData = null) {
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const nicks =
    Array.isArray(activeTeam?.keywordRules?.requiredNicknames) && activeTeam.keywordRules.requiredNicknames.length > 0
      ? activeTeam.keywordRules.requiredNicknames
      : [activeTeam?.nickname];
  const toks = [
    activeTeam?.fullName,
    ...nicks,
    ...(activeTeam?.keywordRules?.excludeGenericCity ? [] : [activeTeam?.city]),
    ...(Array.isArray(activeTeam?.aliases) ? activeTeam.aliases.filter(a => String(a || '').length >= 4) : [])
  ]
    .filter(Boolean)
    .map(t => escapeClientRegex(String(t).trim()));
  const uniqueToks = [...new Set(toks)];
  return new RegExp(`\\b(${uniqueToks.join('|')})\\b`, 'i');
}

function getLiveBlueskyBeatAccountsForTeam(appData = null) {
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const reporters = Array.isArray(appData?.reporters?.reporters) ? appData.reporters.reporters : [];
  const seen = new Set();
  const out = [];
  if (!activeTeam || activeTeam.abbr === 'SF') {
    for (const acct of LIVE_BLUESKY_BEAT_ACCOUNTS) {
      seen.add(String(acct.actor || '').toLowerCase());
      out.push(acct);
    }
  } else {
    for (const acct of [...LIVE_BLUESKY_NATIONAL_FILM_ACCOUNTS, ...LIVE_BLUESKY_NATIONAL_INSIDER_ACCOUNTS]) {
      seen.add(String(acct.actor || '').toLowerCase());
      out.push(acct);
    }
  }
  const DEAD_BSKY_ACTORS = new Set(['throwthedamball.bsky.social', 'derrikklassen.bsky.social', 'jasonotc.bsky.social']);
  for (const rep of reporters) {
    const actor = String(rep?.bskyHandle || '').trim();
    if (!actor || DEAD_BSKY_ACTORS.has(actor.toLowerCase()) || seen.has(actor.toLowerCase())) continue;
    seen.add(actor.toLowerCase());
    const repHandleLow = String(rep.handle || '').replace(/^@/, '').trim().toLowerCase();
    const isGenuineLeagueChartPublisher = new Set([
      'throwthedamball',
      'ghatz_28',
      'benbbaldwin',
      'fball_insights',
      'tejfbanalytics',
      'sethwalder',
      'danpizzuta',
      'fb_filmanalysis',
      'sheilkapadia'
    ]).has(repHandleLow);
    out.push({
      actor,
      reporterId: rep.id,
      reporterName: rep.name,
      authorHandle: rep.handle || '',
      authorProfileUrl: rep.xUrl || `https://bsky.app/profile/${actor}`,
      outletId: rep.outletId || `${activeTeam.slug}_beat`,
      outletName: rep.outletName || rep.name,
      trustTier: Number(rep.trustTier) || 2,
      isNationalInsider:
        Boolean(rep.requireTeamMention) ||
        rep.scope === 'national' ||
        ['national_insider', 'film_analyst', 'cap_analyst', 'analytics', 'draft'].includes(rep.category),
      allowLeagueWideFilmCharts: isGenuineLeagueChartPublisher
    });
  }
  return out;
}

/**
 * Fetches real-time beat & NFL insider posts directly from CORS-enabled Bluesky public feeds
 * (`public.api.bsky.app`) with `cache: 'no-store'` so late-breaking & in-game injury return tweets,
 * author self-threads (snap counts, sideline threads), and link-card descriptions appear in < 1 minute.
 */
export async function hydrateLiveBlueskyBeatWire(
  appData,
  { isGameLive = false, manual = false, workerBaseUrl = '', skipSort = false } = {}
) {
  if (!appData?.news || !Array.isArray(appData.news.rawStream)) return 0;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const teamAccounts = getLiveBlueskyBeatAccountsForTeam(appData);
  const clubVideoPrefixRe = new RegExp(`^https:\\/\\/www\\.${escapeClientRegex(activeTeam.clubDomain)}\\/video\\/`, 'i');
  const normUrlKey = u => String(u || '').trim().replace(/\/+$/, '');
  const normTextKey = t =>
    String(t || '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90);
  const existingById = new Map();
  const existingByUrl = new Map();
  const existingByTextKey = new Map();
  for (const it of appData.news.rawStream) {
    if (!it || typeof it !== 'object') continue;
    if (it.id) existingById.set(it.id, it);
    for (const u of [it.url, it.promotedFromSocialUrl]) {
      const k = normUrlKey(u);
      if (k && !existingByUrl.has(k)) existingByUrl.set(k, it);
    }
    const tk = normTextKey(it.fullText || it.title || '');
    if (tk && !existingByTextKey.has(tk)) existingByTextKey.set(tk, it);
  }
  const existingIds = new Set(existingById.keys());
  const existingUrls = new Set(existingByUrl.keys());
  const existingTextKeys = new Set(existingByTextKey.keys());
  const rosterPlayers = appData.roster?.players || [];
  let upgradedExistingCount = 0;

  const tryUpgradeExistingSocialItem = (
    existing,
    { cleanFull, tweetDisplay, bskyPhotos, imgThumb, hasVideo, inlineLinks, quotedPost, repostedBy, safeExtUrl, cleanExtTitle, threadPostId, threadRootId, threadParentId }
  ) => {
    if (!existing || typeof existing !== 'object') return false;
    let changed = false;
    if (threadPostId && !existing.threadPostId) {
      existing.threadPostId = threadPostId;
      changed = true;
    }
    if (threadRootId && !existing.threadRootId) {
      existing.threadRootId = threadRootId;
      changed = true;
    }
    if (threadParentId && !existing.threadParentId) {
      existing.threadParentId = threadParentId;
      changed = true;
    }
    const prevCount = Array.isArray(existing.imageUrls)
      ? existing.imageUrls.length
      : existing.imageUrl
        ? 1
        : 0;
    const distinctPhotos = hasVideo && imgThumb ? bskyPhotos.filter(u => u !== imgThumb) : bskyPhotos;
    if (distinctPhotos.length > prevCount && distinctPhotos.length > (hasVideo ? 0 : 1)) {
      existing.imageUrls = distinctPhotos;
      if (!existing.imageUrl && distinctPhotos[0]) existing.imageUrl = distinctPhotos[0];
      if (distinctPhotos.length > 1) existing.hasInlineChartImage = true;
      changed = true;
    }
    if (cleanFull && cleanFull.includes('\n')) {
      const prevFull = String(existing.fullText || existing.title || '');
      if (!prevFull.includes('\n') && normTextKey(prevFull) === normTextKey(cleanFull)) {
        existing.fullText = cleanFull;
        existing.title = tweetDisplay.text;
        existing.isFullTweet = tweetDisplay.isFullTweet;
        changed = true;
      }
    }
    if (Array.isArray(inlineLinks) && inlineLinks.length > 0 && (!Array.isArray(existing.inlineLinks) || existing.inlineLinks.length === 0)) {
      existing.inlineLinks = inlineLinks;
      changed = true;
    }
    if (quotedPost && !existing.quotedPost) {
      existing.quotedPost = quotedPost;
      changed = true;
    }
    if (repostedBy && !existing.repostedBy) {
      existing.repostedBy = repostedBy;
      changed = true;
    }
    if (safeExtUrl && !existing.externalUrl) {
      existing.externalUrl = safeExtUrl;
      if (cleanExtTitle && !existing.externalTitle) existing.externalTitle = cleanExtTitle;
      changed = true;
    }
    if (changed) upgradedExistingCount += 1;
    return changed;
  };

  const pendingItems = [];
  const shortUrlsToExpand = new Set();
  const bskyMaxAgeMs = 10 * 86_400_000;
  const bskyNowMs = Date.now();
  let leagueWideChartsAdded = 0;
  const upcomingOppAbbr = String(appData?.scheduleMatchup?.upcomingMatchup?.oppAbbr || '').toUpperCase();
  const recentCompletedGame = (appData?.scheduleMatchup?.schedule || [])
    .filter(g => g && g.completed && g.oppAbbr)
    .slice(-1)[0];
  const recentOppAbbr = String(recentCompletedGame?.oppAbbr || '').toUpperCase();
  await mapWithConcurrency(teamAccounts, 6, async acct => {
      try {
        const limit = acct.isNationalInsider ? 28 : isGameLive || manual ? 30 : 28;
        const apiUrl = `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(acct.actor)}&limit=${limit}&filter=posts_and_author_threads`;
        const res = await fetchSingleWithTimeout(apiUrl, { cache: 'no-store' }, 5000);
        if (!res.ok) return;
        const payload = await res.json();
        const feedRows = Array.isArray(payload.feed) ? payload.feed : [];
        const selfThreadRootUris = new Set();
        for (const r of feedRows) {
          const p = r?.post;
          const rc = p?.record;
          const pDid = String(p?.author?.did || '').trim();
          const rootUri = String(rc?.reply?.root?.uri || '').trim();
          const parentUri = String(rc?.reply?.parent?.uri || '').trim();
          if (
            pDid &&
            rootUri &&
            parentUri &&
            rootUri.startsWith(`at://${pDid}/`) &&
            parentUri.startsWith(`at://${pDid}/`) &&
            (!r?.reply?.parent?.author?.did || r.reply.parent.author.did === pDid)
          ) {
            selfThreadRootUris.add(rootUri);
          }
        }
        for (const row of feedRows) {
          const isRepost = row?.reason?.$type === 'app.bsky.feed.defs#reasonRepost';
          if (row.reason && !isRepost) continue;
          const post = row.post;
          const rec = post?.record;
          const postDid = String(post?.author?.did || '').trim();
          const postUri = String(post?.uri || '').trim();
          const replyRootUri = String(rec?.reply?.root?.uri || '').trim();
          const replyParentUri = String(rec?.reply?.parent?.uri || '').trim();
          const isSelfThreadReply = Boolean(
            rec?.reply &&
              postDid &&
              replyRootUri.startsWith(`at://${postDid}/`) &&
              replyParentUri.startsWith(`at://${postDid}/`) &&
              (!row.reply?.parent?.author?.did || row.reply.parent.author.did === postDid)
          );
          if (rec?.reply && !isSelfThreadReply) {
            continue;
          }
          const bskyRkeyForThread = postUri.split('/').pop() || '';
          const isSelfThreadRoot = Boolean(!rec?.reply && postUri && selfThreadRootUris.has(postUri));
          const bskyThreadPostId =
            (isSelfThreadReply || isSelfThreadRoot) && postDid && bskyRkeyForThread
              ? `bsky:${postDid}:${bskyRkeyForThread}`
              : undefined;
          const bskyThreadRootId =
            isSelfThreadReply && postDid && replyRootUri
              ? `bsky:${postDid}:${replyRootUri.split('/').pop() || ''}`
              : isSelfThreadRoot
                ? bskyThreadPostId
                : undefined;
          const bskyThreadParentId =
            isSelfThreadReply && postDid && replyParentUri
              ? `bsky:${postDid}:${replyParentUri.split('/').pop() || ''}`
              : undefined;
          // Strict recency gate: never pull stale weeks-old or prior-season Bluesky posts (e.g. dormant SumerSports / Brett Kollmann feeds)
          const bskyPubIsoPre = rec?.createdAt || post?.indexedAt || '';
          const bskyPubMsPre = bskyPubIsoPre ? Date.parse(bskyPubIsoPre) : NaN;
          if (!Number.isFinite(bskyPubMsPre) || bskyNowMs - bskyPubMsPre > bskyMaxAgeMs) {
            continue;
          }
          const extLink = extractBlueskyBestExternalLink(post, rec);
          const rawQuotedPost = extractBlueskyQuotedPost(post);
          const rawOrig = normalizeMultilineSocialText(
            String(rec?.text || extLink.title || '').replace(/\s*(?:Original post|View original post)\s*$/i, '')
          );
          const bskyPhotos = extractBlueskyEmbedImages(post);
          const bskyPhotoPre = bskyPhotos[0] || '';
          const bskyHasMediaPre = Boolean(
            bskyPhotoPre ||
              rawQuotedPost?.imageUrl ||
              rawQuotedPost?.videoStreamUrl ||
              post?.embed?.$type === 'app.bsky.embed.video#view' ||
              post?.embed?.media?.$type === 'app.bsky.embed.video#view'
          );
          if (!rawOrig || rawOrig.length < (bskyHasMediaPre || rawQuotedPost ? 6 : 18)) continue;

          const parsedAttr = extractBeatAttributionFromText(rawOrig, acct);
          const cleanFull = stripAggregatorBoilerplate(
            cleanSensationalistText(parsedAttr.cleanedText || rawOrig, { preserveNewlines: true }),
            { preserveNewlines: true }
          );
          const cleanExtTitle = extLink.title ? stripAggregatorBoilerplate(cleanSensationalistText(extLink.title)) : '';
          const cleanExtDesc = extLink.description
            ? stripAggregatorBoilerplate(cleanSensationalistText(extLink.description)).slice(0, 320)
            : '';
          const cleanQuotedText = rawQuotedPost?.text
            ? stripAggregatorBoilerplate(cleanSensationalistText(rawQuotedPost.text, { preserveNewlines: true }), {
                preserveNewlines: true
              })
            : '';
          const nonBioExtDesc = stripHistoricalSfBioSentences(cleanExtDesc);
          const combinedNonBioCheck = `${cleanFull} ${cleanExtTitle} ${nonBioExtDesc} ${cleanQuotedText}`.trim();
          const hasExplicitSfInLead = hasExplicit49ersEntity(cleanFull);
          const hasExplicitSfInBody = hasExplicit49ersEntity(combinedNonBioCheck);
          const leadMentioned = matchPlayersClient(cleanFull, rosterPlayers, 12, {
            allowUniqueSurnames: !acct.isNationalInsider || hasExplicitSfInLead
          });
          const bodyMentioned = matchPlayersClient(`${cleanExtTitle} ${nonBioExtDesc} ${cleanQuotedText}`, rosterPlayers, 12, {
            allowUniqueSurnames: !acct.isNationalInsider || hasExplicitSfInBody
          });
          if (isRepost && !hasExplicitSfInLead && !hasExplicitSfInBody && leadMentioned.length === 0 && bodyMentioned.length === 0) {
            continue;
          }

          let isLeagueWideChart = false;
          let filmOnlyScope = false;

          if (
            isOffTopicLeagueFiller({
              url: extLink.uri || '',
              title: cleanFull,
              summary: `${cleanExtTitle} ${nonBioExtDesc}`,
              hasRosterMatch: leadMentioned.length > 0 || bodyMentioned.length > 0,
              isDedicatedTeamBeat: !acct.isNationalInsider
            })
          ) {
            if (
              acct.allowLeagueWideFilmCharts &&
              leagueWideChartsAdded < 2 &&
              isLeagueWideFilmAnalyticsTweet(
                {
                  title: cleanFull,
                  fullText: cleanFull,
                  summary: `${cleanExtTitle} ${nonBioExtDesc}`,
                  authorHandle: parsedAttr.authorHandle || acct.authorHandle || '',
                  imageUrl: bskyPhotoPre || extLink.thumb || '',
                  publishedAt: bskyPubIsoPre
                },
                activeTeam,
                { nowMs: bskyNowMs }
              )
            ) {
              isLeagueWideChart = true;
              filmOnlyScope = true;
              leagueWideChartsAdded += 1;
            } else {
              continue;
            }
          }

          if (
            !acct.isNationalInsider &&
            isLocalBeatPostOffTopicForTeam(combinedNonBioCheck, {
              team: activeTeam,
              hasDirectTeamOrRosterMatch:
                hasExplicitSfInLead || hasExplicitSfInBody || leadMentioned.length > 0 || bodyMentioned.length > 0,
              hasPlayableMedia: bskyHasMediaPre,
              upcomingOpponentAbbr: upcomingOppAbbr,
              recentOpponentAbbr: recentOppAbbr
            })
          ) {
            continue;
          }

          if (
            acct.isNationalInsider &&
            !isLeagueWideChart &&
            !is49ersRelevantWireItem({
              title: cleanFull,
              fullText: cleanFull,
              externalTitle: cleanExtTitle,
              externalDescription: cleanExtDesc,
              isNationalFeed: true,
              leadRosterMatchCount: leadMentioned.length,
              bodyRosterMatchCount: bodyMentioned.length
            })
          ) {
            if (
              acct.allowLeagueWideFilmCharts &&
              leagueWideChartsAdded < 2 &&
              isLeagueWideFilmAnalyticsTweet(
                {
                  title: cleanFull,
                  fullText: cleanFull,
                  summary: `${cleanExtTitle} ${nonBioExtDesc}`,
                  authorHandle: parsedAttr.authorHandle || acct.authorHandle || '',
                  imageUrl: bskyPhotoPre || extLink.thumb || '',
                  publishedAt: bskyPubIsoPre
                },
                activeTeam,
                { nowMs: bskyNowMs }
              )
            ) {
              isLeagueWideChart = true;
              filmOnlyScope = true;
              leagueWideChartsAdded += 1;
            } else {
              // Buffer upcoming-opponent insider injury/practice/trend tweets into `_oppNewsWire` (strictly separate from 49ers feed!)
              const umOpp = appData.scheduleMatchup?.upcomingMatchup;
              const oppHealthObj = umOpp?.opponentHealth;
              const oppMascotWord = umOpp?.oppName ? String(umOpp.oppName).trim().split(/\s+/).pop() : '';
              if (oppHealthObj && oppMascotWord && oppMascotWord.length >= 4) {
                const oppPoolAll = [
                  ...(oppHealthObj.injuryReport || []),
                  ...(oppHealthObj.keyStartersHealthy || []),
                  ...(oppHealthObj.activeRoster || [])
                ];
                const oppTeamMatchRe = new RegExp(
                  `\\b(${escapeClientRegex(umOpp.oppName)}|${escapeClientRegex(oppMascotWord)})\\b`,
                  'i'
                );
                const mentionsOppTeam = oppTeamMatchRe.test(combinedNonBioCheck);
                const oppMatched = matchPlayersClient(combinedNonBioCheck, oppPoolAll, 6, {
                  allowUniqueSurnames: mentionsOppTeam
                });
                if (
                  (mentionsOppTeam || oppMatched.length > 0) &&
                  /\b(injur(?:y|ies|ed)|practice|questionable|doubtful|ruled out|out for|trending|optimistic|setback|concussion|expected to play|unlikely|long shot|window|activated|ir\b|dnp|limited|full participant|illness|downgraded|inactive|inactives|officially active|is active|are active|scratch|warmups?|suiting up|won['’]?t play|will not play|medical tent|locker room|carted|to return|exited|left (?:the|tonight['’]?s|sunday['’]?s|monday['’]?s|thursday['’]?s) game)\b/i.test(
                    combinedNonBioCheck
                  )
                ) {
                  const oppRkey = String(post?.uri || '').split('/').pop() || hashWireKey(cleanFull);
                  const oppPubIso = rec?.createdAt || post?.indexedAt || new Date().toISOString();
                  bufferOpponentNewsWireItem(appData, {
                    id: `bsky_opp_${parsedAttr.reporterId || acct.actor}_${oppRkey}`,
                    type: 'tweet',
                    title: cleanFull,
                    fullText: cleanFull,
                    summary: `${cleanExtTitle} ${nonBioExtDesc}`.trim(),
                    publishedAt: oppPubIso,
                    url: `https://bsky.app/profile/${post?.author?.handle || acct.actor}/post/${oppRkey}`,
                    author: parsedAttr.reporterName || acct.reporterName,
                    authorHandle: parsedAttr.authorHandle || acct.authorHandle || '',
                    outletName: parsedAttr.outletName || acct.outletName || 'NFL Insider Wire',
                    trustTier: parsedAttr.trustTier || 1,
                    wireSource: 'bsky_mirror'
                  });
                }
              }
              continue;
            }
          }

          const mentioned = matchPlayersClient(combinedNonBioCheck, rosterPlayers, 12, {
            allowUniqueSurnames: !acct.isNationalInsider || hasExplicitSfInLead || hasExplicitSfInBody
          });

          const rkey = String(post?.uri || '').split('/').pop();
          if (!rkey) continue;
          const postId = `bsky_live_${parsedAttr.reporterId}_${rkey}`;
          const textKey = normTextKey(cleanFull);
          const tweetDisplay = formatTweetBodyForDisplay(cleanFull, SHORT_TWEET_FULL_TEXT_LIMIT);
          const vidEmbed =
            post?.embed?.$type === 'app.bsky.embed.video#view'
              ? post.embed
              : post?.embed?.media?.$type === 'app.bsky.embed.video#view'
                ? post.embed.media
                : post?.embed?.video || null;
          const imgThumb = vidEmbed?.thumbnail || bskyPhotoPre || extLink.thumb || rawQuotedPost?.imageUrl || '';
          const bskyPostHandlePre = post?.author?.handle || acct.actor;
          const bskyPermalinkPre = `https://bsky.app/profile/${bskyPostHandlePre}/post/${rkey}`;
          const bskyInlineLinks = extractBlueskyInlineLinks(rec, post);
          const cleanQuotedPost = rawQuotedPost
            ? {
                author: rawQuotedPost.author || '',
                ...(rawQuotedPost.authorHandle ? { authorHandle: rawQuotedPost.authorHandle } : {}),
                text: cleanQuotedText || rawQuotedPost.text || '',
                ...(rawQuotedPost.url ? { url: rawQuotedPost.url } : {}),
                ...(rawQuotedPost.externalUrl ? { externalUrl: rawQuotedPost.externalUrl } : {}),
                ...(rawQuotedPost.externalTitle ? { externalTitle: rawQuotedPost.externalTitle } : {}),
                ...(rawQuotedPost.imageUrl ? { imageUrl: rawQuotedPost.imageUrl } : {}),
                ...(Array.isArray(rawQuotedPost.inlineLinks) && rawQuotedPost.inlineLinks.length > 0
                  ? { inlineLinks: rawQuotedPost.inlineLinks }
                  : {})
              }
            : null;
          const preSafeExtUrl = sanitizeExternalUrl(extLink.uri || '', null);
          const existingMatch =
            existingById.get(postId) ||
            existingByUrl.get(normUrlKey(bskyPermalinkPre)) ||
            existingByTextKey.get(textKey) ||
            null;
          if (existingMatch) {
            tryUpgradeExistingSocialItem(existingMatch, {
              cleanFull,
              tweetDisplay,
              bskyPhotos,
              imgThumb,
              hasVideo: Boolean(vidEmbed),
              inlineLinks: bskyInlineLinks,
              quotedPost: cleanQuotedPost,
              repostedBy: isRepost ? acct.reporterName : undefined,
              safeExtUrl: preSafeExtUrl,
              cleanExtTitle,
              threadPostId: bskyThreadPostId,
              threadRootId: bskyThreadRootId,
              threadParentId: bskyThreadParentId
            });
            continue;
          }

          const sig = scoreContentSignal(cleanFull, cleanExtDesc);
          if (sig.isClickbait) continue;

          const pubIso = rec?.createdAt || post?.indexedAt || new Date().toISOString();
          const bskyCand = {
            type: 'tweet',
            title: tweetDisplay.text,
            fullText: cleanFull,
            summary: `${cleanExtTitle} ${cleanExtDesc}`.trim(),
            publishedAt: pubIso,
            mentionedPlayers: mentioned,
            author: parsedAttr.reporterName,
            reporterId: parsedAttr.reporterId,
            reporterName: parsedAttr.reporterName,
            trustTier: parsedAttr.trustTier
          };
          if (isStaleCompletedGameAvailabilityItem(bskyCand, appData)) continue;
          if (acct.isNationalInsider && isOpposingTeamOnlyInjuryOrRosterStory(bskyCand, activeTeam)) continue;
          const brk = classifyBreakingItem(bskyCand, Date.now(), { appData });

          const rawExtUri = extLink.uri || '';
          const rawQuotedExtUri = rawQuotedPost?.rawExternalUrl || '';
          const isTenorGif = /^https:\/\/(?:media|c)\.tenor\.com\/.+\.(?:gif|mp4)(?:\?|$)/i.test(rawExtUri);
          const isSportsShortener =
            rawExtUri && /^https?:\/\/(?:www\.)?(?:es\.pn|on\.nfl\.com|nbcnews\.to|sbn\.to)\//i.test(rawExtUri);
          if (rawExtUri && (isOpaqueShortenerUrl(rawExtUri) || isSportsShortener)) {
            shortUrlsToExpand.add(rawExtUri);
          }
          if (
            rawQuotedExtUri &&
            (isOpaqueShortenerUrl(rawQuotedExtUri) ||
              /^https?:\/\/(?:www\.)?(?:es\.pn|on\.nfl\.com|nbcnews\.to|sbn\.to)\//i.test(rawQuotedExtUri))
          ) {
            shortUrlsToExpand.add(rawQuotedExtUri);
          }
          const safeExtUrl = isTenorGif ? null : sanitizeExternalUrl(rawExtUri, null);
          const ytMatch = String(safeExtUrl || rawOrig).match(
            /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i
          );
          const extractedYtVideoId = ytMatch ? ytMatch[1] : undefined;
          const bskyVideoDid = String(post?.author?.did || '').trim();
          const bskyVideoCid = String(vidEmbed?.cid || rec?.embed?.video?.ref?.$link || rec?.embed?.media?.video?.ref?.$link || '').trim();
          const bskyVideoMp4Url =
            bskyVideoDid && bskyVideoCid
              ? `https://bsky.social/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(bskyVideoDid)}&cid=${encodeURIComponent(bskyVideoCid)}`
              : '';
          const hasNativeSocialVideo =
            Boolean(bskyVideoMp4Url || vidEmbed?.playlist || vidEmbed?.cid) ||
            /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/[^/]+\/status\/\d+\/video\//i.test(String(safeExtUrl || '')) ||
            clubVideoPrefixRe.test(String(safeExtUrl || ''));
          const postHandle = post?.author?.handle || acct.actor;
          const bskyPermalink = `https://bsky.app/profile/${postHandle}/post/${rkey}`;
          const postUrl = resolveOriginalTweetUrl(
            {
              type: 'tweet',
              url: bskyPermalink,
              externalUrl: safeExtUrl,
              author: parsedAttr.reporterName,
              reporterId: parsedAttr.reporterId,
              reporterName: parsedAttr.reporterName,
              authorHandle: parsedAttr.authorHandle || acct.authorHandle || '',
              mentionedPlayers: mentioned,
              fullText: cleanFull,
              title: cleanFull,
              publishedAt: pubIso
            },
            appData.news.rawStream
          );
          if (postUrl && !postUrl.includes('x.com/search?') && existingUrls.has(normUrlKey(postUrl))) {
            tryUpgradeExistingSocialItem(existingByUrl.get(normUrlKey(postUrl)), {
              cleanFull,
              tweetDisplay,
              bskyPhotos,
              imgThumb,
              hasVideo: Boolean(vidEmbed),
              inlineLinks: bskyInlineLinks,
              quotedPost: cleanQuotedPost,
              repostedBy: isRepost ? acct.reporterName : undefined,
              safeExtUrl,
              cleanExtTitle,
              threadPostId: bskyThreadPostId,
              threadRootId: bskyThreadRootId,
              threadParentId: bskyThreadParentId
            });
            continue;
          }

          const resolvedExternalVideoUrl =
            !extractedYtVideoId && !isTenorGif && !bskyVideoMp4Url && hasNativeSocialVideo
              ? safeExtUrl && clubVideoPrefixRe.test(safeExtUrl)
                ? safeExtUrl
                : postUrl || bskyPermalink
              : undefined;

          const resolvedVideoStreamUrl = isTenorGif ? rawExtUri : bskyVideoMp4Url || rawQuotedPost?.videoStreamUrl || undefined;
          const repostOriginalAuthor = isRepost ? String(post?.author?.displayName || '').trim() : '';
          const effectiveAuthor = repostOriginalAuthor || parsedAttr.reporterName;
          const effectiveHandle = isRepost && postHandle ? `@${postHandle}` : parsedAttr.authorHandle;
          const effectiveProfileUrl =
            isRepost && postHandle
              ? `https://bsky.app/profile/${postHandle}`
              : parsedAttr.xUrl ||
                acct.authorProfileUrl ||
                (parsedAttr.authorHandle
                  ? `https://x.com/${parsedAttr.authorHandle.replace(/^@/, '')}`
                  : `https://www.${activeTeam.clubDomain}/news/`);
          const resolvedCategory = isLeagueWideChart
            ? 'film'
            : classifyNewsItemCategory({
                type: 'tweet',
                title: tweetDisplay.text,
                fullText: cleanFull,
                summary: `${cleanExtTitle} ${nonBioExtDesc}`.trim(),
                videoId: extractedYtVideoId,
                videoStreamUrl: resolvedVideoStreamUrl,
                isAnimatedGif: isTenorGif,
                author: effectiveAuthor,
                authorHandle: effectiveHandle || acct.authorHandle || '',
                outletName: parsedAttr.outletName,
                mentionedPlayers: mentioned,
                isLeagueWideFilmChart: isLeagueWideChart
              });
          const distinctBskyPhotos = vidEmbed?.thumbnail
            ? bskyPhotos.filter(u => u !== vidEmbed.thumbnail)
            : bskyPhotos;
          pendingItems.push({
            _rawExtUri: rawExtUri,
            _rawQuotedExtUri: rawQuotedExtUri,
            _cleanExtTitle: cleanExtTitle,
            _cleanExtDesc: cleanExtDesc,
            item: {
              id: postId,
              type: 'tweet',
              title: tweetDisplay.text,
              fullText: cleanFull,
              isFullTweet: tweetDisplay.isFullTweet,
              summary: safeExtUrl && cleanExtTitle ? cleanExtTitle : '',
              videoId: extractedYtVideoId,
              videoStreamUrl: resolvedVideoStreamUrl,
              isAnimatedGif: isTenorGif || undefined,
              externalVideoUrl: resolvedExternalVideoUrl,
              embeddable: Boolean(extractedYtVideoId || isTenorGif || bskyVideoMp4Url || rawQuotedPost?.videoStreamUrl),
              isHighlightClip:
                Boolean(extractedYtVideoId || isTenorGif || bskyVideoMp4Url || rawQuotedPost?.videoStreamUrl || resolvedExternalVideoUrl) && resolvedCategory !== 'film',
              hasInlineChartImage:
                Boolean(
                  distinctBskyPhotos.length > 1 ||
                    (bskyPhotoPre && (resolvedCategory === 'film' || isLeagueWideChart))
                ) || undefined,
              isLeagueWideFilmChart: isLeagueWideChart || undefined,
              filmOnlyScope: filmOnlyScope || undefined,
              imageUrl: typeof imgThumb === 'string' && imgThumb.startsWith('https://') ? imgThumb : '',
              ...(distinctBskyPhotos.length > (resolvedVideoStreamUrl ? 0 : 1) ? { imageUrls: distinctBskyPhotos } : {}),
              imageAlt: `${effectiveAuthor} update`,
              mentionedPlayers: mentioned,
              publishedAt: pubIso,
              url: postUrl,
              externalUrl: safeExtUrl,
              externalTitle: safeExtUrl && cleanExtTitle ? cleanExtTitle : null,
              externalDescription: safeExtUrl && cleanExtDesc ? cleanExtDesc : null,
              ...(bskyInlineLinks.length > 0 ? { inlineLinks: bskyInlineLinks } : {}),
              ...(cleanQuotedPost ? { quotedPost: cleanQuotedPost } : {}),
              ...(isRepost ? { repostedBy: acct.reporterName } : {}),
              ...(bskyThreadPostId ? { threadPostId: bskyThreadPostId } : {}),
              ...(bskyThreadRootId ? { threadRootId: bskyThreadRootId } : {}),
              ...(bskyThreadParentId ? { threadParentId: bskyThreadParentId } : {}),
              outletId: parsedAttr.outletId,
              outletName: isRepost ? effectiveAuthor : parsedAttr.outletName,
              reporterId: parsedAttr.reporterId,
              reporterName: effectiveAuthor,
              author: effectiveAuthor,
              authorHandle: effectiveHandle,
              authorProfileUrl: effectiveProfileUrl,
              trustTier: parsedAttr.trustTier,
              wireSource: 'bsky_mirror',
              isBreaking: brk.isBreaking,
              isInGameInjury: brk.isInGameInjury,
              breakingBadge: brk.breakingBadge,
              breakingPriority: brk.breakingPriority,
              category: resolvedCategory,
              signalScore: Math.max(brk.isBreaking ? 92 : 76, sig.signalScore),
              fluffScore: sig.fluffScore,
              isClickbait: false
            }
          });
        }
      } catch {
        // Ignore network/offline errors cleanly
      }
    });

  // Batch-unwrap any opaque shortener embed links (e.g. dlvr.it from NFLTradeRumors, bit.ly, trib.al) via Worker when available
  const expandedShortMap =
    shortUrlsToExpand.size > 0
      ? await expandShortenerUrlsViaWorker([...shortUrlsToExpand], workerBaseUrl)
      : {};

  const discovered = [];
  for (const entry of pendingItems) {
    let built = entry.item;
    if (entry._rawExtUri && expandedShortMap[entry._rawExtUri]) {
      const resolvedUrl = sanitizeExternalUrl(expandedShortMap[entry._rawExtUri], null);
      if (resolvedUrl) {
        built = {
          ...built,
          externalUrl: resolvedUrl,
          externalTitle: entry._cleanExtTitle || null,
          externalDescription: entry._cleanExtDesc || null
        };
      }
    }
    if (entry._rawQuotedExtUri && expandedShortMap[entry._rawQuotedExtUri] && built.quotedPost) {
      const resolvedQ = sanitizeExternalUrl(expandedShortMap[entry._rawQuotedExtUri], null);
      if (resolvedQ) {
        built = {
          ...built,
          quotedPost: { ...built.quotedPost, externalUrl: resolvedQ },
          ...(!built.externalUrl ? { externalUrl: resolvedQ } : {})
        };
      }
    }

    // Holistically promote pure article link-drop posts directly to first-class 'article' items
    const finalized = promoteLinkDropTweetToArticle(built);
    const finalUrlKey = normUrlKey(finalized.url);
    const origUrlKey = normUrlKey(built.url);
    const finalTextKey = normTextKey(finalized.fullText || finalized.title || '');
    if (existingIds.has(finalized.id)) continue;
    if (finalUrlKey && !finalUrlKey.includes('x.com/search?') && existingUrls.has(finalUrlKey)) {
      continue;
    }
    if (finalTextKey && existingTextKeys.has(finalTextKey)) continue;

    existingIds.add(finalized.id);
    if (finalUrlKey) existingUrls.add(finalUrlKey);
    if (origUrlKey) existingUrls.add(origUrlKey);
    if (finalTextKey) existingTextKeys.add(finalTextKey);
    discovered.push(finalized);
  }

  if (discovered.length > 0) {
    if (skipSort) {
      appData.news.rawStream = [...discovered, ...appData.news.rawStream];
    } else {
      const combinedReconciled = dedupeRawStreamAtomically(
        reconcileLinkDropTweetsWithArticles([...discovered, ...appData.news.rawStream])
      );
      appData.news.rawStream = sortNewsWithBreakingPriority(
        filterOutCompletedGameAvailabilityItems(combinedReconciled, appData),
        Date.now(),
        { appData }
      );
    }
    propagateLiveItemsToPlayerMentions(discovered, rosterPlayers, appData);
  }
  return discovered.length + upgradedExistingCount;
}

let espnPlayerSweepCursor = 0;

/**
 * Polls ESPN's CORS-enabled real-time NFL Player Wire (`apis/fantasy/v2/games/ffl/news/players`),
 * which ingests live X (`x.com`) beat tweets from Nick Wagoner, Matt Maiocco, Matt Barrows,
 * David Lombardi, Sam Warren, Eric Branch, Cam Inman, Adam Schefter, Ian Rapoport, Tom Pelissero,
 * and Mike Garafolo within seconds/minutes of posting.
 *
 * Uses a 2-tier scheduler:
 * - Priority Cohort: Injured/Questionable/IR-return players + core high-leverage starters (every cycle)
 * - Rotating Roster Sweep: Round-robin batch across all remaining 49ers players
 */
/**
 * Collects ESPN player IDs for any currently active in-game injured players on the active team
 * (from live gameDayRoster signals, active roster health flags, or active `isInGameInjury` news items)
 * so the live wire poller checks them at Priority 0 on every cycle for return-to-game updates.
 */
function getActiveInGameInjuredPlayerIds(appData) {
  const ids = new Set();
  const keys = new Set();
  const rosterPlayers = Array.isArray(appData?.roster?.players) ? appData.roster.players : [];

  for (const sig of appData?.health?.gameDayRoster?.inGameSignals?.list || []) {
    if (sig && sig.state !== 'returned' && sig.key) {
      keys.add(sig.key);
    }
  }
  for (const p of rosterPlayers) {
    if (p?.health?.isInGameInjury && !p.health?.isInGameReturned) {
      if (p.id) ids.add(String(p.id));
      const k = normalizeLookupName(p.name || '');
      if (k) keys.add(k);
    }
  }
  for (const it of appData?.news?.rawStream || []) {
    if (!it || !it.isInGameInjury || it.inGameReturned) continue;
    for (const mp of it.mentionedPlayers || []) {
      if (mp?.id) ids.add(String(mp.id));
      const k = normalizeLookupName(mp?.name || '');
      if (k) keys.add(k);
    }
  }
  if (keys.size > 0) {
    for (const p of rosterPlayers) {
      const pid = p?.id != null ? String(p.id) : '';
      if (!pid || ids.has(pid)) continue;
      if (keys.has(normalizeLookupName(p.name || ''))) {
        ids.add(pid);
      }
    }
  }
  return [...ids];
}

/**
 * Extracts and merges live ESPN Play-by-Play & Box Score participation events from a live
 * `summary?event=<gameId>` payload into `appData._liveInGameParticipation` (and opponent
 * `_liveInGameOppParticipation`) for all 32 NFL clubs.
 */
export function syncLiveGameParticipationIntoAppData(
  appData,
  summaryRaw,
  { eventId = '', nowMs = Date.now() } = {}
) {
  if (!appData || !summaryRaw || typeof summaryRaw !== 'object') return false;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const hdrComp = summaryRaw?.header?.competitions?.[0] || {};
  const stState = String(hdrComp?.status?.type?.state || '').toLowerCase();
  if (stState && stState !== 'in' && stState !== 'post') return false;

  const resolvedGameId = String(eventId || hdrComp.id || summaryRaw?.header?.id || '').trim();
  const teamPlayers = Array.isArray(appData.roster?.players) ? appData.roster.players : [];
  let anyChanged = false;

  if (teamPlayers.length > 0) {
    const nextTeamPart = extractLiveGameParticipationFromSummary(summaryRaw, teamPlayers, {
      teamAbbr: activeTeam.abbr,
      gameId: resolvedGameId,
      prevState: appData._liveInGameParticipation || null,
      nowMs
    });
    appData._liveInGameParticipation = nextTeamPart;
    if (nextTeamPart.changed) anyChanged = true;
  }

  const oh = appData.scheduleMatchup?.upcomingMatchup?.opponentHealth;
  const oppAbbr = normalizeTeamAbbrClient(
    appData.scheduleMatchup?.upcomingMatchup?.oppAbbr || oh?.oppAbbr || ''
  );
  if (oh && oppAbbr && oppAbbr !== activeTeam.abbr) {
    const oppPool = [
      ...(oh.activeRoster || []),
      ...(oh.keyStartersHealthy || []),
      ...(oh.injuryReport || [])
    ];
    if (oppPool.length > 0) {
      const nextOppPart = extractLiveGameParticipationFromSummary(summaryRaw, oppPool, {
        teamAbbr: oppAbbr,
        gameId: resolvedGameId,
        prevState: appData._liveInGameOppParticipation || null,
        nowMs
      });
      appData._liveInGameOppParticipation = nextOppPart;
      if (nextOppPart.changed) anyChanged = true;
    }
  }

  if (anyChanged) {
    appData._liveInGameParticipationChanged = true;
  }
  return anyChanged;
}

export async function hydrateLiveEspnPlayerBeatWire(
  appData,
  { maxPriority = 18, sweepBatchSize = 6, maxAgeDays = 8, focusPlayerId = null, manual = false, skipSort = false } = {}
) {
  if (!appData?.news || !Array.isArray(appData.news.rawStream)) return 0;
  const rosterPlayers = appData.roster?.players || [];
  const validPlayers = rosterPlayers.filter(p => /^\d{4,10}$/.test(String(p.id || '')));
  if (validPlayers.length === 0) return 0;

  const priorityCohort = [];
  const priorityIds = new Set();
  const focusIdStr = focusPlayerId != null ? String(focusPlayerId) : '';
  if (focusIdStr) {
    const focusedPlayer = validPlayers.find(p => String(p.id) === focusIdStr);
    if (focusedPlayer) {
      priorityCohort.push(focusedPlayer);
      priorityIds.add(String(focusedPlayer.id));
    }
  }

  const curWk = Number(appData.health?.week || appData.scheduleMatchup?.upcomingMatchup?.week || appData.meta?.currentWeek || 1);
  const byeWk = Number(appData.health?.byeWeek || 8);

  // 0a. Active In-Game Injured players (polled EVERY live cycle to detect return-to-game updates immediately!)
  const liveInjuredIds = getActiveInGameInjuredPlayerIds(appData);
  for (const pid of liveInjuredIds) {
    if (priorityCohort.length >= maxPriority) break;
    if (priorityIds.has(pid)) continue;
    const p = validPlayers.find(vp => String(vp.id) === pid);
    if (p) {
      priorityCohort.push(p);
      priorityIds.add(pid);
    }
  }

  // 0. Post-Game Injury Report players (active 24h post-Final window — poll EVERY cycle for next-morning MRI/presser updates!)
  const postGameReport = appData.health?.postGameInjuryReport;
  if (postGameReport?.isActive && Array.isArray(postGameReport.entries) && postGameReport.entries.length > 0) {
    const pgIdSet = new Set(postGameReport.entries.map(e => String(e.playerId || '')).filter(Boolean));
    const pgKeySet = new Set(postGameReport.entries.map(e => normalizeLookupName(e.name || '')).filter(Boolean));
    for (const p of validPlayers) {
      if (priorityCohort.length >= maxPriority) break;
      const pid = String(p.id || '');
      if (priorityIds.has(pid)) continue;
      if (pgIdSet.has(pid) || pgKeySet.has(normalizeLookupName(p.name || ''))) {
        priorityCohort.push(p);
        priorityIds.add(pid);
      }
    }
  }

  // 1. Injured, Questionable/Doubtful/Out, or 2-3 week IR return window players first (polled EVERY cycle)
  const injuryCandidates = validPlayers.filter(p => {
    if (priorityIds.has(String(p.id))) return false;
    const st = String(p.health?.status || '').toLowerCase();
    return (
      isPlayerEligibleForInjuryNews(p, { currentWeek: curWk, byeWeek: byeWk }) ||
      Boolean(p.health?.isOnPracticeReport) ||
      ['out', 'doubtful', 'questionable'].includes(st) ||
      (p.rosterBucket === 'ir' && !p.health?.isSeasonEnding && Boolean(p.health?.isPracticeWindowOpen))
    );
  });
  for (const p of injuryCandidates) {
    if (priorityCohort.length >= maxPriority) break;
    priorityCohort.push(p);
    priorityIds.add(String(p.id));
  }

  // 2. Prioritize live/just-completed game boxscore participants + top-cap core active starters
  const livePlayedSet = new Set(
    Array.isArray(appData._livePlayedPlayerIds) ? appData._livePlayedPlayerIds.map(String) : []
  );
  if (priorityCohort.length < maxPriority) {
    const coreSorted = validPlayers
      .filter(p => p.rosterBucket === 'active' && !priorityIds.has(String(p.id)))
      .sort((a, b) => {
        const aPlayed = livePlayedSet.has(String(a.id)) ? 1 : 0;
        const bPlayed = livePlayedSet.has(String(b.id)) ? 1 : 0;
        if (bPlayed !== aPlayed) return bPlayed - aPlayed;
        return (Number(b.capHit2026) || 0) - (Number(a.capHit2026) || 0);
      });
    for (const p of coreSorted) {
      if (priorityCohort.length >= maxPriority) break;
      priorityCohort.push(p);
      priorityIds.add(String(p.id));
    }
  }

  // 3. Round-robin sweep across remaining roster
  const remainingPool = validPlayers.filter(p => !priorityIds.has(String(p.id)));
  const sweepCohort = [];
  if (remainingPool.length > 0 && sweepBatchSize > 0) {
    const count = Math.min(sweepBatchSize, remainingPool.length);
    for (let i = 0; i < count; i++) {
      sweepCohort.push(remainingPool[(espnPlayerSweepCursor + i) % remainingPool.length]);
    }
    espnPlayerSweepCursor = (espnPlayerSweepCursor + count) % remainingPool.length;
  }

  const cohort = [...priorityCohort, ...sweepCohort];
  const existingIds = new Set(appData.news.rawStream.map(it => it.id).filter(Boolean));
  const existingUrls = new Set(appData.news.rawStream.map(it => it.url).filter(Boolean));
  const existingTextKeys = new Set(
    appData.news.rawStream.map(it => String(it.fullText || it.title || '').toLowerCase().slice(0, 90))
  );
  const nowMs = Date.now();
  const maxAgeMs = maxAgeDays * 86_400_000;
  const discovered = [];

  await mapWithConcurrency(cohort, 6, async player => {
      try {
        const perPlayerLimit = focusIdStr && String(player.id) === focusIdStr ? 10 : manual ? 6 : 4;
        const apiUrl = `https://site.web.api.espn.com/apis/fantasy/v2/games/ffl/news/players?playerId=${encodeURIComponent(player.id)}&limit=${perPlayerLimit}`;
        const res = await fetchSingleWithTimeout(apiUrl, { cache: 'no-store' }, 6000);
        if (!res.ok) return;
        const payload = await res.json();
        const feedItems = Array.isArray(payload?.feed) ? payload.feed : [];

        for (const entry of feedItems) {
          const pubIso = entry.published || entry.lastModified || '';
          const pubMs = pubIso ? new Date(pubIso).getTime() : 0;
          if (!pubMs || Number.isNaN(pubMs) || nowMs - pubMs > maxAgeMs) continue;

          const rawHeadline = cleanSensationalistText(decodeXmlEntitiesClient(entry.headline || ''));
          const rawDesc = cleanSensationalistText(decodeXmlEntitiesClient(entry.description || ''));
          const rawStory = cleanSensationalistText(decodeXmlEntitiesClient(entry.story || ''));
          const leadText = rawDesc || rawHeadline;
          if (!leadText || leadText.length < 20) continue;

          // Ensure general league roundups in the feed actually reference this player or the active team
          const playerParts = String(player.name || '').replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '').trim().split(/\s+/);
          const playerSurname = playerParts[playerParts.length - 1] || player.name;
          const relevanceCheck = `${rawHeadline} ${rawDesc}`;
          const activeTeamForPwire = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
          if (
            playerSurname &&
            !new RegExp(`\\b${escapeClientRegex(playerSurname)}\\b`, 'i').test(relevanceCheck) &&
            !getTeamEntityRegex(appData).test(relevanceCheck)
          ) {
            continue;
          }

          const bylineHint = entry.byline
            ? String(entry.byline).replace(/^By\s+/i, '').split(/\s+and\s+|,/i)[0].trim()
            : '';
          const parsedAttr = extractBeatAttributionFromText(`${rawDesc} ${rawStory}`.trim(), {
            reporterId: null,
            reporterName: bylineHint || `${activeTeamForPwire.nickname} Beat Wire`,
            outletId: 'espn',
            outletName: 'ESPN / X Beat Wire'
          });

          const cleanFull = cleanSensationalistText(parsedAttr.cleanedText || leadText);
          if (
            /\b(fantasy|lineup help|sleepers|waiver wire|d\/st|start\/sit)\b/i.test(`${rawHeadline} ${cleanFull}`) ||
            isCommercialFantasyOrBettingFiller(rawHeadline, `${rawDesc} ${rawStory} ${cleanFull}`, entry.links?.web?.href || '')
          ) {
            continue;
          }
          const directWebUrl = sanitizeExternalUrl(entry.links?.web?.href, null);
          if (!directWebUrl && !parsedAttr.viaWire && !bylineHint) continue;
          const wireIdToken = entry.id || hashWireKey(`${player.id}_${pubIso}_${cleanFull.slice(0, 40)}`);
          const isDirectArticleOrClip =
            Boolean(directWebUrl) &&
            !isEspnPlayerProfileUrl(directWebUrl) &&
            /\/nfl\/story\/_\/id\/\d+/i.test(directWebUrl);
          const isPlayerBlurb =
            !isDirectArticleOrClip &&
            (Boolean(entry.story) || entry.type === 'PlayerNews' || entry.type === 'Rotowire' || !directWebUrl || isEspnPlayerProfileUrl(directWebUrl));
          const pubIsoStr = new Date(pubMs).toISOString();
          const isStructuredWireStory = Boolean(rawStory && rawStory.length >= 80);
          const candidateDirectSocialUrl = isPlayerBlurb && !isStructuredWireStory
            ? resolveOriginalTweetUrl(
                {
                  type: 'tweet',
                  url: '',
                  author: parsedAttr.author,
                  reporterId: parsedAttr.reporterId,
                  reporterName: parsedAttr.reporterName,
                  authorHandle: parsedAttr.authorHandle,
                  primaryPlayer: player,
                  fullText: cleanFull,
                  title: cleanFull,
                  publishedAt: pubIsoStr
                },
                appData.news.rawStream
              )
            : null;
          const hasVerifiedDirectPost = Boolean(
            candidateDirectSocialUrl && isDirectSocialPostUrl(candidateDirectSocialUrl)
          );
          const effectiveType = isPlayerBlurb && hasVerifiedDirectPost ? 'tweet' : 'article';
          const cleanLeadSentence = stripRedundantAuthorBoilerplate(
            rawDesc || rawHeadline || leadText,
            parsedAttr.author
          );
          const itemUrl = isPlayerBlurb
            ? hasVerifiedDirectPost
              ? candidateDirectSocialUrl
              : buildEspnPlayerNewsAnchorUrl(player.id, player.name, rawDesc || rawHeadline)
            : directWebUrl;
          const itemId = `espn_pwire_${player.id}_${wireIdToken}`;
          const textKey = cleanFull.toLowerCase().slice(0, 90);
          const leadKey = (cleanLeadSentence || '').toLowerCase().slice(0, 90);
          if (
            !itemUrl ||
            existingIds.has(itemId) ||
            existingUrls.has(itemUrl) ||
            existingTextKeys.has(textKey) ||
            (leadKey && existingTextKeys.has(leadKey))
          ) {
            continue;
          }

          const tweetDisplay = formatTweetBodyForDisplay(cleanFull, SHORT_TWEET_FULL_TEXT_LIMIT);
          const resolvedTitle =
            effectiveType === 'tweet'
              ? tweetDisplay.text
              : isDirectArticleOrClip
                ? rawHeadline || cleanLeadSentence || tweetDisplay.text
                : cleanLeadSentence || rawHeadline || tweetDisplay.text;
          const resolvedSummary = isDirectArticleOrClip
            ? rawDesc && rawDesc.toLowerCase() !== resolvedTitle.toLowerCase()
              ? buildBoundedWireSummary(rawDesc, WIRE_ARTICLE_EXCERPT_MAX_CHARS)
              : buildBoundedWireSummary(rawStory, WIRE_ARTICLE_EXCERPT_MAX_CHARS)
            : effectiveType === 'tweet'
              ? rawStory && rawStory !== cleanFull
                ? buildBoundedWireSummary(rawStory, WIRE_BLURB_SUMMARY_MAX_CHARS)
                : ''
              : buildBoundedWireSummary(
                  rawStory || (rawDesc !== cleanLeadSentence ? rawDesc : ''),
                  WIRE_BLURB_SUMMARY_MAX_CHARS
                );

          const sig = scoreContentSignal(cleanFull, resolvedSummary);
          if (sig.isClickbait) continue;

          const matchedOthers = matchPlayersClient(`${cleanFull} ${resolvedSummary}`, rosterPlayers, 8);
          const primaryMention = {
            id: player.id,
            name: player.name,
            shortName: player.shortName || `${player.name[0]}. ${playerSurname}`,
            position: player.position,
            jersey: player.jersey,
            headshotUrl: player.headshotUrl || ''
          };
          const mentioned =
            effectiveType === 'tweet'
              ? [primaryMention, ...matchedOthers.filter(m => String(m.id) !== String(player.id))]
              : [primaryMention];

          const pwireCand = {
            type: effectiveType,
            title: resolvedTitle,
            fullText: effectiveType === 'tweet' ? cleanFull : undefined,
            summary: resolvedSummary || rawDesc,
            publishedAt: pubIsoStr,
            mentionedPlayers: mentioned,
            author: parsedAttr.reporterName,
            reporterId: parsedAttr.reporterId,
            reporterName: parsedAttr.reporterName,
            trustTier: parsedAttr.trustTier || 1
          };
          if (isStaleCompletedGameAvailabilityItem(pwireCand, appData)) continue;
          const brk = classifyBreakingItem(pwireCand, Date.now(), { appData });

          existingIds.add(itemId);
          existingUrls.add(itemUrl);
          existingTextKeys.add(textKey);
          if (leadKey) existingTextKeys.add(leadKey);

          discovered.push({
            id: itemId,
            type: effectiveType,
            title: resolvedTitle,
            fullText: effectiveType === 'tweet' ? cleanFull : undefined,
            isFullTweet: effectiveType === 'tweet' ? tweetDisplay.isFullTweet : undefined,
            summary: resolvedSummary,
            imageUrl: player.headshotUrl?.startsWith('https://') ? player.headshotUrl : '',
            imageAlt: `${player.name} beat update`,
            mentionedPlayers: mentioned,
            publishedAt: pubIsoStr,
            url: itemUrl,
            externalUrl: null,
            externalTitle: null,
            outletId: parsedAttr.outletId || 'espn',
            outletName: isPlayerBlurb ? parsedAttr.outletName || 'ESPN Injury Wire' : 'ESPN',
            reporterId: parsedAttr.reporterId,
            reporterName: parsedAttr.reporterName,
            author: parsedAttr.author,
            authorHandle: parsedAttr.authorHandle,
            authorProfileUrl: parsedAttr.xUrl || sanitizeExternalUrl(parsedAttr.authorProfileUrl, null),
            trustTier: parsedAttr.trustTier,
            wireSource: 'espn_player_wire',
            isBreaking: brk.isBreaking,
            isInGameInjury: brk.isInGameInjury,
            breakingBadge: brk.breakingBadge,
            breakingPriority: brk.breakingPriority,
            category:
              brk.isInGameInjury ||
              /injur|practice|questionable|ruled out|tent|locker room|return|reserve|activated|mri|ankle|knee|hamstring|shoulder/i.test(
                `${cleanFull} ${resolvedSummary}`
              )
                ? 'injury'
                : classifyNewsItemCategory({
                    type: effectiveType,
                    title: pwireCand.title,
                    fullText: pwireCand.fullText,
                    summary: resolvedSummary
                  }),
            signalScore: Math.max(brk.isBreaking ? 93 : 80, sig.signalScore),
            fluffScore: sig.fluffScore,
            isClickbait: false
          });
        }
      } catch {
        // Ignore transient per-player fetch failures cleanly
      }
    });

  if (discovered.length > 0) {
    appData.news.rawStream = skipSort
      ? [...discovered, ...appData.news.rawStream]
      : sortNewsWithBreakingPriority([...discovered, ...appData.news.rawStream], Date.now(), { appData });
    propagateLiveItemsToPlayerMentions(discovered, rosterPlayers, appData);
  }
  return discovered.length;
}

/**
 * Polls RotoWire's CORS-enabled live NFL RSS stream (`rotowire.com/rss/news.php?sport=NFL`),
 * filtering strictly to 49ers players/team items and extracting X beat writer citations.
 */
export async function hydrateLiveRotoWireBeatRss(appData, { isGameLive = false, skipSort = false } = {}) {
  if (!appData?.news || !Array.isArray(appData.news.rawStream)) return 0;
  try {
    const res = await fetchSingleWithTimeout('https://www.rotowire.com/rss/news.php?sport=NFL', { cache: 'no-store' }, 6500);
    if (!res.ok) return 0;
    const xml = await res.text();
    if (!xml || !xml.includes('<item')) return 0;

    const rosterPlayers = appData.roster?.players || [];
    const um = appData.scheduleMatchup?.upcomingMatchup || null;
    const gdWin = isGameLive
      ? evaluateGameDayWindow(appData.scheduleMatchup?.schedule || [], um, Date.now())
      : { isActive: false };
    const oppHealth = um?.opponentHealth || null;
    const oppPool = oppHealth
      ? [
          ...(oppHealth.activeRoster || []),
          ...(oppHealth.keyStartersHealthy || []),
          ...(oppHealth.injuryReport || [])
        ]
      : [];
    const oppMascot = um?.oppName
      ? String(um.oppName).trim().split(/\s+/).pop()
      : '';
    const oppTeamRe = oppMascot && oppMascot.length >= 4
      ? new RegExp(`\\b(${escapeClientRegex(um.oppName)}|${escapeClientRegex(oppMascot)})\\b`, 'i')
      : null;

    const existingIds = new Set(appData.news.rawStream.map(it => it.id).filter(Boolean));
    const existingUrls = new Set(appData.news.rawStream.map(it => it.url).filter(Boolean));
    const existingTextKeys = new Set(
      appData.news.rawStream.map(it => String(it.fullText || it.title || '').toLowerCase().slice(0, 90))
    );
    const sfTeamRe = getTeamEntityRegex(appData);
    const itemBlocks = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
    const discovered = [];

    for (const block of itemBlocks) {
      const rawTitle = decodeXmlEntitiesClient((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '');
      const rawDesc = decodeXmlEntitiesClient((block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || '');
      const rawLink = decodeXmlEntitiesClient((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '');
      const rawPub = decodeXmlEntitiesClient((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '');
      const rawGuid = decodeXmlEntitiesClient((block.match(/<guid[^>]*>([\s\S]*?)<\/guid>/i) || [])[1] || '');

      const combined = `${rawTitle} ${rawDesc}`.trim();
      if (!combined || combined.length < 20) continue;

      const activeTeamRw = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
      const hasExplicitSf = sfTeamRe.test(combined);
      const exactRosterMatches = matchPlayersClient(combined, rosterPlayers, 6, {
        allowUniqueSurnames: hasExplicitSf
      });
      const isOpposingRwSubject =
        exactRosterMatches.length === 0 &&
        isOpposingTeamSubjectLead(combined, { mentionedPlayers: exactRosterMatches }, activeTeamRw);
      if ((!hasExplicitSf && exactRosterMatches.length === 0) || isOpposingRwSubject) {
        // All week long (plus [T-90m, Final)), buffer Opponent RotoWire practice/trend/inactives items for Opponent Health
        if (oppPool.length > 0) {
          const hasExplicitOpp = oppTeamRe ? oppTeamRe.test(combined) : false;
          const oppMatches = matchPlayersClient(combined, oppPool, 4, { allowUniqueSurnames: hasExplicitOpp });
          if (hasExplicitOpp || oppMatches.length > 0) {
            const oppBody = cleanSensationalistText(rawDesc || rawTitle);
            const oppPubMs = rawPub ? new Date(rawPub).getTime() : Date.now();
            const oppPubIso = Number.isFinite(oppPubMs) ? new Date(oppPubMs).toISOString() : new Date().toISOString();
            const oppAttr = extractBeatAttributionFromText(rawDesc || rawTitle, {
              reporterId: null,
              reporterName: 'RotoWire NFL Beat',
              outletId: 'espn',
              outletName: 'RotoWire / X Beat'
            });
            const oppWireEntry = {
              id: `rw_opp_${hashWireKey(rawGuid || `${rawTitle}_${rawPub}`)}`,
              type: 'tweet',
              title: oppBody,
              fullText: oppBody,
              summary: cleanSensationalistText(rawTitle),
              publishedAt: oppPubIso,
              url: sanitizeExternalUrl(rawLink, oppMatches[0]?.espnUrl || 'https://www.espn.com/nfl/injuries'),
              author: oppAttr.author || 'RotoWire NFL Beat',
              authorHandle: oppAttr.authorHandle || '',
              outletName: oppAttr.outletName || 'RotoWire / X Beat',
              trustTier: oppAttr.trustTier || 1,
              wireSource: 'rotowire_rss'
            };
            bufferOpponentNewsWireItem(appData, oppWireEntry);
            if (gdWin.isActive) {
              if (!appData.liveGameDay) appData.liveGameDay = { week: gdWin.week, oppWireItems: [] };
              if (!Array.isArray(appData.liveGameDay.oppWireItems)) appData.liveGameDay.oppWireItems = [];
              const oppKey = oppBody.toLowerCase().slice(0, 90);
              if (!appData.liveGameDay.oppWireItems.some(w => String(w.fullText || w.title || '').toLowerCase().slice(0, 90) === oppKey)) {
                appData.liveGameDay.oppWireItems.unshift(oppWireEntry);
                appData.liveGameDay.oppWireItems = appData.liveGameDay.oppWireItems.slice(0, 40);
              }
            }
          }
        }
        continue;
      }

      const parsedAttr = extractBeatAttributionFromText(rawDesc || rawTitle, {
        reporterId: null,
        reporterName: 'RotoWire NFL Beat',
        outletId: 'espn',
        outletName: 'RotoWire / X Beat'
      });

      const bodyText = cleanSensationalistText(rawDesc || rawTitle);
      const guidHash = hashWireKey(rawGuid || `${rawTitle}_${rawPub}`);
      const pubMs = rawPub ? new Date(rawPub).getTime() : Date.now();
      const pubIso = Number.isFinite(pubMs) ? new Date(pubMs).toISOString() : new Date().toISOString();
      const directRwUrl = sanitizeExternalUrl(rawLink, null);
      const fallbackRwUrl = exactRosterMatches[0]?.id
        ? buildEspnPlayerNewsAnchorUrl(exactRosterMatches[0].id, exactRosterMatches[0].name, rawDesc || rawTitle)
        : resolveOriginalTweetUrl(
            {
              type: 'tweet',
              url: '',
              author: parsedAttr.author,
              reporterId: parsedAttr.reporterId,
              authorHandle: parsedAttr.authorHandle,
              mentionedPlayers: exactRosterMatches,
              fullText: bodyText,
              title: bodyText,
              publishedAt: pubIso
            },
            appData.news.rawStream
          );
      const safeUrl = directRwUrl || sanitizeExternalUrl(fallbackRwUrl, null);
      const rwItemId = `rw_live_${guidHash}`;
      const textKey = bodyText.toLowerCase().slice(0, 90);
      if (!safeUrl || existingIds.has(rwItemId) || existingUrls.has(safeUrl) || existingTextKeys.has(textKey)) continue;
      const tweetDisplay = formatTweetBodyForDisplay(bodyText, SHORT_TWEET_FULL_TEXT_LIMIT);
      const rwCand = {
        type: 'tweet',
        title: tweetDisplay.text,
        fullText: bodyText,
        summary: rawTitle,
        publishedAt: pubIso,
        mentionedPlayers: exactRosterMatches,
        author: parsedAttr.reporterName,
        reporterId: parsedAttr.reporterId,
        reporterName: parsedAttr.reporterName,
        trustTier: parsedAttr.trustTier || 1
      };
      if (isStaleCompletedGameAvailabilityItem(rwCand, appData)) continue;
      const brk = classifyBreakingItem(rwCand, Date.now(), { appData });

      const rwType = isEspnPlayerProfileUrl(safeUrl) ? 'article' : 'tweet';
      existingIds.add(rwItemId);
      existingUrls.add(safeUrl);
      existingTextKeys.add(textKey);
      discovered.push({
        id: rwItemId,
        type: rwType,
        title: tweetDisplay.text,
        fullText: rwType === 'tweet' ? bodyText : undefined,
        isFullTweet: rwType === 'tweet' ? tweetDisplay.isFullTweet : undefined,
        summary: rawTitle && rawTitle !== bodyText ? cleanSensationalistText(rawTitle) : '',
        imageUrl: exactRosterMatches[0]?.headshotUrl || '',
        imageAlt: `${parsedAttr.reporterName} beat report`,
        mentionedPlayers: exactRosterMatches,
        publishedAt: pubIso,
        url: safeUrl,
        externalUrl: null,
        externalTitle: null,
        outletId: parsedAttr.outletId,
        outletName: parsedAttr.outletName,
        reporterId: parsedAttr.reporterId,
        reporterName: parsedAttr.reporterName,
        author: parsedAttr.author,
        authorHandle: parsedAttr.authorHandle,
        authorProfileUrl: parsedAttr.xUrl || null,
        trustTier: parsedAttr.trustTier,
        wireSource: 'rotowire_rss',
        isBreaking: brk.isBreaking,
        isInGameInjury: brk.isInGameInjury,
        breakingBadge: brk.breakingBadge,
        breakingPriority: brk.breakingPriority,
        category:
          brk.isInGameInjury || /injur|practice|questionable|ruled out|return|reserve|activated/i.test(combined)
            ? 'injury'
            : classifyNewsItemCategory({
                type: rwType,
                title: tweetDisplay.text,
                fullText: bodyText,
                summary: rawTitle
              }),
        signalScore: brk.isBreaking ? 94 : 84,
        fluffScore: 0,
        isClickbait: false
      });
    }

    if (discovered.length > 0) {
      appData.news.rawStream = skipSort
        ? [...discovered, ...appData.news.rawStream]
        : sortNewsWithBreakingPriority([...discovered, ...appData.news.rawStream], Date.now(), { appData });
      propagateLiveItemsToPlayerMentions(discovered, rosterPlayers, appData);
    }
    return discovered.length;
  } catch {
    return 0;
  }
}

/**
 * Polls ESPN's CORS-enabled official 49ers transaction wire (`transactions?team=25`)
 * so IR activations, 21-day return windows, IR placements, signings, waivers, and trades
 * surface immediately with Tier-1 `@49ers` attribution.
 */
export async function hydrateLiveTeamTransactionsWire(appData, { maxAgeDays = 7, skipSort = false } = {}) {
  if (!appData?.news || !Array.isArray(appData.news.rawStream)) return 0;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  try {
    const res = await fetchSingleWithTimeout(
      `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/transactions?team=${activeTeam.espnId}&limit=250`,
      { cache: 'no-store' },
      6500
    );
    if (!res.ok) return 0;
    const payload = await res.json();
    const txList = Array.isArray(payload?.transactions) ? payload.transactions : [];
    if (txList.length === 0) return 0;

    const rosterPlayers = appData.roster?.players || [];
    const txSeasonYear = Number(appData.meta?.seasonYear) || 2026;
    // Synchronize the chronological Roster Moves ledger & Practice Squad elevation counter live
    let ledgerChanged = false;
    if (appData.roster) {
      const prevTxSig = JSON.stringify((appData.roster.transactions || []).slice(0, 40));
      const prevPsSig = JSON.stringify(appData.roster.psElevations || []);
      const mergedLedger = mergeTransactionsLedgers(appData.roster.transactions || [], txList, {
        teamRoster: rosterPlayers,
        seasonYear: txSeasonYear,
        replaceCoveredRange: txList.length >= 10
      });
      appData.roster.transactions = mergedLedger.transactions;
      appData.roster.psElevations = mergedLedger.psElevations;
      appData.roster._liveTxSyncedAtMs = Date.now();
      const nextTxSig = JSON.stringify((mergedLedger.transactions || []).slice(0, 40));
      const nextPsSig = JSON.stringify(mergedLedger.psElevations || []);
      ledgerChanged = prevTxSig !== nextTxSig || prevPsSig !== nextPsSig;
      if (ledgerChanged) {
        appData.roster._liveTxLedgerChanged = true;
      }
    }
    // Synchronize regular-season + postseason IR/NFI return designations live without losing earlier-season history
    if (appData.health) {
      const regSchedDates = (appData.scheduleMatchup?.schedule || [])
        .filter(g => String(g?.seasonType || '').toUpperCase() === 'REG' && g?.dateIso)
        .map(g => Date.parse(g.dateIso))
        .filter(ms => !Number.isNaN(ms));
      const lastRegMs = regSchedDates.length > 0 ? Math.max(...regSchedDates) : NaN;
      const postseasonStartIso = !Number.isNaN(lastRegMs)
        ? new Date(lastRegMs + 86_400_000).toISOString()
        : null;
      const liveIr = analyzeIrReturnTransactions(txList, {
        seasonYear: txSeasonYear,
        postseasonStartIso,
        teamRoster: rosterPlayers
      });
      const mergedIr = mergeLiveIrReturnAnalysis(appData.health, liveIr);
      if (mergedIr) {
        Object.assign(appData.health, mergedIr);
      }
      // Back-correct IR placement dates, 4-game minimum progress, and recent-IR Injury Report visibility
      // immediately whenever fresh official ESPN team transactions arrive.
      const irReconciled = reconcileIrTimelinesFromTransactions(appData, {
        rawTransactions: txList
      });
      if (irReconciled && appData.roster) {
        appData.roster._liveTxLedgerChanged = true;
      }
    }
    const existingIds = new Set(appData.news.rawStream.map(it => it.id).filter(Boolean));
    const existingUrls = new Set(appData.news.rawStream.map(it => it.url).filter(Boolean));
    const existingTextKeys = new Set(
      appData.news.rawStream.map(it => String(it.fullText || it.title || '').toLowerCase().slice(0, 90))
    );
    const nowMs = Date.now();
    const maxAgeMs = maxAgeDays * 86_400_000;
    const discovered = [];

    for (const tx of txList) {
      const pubMs = tx.date ? new Date(tx.date).getTime() : 0;
      if (!pubMs || Number.isNaN(pubMs) || nowMs - pubMs > maxAgeMs) continue;
      const desc = cleanSensationalistText(String(tx.description || '').trim());
      if (!desc || desc.length < 12) continue;

      const nickRe = new RegExp(`^${activeTeam.nickname}\\b|^${activeTeam.city}\\b`, 'i');
      const fullLine = nickRe.test(desc) ? desc : `${activeTeam.nickname} roster move: ${desc}`;
      const txHash = hashWireKey(`${tx.date}_${desc}`);
      const txUrl = `https://www.${activeTeam.clubDomain}/team/transactions/#tx-${txHash}`;
      const textKey = fullLine.toLowerCase().slice(0, 90);
      if (existingUrls.has(txUrl) || existingTextKeys.has(textKey)) continue;

      const mentioned = matchPlayersClient(desc, rosterPlayers, 8);
      const pubIso = new Date(pubMs).toISOString();
      const tweetDisplay = formatTweetBodyForDisplay(fullLine, SHORT_TWEET_FULL_TEXT_LIMIT);
      const brk = classifyBreakingItem(
        {
          title: tweetDisplay.text,
          fullText: fullLine,
          summary: `Official ${activeTeam.fullName} NFL transaction wire.`,
          publishedAt: pubIso
        },
        nowMs,
        { appData }
      );

      existingUrls.add(txUrl);
      existingTextKeys.add(textKey);
      const officialOutletId = activeTeam.abbr === 'SF' ? '49ers_official' : `${activeTeam.slug}_official`;
      discovered.push({
        id: `${activeTeam.abbr.toLowerCase()}_tx_live_${txHash}`,
        type: 'tweet',
        title: tweetDisplay.text,
        fullText: fullLine,
        isFullTweet: tweetDisplay.isFullTweet,
        summary: '',
        imageUrl: mentioned[0]?.headshotUrl || '',
        imageAlt: `${activeTeam.fullName} transaction`,
        mentionedPlayers: mentioned,
        publishedAt: pubIso,
        url: txUrl,
        externalUrl: null,
        externalTitle: null,
        outletId: officialOutletId,
        outletName: `${activeTeam.clubDomain} Official`,
        reporterId: activeTeam.abbr === 'SF' ? '49ers_news' : `${activeTeam.slug}_official`,
        reporterName: `${activeTeam.fullName} Official`,
        author: `${activeTeam.fullName} Official`,
        authorHandle: `@${activeTeam.nickname}`,
        authorProfileUrl: `https://www.${activeTeam.clubDomain}/news/`,
        trustTier: 1,
        wireSource: 'official_transactions',
        isBreaking: brk.isBreaking,
        isInGameInjury: brk.isInGameInjury,
        breakingBadge: brk.breakingBadge || (nowMs - pubMs <= 18 * 3_600_000 ? 'ROSTER MOVE' : null),
        breakingPriority: brk.breakingPriority || 0,
        category: classifyNewsItemCategory({ type: 'tweet', title: tweetDisplay.text, fullText: fullLine }),
        signalScore: 95,
        fluffScore: 0,
        isClickbait: false
      });
    }

    if (discovered.length > 0) {
      appData.news.rawStream = skipSort
        ? [...discovered, ...appData.news.rawStream]
        : sortNewsWithBreakingPriority([...discovered, ...appData.news.rawStream], Date.now(), { appData });
      propagateLiveItemsToPlayerMentions(discovered, rosterPlayers, appData);
    }
    return discovered.length;
  } catch {
    return 0;
  }
}

/**
 * Polls ESPN's CORS-enabled Rapid NFL Breaking Headlines & League-Wide Transaction Wire
 * (`news?limit=35`, `news?team=25&limit=18`, `transactions?limit=35`) every sub-minute cycle
 * so cross-team trades & acquisitions (e.g. Keenan Allen traded from Colts to 49ers) surface
 * immediately at #1 BEFORE the player is added to `roster.json` or tagged under `team=25`.
 */
export async function hydrateLiveEspnRapidBreakingDesk(appData, { maxAgeDays = 5, skipSort = false } = {}) {
  if (!appData?.news || !Array.isArray(appData.news.rawStream)) return 0;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  try {
    const [nflNewsRes, sfNewsRes, nflTxRes] = await Promise.all([
      fetchSingleWithTimeout(
        'https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/news?limit=35',
        { cache: 'no-store' },
        6500
      ).catch(() => null),
      fetchSingleWithTimeout(
        `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/news?team=${activeTeam.espnId}&limit=30`,
        { cache: 'no-store' },
        6500
      ).catch(() => null),
      fetchSingleWithTimeout(
        'https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/transactions?limit=35',
        { cache: 'no-store' },
        6500
      ).catch(() => null)
    ]);

    const [nflNewsJson, sfNewsJson, nflTxJson] = await Promise.all([
      nflNewsRes?.ok ? nflNewsRes.json().catch(() => null) : Promise.resolve(null),
      sfNewsRes?.ok ? sfNewsRes.json().catch(() => null) : Promise.resolve(null),
      nflTxRes?.ok ? nflTxRes.json().catch(() => null) : Promise.resolve(null)
    ]);

    const rosterPlayers = appData.roster?.players || [];
    const existingIds = new Set(appData.news.rawStream.map(it => it.id).filter(Boolean));
    const existingUrls = new Set(appData.news.rawStream.map(it => it.url).filter(Boolean));
    const existingTextKeys = new Set(
      appData.news.rawStream.map(it => String(it.fullText || it.title || '').toLowerCase().slice(0, 90))
    );
    const sfTeamRe = getTeamEntityRegex(appData);
    const nowMs = Date.now();
    const maxAgeMs = maxAgeDays * 86_400_000;
    const discovered = [];

    const allArticles = [
      ...(Array.isArray(sfNewsJson?.articles) ? sfNewsJson.articles.map(a => ({ ...a, _isSfFeed: true })) : []),
      ...(Array.isArray(nflNewsJson?.articles) ? nflNewsJson.articles.map(a => ({ ...a, _isSfFeed: false })) : [])
    ];

    for (const art of allArticles) {
      if (!art || art.premium) continue;
      const title = stripAggregatorBoilerplate(cleanSensationalistText(art.headline || ''));
      const summary = stripAggregatorBoilerplate(cleanSensationalistText(art.description || ''));
      if (!title) continue;
      const nonBioSummary = stripHistoricalSfBioSentences(summary);
      const combined = `${title} ${nonBioSummary}`.trim();
      const leadMatches = matchPlayersClient(title, rosterPlayers, 8, { allowUniqueSurnames: art._isSfFeed || sfTeamRe.test(title) });
      const bodyMatches = matchPlayersClient(nonBioSummary, rosterPlayers, 8, { allowUniqueSurnames: art._isSfFeed || sfTeamRe.test(combined) });
      if (
        !art._isSfFeed &&
        !is49ersRelevantWireItem({
          title,
          summary,
          isNationalFeed: true,
          leadRosterMatchCount: leadMatches.length,
          bodyRosterMatchCount: bodyMatches.length
        })
      ) {
        continue;
      }

      const pubMs = art.published ? new Date(art.published).getTime() : 0;
      if (!pubMs || Number.isNaN(pubMs) || nowMs - pubMs > maxAgeMs) continue;

      const url = sanitizeExternalUrl(art.links?.web?.href, null);
      const textKey = title.toLowerCase().slice(0, 90);
      if (!url || existingUrls.has(url) || existingTextKeys.has(textKey)) continue;

      const mentioned = matchPlayersClient(combined, rosterPlayers, 12, {
        allowUniqueSurnames: art._isSfFeed || sfTeamRe.test(combined)
      });
      const teamCats = Array.isArray(art.categories)
        ? art.categories.filter(c => c?.type === 'team')
        : [];
      if (teamCats.length >= 6 && !sfTeamRe.test(combined) && leadMatches.length === 0) {
        continue;
      }
      if (isOffTopicLeagueFiller({ url, title, summary, hasRosterMatch: mentioned.length > 0 || sfTeamRe.test(title) })) {
        continue;
      }
      const sig = scoreContentSignal(title, summary, { url, type: 'article' });
      if (sig.isClickbait) continue;

      const pubIso = new Date(pubMs).toISOString();
      if (isStaleCompletedGameAvailabilityItem({ type: 'article', title, summary, publishedAt: pubIso }, appData)) {
        continue;
      }
      if (isOpposingTeamOnlyInjuryOrRosterStory({ type: 'article', title, summary, mentionedPlayers: mentioned }, activeTeam)) {
        continue;
      }

      const bylineClean = art.byline
        ? cleanSensationalistText(String(art.byline).replace(/^By\s+/i, '').split(/\s+and\s+|,/i)[0].trim())
        : 'ESPN';
      const rawDirEntry = resolveReporterFromNameOrHandle(bylineClean, activeTeam);
      const dirEntry = rawDirEntry && !isPodiumSubjectId(rawDirEntry.id) ? rawDirEntry : null;
      const resolvedTrustTier = dirEntry?.isOtherTeamBeat ? 3 : dirEntry?.trustTier || 1;
      const brk = classifyBreakingItem(
        {
          type: 'article',
          title,
          summary,
          publishedAt: pubIso,
          mentionedPlayers: mentioned,
          author: bylineClean,
          reporterId: dirEntry?.id || null,
          trustTier: resolvedTrustTier
        },
        nowMs,
        { appData }
      );
      let imgUrl = selectBestEspnArticleImage(art.images) || '';
      if (imgUrl.startsWith('http://')) imgUrl = `https://${imgUrl.slice(7)}`;

      existingUrls.add(url);
      existingTextKeys.add(textKey);
      const itemDraft = {
        id: `espn_rapid_${art.id || hashWireKey(url)}`,
        type: 'article',
        title,
        summary,
        imageUrl: imgUrl.startsWith('https://') ? imgUrl : '',
        imageAlt: title,
        mentionedPlayers: mentioned,
        publishedAt: pubIso,
        url,
        outletId: dirEntry?.outletId || 'espn',
        outletName: 'ESPN',
        reporterId: dirEntry?.id || (/schefter/i.test(bylineClean) ? 'adam_schefter' : null),
        reporterName: bylineClean,
        author: bylineClean,
        authorHandle: dirEntry?.handle || '',
        authorProfileUrl: dirEntry?.xUrl || null,
        trustTier: resolvedTrustTier,
        wireSource: 'espn_rapid_desk',
        isBreaking: brk.isBreaking,
        isInGameInjury: brk.isInGameInjury,
        breakingBadge: brk.breakingBadge,
        breakingPriority: brk.breakingPriority,
        category: classifyNewsItemCategory({ type: 'article', title, summary }),
        signalScore: Math.max(brk.isBreaking ? 95 : 78, sig.signalScore),
        fluffScore: sig.fluffScore,
        isClickbait: false
      };
      itemDraft.authorProfileUrl = resolveItemAuthorProfileUrl(itemDraft, url);
      discovered.push(itemDraft);
    }

    for (const tx of Array.isArray(nflTxJson?.transactions) ? nflTxJson.transactions : []) {
      const desc = cleanSensationalistText(String(tx?.description || '').trim());
      const teamAbbr = String(tx?.team?.abbreviation || '').toUpperCase();
      if (!desc || (teamAbbr !== activeTeam.abbr && !sfTeamRe.test(desc))) continue;
      const pubMs = tx.date ? new Date(tx.date).getTime() : 0;
      if (!pubMs || Number.isNaN(pubMs) || nowMs - pubMs > maxAgeMs) continue;

      const nickStartRe = new RegExp(`^${escapeClientRegex(activeTeam.nickname)}\\b|^${escapeClientRegex(activeTeam.city)}\\b`, 'i');
      const fullLine = nickStartRe.test(desc) ? desc : `${activeTeam.nickname} roster move: ${desc}`;
      const txHash = hashWireKey(`${tx.date}_${desc}`);
      const txUrl = `https://www.${activeTeam.clubDomain}/team/transactions/#tx-${txHash}`;
      const textKey = fullLine.toLowerCase().slice(0, 90);
      if (existingUrls.has(txUrl) || existingTextKeys.has(textKey)) continue;

      const mentioned = matchPlayersClient(desc, rosterPlayers, 8);
      const pubIso = new Date(pubMs).toISOString();
      const tweetDisplay = formatTweetBodyForDisplay(fullLine, SHORT_TWEET_FULL_TEXT_LIMIT);
      const brk = classifyBreakingItem(
        { type: 'tweet', title: tweetDisplay.text, fullText: fullLine, publishedAt: pubIso },
        nowMs,
        { appData }
      );

      existingUrls.add(txUrl);
      existingTextKeys.add(textKey);
      const officialOutletId = activeTeam.abbr === 'SF' ? '49ers_official' : `${activeTeam.slug}_official`;
      discovered.push({
        id: `${activeTeam.abbr.toLowerCase()}_nfltx_live_${txHash}`,
        type: 'tweet',
        title: tweetDisplay.text,
        fullText: fullLine,
        isFullTweet: tweetDisplay.isFullTweet,
        summary: '',
        imageUrl: mentioned[0]?.headshotUrl || '',
        imageAlt: `${activeTeam.fullName} transaction`,
        mentionedPlayers: mentioned,
        publishedAt: pubIso,
        url: txUrl,
        externalUrl: null,
        externalTitle: null,
        outletId: officialOutletId,
        outletName: `${activeTeam.clubDomain} Official`,
        reporterId: activeTeam.abbr === 'SF' ? '49ers_news' : `${activeTeam.slug}_official`,
        reporterName: `${activeTeam.fullName} Official`,
        author: `${activeTeam.fullName} Official`,
        authorHandle: `@${activeTeam.nickname}`,
        authorProfileUrl: `https://www.${activeTeam.clubDomain}/news/`,
        trustTier: 1,
        wireSource: 'official_transactions',
        isBreaking: brk.isBreaking,
        isInGameInjury: brk.isInGameInjury,
        breakingBadge: brk.breakingBadge,
        breakingPriority: brk.breakingPriority,
        category: classifyNewsItemCategory({ type: 'tweet', title: tweetDisplay.text, fullText: fullLine }),
        signalScore: 95,
        fluffScore: 0,
        isClickbait: false
      });
    }

    if (discovered.length > 0) {
      appData.news.rawStream = skipSort
        ? [...discovered, ...appData.news.rawStream]
        : sortNewsWithBreakingPriority([...discovered, ...appData.news.rawStream], nowMs, { appData });
      propagateLiveItemsToPlayerMentions(discovered, rosterPlayers, appData);
    }
    return discovered.length;
  } catch {
    return 0;
  }
}

export function dedupeRawStreamAtomically(items = []) {
  if (!Array.isArray(items) || items.length <= 1) return items;
  const seenUrlMap = new Map();
  const seenVideoIds = new Set();
  const seenStreamUrls = new Set();
  const enrichKeptDuplicate = (kept, incoming) => {
    if (!kept || !incoming) return;
    if (!kept.imageUrl && incoming.imageUrl && /^https:\/\//i.test(incoming.imageUrl)) {
      kept.imageUrl = incoming.imageUrl;
    }
    const keptImgCount = Array.isArray(kept.imageUrls) ? kept.imageUrls.length : kept.imageUrl ? 1 : 0;
    const incImgs = Array.isArray(incoming.imageUrls)
      ? incoming.imageUrls.filter(u => typeof u === 'string' && /^https:\/\//i.test(u)).slice(0, 4)
      : [];
    if (incImgs.length > keptImgCount) {
      kept.imageUrls = incImgs;
      if (!kept.imageUrl && incImgs[0]) kept.imageUrl = incImgs[0];
      if (incImgs.length > 1) kept.hasInlineChartImage = true;
    }
    const keptText = String(kept.fullText || kept.title || '');
    const incText = String(incoming.fullText || incoming.title || '');
    if (!keptText.includes('\n') && incText.includes('\n')) {
      if (incoming.fullText) kept.fullText = incoming.fullText;
      if (incoming.title) kept.title = incoming.title;
    }
    if (!kept.summary && incoming.summary) {
      kept.summary = incoming.summary;
    }
    if (!kept.promotedFromSocialUrl && incoming.promotedFromSocialUrl) {
      kept.promotedFromSocialUrl = incoming.promotedFromSocialUrl;
    }
    if ((!kept.mentionedPlayers || kept.mentionedPlayers.length === 0) && incoming.mentionedPlayers?.length) {
      kept.mentionedPlayers = incoming.mentionedPlayers;
    }
  };
  const seenTextMap = new Map();
  const deduped = [];
  for (const it of items) {
    if (!it || typeof it !== 'object') continue;
    const vid = String(it.videoId || '').trim();
    if (vid) {
      if (seenVideoIds.has(vid)) continue;
      seenVideoIds.add(vid);
    }
    const streamUrl = String(it.videoStreamUrl || '').trim();
    if (streamUrl) {
      const normStream = streamUrl.split('?')[0].toLowerCase();
      if (seenStreamUrls.has(normStream)) continue;
      seenStreamUrls.add(normStream);
    }
    const u = String(it.url || '').trim();
    if (u && !u.includes('x.com/search?') && !u.includes('#:~:text=')) {
      const normU = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\//i.test(u)
        ? u.replace(/^https:\/\/(?:www\.)?twitter\.com\//i, 'https://x.com/').split('?')[0].replace(/\/+$/, '').toLowerCase()
        : u.replace(/\/+$/, '');
      if (seenUrlMap.has(normU)) {
        enrichKeptDuplicate(seenUrlMap.get(normU), it);
        continue;
      }
      seenUrlMap.set(normU, it);
    }
    const textKey = String(it.fullText || it.title || it.headline || '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 96);
    if (textKey && textKey.length >= 24 && !vid && !it.videoStreamUrl) {
      if (seenTextMap.has(textKey)) {
        enrichKeptDuplicate(seenTextMap.get(textKey), it);
        continue;
      }
      seenTextMap.set(textKey, it);
    }
    deduped.push(it);
  }
  return deduped;
}

/**
 * Polls Official 49ers.com RSS (`https://www.49ers.com/rss/news`, `Access-Control-Allow-Origin: *`)
 * directly in the browser so official press conference recaps, injury reports, and game stories
 * appear in <45s without waiting for GitHub Actions.
 */
export async function hydrateLive49ersOfficialRss(appData, { maxAgeDays = 6 } = {}) {
  if (!appData?.news || !Array.isArray(appData.news.rawStream)) return 0;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const rssUrl = activeTeam.clubRssUrls?.[0] || `https://www.${activeTeam.clubDomain}/rss/news`;
  try {
    const res = await fetchSingleWithTimeout(rssUrl, { cache: 'no-store' }, 6500);
    if (!res.ok) return 0;
    const xml = await res.text();
    if (!xml || !xml.includes('<item')) return 0;

    const rosterPlayers = appData.roster?.players || [];
    const existingUrls = new Set(appData.news.rawStream.map(it => it.url).filter(Boolean));
    const existingTextKeys = new Set(
      appData.news.rawStream.map(it => String(it.fullText || it.title || '').toLowerCase().slice(0, 90))
    );
    const nowMs = Date.now();
    const maxAgeMs = maxAgeDays * 86_400_000;
    const discovered = [];

    for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
      const block = m[0];
      const title = cleanSensationalistText(
        decodeXmlEntitiesClient((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '')
      );
      const summary = cleanSensationalistText(
        decodeXmlEntitiesClient((block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || '')
      ).slice(0, 240);
      const link = sanitizeExternalUrl(
        decodeXmlEntitiesClient((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || ''),
        null
      );
      const pubRaw = decodeXmlEntitiesClient((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '');
      const mediaImg =
        sanitizeExternalUrl(
          (
            (block.match(/<media:content[^>]*url="([^"]+)"/i) || [])[1] ||
            (block.match(/<media:thumbnail[^>]*url="([^"]+)"/i) || [])[1] ||
            (block.match(/<enclosure[^>]*url="([^"]+\.(?:jpg|jpeg|png|webp)(?:\?[^"]*)?)"/i) || [])[1] ||
            ''
          ).replace(/&amp;/g, '&'),
          null
        ) || '';
      if (!title || !link || existingUrls.has(link)) continue;
      const textKey = title.toLowerCase().slice(0, 90);
      if (existingTextKeys.has(textKey)) continue;

      const pubMs = pubRaw ? Date.parse(pubRaw) : nowMs;
      if (!Number.isFinite(pubMs) || nowMs - pubMs > maxAgeMs) continue;
      const pubIso = new Date(Math.min(nowMs, pubMs)).toISOString();
      if (isStaleCompletedGameAvailabilityItem({ type: 'article', title, summary, publishedAt: pubIso }, appData)) {
        continue;
      }

      const sig = scoreContentSignal(title, summary, { url: link, type: 'article' });
      if (sig.isClickbait) continue;
      const mentioned = matchPlayersClient(`${title} ${summary}`, rosterPlayers, 12);
      const brk = classifyBreakingItem({ type: 'article', title, summary, publishedAt: pubIso }, nowMs, { appData });

      existingUrls.add(link);
      existingTextKeys.add(textKey);
      const rssOfficialOutletId = activeTeam.abbr === 'SF' ? '49ers_official' : `${activeTeam.slug}_official`;
      discovered.push({
        id: `${activeTeam.abbr.toLowerCase()}_live_${hashWireKey(link)}`,
        type: 'article',
        title,
        summary,
        imageUrl: mediaImg,
        imageAlt: title,
        mentionedPlayers: mentioned,
        publishedAt: pubIso,
        url: link,
        outletId: rssOfficialOutletId,
        outletName: `${activeTeam.clubDomain} Official`,
        reporterId: activeTeam.abbr === 'SF' ? '49ers_news' : `${activeTeam.slug}_official`,
        reporterName: `${activeTeam.clubDomain} Official`,
        author: `${activeTeam.clubDomain} Official`,
        authorHandle: `@${activeTeam.nickname}`,
        authorProfileUrl: `https://www.${activeTeam.clubDomain}/news/`,
        trustTier: 1,
        wireSource: '49ers_official_rss',
        isBreaking: brk.isBreaking,
        isInGameInjury: brk.isInGameInjury,
        breakingBadge: brk.breakingBadge,
        breakingPriority: brk.breakingPriority,
        category: classifyNewsItemCategory({ type: 'article', title, summary }),
        signalScore: Math.max(76, sig.signalScore),
        fluffScore: sig.fluffScore,
        isClickbait: false
      });
    }

    if (discovered.length > 0) {
      pruneSupersededLiveScoringPlays(appData, discovered);
      appData.news.rawStream = [...discovered, ...appData.news.rawStream];
      propagateLiveItemsToPlayerMentions(discovered, rosterPlayers, appData);
    }
    return discovered.length;
  } catch {
    return 0;
  }
}

/**
 * Polls Official 49ers.com Video RSS (`https://www.49ers.com/rss/videos`, `Access-Control-Allow-Origin: *`)
 * directly in the browser so in-game TD highlights, locker room victory speeches, 1-on-1 reactions,
 * and podium videos populate `Highlights & Videos` within minutes during and immediately after games.
 */
export async function hydrateLive49ersOfficialVideosRss(appData, { maxAgeDays = 7 } = {}) {
  if (!appData?.news || !Array.isArray(appData.news.rawStream)) return 0;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const videoRssUrl = activeTeam.clubRssUrls?.[1] || `https://www.${activeTeam.clubDomain}/rss/videos`;
  const videoSitemapUrl = `https://www.${activeTeam.clubDomain}/sitemap-video-fast-changing.xml`;
  try {
    const [res, smRes] = await Promise.all([
      fetchSingleWithTimeout(videoRssUrl, { cache: 'no-store' }, 6500),
      fetchSingleWithTimeout(videoSitemapUrl, { cache: 'no-store' }, 5500).catch(() => null)
    ]);
    const durByUrl = new Map();
    if (smRes?.ok) {
      try {
        const smXml = await smRes.text();
        for (const sm of smXml.matchAll(/<url>([\s\S]*?)<\/url>/gi)) {
          const loc = (sm[1].match(/<loc>([^<]+)<\/loc>/i) || [])[1]?.trim();
          const sec = Number((sm[1].match(/<video:duration>(\d+)<\/video:duration>/i) || [])[1] || 0);
          const durLabel = formatVideoDurationDisplay(sec);
          if (loc && durLabel) {
            durByUrl.set(loc.replace(/\/+$/, '').toLowerCase(), durLabel);
          }
        }
      } catch {}
    }

    // Backfill durations onto any existing club videos already in rawStream
    let backfilledDurations = 0;
    if (durByUrl.size > 0) {
      for (const existing of appData.news.rawStream) {
        if (!existing || existing.duration) continue;
        const k = String(existing.url || existing.externalVideoUrl || '').replace(/\/+$/, '').toLowerCase();
        const foundDur = k ? durByUrl.get(k) : '';
        if (foundDur) {
          existing.duration = foundDur;
          backfilledDurations += 1;
        }
      }
    }

    if (!res.ok) return backfilledDurations;
    const xml = await res.text();
    if (!xml || !xml.includes('<item')) return backfilledDurations;

    const rosterPlayers = appData.roster?.players || [];
    const existingUrls = new Set(appData.news.rawStream.map(it => it.url).filter(Boolean));
    const existingVideoTitleKeys = new Set(
      appData.news.rawStream
        .filter(it => it.type === 'video' || it.videoId || it.videoStreamUrl || it.externalVideoUrl)
        .map(it =>
          String(it.title || '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .trim()
            .slice(0, 65)
        )
        .filter(Boolean)
    );
    const nowMs = Date.now();
    const maxAgeMs = maxAgeDays * 86_400_000;
    const discovered = [];

    for (const m of xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
      const block = m[0];
      const title = cleanSensationalistText(
        decodeXmlEntitiesClient((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '')
      );
      const summary = cleanSensationalistText(
        decodeXmlEntitiesClient((block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || '')
      ).slice(0, 240);
      const link = sanitizeExternalUrl(
        decodeXmlEntitiesClient((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || ''),
        null
      );
      const pubRaw = decodeXmlEntitiesClient((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '');
      const mediaImg =
        sanitizeExternalUrl(
          (
            (block.match(/<media:content[^>]*url="([^"]+)"/i) || [])[1] ||
            (block.match(/<media:thumbnail[^>]*url="([^"]+)"/i) || [])[1] ||
            (block.match(/<enclosure[^>]*url="([^"]+\.(?:jpg|jpeg|png|webp)(?:\?[^"]*)?)"/i) || [])[1] ||
            ''
          ).replace(/&amp;/g, '&'),
          null
        ) || '';
      if (!title || !link || existingUrls.has(link)) continue;
      const titleKey = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
        .slice(0, 65);
      if (titleKey && existingVideoTitleKeys.has(titleKey)) continue;

      const pubMs = pubRaw ? Date.parse(pubRaw) : nowMs;
      if (!Number.isFinite(pubMs) || nowMs - pubMs > maxAgeMs) continue;
      const pubIso = new Date(Math.min(nowMs, pubMs)).toISOString();
      if (isStaleCompletedGameAvailabilityItem({ type: 'video', title, summary, publishedAt: pubIso }, appData)) {
        continue;
      }

      const sig = scoreContentSignal(title, summary, { url: link, type: 'video' });
      if (sig.isClickbait) continue;
      const mentioned = matchPlayersClient(`${title} ${summary}`, rosterPlayers, 12);
      const category = classifyNewsItemCategory({
        type: 'video',
        title,
        summary,
        outletName: `${activeTeam.clubDomain} Official`
      });

      existingUrls.add(link);
      if (titleKey) existingVideoTitleKeys.add(titleKey);
      const vidOutletId = activeTeam.abbr === 'SF' ? '49ers_official' : `${activeTeam.slug}_official`;
      const vidDuration = durByUrl.get(link.replace(/\/+$/, '').toLowerCase()) || undefined;
      discovered.push({
        id: `${activeTeam.abbr.toLowerCase()}_vid_${hashWireKey(link)}`,
        type: 'video',
        title,
        summary,
        externalVideoUrl: link,
        duration: vidDuration,
        embeddable: false,
        isHighlightClip: category !== 'film',
        imageUrl: mediaImg,
        imageAlt: title,
        mentionedPlayers: mentioned,
        publishedAt: pubIso,
        url: link,
        outletId: vidOutletId,
        outletName: `${activeTeam.clubDomain} Official`,
        reporterId: activeTeam.abbr === 'SF' ? '49ers_news' : `${activeTeam.slug}_official`,
        reporterName: `${activeTeam.clubDomain} Video`,
        author: `${activeTeam.clubDomain} Video`,
        authorHandle: `@${activeTeam.nickname}`,
        authorProfileUrl: `https://www.${activeTeam.clubDomain}/video/`,
        trustTier: 1,
        wireSource: '49ers_official_videos_rss',
        isBreaking: false,
        isInGameInjury: false,
        breakingBadge: null,
        breakingPriority: 0,
        category,
        signalScore: Math.max(84, sig.signalScore),
        fluffScore: sig.fluffScore,
        isClickbait: false
      });
    }

    if (discovered.length > 0) {
      appData.news.rawStream = [...discovered, ...appData.news.rawStream];
    }
    backfillTwinVideoDurationsClient(appData.news.rawStream);
    return discovered.length + backfilledDurations;
  } catch {
    return 0;
  }
}

/**
 * Copies verified durations across twin club/YouTube/ESPN video entries sharing the same normalized
 * headline (e.g. `49ers.com/video/mic-d-up-...` + `San Francisco 49ers` YouTube upload) in <0.2ms.
 */
function backfillTwinVideoDurationsClient(rawStream = []) {
  if (!Array.isArray(rawStream) || rawStream.length < 2) return 0;
  const normTitle = t =>
    String(t || '')
      .toLowerCase()
      .replace(/[’‘`]/g, "'")
      .replace(/\s*\|\s*[^|]+$/, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .slice(0, 52);
  const byTitle = new Map();
  for (const it of rawStream) {
    if (!it || it.isAnimatedGif) continue;
    const d = formatVideoDurationDisplay(it.duration);
    if (!d) continue;
    const k = normTitle(it.title);
    if (k.length >= 14 && !byTitle.has(k)) byTitle.set(k, d);
  }
  if (byTitle.size === 0) return 0;
  let filled = 0;
  for (const it of rawStream) {
    if (!it || it.isAnimatedGif || formatVideoDurationDisplay(it.duration)) continue;
    if (it.type !== 'video' && !it.videoId && !it.videoStreamUrl && !it.externalVideoUrl) continue;
    const k = normTitle(it.title);
    if (k.length >= 14 && byTitle.has(k)) {
      it.duration = byTitle.get(k);
      filled += 1;
    }
  }
  return filled;
}

function pruneSupersededLiveScoringPlays(appData, incomingVideos = []) {
  if (!Array.isArray(appData?.news?.rawStream) || !Array.isArray(incomingVideos) || incomingVideos.length === 0) {
    return;
  }
  const scoringVids = incomingVideos.filter(
    v =>
      v &&
      (v.type === 'video' || Boolean(v.videoStreamUrl)) &&
      Boolean(v.videoStreamUrl) &&
      /\b(td|touchdown|score|scores|scoreboard|end zone|pick|interception|fumble|fg|field goal)\b/i.test(
        `${v.title || ''} ${v.fullText || ''} ${v.summary || ''}`
      )
  );
  if (scoringVids.length === 0) return;

  const vidTextList = scoringVids.map(v => ({
    blob: `${v.title || ''} ${v.fullText || ''} ${v.summary || ''}`.toLowerCase(),
    pubMs: Date.parse(v.publishedAt || '') || Date.now()
  }));

  appData.news.rawStream = appData.news.rawStream.filter(existing => {
    if (!existing || existing.wireSource !== 'espn_live_scoring_plays') return true;
    const primaryLast = String(existing.mentionedPlayers?.[0]?.name || '')
      .split(/\s+/)
      .pop()
      ?.toLowerCase();
    if (!primaryLast || primaryLast.length < 3) return true;
    const spPubMs = Date.parse(existing.publishedAt || '') || Date.now();
    const superseded = vidTextList.some(
      vt => vt.blob.includes(primaryLast) && Math.abs(vt.pubMs - spPubMs) <= 45 * 60_000
    );
    return !superseded;
  });
}

/**
 * Ultra-Fast Live Game Scoring Plays & Instant ESPN HD Highlight Clips Poller.
 * Fires ONE lightweight CORS fetch (`summary?event=<gameId>`) during active game & immediate
 * post-game windows so TDs (e.g., George Kittle TD), turnovers, and ESPN HD MP4 highlight clips
 * appear in <10–15 seconds without waiting for heavy standings/roster/injury overlays or 30-min cron builds.
 */
export async function hydrateLiveEspnGameHighlightsAndPlays(
  appData,
  { isGameLive = false, nowMs = Date.now() } = {}
) {
  if (!appData?.news || !Array.isArray(appData.news.rawStream)) return 0;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const schedule = Array.isArray(appData.scheduleMatchup?.schedule) ? appData.scheduleMatchup.schedule : [];
  const um = appData.scheduleMatchup?.upcomingMatchup || {};

  // Locate active in-progress game or game completed within the last 6 hours
  let targetGame = schedule.find(
    g =>
      g &&
      g.id &&
      !g.isByeWeek &&
      !String(g.id).startsWith('post_') &&
      (String(g.statusState || '').toLowerCase() === 'in' || g.isLive)
  );
  if (!targetGame) {
    targetGame = schedule
      .filter(g => {
        if (!g || !g.id || g.isByeWeek || String(g.id).startsWith('post_')) return false;
        const koMs = g.dateIso ? Date.parse(g.dateIso) : NaN;
        if (!Number.isFinite(koMs)) return false;
        if (g.completed) {
          const compMs = g.completedAt ? Date.parse(g.completedAt) : koMs + 3.25 * 3_600_000;
          return nowMs >= koMs && nowMs <= compMs + 6 * 3_600_000;
        }
        return nowMs >= koMs - 15 * 60_000 && nowMs <= koMs + 6 * 3_600_000;
      })
      .sort((a, b) => (Date.parse(b.dateIso || '') || 0) - (Date.parse(a.dateIso || '') || 0))[0];
  }

  const eventId =
    targetGame?.id ||
    (isGameLive && um.gameId && !String(um.gameId).startsWith('post_') ? um.gameId : null);
  if (!eventId) return 0;

  try {
    const summaryUrl = `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${encodeURIComponent(String(eventId))}`;
    const res = await fetchSingleWithTimeout(summaryUrl, { cache: 'no-store' }, 5000);
    if (!res.ok) return 0;
    const summaryRaw = await res.json();
    if (!summaryRaw || typeof summaryRaw !== 'object') return 0;
    primeGamecastCacheFromSummary(summaryRaw, { gameMeta: targetGame || { id: eventId }, appData });
    syncLiveGameParticipationIntoAppData(appData, summaryRaw, { eventId: String(eventId), nowMs });

    // Sync live score/clock immediately so the scoreboard stays sub-15s fresh during games
    const hdrComp = summaryRaw?.header?.competitions?.[0];
    if (hdrComp && Array.isArray(hdrComp.competitors)) {
      const teamComp = hdrComp.competitors.find(
        c =>
          normalizeTeamAbbrClient(c?.team?.abbreviation || '') === activeTeam.abbr ||
          String(c?.id || '') === String(activeTeam.espnId)
      );
      const oppComp = hdrComp.competitors.find(c => c !== teamComp);
      const stState = String(hdrComp.status?.type?.state || '').toLowerCase();
      const stDetail = hdrComp.status?.type?.shortDetail || hdrComp.status?.type?.description || '';
      if (teamComp && oppComp && (stState === 'in' || stState === 'post')) {
        const sfSc = Number(teamComp.score);
        const opSc = Number(oppComp.score);
        if (targetGame) {
          if (Number.isFinite(sfSc)) targetGame.sfScore = sfSc;
          if (Number.isFinite(opSc)) targetGame.oppScore = opSc;
          if (stState) targetGame.statusState = stState;
          if (stDetail) targetGame.statusDetail = stDetail;
          if (stState === 'post') {
            targetGame.completed = true;
            if (Number.isFinite(sfSc) && Number.isFinite(opSc)) {
              targetGame.result = sfSc > opSc ? 'W' : sfSc < opSc ? 'L' : 'T';
            }
          }
        }
        if (um && (!um.gameId || String(um.gameId) === String(eventId))) {
          if (Number.isFinite(sfSc)) um.sfScore = sfSc;
          if (Number.isFinite(opSc)) um.oppScore = opSc;
          if (stState) {
            um.liveState = stState;
            um.isGameInProgress = stState === 'in';
          }
          if (stDetail) um.statusDetail = stDetail;
        }
        // Immediately extract on-field played IDs, worn jersey updates, and Final boxscore recap from `summaryRaw`
        const liveBoxTeam = (summaryRaw?.boxscore?.players || []).find(
          b => normalizeTeamAbbrClient(b?.team?.abbreviation || '') === activeTeam.abbr
        );
        if (liveBoxTeam) {
          const liveIds = new Set(stState === 'in' ? (appData._liveInGamePlayedPlayerIds || []).map(String) : []);
          const boxJerseyById = new Map();
          for (const sg of liveBoxTeam.statistics || []) {
            for (const ae of sg?.athletes || []) {
              const pid = ae?.athlete?.id != null ? String(ae.athlete.id) : '';
              if (pid && stState === 'in') liveIds.add(pid);
              const rawJ = ae?.athlete?.jersey;
              if (pid && rawJ !== undefined && rawJ !== null && /^\d{1,2}$/.test(String(rawJ).trim())) {
                boxJerseyById.set(pid, Number(String(rawJ).trim()));
              }
            }
          }
          if (stState === 'in' && liveIds.size > 0) {
            appData._liveInGamePlayedPlayerIds = [...liveIds];
            // Immediately drop any player who just recorded an on-field snap/stat from stale inactives
            if (
              appData.health?.gameDayRoster?.isActive &&
              (appData.health.gameDayRoster.inactives || []).some(p => p?.playerId && liveIds.has(String(p.playerId)))
            ) {
              appData.health.gameDayRoster = null;
            }
          }
          if (boxJerseyById.size > 0) {
            for (const p of appData.roster?.players || []) {
              // Never overwrite an authoritative official club-roster jersey (e.g. C.J. West #90) with a lagging ESPN number!
              if (p?.jerseySource === 'club' && p.jersey != null) continue;
              const liveJ = p?.id ? boxJerseyById.get(String(p.id)) : undefined;
              if (liveJ !== undefined && liveJ !== p.jersey) {
                p.jersey = liveJ;
              }
            }
          }
        }
        // Mirror on-field played ID extraction for the opposing club so opponent Game-Day Inactives also self-heal live!
        const liveOppBoxTeam = (summaryRaw?.boxscore?.players || []).find(
          b => b?.team?.abbreviation && normalizeTeamAbbrClient(b.team.abbreviation) !== activeTeam.abbr
        );
        if (liveOppBoxTeam && stState === 'in') {
          const liveOppIds = new Set((appData._liveInGameOppPlayedPlayerIds || []).map(String));
          for (const sg of liveOppBoxTeam.statistics || []) {
            for (const ae of sg?.athletes || []) {
              const pid = ae?.athlete?.id != null ? String(ae.athlete.id) : '';
              if (pid) liveOppIds.add(pid);
            }
          }
          if (liveOppIds.size > 0) {
            appData._liveInGameOppPlayedPlayerIds = [...liveOppIds];
            const oppGdLive = appData.scheduleMatchup?.upcomingMatchup?.opponentHealth?.gameDayRoster;
            if (
              oppGdLive?.isActive &&
              (oppGdLive.inactives || []).some(p => p?.playerId && liveOppIds.has(String(p.playerId)))
            ) {
              appData.scheduleMatchup.upcomingMatchup.opponentHealth.gameDayRoster = null;
            }
          }
        }
        if (stState === 'post' && targetGame && appData.scheduleMatchup) {
          const parsedRecap = extractCompletedGameRecapSummary(summaryRaw, targetGame);
          if (parsedRecap && Number(parsedRecap.sfTeamStats?.totalYards || 0) > 0) {
            appData.scheduleMatchup.lastCompletedGameRecap = parsedRecap;
          }
        }
      }
    }

    const rosterPlayers = appData.roster?.players || [];
    const existingIds = new Set(appData.news.rawStream.map(it => it.id).filter(Boolean));
    const existingUrls = new Set(appData.news.rawStream.map(it => it.url).filter(Boolean));
    const existingStreams = new Set(appData.news.rawStream.map(it => it.videoStreamUrl).filter(Boolean));
    const oppNick = String(targetGame?.opponent?.name || um?.oppName || '').trim().split(/\s+/).pop() || '';
    const oppAbbr = normalizeTeamAbbrClient(targetGame?.opponent?.abbr || um?.oppAbbr || 'OPP');
    const gameWebUrl = `https://www.espn.com/nfl/game/_/gameId/${encodeURIComponent(String(eventId))}`;
    const teamVidRe = getTeamEntityRegex(appData);
    const discovered = [];

    // 1. Instant ESPN HD MP4 Highlight Clips (`summary.videos`) — arrives within 1–3 min of play
    for (const vid of Array.isArray(summaryRaw.videos) ? summaryRaw.videos : []) {
      const headline = cleanSensationalistText(vid?.headline || '');
      if (!headline) continue;
      const mp4Raw =
        vid?.links?.source?.HD?.href ||
        vid?.links?.source?.full?.href ||
        vid?.links?.source?.href ||
        '';
      const mp4Https = mp4Raw.startsWith('http://') ? `https://${mp4Raw.slice(7)}` : mp4Raw;
      const webRaw = vid?.links?.web?.href || '';
      const safeWeb = sanitizeExternalUrl(webRaw, mp4Https.startsWith('https://') ? mp4Https : null);
      if (!mp4Https.startsWith('https://') || !safeWeb) continue;
      const vidIdKey = `espn_hl_vid_${vid.id || hashWireKey(mp4Https)}`;
      if (existingIds.has(vidIdKey) || existingUrls.has(safeWeb) || existingStreams.has(mp4Https)) continue;

      const vidFullText = `${headline} ${vid.description || ''}`;
      const mentioned = matchPlayersClient(vidFullText, rosterPlayers, 8);
      const mentionsTeamExplicitly = teamVidRe.test(vidFullText);
      const isOpponentScoringClip =
        oppNick &&
        new RegExp(`\\bfor\\s+(?:a\\s+|their\\s+|an\\s+)?${escapeClientRegex(oppNick)}\\b`, 'i').test(headline) &&
        !teamVidRe.test(headline) &&
        mentioned.length === 0;
      if (isOpponentScoringClip || (!mentionsTeamExplicitly && mentioned.length === 0)) continue;

      const durNum = Number(vid.duration || 0);
      const durStr =
        durNum > 0
          ? `${Math.floor(durNum / 60)}:${String(Math.round(durNum % 60)).padStart(2, '0')}`
          : '';
      let thumbHttps = String(vid.thumbnail || '');
      if (thumbHttps.startsWith('http://')) thumbHttps = `https://${thumbHttps.slice(7)}`;
      const pubIso = vid.lastModified || vid.originalPublishDate || new Date(nowMs).toISOString();

      existingIds.add(vidIdKey);
      existingUrls.add(safeWeb);
      existingStreams.add(mp4Https);
      discovered.push({
        id: vidIdKey,
        type: 'video',
        title: headline,
        summary: cleanSensationalistText(vid.description || ''),
        videoStreamUrl: mp4Https,
        isHighlightClip: true,
        isLiveGameHighlight: true,
        duration: durStr,
        embeddable: true,
        imageUrl: thumbHttps.startsWith('https://') ? thumbHttps : '',
        imageAlt: headline,
        mentionedPlayers: mentioned,
        publishedAt: pubIso,
        url: safeWeb,
        outletId: 'espn',
        outletName: 'ESPN',
        reporterId: null,
        reporterName: 'ESPN Game Highlights',
        author: 'ESPN',
        authorHandle: '@ESPNNFL',
        authorProfileUrl: 'https://x.com/ESPNNFL',
        trustTier: 1,
        wireSource: 'espn_live_highlights',
        isBreaking: false,
        isInGameInjury: false,
        breakingBadge: null,
        breakingPriority: 0,
        category: 'beat',
        signalScore: 92,
        fluffScore: 0,
        isClickbait: false
      });
    }

    // 2. Instant Live Scoring Plays (`summary.scoringPlays`) — arrives within 5–15 seconds of the play!
    const scoringPlays = Array.isArray(summaryRaw.scoringPlays) ? summaryRaw.scoringPlays : [];
    const teamIsHome =
      String(targetGame?.homeAway || um?.homeAway || '').toLowerCase() === 'home' ||
      normalizeTeamAbbrClient(
        hdrComp?.competitors?.find(c => c?.homeAway === 'home')?.team?.abbreviation || ''
      ) === activeTeam.abbr;
    const koBaseMs = targetGame?.dateIso ? Date.parse(targetGame.dateIso) : nowMs - 60 * 60_000;

    for (let idx = 0; idx < scoringPlays.length; idx += 1) {
      const sp = scoringPlays[idx];
      if (!sp || typeof sp !== 'object') continue;
      const spTeamAbbr = normalizeTeamAbbrClient(sp.team?.abbreviation || '');
      const isTeamScore =
        spTeamAbbr === activeTeam.abbr || String(sp.team?.id || '') === String(activeTeam.espnId);
      if (!isTeamScore) continue;

      const spId = `espn_scoreplay_${eventId}_${sp.id || idx}`;
      if (existingIds.has(spId)) continue;
      const rawPlayText = cleanSensationalistText(sp.text || '');
      if (!rawPlayText || rawPlayText.length < 12) continue;

      const spType = String(sp.scoringType?.abbreviation || sp.type?.abbreviation || '').toUpperCase();
      const isTdOrDefScore =
        spType === 'TD' || /\btouchdown\b|\bpick[- ]?6\b|\bsafety\b|\bfumble return\b|\bblocked\b/i.test(rawPlayText);
      const isFg = spType === 'FG' || /\bfield goal\b/i.test(rawPlayText);
      if (!isTdOrDefScore && !isFg) continue;

      const qNum = Number(sp.period?.number || 0);
      const qLbl = qNum >= 5 ? 'OT' : qNum >= 1 ? `Q${qNum}` : '';
      const clk = String(sp.clock?.displayValue || '').trim();
      const sfPts = teamIsHome ? sp.homeScore : sp.awayScore;
      const opPts = teamIsHome ? sp.awayScore : sp.homeScore;
      const scoreTag =
        sfPts != null && opPts != null ? `${activeTeam.abbr} ${sfPts}, ${oppAbbr} ${opPts}` : '';
      const prefix = isTdOrDefScore ? 'TOUCHDOWN' : 'FIELD GOAL';
      const timingTag = [qLbl && clk ? `${qLbl} ${clk}` : qLbl, scoreTag].filter(Boolean).join(' • ');
      const headline = `${prefix}: ${rawPlayText}${timingTag ? ` (${timingTag})` : ''}`;

      // If an ESPN MP4 highlight already covers this exact player & scoring play, skip adding a text-only duplicate
      const mentioned = matchPlayersClient(rawPlayText, rosterPlayers, 6);
      const primaryLast = mentioned[0]?.name
        ? String(mentioned[0].name).replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '').split(/\s+/).pop()?.toLowerCase()
        : '';
      const hasMatchingVideoAlready =
        primaryLast &&
        primaryLast.length >= 4 &&
        [...discovered, ...appData.news.rawStream].some(
          it =>
            (it.type === 'video' || Boolean(it.videoStreamUrl)) &&
            (it.wireSource === 'espn_live_highlights' ||
              it.wireSource === 'worker_edge_wire' ||
              Boolean(it.isLiveGameHighlight)) &&
            String(it.title || '').toLowerCase().includes(primaryLast) &&
            /\b(td|touchdown|score|scores|scoreboard|end zone|pick|interception|fumble|fg|field goal)\b/i.test(
              `${it.title || ''} ${it.fullText || ''}`
            )
        );
      if (hasMatchingVideoAlready) continue;

      // Estimate publish time cleanly so newer quarters sort chronologically while never exceeding `nowMs`
      const spPubMs = sp.modified || sp.wallclock
        ? Date.parse(sp.modified || sp.wallclock)
        : Number.isFinite(koBaseMs) && qNum >= 1
          ? Math.min(nowMs, koBaseMs + Math.min(210, (qNum - 1) * 42 + 20) * 60_000 + idx * 15_000)
          : nowMs;
      const pubIso = new Date(Number.isFinite(spPubMs) ? Math.min(nowMs, spPubMs) : nowMs).toISOString();
      const spUrl = `${gameWebUrl}#play-${encodeURIComponent(String(sp.id || idx))}`;

      existingIds.add(spId);
      discovered.push({
        id: spId,
        scoringPlayId: String(sp.id || idx),
        type: 'tweet',
        title: headline,
        fullText: headline,
        isFullTweet: true,
        summary: '',
        imageUrl: mentioned[0]?.headshotUrl || '',
        imageAlt: headline,
        mentionedPlayers: mentioned,
        publishedAt: pubIso,
        url: spUrl,
        externalUrl: null,
        externalTitle: null,
        outletId: 'espn',
        outletName: `${activeTeam.nickname} Live Play-by-Play`,
        reporterId: null,
        reporterName: `${activeTeam.nickname} Live Game Desk`,
        author: `${activeTeam.nickname} Live Game Desk`,
        authorHandle: `@${activeTeam.nickname}`,
        authorProfileUrl: gameWebUrl,
        trustTier: 1,
        wireSource: 'espn_live_scoring_plays',
        isLiveGameHighlight: true,
        isBreaking: false,
        isInGameInjury: false,
        breakingBadge: null,
        breakingPriority: 0,
        category: 'beat',
        signalScore: 90,
        fluffScore: 0,
        isClickbait: false
      });
    }

    if (discovered.length > 0) {
      pruneSupersededLiveScoringPlays(appData, discovered);
      appData.news.rawStream = [...discovered, ...appData.news.rawStream];
      propagateLiveItemsToPlayerMentions(discovered, rosterPlayers, appData);
    }
    return discovered.length;
  } catch {
    return 0;
  }
}

/**
 * Edge Worker `/api/live-wire` Accelerator: automatically resolves same-origin Edge Worker
 * on `49ers.joshal.com` & all `*.joshal.com` sites (or explicit `workerBaseUrl`) and pulls
 * 15s–25s edge-cached beat RSS (NBCSBA, 49ers Webzone, Niners Nation, Niners Wire, KNBR,
 * SF Standard, PFR), harvested X status posts (incl. Tier 1–3 & native MP4 clips), and live highlights.
 */
export async function hydrateLiveWorkerEdgeWire(appData, { workerBaseUrl = '', isGameLive = false } = {}) {
  if (!appData?.news || !Array.isArray(appData.news.rawStream)) return 0;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  let effectiveWorkerBase = String(workerBaseUrl || '').trim();
  if (!effectiveWorkerBase && typeof window !== 'undefined') {
    try {
      effectiveWorkerBase = resolveReadOnlyPlatformApiBase(loadUserPrefs());
    } catch {}
  }
  if (!effectiveWorkerBase || !/^https?:\/\//i.test(effectiveWorkerBase)) return 0;
  // Never hit the SF-only legacy Worker (`49ers-api.joshal.com`) for non-SF teams!
  if (activeTeam.abbr !== 'SF' && /49ers-api\.joshal\.com|49ers-faithful/i.test(effectiveWorkerBase)) {
    return 0;
  }

  try {
    const cleanBase = effectiveWorkerBase.replace(/\/+$/, '');
    const liveParams = new URLSearchParams();
    if (activeTeam.abbr !== 'SF' || isNflHubMode()) {
      liveParams.set('team', activeTeam.slug);
    }
    if (isGameLive) {
      liveParams.set('live', '1');
      const nowEdgeCallMs = Date.now();
      const recentSchedGame = (appData.scheduleMatchup?.schedule || [])
        .filter(g => {
          if (!g || !g.id || g.isByeWeek || String(g.id).startsWith('post_')) return false;
          if (String(g.statusState || '').toLowerCase() === 'in' || g.isLive) return true;
          const koMs = g.dateIso ? Date.parse(g.dateIso) : NaN;
          if (!Number.isFinite(koMs)) return false;
          const compMs = g.completedAt ? Date.parse(g.completedAt) : koMs + 3.25 * 3_600_000;
          return nowEdgeCallMs >= koMs - 15 * 60_000 && nowEdgeCallMs <= compMs + 6 * 3_600_000;
        })
        .sort((a, b) => (Date.parse(b.dateIso || '') || 0) - (Date.parse(a.dateIso || '') || 0))[0];
      const liveGameId =
        recentSchedGame?.id ||
        appData.scheduleMatchup?.upcomingMatchup?.gameId ||
        '';
      if (liveGameId && !String(liveGameId).startsWith('post_')) {
        liveParams.set('event', String(liveGameId));
      }
    }
    const qs = liveParams.toString();
    const wireUrl = `${cleanBase}/api/live-wire${qs ? `?${qs}` : ''}`;
    const res = await fetchSingleWithTimeout(wireUrl, { cache: 'no-store' }, 4500);
    if (!res.ok) return 0;
    const payload = await res.json();
    const rawItems = Array.isArray(payload?.items) ? payload.items : [];
    const edgeStatusMap = hydrateLiveWorkerEdgeWire._edgeStatusMap || new WeakMap();
    hydrateLiveWorkerEdgeWire._edgeStatusMap = edgeStatusMap;
    const isLegacySfWorker = /49ers-api\.joshal\.com|49ers-faithful/i.test(effectiveWorkerBase);
    edgeStatusMap.set(appData, {
      okAtMs: Date.now(),
      coveredClubNews: true,
      coveredClubVideos:
        !isLegacySfWorker ||
        rawItems.some(it => it?.type === 'video' && /\/video\//i.test(String(it?.url || '')))
    });
    if (rawItems.length === 0) return 0;

    const rosterPlayers = appData.roster?.players || [];
    const extractEdgeXSid = u => (String(u || '').match(/https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[^/]+\/status\/(\d{15,22})/i) || [])[1] || '';
    const existingUrls = new Set(appData.news.rawStream.map(it => String(it.url || '').toLowerCase()).filter(Boolean));
    const existingXStatusIds = new Set(appData.news.rawStream.map(it => extractEdgeXSid(it.url)).filter(Boolean));
    const existingVidIds = new Set(appData.news.rawStream.map(it => it.videoId).filter(Boolean));
    const existingStreams = new Set(
      appData.news.rawStream.map(it => String(it.videoStreamUrl || '').split('?')[0].toLowerCase()).filter(Boolean)
    );
    const nowMs = Date.now();
    const discovered = [];

    for (const raw of rawItems) {
      if (!raw || typeof raw !== 'object') continue;
      const type = raw.type === 'video' ? 'video' : raw.type === 'tweet' ? 'tweet' : 'article';
      const url = sanitizeExternalUrl(raw.url, null);
      const urlLow = url ? url.toLowerCase() : '';
      const rawXSid = extractEdgeXSid(url);
      if (type !== 'video' && (!url || existingUrls.has(urlLow))) continue;
      if (type === 'video' && url && existingUrls.has(urlLow)) continue;
      if (rawXSid && existingXStatusIds.has(rawXSid)) continue;
      if (raw.videoId && existingVidIds.has(raw.videoId)) continue;
      const normRawStream = String(raw.videoStreamUrl || '').split('?')[0].toLowerCase();
      if (normRawStream && existingStreams.has(normRawStream)) continue;
      if (urlLow) existingUrls.add(urlLow);
      if (rawXSid) existingXStatusIds.add(rawXSid);

      const preserveEdgeNewlines = type === 'tweet';
      const title = stripAggregatorBoilerplate(
        cleanSensationalistText(raw.title || '', { preserveNewlines: preserveEdgeNewlines }),
        { preserveNewlines: preserveEdgeNewlines }
      );
      const fullText = raw.fullText
        ? stripAggregatorBoilerplate(
            cleanSensationalistText(raw.fullText, { preserveNewlines: preserveEdgeNewlines }),
            { preserveNewlines: preserveEdgeNewlines }
          )
        : undefined;
      const summary = raw.summary ? stripAggregatorBoilerplate(cleanSensationalistText(raw.summary)) : '';
      if (!title && !fullText) continue;

      const pubMs = raw.publishedAt ? Date.parse(raw.publishedAt) : nowMs;
      const pubIso = Number.isFinite(pubMs) ? new Date(Math.min(nowMs, pubMs)).toISOString() : new Date().toISOString();
      if (isStaleCompletedGameAvailabilityItem({ type, title, fullText, summary, publishedAt: pubIso }, appData)) {
        continue;
      }

      const isNationalEdgeOutlet = /^(nfl_trade_rumors|sf_standard|nfl_network|nfl_official|espn)$/i.test(
        String(raw.outletId || '')
      );
      const nonBioSummary = stripHistoricalSfBioSentences(summary);
      const leadTextEdge = `${title} ${fullText || ''}`.trim();
      const leadMatchesEdge = matchPlayersClient(leadTextEdge, rosterPlayers, 8, {
        allowUniqueSurnames: !isNationalEdgeOutlet || hasExplicit49ersEntity(leadTextEdge)
      });
      const bodyMatchesEdge = matchPlayersClient(nonBioSummary, rosterPlayers, 8, {
        allowUniqueSurnames: !isNationalEdgeOutlet || hasExplicit49ersEntity(`${leadTextEdge} ${nonBioSummary}`)
      });
      const isEdgeLeagueWideFilmChart = Boolean(raw.isLeagueWideFilmChart);
      if (
        isEdgeLeagueWideFilmChart &&
        Number.isFinite(pubMs) &&
        nowMs - pubMs > 10 * 86_400_000
      ) {
        continue;
      }
      if (isCommercialFantasyOrBettingFiller(leadTextEdge, nonBioSummary, raw.externalUrl || url || '')) {
        continue;
      }
      if (isGenericLeagueWideRoundupWithoutTeam(title, nonBioSummary, activeTeam)) {
        continue;
      }
      if (
        !isEdgeLeagueWideFilmChart &&
        isOffTopicLeagueFiller({
          url: raw.externalUrl || url || '',
          title: leadTextEdge,
          summary: nonBioSummary,
          hasRosterMatch: leadMatchesEdge.length > 0 || bodyMatchesEdge.length > 0,
          isDedicatedTeamBeat: !isNationalEdgeOutlet
        })
      ) {
        continue;
      }
      if (
        !isEdgeLeagueWideFilmChart &&
        isNationalEdgeOutlet &&
        !is49ersRelevantWireItem({
          title,
          fullText,
          summary,
          isNationalFeed: true,
          leadRosterMatchCount: leadMatchesEdge.length,
          bodyRosterMatchCount: bodyMatchesEdge.length
        })
      ) {
        continue;
      }

      const mentioned = matchPlayersClient(`${title} ${fullText || ''} ${nonBioSummary}`, rosterPlayers, 12, {
        allowUniqueSurnames: !isNationalEdgeOutlet || hasExplicit49ersEntity(`${leadTextEdge} ${nonBioSummary}`)
      });
      if (
        isOpposingTeamOnlyInjuryOrRosterStory(
          { type, title, fullText, summary: nonBioSummary, mentionedPlayers: mentioned },
          activeTeam
        )
      ) {
        continue;
      }
      const sig = scoreContentSignal(fullText || title, nonBioSummary, {
        url: url || '',
        externalUrl: raw.externalUrl || '',
        type
      });
      if (sig.isClickbait) continue;
      const brk = classifyBreakingItem(
        {
          type,
          title,
          fullText,
          summary: nonBioSummary,
          publishedAt: pubIso,
          mentionedPlayers: mentioned,
          author: raw.author || raw.reporterName || '',
          reporterId: raw.reporterId || '',
          reporterName: raw.reporterName || raw.author || '',
          trustTier: Number(raw.trustTier) || undefined
        },
        nowMs,
        { appData }
      );

      if (url) existingUrls.add(url);
      if (raw.videoId) existingVidIds.add(raw.videoId);

      const safeStream = raw.videoStreamUrl && /^https:\/\//i.test(raw.videoStreamUrl) ? raw.videoStreamUrl : undefined;
      const safeRawExtUrl = sanitizeExternalUrl(raw.externalUrl, null);
      const rawExtTitle = raw.externalTitle ? stripAggregatorBoilerplate(cleanSensationalistText(raw.externalTitle)) : null;
      const rawExtDesc = raw.externalDescription
        ? stripAggregatorBoilerplate(cleanSensationalistText(raw.externalDescription)).slice(0, 320)
        : null;
      const edgeImageUrls = Array.isArray(raw.imageUrls)
        ? Array.from(
            new Set(raw.imageUrls.map(u => String(u || '').trim()).filter(u => /^https:\/\//i.test(u)))
          ).slice(0, 4)
        : [];
      const itemBuilt = {
        id: raw.id || `edge_wire_${hashWireKey(url || raw.videoId || title)}`,
        type,
        title: type === 'tweet' ? formatTweetBodyForDisplay(fullText || title, SHORT_TWEET_FULL_TEXT_LIMIT).text : title,
        fullText: type === 'tweet' ? fullText || title : undefined,
        isFullTweet: type === 'tweet' ? (fullText || title).length <= SHORT_TWEET_FULL_TEXT_LIMIT : undefined,
        summary: type === 'tweet' ? '' : summary,
        videoId: raw.videoId || undefined,
        videoStreamUrl: safeStream,
        isAnimatedGif: Boolean(raw.isAnimatedGif || /\/tweet_video\//i.test(safeStream || '')) || undefined,
        isHighlightClip: Boolean(raw.isHighlightClip && (safeStream || raw.externalVideoUrl)),
        isLiveGameHighlight: Boolean(raw.isLiveGameHighlight),
        hasInlineChartImage: Boolean(raw.hasInlineChartImage || edgeImageUrls.length > 1) || undefined,
        isLeagueWideFilmChart: Boolean(raw.isLeagueWideFilmChart) || undefined,
        filmOnlyScope: Boolean(raw.filmOnlyScope) || undefined,
        externalVideoUrl: raw.externalVideoUrl && /^https:\/\//i.test(raw.externalVideoUrl) ? raw.externalVideoUrl : undefined,
        duration: raw.duration || undefined,
        embeddable: typeof raw.embeddable === 'boolean' ? raw.embeddable : true,
        imageUrl: raw.imageUrl && /^https:\/\//i.test(raw.imageUrl) ? raw.imageUrl : edgeImageUrls[0] || '',
        ...(edgeImageUrls.length > (safeStream ? 0 : 1) ? { imageUrls: edgeImageUrls } : {}),
        imageAlt: title,
        mentionedPlayers: mentioned,
        publishedAt: pubIso,
        url: url || (raw.videoId ? `https://www.youtube.com/watch?v=${encodeURIComponent(raw.videoId)}` : ''),
        externalUrl: safeRawExtUrl,
        externalTitle: safeRawExtUrl ? rawExtTitle : null,
        externalDescription: safeRawExtUrl ? rawExtDesc : null,
        ...(Array.isArray(raw.inlineLinks) && raw.inlineLinks.length > 0 ? { inlineLinks: raw.inlineLinks } : {}),
        ...(raw.threadPostId ? { threadPostId: raw.threadPostId } : {}),
        ...(raw.threadRootId ? { threadRootId: raw.threadRootId } : {}),
        ...(raw.threadParentId ? { threadParentId: raw.threadParentId } : {}),
        outletId: raw.outletId || 'x_beat',
        outletName: decodeHtmlEntities(raw.outletName || `${activeTeam.nickname} Beat`),
        reporterId: raw.reporterId || null,
        reporterName: decodeHtmlEntities(raw.author || raw.outletName || `${activeTeam.nickname} Beat`),
        author: decodeHtmlEntities(raw.author || raw.outletName || `${activeTeam.nickname} Beat`),
        authorHandle: raw.authorHandle || '',
        authorProfileUrl: raw.authorProfileUrl || null,
        trustTier: Number(raw.trustTier) || 1,
        wireSource: 'worker_edge_wire',
        isBreaking: brk.isBreaking,
        isInGameInjury: brk.isInGameInjury,
        breakingBadge: brk.breakingBadge,
        breakingPriority: brk.breakingPriority,
        category: raw.isLeagueWideFilmChart
          ? 'film'
          : classifyNewsItemCategory({
              type,
              title,
              fullText,
              summary: nonBioSummary,
              videoId: raw.videoId,
              videoStreamUrl: safeStream,
              isAnimatedGif: Boolean(raw.isAnimatedGif || /\/tweet_video\//i.test(safeStream || '')),
              author: raw.author || '',
              authorHandle: raw.authorHandle || '',
              outletName: raw.outletName,
              mentionedPlayers: mentioned,
              isLeagueWideFilmChart: Boolean(raw.isLeagueWideFilmChart)
            }),
        signalScore: Math.max(78, sig.signalScore),
        fluffScore: sig.fluffScore,
        isClickbait: false
      };
      itemBuilt.authorProfileUrl = resolveItemAuthorProfileUrl(itemBuilt, itemBuilt.url);
      const finalizedEdgeItem = promoteLinkDropTweetToArticle(itemBuilt);
      if (finalizedEdgeItem.url && finalizedEdgeItem.url !== url && existingUrls.has(finalizedEdgeItem.url)) {
        continue;
      }
      if (finalizedEdgeItem.url) existingUrls.add(finalizedEdgeItem.url);
      if (normRawStream) existingStreams.add(normRawStream);
      discovered.push(finalizedEdgeItem);
    }

    if (discovered.length > 0) {
      pruneSupersededLiveScoringPlays(appData, discovered);
      appData.news.rawStream = [...discovered, ...appData.news.rawStream];
      propagateLiveItemsToPlayerMentions(discovered.filter(d => d.type !== 'video'), rosterPlayers, appData);
    }
    backfillTwinVideoDurationsClient(appData.news.rawStream);
    return discovered.length;
  } catch {
    return 0;
  }
}

/**
 * Unified Multi-Source Sub-Minute Beat & Injury Wire Orchestrator.
 * Simultaneously polls:
 * 1. ESPN X-Beat Player Wire (24/7 beat tweet extraction for Priority Injured/Boxscore + Rotating Roster Sweep)
 * 2. RotoWire Live NFL RSS (sub-minute pregame warmup & sideline status updates)
 * 3. Official 49ers NFL Transaction Wire (IR activations, 21-day windows, signings, trades)
 * 4. Beat & Insider Social Mirrors (Bluesky public XRPC — 25-post insider window)
 * 5. ESPN Rapid NFL Breaking Desk & League-Wide Transactions (catches cross-team trades to SF in <45s!)
 * 6. Official 49ers.com RSS (`ACAO: *` pressers, recaps & injury updates)
 * 7. Optional Edge Worker `/api/live-wire` (60s KV-cached X embeds, native X clips & YouTube Atom XML)
 * Then atomically deduplicates & cross-corroborates stories across reporters.
 */
const TRIAGE_LOCAL_STORAGE_PREFIX = 'nfl_ai_triage_v1:';
const TRIAGE_FAILED_COOLDOWN_MS = 3 * 60_000;
const triageFailedCooldownByHash = new Map();

function loadLocalTriageVerdictCache(teamAbbr = 'SF') {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(`${TRIAGE_LOCAL_STORAGE_PREFIX}${String(teamAbbr || 'SF').toUpperCase()}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const cutoff = Date.now() - 72 * 3_600_000;
    const clean = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!v || Number(v.schemaVersion || 0) < SEMANTIC_TRIAGE_SCHEMA_VERSION) continue;
      const ts = Date.parse(v.classifiedAt || '');
      if (Number.isFinite(ts) && ts < cutoff) continue;
      clean[k] = v;
    }
    return clean;
  } catch {
    return {};
  }
}

function saveLocalTriageVerdictCache(teamAbbr = 'SF', map = {}) {
  if (typeof localStorage === 'undefined') return;
  try {
    const entries = Object.entries(map || {})
      .filter(([, v]) => v && Number(v.schemaVersion || 0) >= SEMANTIC_TRIAGE_SCHEMA_VERSION)
      .sort((a, b) => Date.parse(b[1]?.classifiedAt || 0) - Date.parse(a[1]?.classifiedAt || 0))
      .slice(0, 160);
    localStorage.setItem(
      `${TRIAGE_LOCAL_STORAGE_PREFIX}${String(teamAbbr || 'SF').toUpperCase()}`,
      JSON.stringify(Object.fromEntries(entries))
    );
  } catch {}
}

/**
 * Dedicated 10-min Edge-Cached All-32-Team Live Film & Trench Wire (`/api/film-wire`):
 * Polls free national + club All-22 YouTube `UULF` feeds and national film/trench/EPA RSS/Substack
 * feeds via the Edge Worker without slowing down `/api/live-wire` or hitting X rate limits.
 */
export async function hydrateLiveWorkerFilmWire(appData, { workerBaseUrl = '' } = {}) {
  if (!appData?.news || !Array.isArray(appData.news.rawStream)) return 0;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const effectiveWorkerBase = resolveAutoEdgeWorkerBaseUrl(workerBaseUrl);
  if (!effectiveWorkerBase) return 0;
  try {
    const cleanBase = String(effectiveWorkerBase).trim().replace(/\/+$/, '');
    const params = new URLSearchParams();
    if (activeTeam.abbr !== 'SF' || isNflHubMode()) {
      params.set('team', activeTeam.slug);
    }
    const qs = params.toString();
    const filmUrl = `${cleanBase}/api/film-wire${qs ? `?${qs}` : ''}`;
    const res = await fetchSingleWithTimeout(filmUrl, { cache: 'no-store' }, 5500);
    if (!res.ok) return 0;
    const payload = await res.json();
    const rawItems = Array.isArray(payload?.items) ? payload.items : [];
    if (rawItems.length === 0) return 0;

    const rosterPlayers = appData.roster?.players || [];
    const existingUrls = new Set(appData.news.rawStream.map(it => String(it.url || '').toLowerCase()).filter(Boolean));
    const existingVidIds = new Set(appData.news.rawStream.map(it => it.videoId).filter(Boolean));
    const nowMs = Date.now();
    const discovered = [];

    for (const raw of rawItems) {
      if (!raw || typeof raw !== 'object') continue;
      const type = raw.type === 'video' ? 'video' : 'article';
      const url = sanitizeExternalUrl(raw.url, null);
      const urlLow = url ? url.toLowerCase() : '';
      if (!url || existingUrls.has(urlLow)) continue;
      if (raw.videoId && existingVidIds.has(raw.videoId)) continue;

      const title = stripAggregatorBoilerplate(cleanSensationalistText(raw.title || ''));
      const summary = raw.summary ? stripAggregatorBoilerplate(cleanSensationalistText(raw.summary)) : '';
      if (!title) continue;
      if (isCommercialFantasyOrBettingFiller(title, summary, url)) continue;

      const pubMs = raw.publishedAt ? Date.parse(raw.publishedAt) : nowMs;
      const pubIso = Number.isFinite(pubMs) ? new Date(Math.min(nowMs, pubMs)).toISOString() : new Date().toISOString();
      const mentioned = matchPlayersClient(`${title} ${summary}`, rosterPlayers, 8, {
        allowUniqueSurnames: hasExplicit49ersEntity(`${title} ${summary}`)
      });

      existingUrls.add(urlLow);
      if (raw.videoId) existingVidIds.add(raw.videoId);
      discovered.push({
        id: raw.id || `edge_film_${hashWireKey(url || raw.videoId || title)}`,
        type,
        category: 'film',
        title,
        summary: summary.slice(0, 240),
        videoId: raw.videoId || undefined,
        embeddable: typeof raw.embeddable === 'boolean' ? raw.embeddable : true,
        externalVideoUrl: raw.externalVideoUrl && /^https:\/\//i.test(raw.externalVideoUrl) ? raw.externalVideoUrl : undefined,
        imageUrl: raw.imageUrl && /^https:\/\//i.test(raw.imageUrl) ? raw.imageUrl : '',
        imageAlt: title,
        channel: raw.channel || raw.outletName || undefined,
        mentionedPlayers: mentioned,
        publishedAt: pubIso,
        url,
        outletId: raw.outletId || 'national_film',
        outletName: decodeHtmlEntities(raw.outletName || 'Film & Trench'),
        reporterId: raw.reporterId || null,
        reporterName: decodeHtmlEntities(raw.author || raw.outletName || 'Film Analyst'),
        author: decodeHtmlEntities(raw.author || raw.outletName || 'Film Analyst'),
        authorHandle: raw.authorHandle || '',
        authorProfileUrl: sanitizeExternalUrl(raw.authorProfileUrl, url),
        trustTier: Number(raw.trustTier) || 1,
        wireSource: 'worker_edge_film_wire',
        ...(raw.filmOnlyScope ? { filmOnlyScope: true, isLeagueWideFilmChart: true } : {}),
        isBreaking: false,
        isInGameInjury: false,
        breakingBadge: null,
        breakingPriority: 0,
        signalScore: 84,
        fluffScore: 0,
        isClickbait: false
      });
    }

    if (discovered.length > 0) {
      appData.news.rawStream = [...discovered, ...appData.news.rawStream];
    }
    return discovered.length;
  } catch {
    return 0;
  }
}

/**
 * Dedicated 8-min Edge-Cached All-32-Team Live Highlights & National Articles Wire (`/api/media-wire`):
 * Polls shared national free NFL RSS feeds (Yahoo Sports, FOX Sports, CBS Sports /nfl/news/,
 * NBC PFT, NFL Trade Rumors, OverTheCap) + national highlight YouTube (`@NFL`, `@NFLFilms`,
 * `@NFLonFOX`, `@NFLonCBS`, `@NFLNetwork`) + each club's own Official YouTube `UULF` feed.
 * Feeds straight into `Similar stories` clustering so multi-outlet coverage raises SNR with zero bloat.
 */
export async function hydrateLiveWorkerMediaWire(appData, { workerBaseUrl = '' } = {}) {
  if (!appData?.news || !Array.isArray(appData.news.rawStream)) return 0;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const effectiveWorkerBase = resolveAutoEdgeWorkerBaseUrl(workerBaseUrl);
  if (!effectiveWorkerBase) return 0;
  try {
    const cleanBase = String(effectiveWorkerBase).trim().replace(/\/+$/, '');
    const params = new URLSearchParams();
    if (activeTeam.abbr !== 'SF' || isNflHubMode()) {
      params.set('team', activeTeam.slug);
    }
    const qs = params.toString();
    const mediaUrl = `${cleanBase}/api/media-wire${qs ? `?${qs}` : ''}`;
    const res = await fetchSingleWithTimeout(mediaUrl, { cache: 'no-store' }, 5500);
    if (!res.ok) return 0;
    const payload = await res.json();
    const rawItems = Array.isArray(payload?.items) ? payload.items : [];
    if (rawItems.length === 0) return 0;

    const rosterPlayers = appData.roster?.players || [];
    const existingUrls = new Set(appData.news.rawStream.map(it => String(it.url || '').toLowerCase()).filter(Boolean));
    const existingVidIds = new Set(appData.news.rawStream.map(it => it.videoId).filter(Boolean));
    const nowMs = Date.now();
    const discovered = [];

    for (const raw of rawItems) {
      if (!raw || typeof raw !== 'object') continue;
      const type = raw.type === 'video' ? 'video' : 'article';
      const url = sanitizeExternalUrl(raw.url, null);
      const urlLow = url ? url.toLowerCase() : '';
      if (!url || existingUrls.has(urlLow)) continue;
      if (raw.videoId && existingVidIds.has(raw.videoId)) continue;

      const title = stripAggregatorBoilerplate(cleanSensationalistText(raw.title || ''));
      const summary = raw.summary ? stripAggregatorBoilerplate(cleanSensationalistText(raw.summary)) : '';
      if (!title) continue;
      if (isCommercialFantasyOrBettingFiller(title, summary, url)) continue;

      const pubMs = raw.publishedAt ? Date.parse(raw.publishedAt) : nowMs;
      const pubIso = Number.isFinite(pubMs) ? new Date(Math.min(nowMs, pubMs)).toISOString() : new Date().toISOString();
      if (isStaleCompletedGameAvailabilityItem({ type, title, summary, publishedAt: pubIso }, appData)) continue;

      const sig = scoreContentSignal(title, summary, { url, type });
      if (sig.isClickbait) continue;

      const mentioned = matchPlayersClient(`${title} ${summary}`, rosterPlayers, 8, {
        allowUniqueSurnames: hasExplicit49ersEntity(`${title} ${summary}`)
      });
      if (isOpposingTeamOnlyInjuryOrRosterStory({ type, title, summary, mentionedPlayers: mentioned }, activeTeam)) {
        continue;
      }

      const brk = classifyBreakingItem(
        {
          type,
          title,
          summary,
          publishedAt: pubIso,
          mentionedPlayers: mentioned,
          author: raw.author || raw.outletName || '',
          trustTier: Number(raw.trustTier) || 1
        },
        nowMs,
        { appData }
      );
      const resolvedCat =
        raw.category === 'roster'
          ? 'roster'
          : classifyNewsItemCategory({
              type,
              title,
              summary,
              videoId: raw.videoId,
              author: raw.author || '',
              outletName: raw.outletName || '',
              mentionedPlayers: mentioned
            });

      existingUrls.add(urlLow);
      if (raw.videoId) existingVidIds.add(raw.videoId);
      discovered.push({
        id: raw.id || `edge_media_${hashWireKey(url || raw.videoId || title)}`,
        type,
        category: type === 'video' && resolvedCat === 'film' ? 'beat' : resolvedCat,
        title,
        summary: summary.slice(0, 240),
        videoId: raw.videoId || undefined,
        embeddable: typeof raw.embeddable === 'boolean' ? raw.embeddable : true,
        externalVideoUrl: raw.externalVideoUrl && /^https:\/\//i.test(raw.externalVideoUrl) ? raw.externalVideoUrl : undefined,
        imageUrl: raw.imageUrl && /^https:\/\//i.test(raw.imageUrl) ? raw.imageUrl : '',
        imageAlt: title,
        channel: raw.channel || raw.outletName || undefined,
        mentionedPlayers: mentioned,
        publishedAt: pubIso,
        url,
        outletId: raw.outletId || 'national_news',
        outletName: decodeHtmlEntities(raw.outletName || 'NFL News'),
        reporterId: raw.reporterId || null,
        reporterName: decodeHtmlEntities(raw.author || raw.outletName || 'NFL Beat'),
        author: decodeHtmlEntities(raw.author || raw.outletName || 'NFL Beat'),
        authorHandle: raw.authorHandle || '',
        authorProfileUrl: sanitizeExternalUrl(raw.authorProfileUrl, url),
        trustTier: Number(raw.trustTier) || 1,
        wireSource: 'worker_edge_media_wire',
        isBreaking: brk.isBreaking,
        isInGameInjury: brk.isInGameInjury,
        breakingBadge: brk.breakingBadge,
        breakingPriority: brk.breakingPriority,
        signalScore: Math.max(brk.isBreaking ? 92 : 78, sig.signalScore),
        fluffScore: sig.fluffScore,
        isClickbait: false
      });
    }

    if (discovered.length > 0) {
      appData.news.rawStream = [...discovered, ...appData.news.rawStream];
    }
    return discovered.length;
  } catch {
    return 0;
  }
}

/**
 * Option A Live Edge Semantic Gatekeeper Client:
 * 1. Hydrates cached `aiTriage` verdicts from per-team `localStorage` (`0ms`).
 * 2. Sends ONLY unseen candidate items passing `needsSemanticTriage` (<=15/batch) to `POST /api/triage-wire`
 *    under a crisp timeout (`3200ms`), holding `_triagePending = true` during flight and always clearing on
 *    completion or fallback so offline / local dev modes degrade seamlessly to hardened deterministic logic.
 */
export async function hydrateSemanticTriageVerdicts(
  appData,
  { workerBaseUrl = '', isGameLive = false, timeoutMs = 6500 } = {}
) {
  if (!appData?.news || !Array.isArray(appData.news.rawStream) || appData.news.rawStream.length === 0) {
    return { hydratedFromCache: 0, classifiedLive: 0, promoFiltered: 0 };
  }
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const localCache = loadLocalTriageVerdictCache(activeTeam.abbr);
  const nowMs = Date.now();
  let hydratedFromCache = 0;

  const pendingBatch = [];
  const seenBatchHashes = new Set();
  for (const item of appData.news.rawStream) {
    if (!item || typeof item !== 'object') continue;
    const h = item.triageHash || computeTriageItemHash(activeTeam.abbr, item);
    item.triageHash = h;
    if (item.aiTriage && Number(item.aiTriage.schemaVersion || 0) >= SEMANTIC_TRIAGE_SCHEMA_VERSION) {
      item._triagePending = false;
      if (!localCache[h]) localCache[h] = item.aiTriage;
      continue;
    }
    if (localCache[h]) {
      item.aiTriage = localCache[h];
      item._triagePending = false;
      hydratedFromCache += 1;
      continue;
    }
    if (!needsSemanticTriage(item, { nowMs, maxAgeHours: 72 })) {
      item._triagePending = false;
      continue;
    }
    const failTs = triageFailedCooldownByHash.get(h) || 0;
    if (failTs && nowMs - failTs < TRIAGE_FAILED_COOLDOWN_MS) {
      item._triagePending = false;
      continue;
    }
    if (!seenBatchHashes.has(h) && pendingBatch.length < MAX_TRIAGE_BATCH_SIZE) {
      seenBatchHashes.add(h);
      item._triagePending = true;
      pendingBatch.push(item);
    }
  }

  let classifiedLive = 0;
  if (pendingBatch.length > 0) {
    let effectiveWorkerBase = String(workerBaseUrl || '').trim();
    if (!effectiveWorkerBase && typeof window !== 'undefined') {
      try {
        effectiveWorkerBase = resolveReadOnlyPlatformApiBase(loadUserPrefs());
      } catch {}
    }
    const canCallWorker =
      Boolean(effectiveWorkerBase && /^https?:\/\//i.test(effectiveWorkerBase)) &&
      !(activeTeam.abbr !== 'SF' && /49ers-api\.joshal\.com|49ers-faithful/i.test(effectiveWorkerBase));

    if (canCallWorker) {
      const cleanBase = effectiveWorkerBase.replace(/\/+$/, '');
      const qs = activeTeam.abbr !== 'SF' || isNflHubMode() ? `?team=${encodeURIComponent(activeTeam.slug)}` : '';
      const um = appData?.scheduleMatchup?.upcomingMatchup || {};
      const pgWin = evaluatePostGameInjuryWindow(appData, nowMs);
      const gameState = isGameLive ? 'in_game' : pgWin?.isActive ? 'post_game' : 'off_day';
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      try {
        const res = await fetch(`${cleanBase}/api/triage-wire${qs}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller?.signal,
          body: JSON.stringify({
            teamAbbr: activeTeam.abbr,
            week: um.week || appData?.meta?.currentWeek || null,
            gameState,
            opponentName: um.opponentName || pgWin?.oppName || '',
            currentDateIso: new Date(nowMs).toISOString().slice(0, 10),
            items: pendingBatch.map(it => ({
              title: it.title || it.headline || '',
              fullText: it.fullText || '',
              summary: it.summary || '',
              source: it.author || it.source || it.outletName || '',
              publishedAt: it.publishedAt || ''
            }))
          })
        });
        if (res.ok) {
          const json = await res.json();
          const verdicts = json?.verdicts && typeof json.verdicts === 'object' ? json.verdicts : {};
          let cacheDirty = false;
          for (const item of appData.news.rawStream) {
            const h = item?.triageHash;
            if (h && verdicts[h] && Number(verdicts[h].schemaVersion || 0) >= SEMANTIC_TRIAGE_SCHEMA_VERSION) {
              item.aiTriage = verdicts[h];
              item._triagePending = false;
              localCache[h] = verdicts[h];
              cacheDirty = true;
              classifiedLive += 1;
            }
          }
          if (cacheDirty) {
            saveLocalTriageVerdictCache(activeTeam.abbr, localCache);
          }
        }
      } catch {
        for (const it of pendingBatch) {
          if (!it.aiTriage && it.triageHash) triageFailedCooldownByHash.set(it.triageHash, nowMs);
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    for (const it of pendingBatch) {
      it._triagePending = false;
      if (!it.aiTriage && it.triageHash && !triageFailedCooldownByHash.has(it.triageHash)) {
        triageFailedCooldownByHash.set(it.triageHash, nowMs);
      }
    }
  }

  const beforeLen = appData.news.rawStream.length;
  appData.news.rawStream = appData.news.rawStream.filter(
    it => !(it?.aiTriage && it.aiTriage.isPromoOrOffTopic === true && Number(it.aiTriage.confidence || 0) >= 0.8)
  );
  const promoFiltered = beforeLen - appData.news.rawStream.length;

  return { hydratedFromCache, classifiedLive, promoFiltered };
}

const irOutlookFailedCooldownByHash = new Map();
const IR_OUTLOOK_FAILED_COOLDOWN_MS = 30 * 60_000;

function loadLocalIrOutlookCache(teamAbbr = 'SF') {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`ir_outlook_v${IR_RETURN_OUTLOOK_SCHEMA_VERSION}:${String(teamAbbr || 'SF').toUpperCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Number(parsed.schemaVersion || 0) >= IR_RETURN_OUTLOOK_SCHEMA_VERSION && parsed.inputHash) {
      return parsed;
    }
  } catch {}
  return null;
}

function saveLocalIrOutlookCache(teamAbbr = 'SF', outlook = null) {
  if (typeof localStorage === 'undefined' || !outlook?.inputHash) return;
  try {
    localStorage.setItem(
      `ir_outlook_v${IR_RETURN_OUTLOOK_SCHEMA_VERSION}:${String(teamAbbr || 'SF').toUpperCase()}`,
      JSON.stringify(outlook)
    );
  } catch {}
}

/**
 * Sporadic, Content-Hash-Cached Live IR Return Outlook Hydration (`POST /api/ir-return-outlook`).
 * - `0ms` instant return whenever static `health.json` or `localStorage` already matches `inputHash`.
 * - Sends at most 1 compact Pool 2 Flash-Lite call ONLY when a team's return-eligible IR list,
 *   beat notes, eligibility weeks, remaining slots, or relevant IR news actually change.
 * - Never blocks boot or throws; gracefully falls back to Layer 1 deterministic ranking.
 */
export async function hydrateLiveIrReturnOutlook(
  appData,
  { workerBaseUrl = '', timeoutMs = 5500 } = {}
) {
  const h = appData?.health;
  const irList = Array.isArray(h?.irAndReserveTracker) ? h.irAndReserveTracker : [];
  const eligible = irList.filter(e => e && !isSeasonEndingIrEntry(e));
  if (!h || eligible.length === 0) {
    return { fromCache: true, updated: false };
  }

  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const currentWeek = Math.max(
    1,
    Number(h.week || appData?.scheduleMatchup?.upcomingMatchup?.week || appData?.meta?.currentWeek || 1)
  );
  const remReg =
    h.remainingRegularSeasonIrDesignations != null
      ? Number(h.remainingRegularSeasonIrDesignations)
      : h.remainingIrDesignations != null
        ? Number(h.remainingIrDesignations)
        : 8;
  const remCombined =
    h.remainingCombinedIrDesignations != null
      ? Number(h.remainingCombinedIrDesignations)
      : remReg + Number(h.maxPostseasonIrDesignations ?? 2);
  const psState = String(appData?.seasonal?.playoffPicture?.postseasonStatus?.state || appData?.meta?.postseasonState || '').toUpperCase();
  const playoffOdds = appData?.seasonal?.playoffPicture?.baselineSimulation?.teamOdds?.makePlayoffsPct;
  const isEliminated =
    psState === 'ELIMINATED' ||
    psState === 'POSTSEASON_ELIMINATED' ||
    (playoffOdds != null && Number(playoffOdds) <= 0);

  const nowMs = Date.now();
  const newsSnippetsByPlayerId = extractRelevantIrNewsSnippets(eligible, appData?.news?.rawStream || [], { nowMs });
  const inputHash = computeIrOutlookInputHash({
    teamAbbr: activeTeam.abbr,
    currentWeek,
    remainingRegularSlots: remReg,
    remainingCombinedSlots: remCombined,
    isEliminated,
    irEntries: eligible,
    newsSnippetsByPlayerId
  });
  if (!inputHash) return { fromCache: true, updated: false };

  // 1. Static / already-hydrated exact hash match (0ms)
  if (
    h.irReturnOutlook &&
    h.irReturnOutlook.inputHash === inputHash &&
    Number(h.irReturnOutlook.schemaVersion || 0) >= IR_RETURN_OUTLOOK_SCHEMA_VERSION
  ) {
    saveLocalIrOutlookCache(activeTeam.abbr, h.irReturnOutlook);
    return { fromCache: true, updated: false };
  }

  // 2. Per-team localStorage exact hash match (0ms)
  const localHit = loadLocalIrOutlookCache(activeTeam.abbr);
  if (localHit && localHit.inputHash === inputHash) {
    h.irReturnOutlook = localHit;
    h.irAndReserveTracker = rankAppDataIrTrackerEntries(h.irAndReserveTracker, appData, { currentWeek });
    return { fromCache: true, updated: true };
  }

  // 3. Respect failed-hash cooldown so offline / local dev never spams failing requests
  const failTs = irOutlookFailedCooldownByHash.get(inputHash) || 0;
  if (failTs && nowMs - failTs < IR_OUTLOOK_FAILED_COOLDOWN_MS) {
    return { fromCache: false, updated: false };
  }

  let effectiveWorkerBase = String(workerBaseUrl || '').trim();
  if (!effectiveWorkerBase && typeof window !== 'undefined') {
    try {
      effectiveWorkerBase = resolveReadOnlyPlatformApiBase(loadUserPrefs());
    } catch {}
  }
  const canCallWorker =
    Boolean(effectiveWorkerBase && /^https?:\/\//i.test(effectiveWorkerBase)) &&
    !(activeTeam.abbr !== 'SF' && /49ers-api\.joshal\.com|49ers-faithful/i.test(effectiveWorkerBase));
  if (!canCallWorker) {
    return { fromCache: false, updated: false };
  }

  const cleanBase = effectiveWorkerBase.replace(/\/+$/, '');
  const qs = activeTeam.abbr !== 'SF' || isNflHubMode() ? `?team=${encodeURIComponent(activeTeam.slug)}` : '';
  const eligibleIds = new Set(eligible.map(e => String(e.playerId || e.id || '').trim()).filter(Boolean));
  const rosterSummary = (Array.isArray(appData?.roster?.players) ? appData.roster.players : [])
    .filter(p => eligibleIds.has(String(p?.id || '')))
    .map(p => ({
      id: p.id,
      name: p.name,
      position: p.position,
      primarySnapPct: p.primarySnapPct ?? 0,
      snapSummary: p.snapSummary ? { gamesLogged: p.snapSummary.gamesLogged ?? 0 } : undefined,
      capHit2026: p.capHit2026 ?? 0,
      draftInfo: p.draftInfo || ''
    }));

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(`${cleanBase}/api/ir-return-outlook${qs}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller?.signal,
      body: JSON.stringify({
        teamAbbr: activeTeam.abbr,
        currentWeek,
        currentDateIso: new Date(nowMs).toISOString().slice(0, 10),
        remainingRegularSlots: remReg,
        remainingCombinedSlots: remCombined,
        isEliminated,
        irEntries: eligible.map(e => ({
          playerId: e.playerId,
          name: e.name,
          position: e.position,
          status: e.status,
          injuryType: e.injuryType,
          isSeasonEnding: false,
          isPracticeWindowOpen: Boolean(e.isPracticeWindowOpen),
          isPracticeWindowExpected: Boolean(e.isPracticeWindowExpected),
          placedBeforeWeek: e.placedBeforeWeek ?? null,
          earliestEligibleWeek: e.earliestEligibleWeek ?? null,
          projectedReturnWeek: e.projectedReturnWeek || '',
          beatNote: String(e.beatNote || '').slice(0, 380)
        })),
        rosterSummary,
        irReturnHistory: Array.isArray(h.irReturnHistory) ? h.irReturnHistory : [],
        newsSnippetsByPlayerId
      })
    });
    if (res.ok) {
      const json = await res.json();
      const outlook = json?.outlook;
      if (
        outlook &&
        outlook.inputHash === inputHash &&
        Number(outlook.schemaVersion || 0) >= IR_RETURN_OUTLOOK_SCHEMA_VERSION
      ) {
        h.irReturnOutlook = outlook;
        saveLocalIrOutlookCache(activeTeam.abbr, outlook);
        h.irAndReserveTracker = rankAppDataIrTrackerEntries(h.irAndReserveTracker, appData, { currentWeek });
        return { fromCache: Boolean(json?.fromCache), updated: true };
      }
    }
    irOutlookFailedCooldownByHash.set(inputHash, nowMs);
  } catch {
    irOutlookFailedCooldownByHash.set(inputHash, nowMs);
  } finally {
    if (timer) clearTimeout(timer);
  }
  return { fromCache: false, updated: false };
}

export async function hydrateLiveMultiSourceBeatWire(
  appData,
  {
    isGameLive = false,
    workerBaseUrl = '',
    focusPlayerId = null,
    manual = false,
    bypassCooldowns = false,
    onHealthAligned = null
  } = {}
) {
  if (!appData?.news || !Array.isArray(appData.news.rawStream)) {
    return {
      totalAdded: 0,
      bySource: {
        espnPlayerWire: 0,
        rotowireRss: 0,
        transactions: 0,
        bluesky: 0,
        espnRapidDesk: 0,
        officialRss: 0,
        officialVideosRss: 0,
        workerEdge: 0,
        workerFilmEdge: 0,
        workerMediaEdge: 0
      }
    };
  }

  // Per-session (`WeakMap` keyed by `appData` instance) channel cooldowns prevent blasting all 60+ HTTP sockets
  // on every 8s live / 25s standard tick while keeping breaking wire, live highlights & manual syncs instant!
  const wireChannelTimestamps = hydrateLiveMultiSourceBeatWire._channelMap || new WeakMap();
  hydrateLiveMultiSourceBeatWire._channelMap = wireChannelTimestamps;
  let chState = wireChannelTimestamps.get(appData);
  if (!chState) {
    chState = {};
    wireChannelTimestamps.set(appData, chState);
  }
  const nowPollMs = Date.now();
  const isDue = (key, intervalMs) => {
    if (manual || bypassCooldowns || !chState[key] || nowPollMs - chState[key] >= intervalMs) {
      chState[key] = nowPollMs;
      return true;
    }
    return false;
  };

  // Tighten live polling cadences when an active in-game injury is pinned so return-to-game updates
  // (via ESPN Play-by-Play, Box Score stat deltas, and player beat feeds) are detected within ~12-15s!
  const hasActiveInGameInjury = isGameLive && getActiveInGameInjuredPlayerIds(appData).length > 0;
  const espnWireDue = Boolean(focusPlayerId) || isDue('espnPlayerWire', hasActiveInGameInjury ? 15_000 : isGameLive ? 24_000 : 50_000);
  const rotowireDue = isDue('rotowireRss', hasActiveInGameInjury ? 24_000 : isGameLive ? 35_000 : 60_000);
  const txDue = isDue('transactions', isGameLive ? 45_000 : 75_000);
  const blueskyDue = isDue('bluesky', hasActiveInGameInjury ? 16_000 : isGameLive ? 24_000 : 50_000);
  const rapidDeskDue = isDue('espnRapidDesk', isGameLive ? 18_000 : 45_000);
  const officialRssDue = isDue('officialRss', isGameLive ? 45_000 : 90_000);
  const officialVidDue = isDue('officialVideosRss', isGameLive ? 45_000 : 90_000);
  const workerEdgeDue = isDue('workerEdge', hasActiveInGameInjury ? 12_000 : isGameLive ? 15_000 : 40_000);
  const workerFilmDue = isDue('workerFilmEdge', 300_000);
  const workerMediaDue = isDue('workerMediaEdge', 240_000);
  const liveHighlightsDue = isDue('liveGameHighlights', hasActiveInGameInjury ? 12_000 : isGameLive ? 18_000 : 60_000);

  const workerEdgePromise = workerEdgeDue
    ? hydrateLiveWorkerEdgeWire(appData, { workerBaseUrl, isGameLive }).catch(() => 0)
    : Promise.resolve(0);
  const workerFilmPromise = workerFilmDue
    ? hydrateLiveWorkerFilmWire(appData, { workerBaseUrl }).catch(() => 0)
    : Promise.resolve(0);
  const workerMediaPromise = workerMediaDue
    ? hydrateLiveWorkerMediaWire(appData, { workerBaseUrl }).catch(() => 0)
    : Promise.resolve(0);

  // Avoid duplicate CORS club RSS XML fetches when Edge Worker `/api/live-wire` already covered them on this cycle
  const clubRssFallbackPromise = (async () => {
    await workerEdgePromise;
    const edgeStatus = hydrateLiveWorkerEdgeWire._edgeStatusMap?.get(appData) || null;
    const edgeFresh = Boolean(edgeStatus && Date.now() - edgeStatus.okAtMs <= 95_000);
    const needDirectClubNews = officialRssDue && !(edgeFresh && edgeStatus.coveredClubNews);
    const needDirectClubVideos = officialVidDue && !(edgeFresh && edgeStatus.coveredClubVideos);
    const [newsAdded, vidAdded] = await Promise.all([
      needDirectClubNews ? hydrateLive49ersOfficialRss(appData).catch(() => 0) : Promise.resolve(0),
      needDirectClubVideos ? hydrateLive49ersOfficialVideosRss(appData).catch(() => 0) : Promise.resolve(0)
    ]);
    return { newsAdded: Number(newsAdded || 0), vidAdded: Number(vidAdded || 0) };
  })();

  const results = await Promise.allSettled([
    espnWireDue
      ? hydrateLiveEspnPlayerBeatWire(appData, {
          maxPriority: isGameLive ? 22 : 18,
          sweepBatchSize: isGameLive ? 14 : 10,
          focusPlayerId,
          manual,
          skipSort: true
        })
      : Promise.resolve(0),
    rotowireDue ? hydrateLiveRotoWireBeatRss(appData, { isGameLive, skipSort: true }) : Promise.resolve(0),
    txDue ? hydrateLiveTeamTransactionsWire(appData, { skipSort: true }) : Promise.resolve(0),
    blueskyDue
      ? hydrateLiveBlueskyBeatWire(appData, { isGameLive, manual, workerBaseUrl, skipSort: true })
      : Promise.resolve(0),
    rapidDeskDue ? hydrateLiveEspnRapidBreakingDesk(appData, { skipSort: true }) : Promise.resolve(0),
    clubRssFallbackPromise,
    workerEdgePromise,
    liveHighlightsDue ? hydrateLiveEspnGameHighlightsAndPlays(appData, { isGameLive }) : Promise.resolve(0),
    workerFilmPromise,
    workerMediaPromise
  ]);

  const val = idx => (results[idx]?.status === 'fulfilled' ? Number(results[idx].value || 0) : 0);
  const clubFallback =
    results[5]?.status === 'fulfilled' && results[5].value
      ? results[5].value
      : { newsAdded: 0, vidAdded: 0 };
  const bySource = {
    espnPlayerWire: val(0),
    rotowireRss: val(1),
    transactions: val(2),
    bluesky: val(3),
    espnRapidDesk: val(4),
    officialRss: clubFallback.newsAdded,
    officialVideosRss: clubFallback.vidAdded,
    workerEdge: val(6),
    liveGameHighlights: val(7),
    workerFilmEdge: val(8),
    workerMediaEdge: val(9)
  };
  const totalAdded =
    bySource.espnPlayerWire +
    bySource.rotowireRss +
    bySource.transactions +
    bySource.bluesky +
    bySource.espnRapidDesk +
    bySource.officialRss +
    bySource.officialVideosRss +
    bySource.workerEdge +
    bySource.liveGameHighlights +
    bySource.workerFilmEdge +
    bySource.workerMediaEdge;

  // Atomic link-drop promotion/reconciliation + deduplication + Option A Semantic Triage Gate + StoryRank sort
  // Yield cleanly between heavy post-processing phases so user clicks preempt background sync within <30ms!
  appData.news.rawStream = dedupeRawStreamAtomically(
    reconcileLinkDropTweetsWithArticles(appData.news.rawStream)
  );
  const triageStats = await hydrateSemanticTriageVerdicts(appData, {
    workerBaseUrl,
    isGameLive
  }).catch(() => ({ hydratedFromCache: 0, classifiedLive: 0, promoFiltered: 0 }));
  await yieldToMainLoop();
  const atomicallyDeduped = appData.news.rawStream;
  appData.news.rawStream = sortNewsWithBreakingPriority(
    filterOutOpposingTeamInjuryItems(
      filterOutCompletedGameAvailabilityItems(atomicallyDeduped, appData),
      appData
    ),
    Date.now(),
    { appData }
  );
  if (Array.isArray(appData.news.clusteredBriefs)) {
    appData.news.clusteredBriefs = filterAndCleanSynthesisClusters(appData.news.clusteredBriefs, appData);
  }

  // Align player play probabilities & IR return windows with corroborated current-week coaching/beat reports
  await yieldToMainLoop();
  const healthAligned = reconcileRosterAndHealthWithNews(appData);
  if (healthAligned) {
    persistWeeklyPracticeSnapshot(appData, { replaceEstimatedFromFreshSync: true });
    if (typeof onHealthAligned === 'function') {
      try {
        onHealthAligned();
      } catch {}
    }
  }
  const irOutlookStats = await hydrateLiveIrReturnOutlook(appData, { workerBaseUrl }).catch(() => ({
    fromCache: false,
    updated: false
  }));
  const wireSyncedFreshly = Boolean(
    totalAdded > 0 ||
      healthAligned ||
      irOutlookStats.updated ||
      results.some(r => r?.status === 'fulfilled' && r.value != null)
  );
  persistWeeklyPracticeSnapshot(appData, { replaceEstimatedFromFreshSync: wireSyncedFreshly });

  // Also refresh Game-Day Inactives & Active Roster if inside [T-90m, Final) window
  // and sync the 24-hour Post-Game Injury Report immediately after Final
  const gameDayChanged = await hydrateLiveGameDayRosters(appData).catch(() => false);
  const postGameInjuryChanged = syncPostGameInjuryReport(appData);
  const liveParticipationChanged = Boolean(appData._liveInGameParticipationChanged);
  if (appData._liveInGameParticipationChanged) {
    appData._liveInGameParticipationChanged = false;
  }
  const rosterLedgerChanged = Boolean(appData.roster?._liveTxLedgerChanged);
  if (appData.roster && appData.roster._liveTxLedgerChanged) {
    appData.roster._liveTxLedgerChanged = false;
  }

  return {
    totalAdded:
      totalAdded +
      ((healthAligned ||
        irOutlookStats.updated ||
        gameDayChanged ||
        postGameInjuryChanged ||
        liveParticipationChanged ||
        rosterLedgerChanged ||
        triageStats.classifiedLive > 0 ||
        triageStats.promoFiltered > 0) &&
      totalAdded === 0
        ? 1
        : 0),
    bySource,
    triageStats,
    healthAligned,
    rosterLedgerChanged,
    liveParticipationChanged,
    gameDayChanged: Boolean(gameDayChanged || postGameInjuryChanged || liveParticipationChanged),
    postGameInjuryChanged: Boolean(postGameInjuryChanged)
  };
}

function toEspnTeamSlugClient(abbr = '') {
  const c = String(abbr || '').trim().toLowerCase();
  if (c === 'was') return 'wsh';
  return c;
}

function extractActiveRosterFromEspnTeamRoster(oppRosterRaw, starterNamesSet = new Set()) {
  const list = [];
  const seen = new Set();
  const nonActiveStatusRe =
    /\b(?:injured[\s_-]?reserve|reserve|pup|nfi|suspended|practice[\s_-]?squad|waived|released|free[\s_-]?agent)\b/i;
  for (const grp of oppRosterRaw?.athletes || []) {
    const gKey = String(grp.position || '');
    if (gKey === 'injuredReserveOrOut' || gKey === 'suspended' || gKey === 'practiceSquad') continue;
    const rawUnit = gKey === 'defense' ? 'Defense' : gKey === 'specialTeam' ? 'Special Teams' : 'Offense';
    for (const ath of grp.items || []) {
      const athStatusStr = `${ath?.status?.type || ''} ${ath?.status?.name || ''}`.trim();
      if (athStatusStr && nonActiveStatusRe.test(athStatusStr)) continue;
      const nm = ath.fullName || ath.displayName || '';
      const nk = normPlayerNameKey(nm);
      if (!nm || seen.has(nk)) continue;
      seen.add(nk);
      const id = String(ath.id || '');
      const rawHeadshot = ath.headshot?.href || (/^\d+$/.test(id) ? `https://a.espncdn.com/i/headshots/nfl/players/full/${id}.png` : '');
      const pos = ath.position?.abbreviation || 'ATH';
      list.push({
        id,
        name: nm,
        position: pos,
        unit: classifyRosterUnit(pos, rawUnit),
        rosterBucket: 'active',
        jersey: ath.jersey !== undefined && ath.jersey !== null && ath.jersey !== '' ? Number(ath.jersey) : null,
        headshotUrl: rawHeadshot.startsWith('http://') ? `https://${rawHeadshot.slice(7)}` : rawHeadshot,
        espnUrl: buildEspnPlayerUrl(id, nm),
        isStarter: starterNamesSet.has(nk)
      });
    }
  }
  return list;
}

let oppGameDaySweepCursor = 0;
const clubOfficialRssPollState = new Map();
const espnCoreRosterPollState = new Map();
let cachedSleeperPlayersState = { fetchedAtMs: 0, data: null, inFlight: null };

// Source authority ladder so higher-authority official sources (`club_rss`, `rotowire`, `espn_event_roster`)
// can ALWAYS upgrade lower-authority fallback results (`sleeper`, `gemini_ai`) if those populated earlier.
const GAME_DAY_SOURCE_RANK = {
  club_rss: 4,
  rotowire: 3,
  espn_event_roster: 3,
  sleeper: 2,
  gemini_ai: 1
};

function hasAuthoritativeInactives(sideState, minRank = 3) {
  return Boolean(
    sideState?.officialPosted &&
      Array.isArray(sideState.inactives) &&
      sideState.inactives.length >= 3 &&
      (Number(sideState.sourceRank) || 3) >= minRank
  );
}

function computeGameDayStateFingerprint(appData) {
  const sfGd = appData?.health?.gameDayRoster;
  const oppGd = appData?.scheduleMatchup?.upcomingMatchup?.opponentHealth?.gameDayRoster;
  const sfInact = (sfGd?.inactives || []).map(p => normalizeLookupName(p.name)).sort().join(',');
  const sfInGame = (sfGd?.inGameSignals?.list || [])
    .map(s => `${s.key}:${s.state}:${s.injuryType}:${s.probabilityPct}`)
    .sort()
    .join(',');
  const oppInact = (oppGd?.inactives || []).map(p => normalizeLookupName(p.name)).sort().join(',');
  const oppInGame = (oppGd?.inGameSignals?.list || [])
    .map(s => `${s.key}:${s.state}:${s.injuryType}:${s.probabilityPct}`)
    .sort()
    .join(',');
  return [
    sfGd?.isActive ? '1' : '0',
    sfGd?.officialPosted ? '1' : '0',
    sfGd?.statusBadgeLabel || '',
    sfInact,
    sfInGame,
    oppGd?.isActive ? '1' : '0',
    oppGd?.officialPosted ? '1' : '0',
    oppGd?.statusBadgeLabel || '',
    oppInact,
    oppInGame
  ].join('|');
}

async function fetchClubOfficialRssInactivesIfDue(
  teamAbbr,
  teamName,
  candidatePlayers,
  windowState,
  existingSideState,
  nowMs = Date.now()
) {
  const inUrgentInactivesWindow =
    !windowState.hasKickoffStarted ||
    Boolean(windowState.isDelayed) ||
    (Number.isFinite(windowState.kickoffMs) && nowMs <= windowState.kickoffMs + 35 * 60_000);
  const alreadyHasClubRss = hasAuthoritativeInactives(existingSideState, GAME_DAY_SOURCE_RANK.club_rss);
  if (alreadyHasClubRss && !inUrgentInactivesWindow) {
    return existingSideState;
  }
  const canonAbbr = normalizeTeamAbbrClient(teamAbbr);
  const rssUrl = NFL_TEAM_OFFICIAL_RSS_URLS[canonAbbr];
  if (!rssUrl || !Array.isArray(candidatePlayers) || candidatePlayers.length === 0) {
    return existingSideState || null;
  }

  const pollKey = `${windowState.week || 0}:${canonAbbr}`;
  const prevPoll = clubOfficialRssPollState.get(pollKey);
  // Once official club RSS is loaded, still re-verify every 3 minutes through Kickoff + 35m so
  // late club edits (e.g. T-20m warmup scratches) automatically refresh without hammering club RSS!
  const minIntervalMs = alreadyHasClubRss ? 180_000 : inUrgentInactivesWindow ? 15_000 : 28_000;
  if (prevPoll && nowMs - prevPoll.lastPollMs < minIntervalMs) {
    return existingSideState || null;
  }
  clubOfficialRssPollState.set(pollKey, { lastPollMs: nowMs });

  try {
    const rssRes = await fetchSingleWithTimeout(rssUrl, { cache: 'no-store' }, 5500);
    if (!rssRes.ok) return existingSideState || null;
    const rssXml = await rssRes.text();
    const discoveredItem = discoverOfficialClubInactivesRssItem(rssXml, {
      kickoffMs: windowState.kickoffMs,
      week: windowState.week
    });
    if (!discoveredItem?.url) return existingSideState || null;

    let artHtml = '';
    try {
      const artRes = await fetchSingleWithTimeout(discoveredItem.url, { cache: 'no-store' }, 6500);
      if (artRes.ok) {
        artHtml = await artRes.text();
      }
    } catch {}

    // Zero-CORS fallback: if direct club article HTML is CORS-blocked, parse inline `<content:encoded>` / `<description>` from RSS XML
    const parseSource = artHtml || discoveredItem.inlineHtml || discoveredItem.description || '';
    if (!parseSource) return existingSideState || null;

    const parsed = parseOfficialClubInactivesArticle(parseSource, candidatePlayers, {
      week: windowState.week,
      teamAbbr: canonAbbr,
      teamName
    });
    if (!parsed.officialPosted) return existingSideState || null;

    const nameByKey = new Map(candidatePlayers.map(p => [normalizeLookupName(p.name), p.name]));
    const parsedActiveNames = Array.from(
      new Set([
        ...(Array.isArray(parsed.activeNames) ? parsed.activeNames : []),
        ...[...parsed.activeKeys].map(k => nameByKey.get(k)).filter(Boolean),
        ...(Array.isArray(existingSideState?.activeNames) ? existingSideState.activeNames : [])
      ])
    );
    return {
      officialPosted: true,
      sourceRank: GAME_DAY_SOURCE_RANK.club_rss,
      inactives: parsed.inactives,
      activeNames: parsedActiveNames,
      activePlayerIds: Array.isArray(existingSideState?.activePlayerIds) ? existingSideState.activePlayerIds : [],
      emergencyQbNames: [...parsed.emergencyQbKeys].map(k => nameByKey.get(k)).filter(Boolean),
      sourceUrl: discoveredItem.url,
      sourceLabel: `${resolveTeamConfig(canonAbbr)?.clubDomain || canonAbbr} Official`
    };
  } catch {
    return existingSideState || null;
  }
}

async function fetchEspnCoreEventRosterInactivesIfDue(
  teamAbbr,
  candidatePlayers,
  windowState,
  existingSideState,
  nowMs = Date.now()
) {
  if (hasAuthoritativeInactives(existingSideState, GAME_DAY_SOURCE_RANK.espn_event_roster)) {
    return existingSideState;
  }
  const gameId = String(windowState?.gameId || '').trim();
  if (!/^\d{6,12}$/.test(gameId)) return existingSideState || null;

  const canonAbbr = normalizeTeamAbbrClient(teamAbbr);
  const espnTeamId = ESPN_NFL_TEAM_IDS[canonAbbr];
  if (!espnTeamId) return existingSideState || null;

  const pollKey = `${gameId}:${canonAbbr}`;
  const prevPoll = espnCoreRosterPollState.get(pollKey);
  if (prevPoll && nowMs - prevPoll.lastPollMs < 25_000) {
    return existingSideState || null;
  }
  espnCoreRosterPollState.set(pollKey, { lastPollMs: nowMs });

  try {
    const url = `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${encodeURIComponent(gameId)}/competitions/${encodeURIComponent(gameId)}/competitors/${espnTeamId}/roster`;
    const res = await fetchSingleWithTimeout(url, { cache: 'no-store' }, 3000);
    if (!res.ok) return existingSideState || null;
    const raw = await res.json();
    const parsed = parseEspnCoreEventRosterInactives(raw, candidatePlayers);
    if (!parsed.officialPosted) return existingSideState || null;

    const nameByKey = new Map((candidatePlayers || []).map(p => [normalizeLookupName(p.name), p.name]));
    const resolvedActiveNames =
      Array.isArray(parsed.activeNames) && parsed.activeNames.length > 0
        ? parsed.activeNames
        : [...parsed.activeKeys].map(k => nameByKey.get(k)).filter(Boolean);
    return {
      officialPosted: true,
      sourceRank: GAME_DAY_SOURCE_RANK.espn_event_roster,
      inactives: parsed.inactives,
      activeNames: resolvedActiveNames,
      activePlayerIds: Array.isArray(parsed.activePlayerIds) ? parsed.activePlayerIds : [],
      sourceUrl: buildEspnTeamInjuriesUrl(canonAbbr),
      sourceLabel: 'ESPN Official Game Roster'
    };
  } catch {
    return existingSideState || null;
  }
}

async function hydrateLiveOpponentGameDayPlayerWire(appData, windowState, oppPool = [], oppAbbr = '', nowMs = Date.now()) {
  if (!appData || !windowState?.isActive || oppPool.length === 0) return 0;
  if (!appData.liveGameDay) appData.liveGameDay = { week: windowState.week, oppWireItems: [] };
  if (!Array.isArray(appData.liveGameDay.oppWireItems)) appData.liveGameDay.oppWireItems = [];

  if (appData.liveGameDay._lastOppWirePollMs && nowMs - appData.liveGameDay._lastOppWirePollMs < 18_000) {
    return 0;
  }
  appData.liveGameDay._lastOppWirePollMs = nowMs;

  const validOppPlayers = [];
  const seenIds = new Set();
  for (const p of oppPool) {
    const rawId = String(p?.id || p?.playerId || (String(p?.espnUrl || '').match(/\/id\/(\d+)/)?.[1] || ''));
    if (!/^\d{4,10}$/.test(rawId) || seenIds.has(rawId)) continue;
    seenIds.add(rawId);
    validOppPlayers.push({ ...p, id: rawId });
  }
  if (validOppPlayers.length === 0) return 0;

  // Priority cohort: all injured/Q/D Opponent players + key starters, plus rotating sweep across remaining active roster
  const priority = validOppPlayers.filter(p => {
    const st = String(p.gameStatus || p.status || '').toLowerCase();
    return Boolean(p.injuryType) || ['out', 'doubtful', 'questionable'].includes(st) || Boolean(p.isStarter);
  }).slice(0, 16);
  const prioIds = new Set(priority.map(p => p.id));
  const rest = validOppPlayers.filter(p => !prioIds.has(p.id));
  const sweep = [];
  const sweepBatch = Math.min(8, rest.length);
  for (let i = 0; i < sweepBatch; i++) {
    sweep.push(rest[(oppGameDaySweepCursor + i) % rest.length]);
  }
  if (rest.length > 0) {
    oppGameDaySweepCursor = (oppGameDaySweepCursor + sweepBatch) % rest.length;
  }

  const cohort = [...priority, ...sweep];
  const existingKeys = new Set(
    appData.liveGameDay.oppWireItems.map(it => String(it.fullText || it.title || '').toLowerCase().slice(0, 90))
  );
  const minPubMs = (windowState.kickoffMs || nowMs) - 6 * 3_600_000;
  let added = 0;

  await Promise.all([
    mapWithConcurrency(cohort, 6, async player => {
      try {
        const res = await fetchSingleWithTimeout(
          `https://site.web.api.espn.com/apis/fantasy/v2/games/ffl/news/players?playerId=${encodeURIComponent(player.id)}&limit=3`,
          { cache: 'no-store' },
          4500
        );
        if (!res.ok) return;
        const json = await parseJsonSafeResponse(res);
        for (const entry of json?.feed || []) {
          const pubMs = Date.parse(entry.published || entry.lastModified || '');
          if (!Number.isFinite(pubMs) || pubMs < minPubMs) continue;
          const rawHeadline = cleanSensationalistText(decodeXmlEntitiesClient(entry.headline || ''));
          const rawDesc = cleanSensationalistText(decodeXmlEntitiesClient(entry.description || ''));
          const lead = rawDesc || rawHeadline;
          if (!lead || lead.length < 16) continue;
          const key = lead.toLowerCase().slice(0, 90);
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);

          const parsedAttr = extractBeatAttributionFromText(lead, {
            reporterId: null,
            reporterName: entry.byline ? String(entry.byline).replace(/^By\s+/i, '').trim() : `${oppAbbr} Beat Wire`,
            outletId: 'espn',
            outletName: 'ESPN / X Beat Wire'
          });
          const itemUrl =
            sanitizeExternalUrl(entry.links?.web?.href, null) ||
            buildEspnPlayerNewsAnchorUrl(player.id, player.name, lead);
          appData.liveGameDay.oppWireItems.unshift({
            id: `opp_pwire_${player.id}_${entry.id || hashWireKey(lead)}`,
            type: 'tweet',
            title: lead,
            fullText: lead,
            summary: cleanSensationalistText(decodeXmlEntitiesClient(entry.story || '')).slice(0, 220),
            publishedAt: new Date(pubMs).toISOString(),
            url: itemUrl,
            author: parsedAttr.author || `${oppAbbr} Beat Wire`,
            authorHandle: parsedAttr.authorHandle || '',
            outletName: parsedAttr.outletName || 'ESPN / X Beat Wire',
            playerId: player.id,
            playerName: player.name
          });
          added += 1;
        }
      } catch {}
    }),
    (async () => {
      if (!oppAbbr) return;
      try {
        const res = await fetchSingleWithTimeout(
          `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/news?team=${toEspnTeamSlugClient(oppAbbr)}&limit=10`,
          { cache: 'no-store' },
          4500
        );
        if (!res.ok) return;
        const json = await parseJsonSafeResponse(res);
        for (const art of json?.articles || []) {
          if (!art || art.premium) continue;
          const pubMs = Date.parse(art.published || '');
          if (!Number.isFinite(pubMs) || pubMs < minPubMs) continue;
          const title = cleanSensationalistText(art.headline || '');
          const summary = cleanSensationalistText(art.description || '');
          if (!title) continue;
          const key = title.toLowerCase().slice(0, 90);
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);
          appData.liveGameDay.oppWireItems.unshift({
            id: `opp_news_${art.id || hashWireKey(title)}`,
            type: 'article',
            title,
            summary,
            publishedAt: new Date(pubMs).toISOString(),
            url: sanitizeExternalUrl(art.links?.web?.href, 'https://www.espn.com/nfl/injuries'),
            author: art.byline ? String(art.byline).replace(/^By\s+/i, '').trim() : 'ESPN',
            outletName: 'ESPN'
          });
          added += 1;
        }
      } catch {}
    })()
  ]);

  if (appData.liveGameDay.oppWireItems.length > 55) {
    appData.liveGameDay.oppWireItems = appData.liveGameDay.oppWireItems
      .sort((a, b) => (Date.parse(b.publishedAt || '') || 0) - (Date.parse(a.publishedAt || '') || 0))
      .slice(0, 55);
  }
  return added;
}

async function fetchThrottledSleeperPlayersMap(nowMs = Date.now()) {
  const SLEEPER_TTL_MS = 15 * 60_000;
  if (cachedSleeperPlayersState.data && nowMs - cachedSleeperPlayersState.fetchedAtMs < SLEEPER_TTL_MS) {
    return cachedSleeperPlayersState.data;
  }
  if (cachedSleeperPlayersState.inFlight) {
    return cachedSleeperPlayersState.inFlight;
  }
  if (nowMs - cachedSleeperPlayersState.fetchedAtMs < SLEEPER_TTL_MS) {
    return cachedSleeperPlayersState.data;
  }
  cachedSleeperPlayersState.fetchedAtMs = nowMs;
  cachedSleeperPlayersState.inFlight = (async () => {
    try {
      const res = await fetchSingleWithTimeout('https://api.sleeper.app/v1/players/nfl', { cache: 'no-store' }, 9000);
      if (!res.ok) return cachedSleeperPlayersState.data;
      const json = await parseJsonSafeResponse(res);
      if (json && typeof json === 'object') {
        // Project only slim active-NFL fields so we release the ~18 MB raw Sleeper map from mobile RAM immediately
        const slim = {};
        for (const [k, p] of Object.entries(json)) {
          if (!p || !p.team) continue;
          slim[k] = {
            team: p.team,
            full_name: p.full_name,
            first_name: p.first_name,
            last_name: p.last_name,
            position: p.position,
            status: p.status,
            injury_status: p.injury_status,
            injury_body_part: p.injury_body_part,
            injury_notes: p.injury_notes,
            news_updated: p.news_updated
          };
        }
        cachedSleeperPlayersState.data = slim;
      }
      return cachedSleeperPlayersState.data;
    } catch {
      return cachedSleeperPlayersState.data;
    } finally {
      cachedSleeperPlayersState.inFlight = null;
    }
  })();
  return cachedSleeperPlayersState.inFlight;
}

function synchronizeDepthChartForGameDay(appData) {
  if (!Array.isArray(appData?.depthChart?.units) || !Array.isArray(appData?.roster?.players)) return;
  const byId = new Map(appData.roster.players.map(p => [String(p.id), p]));
  const byNormName = new Map();
  for (const p of appData.roster.players) {
    const nk = canonicalInjuryPlayerKey(p?.name || '');
    if (nk && !byNormName.has(nk)) byNormName.set(nk, p);
  }
  for (const unit of appData.depthChart.units) {
    for (const row of unit.rows || []) {
      if (!Array.isArray(row.baselineChain)) continue;
      row.baselineChain = row.baselineChain.map(entry => {
        const rp = byId.get(String(entry.playerId)) || byNormName.get(canonicalInjuryPlayerKey(entry.name || ''));
        if (!rp?.health) return entry;
        const prob = rp.health.playProbabilityPct ?? entry.playProbabilityPct ?? 95;
        const isAvailable =
          prob >= 40 && (rp.rosterBucket === 'active' || Boolean(rp.health.isIrReturnQuestionable));
        return {
          ...entry,
          playProbabilityPct: prob,
          statusBadge: rp.health.playBadgeLabel || entry.statusBadge,
          isAvailable
        };
      });
      row.projectedActiveChain = [
        ...row.baselineChain.filter(x => x.isAvailable).map(({ demotedDueToInjury: _d, ...rest }) => rest),
        ...row.baselineChain.filter(x => !x.isAvailable).map(x => ({ ...x, demotedDueToInjury: true }))
      ];
      row.starterPromoted =
        row.baselineChain.length > 1 &&
        row.projectedActiveChain[0]?.playerId !== row.baselineChain[0]?.playerId;
    }
  }
}

/**
 * Hydrates 49ers & Opponent Game-Day Inactives + Collapsible Active Roster (`[T-90m, Final)`),
 * resolves `Questionable`/`Doubtful` players to deterministic `In (Active)` or `Out (Inactive)` across
 * ALL health/roster/depth-chart surfaces, tracks live mid-game return probabilities (`50% QTR` / `0% Out` / `99% Returned`),
 * and immediately resets players to modeled `Week N+1` play likelihood the moment the game hits Final.
 */
export async function hydrateLiveGameDayRosters(appData, nowMs = Date.now(), options = {}) {
  if (!appData) return false;
  const um = appData.scheduleMatchup?.upcomingMatchup || null;
  const windowState = evaluateGameDayWindow(appData.scheduleMatchup?.schedule || [], um, nowMs);

  if (!windowState.isActive) {
    let cleared = false;
    const activeGdWeek = Number(appData.health?.gameDayRoster?.week || 0);
    const currentHealthWeek = Number(appData.health?.week || um?.week || appData.meta?.currentWeek || 1);
    const espnOverlayAlreadyRolledWeek = activeGdWeek > 0 && currentHealthWeek > activeGdWeek;
    const nextWeekNum = espnOverlayAlreadyRolledWeek
      ? currentHealthWeek
      : (activeGdWeek || Number(um?.week || appData.meta?.currentWeek || 1)) + 1;
    const playedIdsSet = new Set((appData._livePlayedPlayerIds || []).map(String));

    if (appData.health?.gameDayRoster?.isActive) {
      const postGameWinAtExit = evaluatePostGameInjuryWindow(
        appData.scheduleMatchup?.schedule || [],
        um,
        nowMs
      );
      const exitKickoffMs =
        Number(postGameWinAtExit?.kickoffMs) ||
        Number(appData.health.gameDayRoster?.windowState?.kickoffMs) ||
        0;
      const exitTeamAbbr = String(appData?.meta?.teamAbbr || getActiveTeamConfig()?.abbr || '').toUpperCase();
      const exitOppAbbr = String(postGameWinAtExit?.oppAbbr || appData.health.gameDayRoster?.windowState?.oppAbbr || '').toUpperCase();
      const exitOppName = String(postGameWinAtExit?.oppName || appData.health.gameDayRoster?.windowState?.oppName || '');

      const liveSfRows = Array.isArray(appData.health.practiceReport) ? appData.health.practiceReport : [];
      const cachedSustained = Array.isArray(appData.health._liveSustainedInGameRows)
        ? appData.health._liveSustainedInGameRows
        : [];
      const sustainedByNorm = new Map();
      // Strictly capture ONLY genuine current-game in-game injuries (`isInGameInjury` / `isInGameReturned`
      // or explicitly stamped `sustainedInWeek === activeGdWeek` with post-kickoff non-retrospective evidence),
      // NEVER prior-week `sustainedInLastGame` carryover or pre-kickoff Active/cleared blurbs!
      for (const r of [...cachedSustained, ...liveSfRows]) {
        if (!r) continue;
        const hasLiveInGameFlag = Boolean(r.isInGameInjury || r.isInGameReturned);
        const isCurrentGameInGame =
          hasLiveInGameFlag ||
          (Boolean(r.sustainedInLastGame) && activeGdWeek > 0 && Number(r.sustainedInWeek || 0) === activeGdWeek);
        if (!isCurrentGameInGame) continue;
        const rowBlurbMs = r.blurbDateIso ? Date.parse(r.blurbDateIso) : NaN;
        if (!hasLiveInGameFlag && exitKickoffMs > 0 && Number.isFinite(rowBlurbMs) && rowBlurbMs < exitKickoffMs - 5 * 60_000) {
          continue;
        }
        const rowSummary = String(r.beatComment || r.shortComment || r.longComment || '').trim();
        if (
          !hasLiveInGameFlag &&
          rowSummary &&
          isRetrospectivePriorWeekOrPregameClearedBlurb(rowSummary, {
            currentWeek: postGameWinAtExit?.week || activeGdWeek || null,
            teamAbbr: exitTeamAbbr,
            oppAbbr: exitOppAbbr,
            oppName: exitOppName
          })
        ) {
          continue;
        }
        sustainedByNorm.set(normalizeLookupName(r.name), {
          ...r,
          sustainedInLastGame: true,
          ...(activeGdWeek > 0 ? { sustainedInWeek: activeGdWeek } : {})
        });
      }
      const sustainedSfRows = [...sustainedByNorm.values()];
      const capturedPregameInactives =
        appData.health.gameDayRoster?.inactiveKeySet instanceof Set
          ? [...appData.health.gameDayRoster.inactiveKeySet]
          : (appData.health.gameDayRoster?.inactives || []).map(x => normalizeLookupName(x?.name || '')).filter(Boolean);
      if (sustainedSfRows.length > 0 || capturedPregameInactives.length > 0) {
        const snapGameId = postGameWinAtExit?.gameId || appData.health.gameDayRoster?.windowState?.gameId || null;
        const snapWeek = postGameWinAtExit?.week || activeGdWeek || null;
        appData.health._postGameInjurySnapshot = {
          snapshotVersion: POST_GAME_SNAPSHOT_VERSION,
          seasonYear: Number(appData.meta?.seasonYear || 2026),
          gameId: snapGameId,
          week: snapWeek,
          completedAtMs: postGameWinAtExit?.completedAtMs || nowMs,
          expiresAtMs: postGameWinAtExit?.expiresAtMs || nowMs + POST_GAME_INJURY_WINDOW_MS,
          savedAtMs: nowMs,
          pregameInactiveKeys: capturedPregameInactives,
          entries: sustainedSfRows.map(sr => ({
            key: normalizeLookupName(sr.name || ''),
            playerId: sr.playerId || sr.id || '',
            name: sr.name,
            position: sr.position || 'ATH',
            jersey: sr.jersey ?? null,
            unit: sr.unit || '',
            headshotUrl: sr.headshotUrl || '',
            espnUrl: sr.espnUrl || '',
            isStarter: Boolean(sr.isStarter),
            snapPct: sr.snapPct ?? null,
            injuryType: sr.injuryType || 'In-Game Injury',
            returnOutcome: sr.isInGameReturned
              ? 'returned'
              : sr.isInGameInjury || sr.exitedPriorGameWithoutReturn
                ? 'did_not_return'
                : 'postgame_reported',
            latestSummary: sr.beatComment || sr.shortComment || '',
            latestUpdatedAt: sr.inGameLatestItem?.publishedAt || new Date(nowMs).toISOString(),
            latestUpdatedMs: sr.inGameLatestItem?.publishedAt ? Date.parse(sr.inGameLatestItem.publishedAt) || nowMs : nowMs,
            latestSourceName: sr.inGameLatestItem?.reporterName || sr.inGameLatestItem?.author || '',
            latestSourceHandle: sr.inGameLatestItem?.authorHandle || '',
            latestSourceUrl: sr.inGameLatestItem?.url || ''
          }))
        };
      }
      appData.health.gameDayRoster = null;
      delete appData.health._liveSustainedInGameRows;

      if (espnOverlayAlreadyRolledWeek) {
        // `hydrateLiveEspnOverlay` already advanced `appData.health.week` to `N+1` and cleared `didNotPlay === false`
        // starters — purge stale pregame snapshots without clobbering `practiceReport`!
        for (const p of appData.roster?.players || []) {
          if (p._preGameHealthSnapshot) delete p._preGameHealthSnapshot;
          if (p.health) {
            delete p.health.isInGameInjury;
            delete p.health.isInGameReturned;
            delete p.health.isHealthyScratch;
            if (/active \(game-day\)|in \(active\)|out \(inactive\)/i.test(`${p.health.status || ''} ${p.health.playBadgeLabel || ''}`)) {
              if (p.rosterBucket === 'active' && !p.health.isOnPracticeReport) {
                p.health.status = 'Active';
                p.health.playProbabilityPct = 95;
                p.health.playTier = 'ACTIVE';
                p.health.playBadgeLabel = '95% • Full Go';
              }
            }
          }
          if (Array.isArray(p.recentNews) && p.recentNews.length > 0) {
            p.recentNews = filterOutCompletedGameAvailabilityItems(p.recentNews, appData, nowMs).map(rn => {
              if (rn?.isInGameInjury || /^live injury update$/i.test(String(rn?.breakingBadge || ''))) {
                return {
                  ...rn,
                  isInGameInjury: false,
                  breakingBadge: /^live injury update$/i.test(String(rn?.breakingBadge || '')) ? 'INJURY UPDATE' : rn.breakingBadge
                };
              }
              return rn;
            });
          }
        }
        delete appData.health._preGamePracticeReport;
        if (sustainedSfRows.length > 0) {
          const rolledSustained = rolloverPracticeReportForUpcomingWeek(
            sustainedSfRows.map(sr => ({ ...sr, sustainedInLastGame: true })),
            { clearPracticeDays: true, upcomingWeek: nextWeekNum }
          );
          const byNorm = new Map(liveSfRows.map(r => [normalizeLookupName(r.name), r]));
          const rolledSustByNorm = new Map();
          for (const sr of rolledSustained) {
            const nk = normalizeLookupName(sr.name);
            rolledSustByNorm.set(nk, sr);
            const existingRow = byNorm.get(nk);
            if (
              !existingRow ||
              existingRow.isInGameInjury ||
              existingRow.isInGameReturned ||
              /\(in-game\)|to return/i.test(
                String(existingRow.badgeLabel || existingRow.playBadgeLabel || existingRow.gameStatus || '')
              )
            ) {
              byNorm.set(nk, sr);
            }
          }
          appData.health.practiceReport = [...byNorm.values()];
          for (const p of appData.roster?.players || []) {
            if (!p?.health || p.rosterBucket !== 'active') continue;
            const sr = rolledSustByNorm.get(normalizeLookupName(p.name));
            if (sr) {
              p.health.isOnPracticeReport = true;
              p.health.wed = '-';
              p.health.thu = '-';
              p.health.fri = '-';
              p.health.injuryType = sr.injuryType || p.health.injuryType;
              p.health.status = sr.gameStatus || 'Questionable';
              p.health.playProbabilityPct = sr.playProbabilityPct;
              p.health.playTier = sr.playTier || sr.tier || 'QUESTIONABLE';
              p.health.playBadgeLabel = sr.playBadgeLabel;
              p.health.shortComment = sr.shortComment || p.health.shortComment || '';
            }
          }
        }
      } else {
        // Restore pregame snapshots on roster players first, then carry forward any newly sustained mid-game injuries
        for (const p of appData.roster?.players || []) {
          if (p._preGameHealthSnapshot && p.health) {
            p.health = { ...p._preGameHealthSnapshot };
            delete p._preGameHealthSnapshot;
          }
        }

        let baseToRoll = Array.isArray(appData.health._preGamePracticeReport)
          ? appData.health._preGamePracticeReport
          : liveSfRows;
        delete appData.health._preGamePracticeReport;

        const sustainedNormKeys = new Set(sustainedSfRows.map(sr => normalizeLookupName(sr.name)));
        if (playedIdsSet.size > 0) {
          baseToRoll = baseToRoll.filter(r => {
            const pid = String(r.playerId || '');
            if (pid && playedIdsSet.has(pid) && !sustainedNormKeys.has(normalizeLookupName(r.name))) {
              return false;
            }
            return true;
          });
        }

        if (sustainedSfRows.length > 0) {
          const byNorm = new Map(baseToRoll.map(r => [normalizeLookupName(r.name), r]));
          for (const sr of sustainedSfRows) {
            byNorm.set(normalizeLookupName(sr.name), { ...sr, sustainedInLastGame: true });
          }
          baseToRoll = [...byNorm.values()];
        }

        const rolledSf = rolloverPracticeReportForUpcomingWeek(baseToRoll, {
          clearPracticeDays: true,
          upcomingWeek: nextWeekNum,
          schedule: appData.scheduleMatchup?.schedule || []
        });
        appData.health.practiceReport = rolledSf;

        const rolledByKey = new Map(rolledSf.map(r => [normalizeLookupName(r.name), r]));
        for (const p of appData.roster?.players || []) {
          if (!p.health) continue;
          if (p.rosterBucket === 'ir') {
            const rMatch = rolledByKey.get(normalizeLookupName(p.name));
            if (rMatch?.isRecentIrPlacement) {
              p.health.isRecentIrPlacement = true;
              p.health.isOnPracticeReport = true;
            } else if (!p.health.isPracticeWindowOpen) {
              p.health.isRecentIrPlacement = false;
              p.health.isOnPracticeReport = false;
            }
            continue;
          }
          if (p.rosterBucket !== 'active') continue;
          const rMatch = rolledByKey.get(normalizeLookupName(p.name));
          if (rMatch) {
            p.health.isOnPracticeReport = true;
            p.health.wed = '-';
            p.health.thu = '-';
            p.health.fri = '-';
            p.health.injuryType = rMatch.injuryType || p.health.injuryType;
            p.health.status = rMatch.gameStatus || 'Questionable';
            p.health.playProbabilityPct = rMatch.playProbabilityPct;
            p.health.playTier = rMatch.playTier || rMatch.tier || 'QUESTIONABLE';
            p.health.playBadgeLabel = rMatch.playBadgeLabel;
            p.health.shortComment = rMatch.shortComment || p.health.shortComment || '';
            delete p.health.isInGameInjury;
            delete p.health.isInGameReturned;
          } else {
            p.health.isOnPracticeReport = false;
            p.health.status = 'Active';
            p.health.playProbabilityPct = 95;
            p.health.playTier = 'ACTIVE';
            p.health.playBadgeLabel = '95% • Full Go';
            delete p.health.isInGameInjury;
            delete p.health.isInGameReturned;
          }
        }
      }
      synchronizeDepthChartForGameDay(appData);
      cleared = true;
    }

    if (um?.opponentHealth?.gameDayRoster?.isActive) {
      const oh = um.opponentHealth;
      const liveOppRows = Array.isArray(oh.injuryReport) ? oh.injuryReport : [];
      const sustainedOppRows = liveOppRows.filter(
        r => Boolean(r?.sustainedInLastGame || r?.isInGameInjury || r?.isInGameReturned)
      );
      oh.gameDayRoster = null;
      oh.liveInGameInjuries = [];

      if (Array.isArray(oh._preGameKeyStartersHealthy)) {
        oh.keyStartersHealthy = oh._preGameKeyStartersHealthy;
        delete oh._preGameKeyStartersHealthy;
      }

      let baseOppToRoll = Array.isArray(oh._preGameInjuryReport)
        ? oh._preGameInjuryReport
        : liveOppRows;
      delete oh._preGameInjuryReport;

      if (sustainedOppRows.length > 0) {
        const byNorm = new Map(baseOppToRoll.map(r => [normalizeLookupName(r.name), r]));
        for (const sr of sustainedOppRows) {
          byNorm.set(normalizeLookupName(sr.name), { ...sr, sustainedInLastGame: true });
        }
        baseOppToRoll = [...byNorm.values()];
      }

      oh.injuryReport = rolloverPracticeReportForUpcomingWeek(baseOppToRoll, {
        clearPracticeDays: true,
        upcomingWeek: nextWeekNum
      });
      oh.summary = computeTeamHealthSummary({
        injuryReport: oh.injuryReport,
        irReserve: oh.irReserve || [],
        totalStarters: oh.summary?.totalStarters || 22
      });
      cleared = true;
    }

    if (cleared) {
      persistGameDayInactivesSnapshot(appData, null);
    }
    return cleared;
  }

  if (appData.health?.postGameInjuryReport) {
    appData.health.postGameInjuryReport = null;
  }

  let effectivePrefs = options?.prefs || null;
  if (!effectivePrefs && typeof window !== 'undefined') {
    try {
      effectivePrefs = loadUserPrefs();
    } catch {}
  }

  const fetchJsonNoStore = async url => {
    const res = await fetchSingleWithTimeout(url, { cache: 'no-store' }, 6000);
    if (!res.ok) return null;
    return res.json();
  };

  const oppAbbr = normalizeTeamAbbrClient(windowState.oppAbbr || um?.oppAbbr || '');
  const oppName = windowState.oppName || um?.oppName || oppAbbr;
  const oh = um?.opponentHealth || null;

  if (!appData.liveGameDay || Number(appData.liveGameDay.week || windowState.week) !== Number(windowState.week)) {
    appData.liveGameDay = {
      week: windowState.week,
      sf: appData.liveGameDay?.week === windowState.week ? appData.liveGameDay.sf : null,
      opp: appData.liveGameDay?.week === windowState.week ? appData.liveGameDay.opp : null,
      oppWireItems: Array.isArray(appData.liveGameDay?.oppWireItems) ? appData.liveGameDay.oppWireItems : []
    };
  }

  if (oh && (!Array.isArray(oh.activeRoster) || oh.activeRoster.length < 30) && oppAbbr) {
    const oppRosterRaw = await fetchJsonNoStore(
      `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/teams/${toEspnTeamSlugClient(oppAbbr)}/roster`
    ).catch(() => null);
    if (oppRosterRaw?.athletes?.length) {
      const starterSet = new Set(
        [...(oh.keyStartersHealthy || []), ...(oh.injuryReport || []).filter(p => p.isStarter)].map(p =>
          normPlayerNameKey(p.name)
        )
      );
      oh.activeRoster = extractActiveRosterFromEspnTeamRoster(oppRosterRaw, starterSet);
    }
  }

  const beforeFingerprint = computeGameDayStateFingerprint(appData);

  const sfActivePlayers = (appData.roster?.players || []).filter(p => p.rosterBucket === 'active');
  const sfPracticeSquadPlayers = (appData.roster?.players || []).filter(p => p.rosterBucket === 'practice_squad');
  const baseSfReport = appData.health?._preGamePracticeReport || appData.health?.practiceReport || [];
  const baseOppReport = oh?._preGameInjuryReport || oh?.injuryReport || [];
  const oppCandidatePool = oh
    ? [
        ...(oh.activeRoster || []),
        ...(oh._preGameKeyStartersHealthy || oh.keyStartersHealthy || []),
        ...baseOppReport
      ]
    : [];

  const activeTeamGd = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const teamBeatFallback = `${activeTeamGd.nickname} Beat`;

  // 1. Poll Official 32-Team Club `/rss/news` + Discovered Inactives Article (CORS `*`, zero tokens) + Opponent Player Wire in parallel!
  const [rssSfState, rssOppState] = await Promise.all([
    fetchClubOfficialRssInactivesIfDue(
      activeTeamGd.abbr,
      activeTeamGd.fullName,
      [...sfActivePlayers, ...sfPracticeSquadPlayers, ...baseSfReport],
      windowState,
      appData.liveGameDay.sf,
      nowMs
    ),
    oppAbbr
      ? fetchClubOfficialRssInactivesIfDue(oppAbbr, oppName, oppCandidatePool, windowState, appData.liveGameDay.opp, nowMs)
      : Promise.resolve(appData.liveGameDay.opp),
    hydrateLiveOpponentGameDayPlayerWire(appData, windowState, oppCandidatePool, oppAbbr, nowMs).catch(() => 0)
  ]);

  if (rssSfState) appData.liveGameDay.sf = rssSfState;
  if (rssOppState) appData.liveGameDay.opp = rssOppState;

  // 2. Cloudflare Edge Worker `/api/gameday-inactives` (auto-discovered on `*.joshal.com` via resolveReadOnlyPlatformApiBase!)
  // Also invoke once when `gameId` is present and we don't yet have Worker's 44+ ESPN Core Event Roster `activePlayerIds`
  // (since `sports.core.api.espn.com` lacks browser CORS headers and only the Edge Worker can fetch it reliably!).
  const workerBase = resolveReadOnlyPlatformApiBase(effectivePrefs || {});
  const sfNeedsAuthoritative = !hasAuthoritativeInactives(appData.liveGameDay.sf, GAME_DAY_SOURCE_RANK.rotowire);
  const oppNeedsAuthoritative = Boolean(
    oppAbbr && !hasAuthoritativeInactives(appData.liveGameDay.opp, GAME_DAY_SOURCE_RANK.rotowire)
  );
  const needsWorkerActiveIdsEnrichment = Boolean(
    windowState.gameId &&
      (!(appData.liveGameDay.sf?.activePlayerIds?.length >= 44) ||
        (oppAbbr && !(appData.liveGameDay.opp?.activePlayerIds?.length >= 44)))
  );
  const workerPollMinMs = sfNeedsAuthoritative || oppNeedsAuthoritative ? 28_000 : 120_000;
  if (
    workerBase &&
    (sfNeedsAuthoritative || oppNeedsAuthoritative || needsWorkerActiveIdsEnrichment) &&
    (!appData.liveGameDay._lastWorkerInactMs || nowMs - appData.liveGameDay._lastWorkerInactMs >= workerPollMinMs)
  ) {
    appData.liveGameDay._lastWorkerInactMs = nowMs;
    try {
      const q = new URLSearchParams({
        team: activeTeamGd.abbr,
        teams: `${activeTeamGd.abbr},${oppAbbr}`,
        seasonYear: String(appData.meta?.seasonYear || 2026),
        week: String(windowState.week || 1),
        oppName,
        gameId: windowState.gameId || '',
        kickoffMs: Number.isFinite(windowState.kickoffMs) ? String(windowState.kickoffMs) : ''
      });
      const wRes = await fetchSingleWithTimeout(`${workerBase}/api/gameday-inactives?${q.toString()}`, { cache: 'no-store' }, 6500);
      if (wRes.ok) {
        const wJson = await wRes.json();
        const mergeWorkerSide = (existingSide, wSide) => {
          if (!wSide) return existingSide;
          const wRank = Number(wSide.sourceRank) || GAME_DAY_SOURCE_RANK.rotowire;
          const exRank = Number(existingSide?.sourceRank) || 0;
          const mergedActiveIds = Array.from(
            new Set([
              ...(Array.isArray(existingSide?.activePlayerIds) ? existingSide.activePlayerIds : []),
              ...(Array.isArray(wSide.activePlayerIds) ? wSide.activePlayerIds : [])
            ])
          );
          const mergedActiveNames = Array.from(
            new Set([
              ...(Array.isArray(existingSide?.activeNames) ? existingSide.activeNames : []),
              ...(Array.isArray(wSide.activeNames) ? wSide.activeNames : [])
            ])
          );
          if (wSide.inactives?.length >= 3 && (!existingSide?.officialPosted || wRank > exRank)) {
            return {
              officialPosted: true,
              sourceRank: wRank,
              inactives: wSide.inactives,
              activeNames: mergedActiveNames,
              activePlayerIds: mergedActiveIds,
              emergencyQbNames: wSide.emergencyQbNames || [],
              sourceUrl: wSide.sourceUrl || 'https://www.rotowire.com/football/inactives.php',
              sourceLabel: wSide.sourceLabel || 'NFL Official Wire'
            };
          }
          if (existingSide?.officialPosted && (mergedActiveIds.length > (existingSide.activePlayerIds?.length || 0) || mergedActiveNames.length > (existingSide.activeNames?.length || 0))) {
            return {
              ...existingSide,
              activeNames: mergedActiveNames,
              activePlayerIds: mergedActiveIds
            };
          }
          return existingSide;
        };
        if (wJson?.sf) {
          appData.liveGameDay.sf = mergeWorkerSide(appData.liveGameDay.sf, wJson.sf);
        }
        if (oppAbbr && wJson?.opp) {
          appData.liveGameDay.opp = mergeWorkerSide(appData.liveGameDay.opp, wJson.opp);
        }
      }
    } catch {}
  }

  // 2b. Zero-Worker ESPN Core Event Competitor Roster Fallback (CORS `*`, official active/inactive flags when published)
  if (
    windowState.gameId &&
    (!hasAuthoritativeInactives(appData.liveGameDay.sf, GAME_DAY_SOURCE_RANK.espn_event_roster) ||
      (oppAbbr && !hasAuthoritativeInactives(appData.liveGameDay.opp, GAME_DAY_SOURCE_RANK.espn_event_roster)))
  ) {
    const [espnSfState, espnOppState] = await Promise.all([
      fetchEspnCoreEventRosterInactivesIfDue(
        activeTeamGd.abbr,
        [...sfActivePlayers, ...sfPracticeSquadPlayers],
        windowState,
        appData.liveGameDay.sf,
        nowMs
      ),
      oppAbbr
        ? fetchEspnCoreEventRosterInactivesIfDue(oppAbbr, oppCandidatePool, windowState, appData.liveGameDay.opp, nowMs)
        : Promise.resolve(appData.liveGameDay.opp)
    ]);
    if (espnSfState) appData.liveGameDay.sf = espnSfState;
    if (espnOppState) appData.liveGameDay.opp = espnOppState;
  }

  // 3. Zero-Worker Browser Fallback for Healthy Scratches: Throttled Sleeper Active-53 `Out` Sync (CORS `*`, widened to ko+45m / delayed)
  const withinPregameScratchDiscovery =
    !windowState.hasKickoffStarted ||
    Boolean(windowState.isDelayed) ||
    (Number.isFinite(windowState.kickoffMs) && nowMs <= windowState.kickoffMs + 45 * 60_000);

  if (
    withinPregameScratchDiscovery &&
    (!appData.liveGameDay.sf?.officialPosted || (oppAbbr && !appData.liveGameDay.opp?.officialPosted))
  ) {
    const sleeperMap = await fetchThrottledSleeperPlayersMap(nowMs);
    if (sleeperMap) {
      if (!appData.liveGameDay.sf?.officialPosted) {
        const sfSl = extractSleeperGameDaySignals(sleeperMap, activeTeamGd.abbr, sfActivePlayers, baseSfReport);
        if (sfSl.officialPosted) {
          const sfNameByKey = new Map(sfActivePlayers.map(p => [normalizeLookupName(p.name), p.name]));
          appData.liveGameDay.sf = {
            officialPosted: true,
            sourceRank: GAME_DAY_SOURCE_RANK.sleeper,
            inactives: sfSl.inactives,
            activeNames: [...sfSl.activeKeys].map(k => sfNameByKey.get(k)).filter(Boolean),
            sourceUrl: activeTeamGd.clubInjuryUrl || `https://www.${activeTeamGd.clubDomain}/team/injury-report/`,
            sourceLabel: 'NFL Game-Day Wire'
          };
        }
      }
      if (oppAbbr && !appData.liveGameDay.opp?.officialPosted) {
        const oppSl = extractSleeperGameDaySignals(sleeperMap, oppAbbr, oppCandidatePool, baseOppReport);
        if (oppSl.officialPosted) {
          const oppNameByKey = new Map(oppCandidatePool.map(p => [normalizeLookupName(p.name), p.name]));
          appData.liveGameDay.opp = {
            officialPosted: true,
            sourceRank: GAME_DAY_SOURCE_RANK.sleeper,
            inactives: oppSl.inactives,
            activeNames: [...oppSl.activeKeys].map(k => oppNameByKey.get(k)).filter(Boolean),
            sourceUrl: buildEspnTeamInjuriesUrl(oppAbbr),
            sourceLabel: 'NFL Game-Day Wire'
          };
        }
      }
    }
  }

  // 4. Optional Top-Tier-Minus-1 Gemini Flash (`gemini-3.8-flash` auto-incrementing) Google Search Fallback
  if (
    withinPregameScratchDiscovery &&
    (windowState.minutesUntilKickoff == null || windowState.minutesUntilKickoff <= 86) &&
    (!appData.liveGameDay.sf?.officialPosted || (oppAbbr && !appData.liveGameDay.opp?.officialPosted)) &&
    (effectivePrefs?.geminiApiKey || effectivePrefs?.geminiNewsApiKey || effectivePrefs?.workerBaseUrl)
  ) {
    const aiRes = await fetchGeminiFallbackGameDayInactives({
      prefs: effectivePrefs,
      seasonYear: Number(appData.meta?.seasonYear || 2026),
      week: Number(windowState.week || um?.week || 1),
      teamAbbr: activeTeamGd.abbr,
      teamName: activeTeamGd.fullName,
      oppAbbr,
      oppName,
      kickoffIso: windowState.kickoffIso || '',
      needSf: !appData.liveGameDay.sf?.officialPosted,
      needOpp: Boolean(oppAbbr && !appData.liveGameDay.opp?.officialPosted),
      sfCandidatePlayers: sfActivePlayers,
      oppCandidatePlayers: oppCandidatePool,
      nowMs
    }).catch(() => null);

    if (aiRes) {
      if (!appData.liveGameDay.sf?.officialPosted && aiRes.sfInactives?.length >= 3) {
        appData.liveGameDay.sf = {
          officialPosted: true,
          sourceRank: GAME_DAY_SOURCE_RANK.gemini_ai,
          inactives: aiRes.sfInactives,
          activeNames: aiRes.sfActives || [],
          sourceUrl: activeTeamGd.clubNewsUrl || `https://www.${activeTeamGd.clubDomain}/news/`,
          sourceLabel: 'Grounded NFL Wire'
        };
      }
      if (oppAbbr && !appData.liveGameDay.opp?.officialPosted && aiRes.oppInactives?.length >= 3) {
        appData.liveGameDay.opp = {
          officialPosted: true,
          sourceRank: GAME_DAY_SOURCE_RANK.gemini_ai,
          inactives: aiRes.oppInactives,
          activeNames: aiRes.oppActives || [],
          sourceUrl: buildEspnTeamInjuriesUrl(oppAbbr),
          sourceLabel: 'Grounded NFL Wire'
        };
      }
    }
  }

  // 5. Build Team Model + Live In-Game Return Signals + Sync ALL Team Surfaces (Health Table, Roster, Player Sheet, Depth Chart)
  if (appData.health) {
    if (Array.isArray(appData.health.practiceReport)) {
      appData.health._preGamePracticeReport = mergeNonDestructivePreGameRows(
        appData.health._preGamePracticeReport,
        appData.health.practiceReport
      );
    }
    const cleanBaseSfReport = appData.health._preGamePracticeReport || appData.health.practiceReport || [];
    const sfNews = appData.news?.rawStream || [];

    const sfModel = buildTeamGameDayRosterModel({
      teamAbbr: activeTeamGd.abbr,
      teamName: activeTeamGd.fullName,
      activeRosterPlayers: sfActivePlayers,
      allRosterPlayers: appData.roster?.players || [],
      injuryReport: cleanBaseSfReport,
      irReserve: appData.health.irAndReserveTracker || [],
      newsItems: sfNews,
      liveFeedData: appData.liveGameDay.sf || null,
      livePlayedPlayerIds: appData._liveInGamePlayedPlayerIds || [],
      windowState
    });

    const sfInGameSignals = windowState.hasKickoffStarted
      ? extractLiveInGameInjurySignals(
          sfNews,
          sfActivePlayers,
          { ...windowState, teamAbbr: activeTeamGd.abbr },
          sfModel.inactiveKeySet,
          { liveParticipation: appData._liveInGameParticipation || null }
        )
      : { byKey: new Map(), list: [] };
    sfModel.inGameSignals = sfInGameSignals;
    appData.health.gameDayRoster = sfModel;

    appData.health.practiceReport = resolveGameDayInjuryRows(cleanBaseSfReport, sfModel, {
      inGameSignals: sfInGameSignals,
      activeRosterPlayers: sfActivePlayers
    });

    // Persist ONLY genuinely observed mid-game injuries (`isInGameInjury` / `isInGameReturned`) separately
    // so an immediate post-Final ESPN `/injuries` refresh can never wipe them — and NEVER pull prior-week
    // `sustainedInLastGame` rows from static pre-game JSON into today's live in-game list!
    const liveSustainedSf = appData.health.practiceReport.filter(
      r => Boolean(r?.isInGameInjury || r?.isInGameReturned)
    );
    if (liveSustainedSf.length > 0) {
      appData.health._liveSustainedInGameRows = liveSustainedSf.map(r => ({
        ...r,
        sustainedInLastGame: true,
        ...(windowState.week ? { sustainedInWeek: Number(windowState.week) } : {})
      }));
    }

    const byId = new Map(appData.health.practiceReport.map(r => [String(r.playerId || ''), r]));
    const byName = new Map(appData.health.practiceReport.map(r => [normalizeLookupName(r.name), r]));
    const sfInactByKey = new Map(
      (sfModel.inactives || []).map(inact => [normalizeLookupName(inact.name), inact])
    );

    for (const p of appData.roster?.players || []) {
      if (!p?.health || p.rosterBucket !== 'active') continue;
      if (!p._preGameHealthSnapshot) {
        p._preGameHealthSnapshot = { ...p.health };
      }
      const pKey = normalizeLookupName(p.name);
      const reportMatch = byId.get(String(p.id || '')) || byName.get(pKey) || null;
      const inactiveMatch = sfInactByKey.get(pKey) || null;

      if (inactiveMatch) {
        const isHs = Boolean(inactiveMatch.isHealthyScratch);
        const isEmQb = Boolean(inactiveMatch.isEmergencyQb);
        p.health.status = isHs
          ? isEmQb
            ? 'Healthy Scratch (3rd QB)'
            : 'Healthy Scratch'
          : 'Inactive';
        p.health.injuryType = isHs
          ? isEmQb
            ? 'Emergency 3rd QB'
            : "Coach's Decision"
          : inactiveMatch.injuryType || p.health.injuryType || 'Injury (Out)';
        p.health.isHealthyScratch = isHs;
        p.health.playProbabilityPct = 0;
        p.health.playTier = isHs ? 'HEALTHY_SCRATCH' : 'OUT';
        p.health.playBadgeLabel = isHs
          ? isEmQb
            ? 'Inactive • 3rd QB'
            : 'Healthy Scratch'
          : '0% • Out (Inactive)';
        delete p.health.isInGameInjury;
        delete p.health.isInGameReturned;
      } else if (reportMatch) {
        delete p.health.isHealthyScratch;
        p.health.status = reportMatch.gameStatus || p.health.status;
        if (reportMatch.injuryType) p.health.injuryType = reportMatch.injuryType;
        p.health.playProbabilityPct = reportMatch.playProbabilityPct;
        p.health.playTier = reportMatch.playTier || reportMatch.tier || p.health.playTier;
        p.health.playBadgeLabel = reportMatch.playBadgeLabel || reportMatch.badgeLabel || p.health.playBadgeLabel;
        p.health.isInGameInjury = Boolean(reportMatch.isInGameInjury);
        p.health.isInGameReturned = Boolean(reportMatch.isInGameReturned);
        if (reportMatch.isInGameInjury || reportMatch.isInGameReturned) {
          p.health.sustainedInLastGame = true;
          if (windowState.week) p.health.sustainedInWeek = Number(windowState.week);
          if (reportMatch.beatComment) {
            p.health.shortComment = reportMatch.beatComment;
            p.health.longComment = reportMatch.beatComment;
          }
          const liveInjLabel = reportMatch.injuryType || p.health.injuryType || 'In-Game Injury';
          const liveFactor = reportMatch.isInGameReturned
            ? `Live in-game update (${liveInjLabel}): Returned to game action`
            : `Live in-game injury update (${liveInjLabel}): ${reportMatch.gameStatus || p.health.status || 'Questionable to Return'}`;
          const prevFactors = Array.isArray(p.health.factors)
            ? p.health.factors.filter(
                f =>
                  !/^off injury report;\s*full active status$/i.test(String(f || '').trim()) &&
                  !/^live in-game (?:injury )?update\b/i.test(String(f || '').trim())
              )
            : [];
          p.health.factors = [liveFactor, ...prevFactors];
        }

        // Ensure latest mid-game injury/return tweet is immediately visible inside the Player Sheet modal!
        if (reportMatch.inGameLatestItem && Array.isArray(p.recentNews)) {
          const item = reportMatch.inGameLatestItem;
          const isReturnedRow = Boolean(reportMatch.isInGameReturned);
          const existingIdx = p.recentNews.findIndex(rn => (item.id && rn.id === item.id) || rn.url === item.url);
          const entryObj = {
            id: item.id,
            type: item.type || 'tweet',
            headline: item.title || item.headline || reportMatch.beatComment,
            fullText: item.fullText || item.title || reportMatch.beatComment,
            isFullTweet: true,
            summary: item.summary || '',
            author: item.author || item.reporterName || teamBeatFallback,
            authorHandle: item.authorHandle || '',
            outletName: item.outletName || teamBeatFallback,
            publishedAt: item.publishedAt || new Date(nowMs).toISOString(),
            url: item.url || activeTeamGd.clubInjuryUrl || `https://www.${activeTeamGd.clubDomain || 'nfl.com'}/team/injury-report/`,
            isBreaking: !isReturnedRow,
            isUrgentBreaking: !isReturnedRow,
            isInGameInjury: !isReturnedRow,
            inGameReturned: isReturnedRow,
            breakingBadge: isReturnedRow ? 'RETURNED TO GAME' : 'LIVE INJURY UPDATE'
          };
          if (existingIdx >= 0) {
            p.recentNews[existingIdx] = { ...p.recentNews[existingIdx], ...entryObj };
          } else {
            p.recentNews.unshift(entryObj);
          }
        }
      } else if (sfModel.officialPosted || sfModel.explicitActiveKeySet?.has(pKey) || windowState.hasKickoffStarted) {
        delete p.health.isHealthyScratch;
        p.health.status = 'Active';
        p.health.playProbabilityPct = Math.max(95, Number(p.health.playProbabilityPct || 95));
        p.health.playTier = 'ACTIVE';
        if (!/full go|in \(active\)/i.test(String(p.health.playBadgeLabel || ''))) {
          p.health.playBadgeLabel = '99% • In (Active)';
        }
        delete p.health.isInGameInjury;
        delete p.health.isInGameReturned;
      }
    }

    synchronizeDepthChartForGameDay(appData);
  }

  // 6. Build Opponent Model + Live In-Game Return Signals + Sync Opponent Health Table, Starters Cleared, Availability Score & Live Injury Card
  if (oh && oppAbbr) {
    if (Array.isArray(oh.injuryReport)) {
      oh._preGameInjuryReport = mergeNonDestructivePreGameRows(oh._preGameInjuryReport, oh.injuryReport);
    }
    if (!Array.isArray(oh._preGameKeyStartersHealthy) && Array.isArray(oh.keyStartersHealthy)) {
      oh._preGameKeyStartersHealthy = oh.keyStartersHealthy.map(s => ({ ...s }));
    }

    const cleanBaseOppReport = oh._preGameInjuryReport || oh.injuryReport || [];
    const cleanBaseOppStarters = oh._preGameKeyStartersHealthy || oh.keyStartersHealthy || [];
    const oppNewsCombined = [
      ...(appData.liveGameDay.oppWireItems || []),
      ...(appData._oppNewsWire || []),
      ...(appData.news?.rawStream || [])
    ];
    const oppActiveSource =
      Array.isArray(oh.activeRoster) && oh.activeRoster.length >= 30
        ? oh.activeRoster
        : [...(oh.activeRoster || []), ...cleanBaseOppStarters, ...cleanBaseOppReport];
    const fullOppPool = [
      ...(oh.activeRoster || []),
      ...cleanBaseOppStarters,
      ...cleanBaseOppReport
    ];

    const oppModel = buildTeamGameDayRosterModel({
      teamAbbr: oppAbbr,
      teamName: oppName,
      activeRosterPlayers: oppActiveSource,
      injuryReport: cleanBaseOppReport,
      irReserve: oh.irReserve || [],
      newsItems: oppNewsCombined,
      liveFeedData: appData.liveGameDay.opp || null,
      livePlayedPlayerIds: appData._liveInGameOppPlayedPlayerIds || [],
      windowState
    });

    const oppInGameSignals = windowState.hasKickoffStarted
      ? extractLiveInGameInjurySignals(
          oppNewsCombined,
          fullOppPool,
          windowState,
          oppModel.inactiveKeySet,
          { liveParticipation: appData._liveInGameOppParticipation || null }
        )
      : { byKey: new Map(), list: [] };
    oppModel.inGameSignals = oppInGameSignals;
    oh.gameDayRoster = oppModel;

    oh.injuryReport = resolveGameDayInjuryRows(cleanBaseOppReport, oppModel, {
      inGameSignals: oppInGameSignals,
      activeRosterPlayers: fullOppPool
    });

    // Update Healthy Key Starters: exclude declared inactives & unresolved injured/in-game-injured starters; set cleared active starters to 99%
    const unresolvedOppSet = new Set(
      oh.injuryReport
        .filter(r => (r.playProbabilityPct ?? 99) < 88)
        .map(r => normalizeLookupName(r.name))
    );
    oh.keyStartersHealthy = cleanBaseOppStarters
      .filter(st => {
        const k = normalizeLookupName(st.name);
        return !oppModel.inactiveKeySet.has(k) && !unresolvedOppSet.has(k);
      })
      .map(st =>
        oppModel.officialPosted || windowState.hasKickoffStarted
          ? {
              ...st,
              gameStatus: 'Active',
              playProbabilityPct: 99,
              playBadgeLabel: '99% • In (Active)'
            }
          : st
      );

    // Enrich live Opponent mid-game injuries for the Matchup tab's live Opponent Injury Update card
    const oppMetaByKey = new Map();
    for (const p of fullOppPool) {
      const k = normalizeLookupName(p.name);
      if (k && !oppMetaByKey.has(k)) oppMetaByKey.set(k, p);
    }
    oh.liveInGameInjuries = oppInGameSignals.list.map(sig => {
      const meta = oppMetaByKey.get(sig.key) || {};
      return {
        name: meta.name || sig.name,
        position: meta.position || sig.position || 'ATH',
        jersey: meta.jersey ?? sig.jersey ?? null,
        headshotUrl: meta.headshotUrl || '',
        espnUrl: meta.espnUrl || buildEspnTeamInjuriesUrl(oppAbbr),
        injuryType: sig.injuryType || 'In-Game Injury',
        state: sig.state,
        playProbabilityPct: sig.probabilityPct,
        playBadgeLabel: sig.badgeLabel,
        publishedAt: sig.publishedAt,
        latestSummary: sig.latestSummary,
        latestItem: sig.latestItem || null
      };
    });

    oh.summary = computeTeamHealthSummary({
      injuryReport: oh.injuryReport,
      irReserve: oh.irReserve || [],
      totalStarters: oh.summary?.totalStarters || 22
    });
  }

  persistGameDayInactivesSnapshot(appData, windowState);
  const afterFingerprint = computeGameDayStateFingerprint(appData);
  return afterFingerprint !== beforeFingerprint;
}

function normPlayerNameKey(s = '') {
  return canonicalInjuryPlayerKey(s);
}

function normalizeTeamAbbrClient(abbr = '') {
  const clean = String(abbr || '').toUpperCase().trim();
  if (!clean || clean === 'TBD' || clean === 'BYE') return clean;
  return normalizeAnyTeamAbbr(clean) || clean;
}

function extractBodyPartSafe(shortComment = '') {
  const clean = String(shortComment || '').replace(/[’‘]/g, "'").trim();
  if (!clean) return '';
  const m = clean.match(/^(?:[A-Z][A-Za-z'. -]{1,36})\s+\(([a-zA-Z /,-]{3,28})\)/);
  if (!m) return '';
  const cand = m[1].trim();
  if (
    /\b(?:solo|tackle|yard|target|catch|carry|touchdown|sack|int|fumble|pat|attempt|questionable|doubtful|out|active|inactive|day[- ]to[- ]day|week[- ]to[- ]week|pup|ir|nfi|qb|rb|fb|wr|te|ol|ot|og|dl|de|dt|nt|edge|lb|ilb|olb|mlb|cb|db|fs|ss|ls|pk)\b/i.test(
      cand
    )
  ) {
    return '';
  }
  return extractInjuryBodyPartFromProse(`(${cand})`, '') || '';
}

const KNOWN_ESPN_STALE_GHOST_KEYS = new Set([
  'bretttoth',
  'vincentanthony',
  'vincentanthonyjr'
]);

/**
 * Reconciles ESPN's live 49ers Roster (`teams/25/roster`) and Depth Chart (`teams/25/depthcharts`)
 * directly in the browser so newly traded, claimed, or signed 49ers players (and newly assigned jersey numbers)
 * appear immediately in `appData.roster` and `appData.depthChart` even before the next static data build.
 */
export function reconcileLiveEspnSfRosterAndDepthChart(
  appData,
  sfRosterRaw = null,
  sfDepthRaw = null,
  combinedEspnArticles = []
) {
  if (!appData?.roster || !Array.isArray(appData.roster.players)) return false;
  let changed = false;
  let bucketChanged = false;

  const depthChartIds = new Set();
  for (const dc of sfDepthRaw?.depthchart || []) {
    for (const posObj of Object.values(dc.positions || {})) {
      for (const ath of posObj?.athletes || []) {
        if (ath?.id) depthChartIds.add(String(ath.id));
      }
    }
  }

  const players = appData.roster.players;
  const txSeasonYrForRoster = Number(appData?.meta?.seasonYear || 2026);
  const txPlacementMapForRoster = extractIrPlacementMapFromLedger(appData?.roster?.transactions || [], {
    rosterPlayers: players,
    seasonYear: txSeasonYrForRoster
  });
  const byId = new Map(players.map(p => [String(p.id), p]));
  const byNorm = new Map(players.map(p => [normPlayerNameKey(p.name), p]));
  const excludedGhostIdSet = new Set(
    (Array.isArray(appData.roster.excludedGhostIds) ? appData.roster.excludedGhostIds : []).map(id => String(id))
  );
  const combinedNewsHayLower = (Array.isArray(combinedEspnArticles) ? combinedEspnArticles : [])
    .filter(art => art && !art.premium)
    .map(art => `${art.headline || ''} ${art.description || ''}`)
    .join(' ')
    .toLowerCase();

  if (Array.isArray(sfRosterRaw?.athletes) && sfRosterRaw.athletes.length > 0) {
    for (const grp of sfRosterRaw.athletes) {
      const gKey = String(grp.position || '');
      const espnDefaultBucket =
        gKey === 'injuredReserveOrOut'
          ? 'ir'
          : gKey === 'practiceSquad'
            ? 'practice_squad'
            : gKey === 'suspended'
              ? 'suspended'
              : 'active';

      for (const ath of grp.items || []) {
        const espnId = String(ath.id || '').trim();
        const fullName = String(ath.fullName || ath.displayName || '').trim();
        const nk = normPlayerNameKey(fullName);
        if (!espnId || !fullName || !nk) continue;
        if (KNOWN_ESPN_STALE_GHOST_KEYS.has(nk)) continue;

        const inlineInj = ath.injuries?.[0] || null;
        const injProbe = `${inlineInj?.shortComment || ''} ${inlineInj?.longComment || ''}`;
        if (/\breleased\b[\s\S]{0,45}\bfrom\s+(?:injured\s+reserve|the\s+practice\s+squad)\s+with\s+an\s+injury\s+settlement/i.test(injProbe)) {
          continue;
        }

        const existing = byId.get(espnId) || byNorm.get(nk) || null;
        if (existing) {
          if (
            (existing.jersey === null || existing.jersey === undefined || existing.jersey === '') &&
            ath.jersey !== undefined &&
            ath.jersey !== null &&
            ath.jersey !== ''
          ) {
            existing.jersey = Number(ath.jersey);
            changed = true;
          }
          if (!existing.headshotUrl && ath.headshot?.href) {
            const hs = String(ath.headshot.href);
            existing.headshotUrl = hs.startsWith('http://') ? `https://${hs.slice(7)}` : hs;
            changed = true;
          }
          // Stamp live ESPN authoritative roster bucket & sync time so prose-based IR heuristics can never contradict ESPN active-53 truth
          existing._liveEspnRosterBucket = espnDefaultBucket;
          existing._liveEspnRosterSyncedAtMs = Date.now();
          // Live roster-bucket transitions (e.g., active -> IR placement, practice_squad -> active promotion, IR -> active activation)
          const prevBucket = existing.rosterBucket || 'active';
          if (prevBucket === 'active' && espnDefaultBucket === 'ir' && existing.health) {
            const scheduleArr = appData?.scheduleMatchup?.schedule || [];
            const curWkNum = Number(
              appData?.health?.week || appData?.scheduleMatchup?.upcomingMatchup?.week || appData?.meta?.currentWeek || 1
            );
            const byeWkNum = Number(appData?.health?.byeWeek || 8);
            const seasonYr = Number(appData?.meta?.seasonYear || 2026);
            const txInfo = lookupAuthoritativeIrPlacement(existing.name, existing.id, txPlacementMapForRoster);
            const txPlacedIso = txInfo?.placedOnIrDate || null;
            const rawInlineDate = inlineInj?.date || '';
            const inlineDateMs = rawInlineDate ? Date.parse(rawInlineDate) : NaN;
            const seasonFloorMs = Date.UTC(seasonYr, 7, 1);
            const validInlineIso =
              Number.isFinite(inlineDateMs) && inlineDateMs >= seasonFloorMs
                ? new Date(inlineDateMs).toISOString()
                : null;
            // Prioritize authoritative official transactions -> authentic ESPN in-season inline date.
            // NEVER fabricate `new Date().toISOString()` as a fake IR placement date (which poisoned
            // both 4-game IR progress and the recent-IR Injury Report window when static JSON lagged >10d!).
            const placedIso = txPlacedIso || existing.health.irPlacedDateIso || validInlineIso || null;
            const irNote = pickMeaningfulInjuryComment(
              inlineInj?.longComment,
              inlineInj?.shortComment,
              existing.health.longComment,
              existing.health.shortComment
            );
            const irClass = classifyIrAndReserveTimeline({
              playerName: existing.name,
              statusRaw: inlineInj?.status || 'Injured Reserve',
              fantasyStatusAbbr: inlineInj?.details?.fantasyStatus?.abbreviation || 'IR',
              injuryType: inlineInj?.details?.type || existing.health.injuryType || 'Undisclosed',
              returnDateIso: inlineInj?.details?.returnDate || null,
              placedDateIso: placedIso,
              txPlacedDateIso: txPlacedIso,
              designatedDateIso: txInfo?.designatedToReturnDate || null,
              beatNote: irNote,
              isDesignatedToReturnOpen: Boolean(txInfo?.designatedToReturnOpen),
              isActivated: false,
              currentWeek: curWkNum,
              byeWeek: byeWkNum,
              seasonYear: seasonYr,
              scheduleEvents: scheduleArr
            });
            existing.rosterBucket = 'ir';
            existing.health.status = irClass.status;
            existing.health.injuryType = irClass.injuryType || existing.health.injuryType || 'Undisclosed';
            existing.health.isSeasonEnding = Boolean(irClass.isSeasonEnding);
            existing.health.isPracticeWindowOpen = Boolean(irClass.isPracticeWindowOpen);
            existing.health.isPracticeWindowExpected = false;
            existing.health.isIrReturnQuestionable = false;
            existing.health.irPlacedDateIso = irClass.irPlacedDateIso || txPlacedIso || null;
            existing.health._irDateSource = txPlacedIso ? 'tx' : validInlineIso ? 'espn_inline' : 'unknown';
            existing.health.placedBeforeWeek =
              irClass.placedBeforeWeek ?? (placedIso ? curWkNum : null);
            existing.health.earliestEligibleWeek = irClass.earliestEligibleWeek ?? null;
            existing.health.projectedReturnWeek = irClass.projectedReturnWeek;
            existing.health.byeWeekNote = irClass.byeWeekNote;
            existing.health.irBeatNote = irClass.beatNote || irNote;
            existing.health.wed = '-';
            existing.health.thu = '-';
            existing.health.fri = '-';
            existing.health.playProbabilityPct = 0;
            existing.health.playTier = 'OUT';
            existing.health.playBadgeLabel = existing.health.isSeasonEnding ? '0% • Out for Season' : '0% • IR';
            existing.health.factors = [
              existing.health.isSeasonEnding
                ? 'Season-ending Injured Reserve — ineligible to return this season'
                : 'Placed on Injured Reserve — must miss at least 4 games before 21-day practice window can open'
            ];
            const recentEval = evaluateRecentIrInjuryReportWindow({
              rosterBucket: 'ir',
              status: existing.health.status,
              fantasyStatusAbbr: existing.health.fantasyStatusAbbr || 'IR',
              isPracticeWindowOpen: Boolean(existing.health.isPracticeWindowOpen),
              irPlacedDateIso: existing.health.irPlacedDateIso,
              placedBeforeWeek: existing.health.placedBeforeWeek,
              schedule: scheduleArr,
              currentWeek: curWkNum,
              seasonConcluded: Boolean(appData?.scheduleMatchup?.upcomingMatchup?.seasonConcluded)
            });
            existing.health.isRecentIrPlacement = recentEval.shouldStayOnReport;
            existing.health.isOnPracticeReport = recentEval.shouldStayOnReport;
            changed = true;
            bucketChanged = true;
          } else if (prevBucket === 'practice_squad' && espnDefaultBucket === 'active' && existing.health) {
            existing.rosterBucket = 'active';
            if (/practice\s*squad/i.test(String(existing.health.status || ''))) {
              existing.health.status = 'Active';
              existing.health.playProbabilityPct = 95;
              existing.health.playTier = 'ACTIVE';
              existing.health.playBadgeLabel = '95% • Full Go';
              existing.health.factors = ['Promoted to 53-man active roster'];
            }
            changed = true;
            bucketChanged = true;
          } else if (prevBucket === 'ir' && espnDefaultBucket === 'active' && !existing.health?.isSeasonEnding && existing.health) {
            existing.rosterBucket = 'active';
            existing.health.isPracticeWindowOpen = false;
            existing.health.isPracticeWindowExpected = false;
            existing.health.isIrReturnQuestionable = false;
            existing.health.isRecentIrPlacement = false;
            if (/injured\s+reserve|\bir\b|pup/i.test(String(existing.health.status || ''))) {
              existing.health.status = 'Active';
              existing.health.isOnPracticeReport = false;
              existing.health.playProbabilityPct = 95;
              existing.health.playTier = 'ACTIVE';
              existing.health.playBadgeLabel = '95% • Full Go';
              existing.health.factors = ['Activated from Injured Reserve onto 53-man active roster'];
            }
            changed = true;
            bucketChanged = true;
          }
          continue;
        }

        // Only auto-inject newly added players who are corroborated on the live Depth Chart or breaking news
        // (prevents retired/stale ESPN active ghosts like 2022 RB Justin Jackson from resurrecting in-browser)
        const onLiveDepth = depthChartIds.has(espnId);
        const mentionedInLiveNews = fullName.length >= 5 && combinedNewsHayLower.includes(fullName.toLowerCase());
        if (excludedGhostIdSet.has(espnId) && !onLiveDepth && !mentionedInLiveNews) {
          continue;
        }
        if (espnDefaultBucket !== 'active' && !onLiveDepth) {
          continue;
        }
        if (players.length >= 40 && !onLiveDepth && !mentionedInLiveNews) {
          continue;
        }

        const posAbbr = ath.position?.abbreviation || 'ATH';
        const unit = classifyRosterUnit(
          posAbbr,
          gKey === 'defense' ? 'Defense' : gKey === 'specialTeam' ? 'Special Teams' : 'Offense'
        );
        const rawHs =
          ath.headshot?.href ||
          (/^\d+$/.test(espnId) ? `https://a.espncdn.com/i/headshots/nfl/players/full/${espnId}.png` : '');
        const headshotUrl = rawHs.startsWith('http://') ? `https://${rawHs.slice(7)}` : rawHs;
        const jersey =
          ath.jersey !== undefined && ath.jersey !== null && ath.jersey !== '' ? Number(ath.jersey) : null;
        const expYears = Number.isFinite(Number(ath.experience?.years)) ? Number(ath.experience.years) : null;

        // Enrich from league-wide `peerDirectory` and `positionalLeaderboards` when present
        let peerUid = null;
        let peerEntry = null;
        const peerDir = appData.roster.peerDirectory || {};
        for (const [uidKey, pMeta] of Object.entries(peerDir)) {
          if (
            (pMeta?.espnUrl && String(pMeta.espnUrl).includes(`/id/${espnId}`)) ||
            normPlayerNameKey(pMeta?.name || '') === nk
          ) {
            peerUid = uidKey;
            peerEntry = pMeta;
            break;
          }
        }
        const activeTeamRos = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
        if (peerEntry) {
          peerEntry.team = activeTeamRos.abbr;
          peerEntry.sfPlayerId = espnId;
        }

        const gsisId = peerUid && /^\d{2}-\d{7}$/.test(peerUid) ? peerUid : null;
        const pfrUrl = peerEntry?.pfrUrl || null;
        const pfrIdMatch = pfrUrl ? String(pfrUrl).match(/\/players\/[A-Z]\/([A-Za-z0-9]+)\.htm/) : null;
        const pfrId = pfrIdMatch ? pfrIdMatch[1] : null;
        const espnUrl = buildEspnPlayerUrl(espnId, fullName);
        const slugName = fullName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '');
        const otcUrl = `https://overthecap.com/salary-cap/${activeTeamRos.otcSlug}`;

        const playProb = computePlayerPlayProbability({
          name: fullName,
          position: posAbbr,
          experienceYears: expYears,
          snapPct: 65,
          rosterBucket: 'active',
          gameStatus: inlineInj?.status || 'Active'
        });

        const matchedNews = (combinedEspnArticles || [])
          .filter(art => {
            if (art?.premium) return false;
            const hay = `${art?.headline || ''} ${art?.description || ''}`.toLowerCase();
            return hay.includes(fullName.toLowerCase());
          })
          .slice(0, 3)
          .map(art => ({
            headline: cleanSensationalistText(art.headline || ''),
            summary: cleanSensationalistText(art.description || ''),
            publishedAt: art.published || new Date().toISOString(),
            imageUrl: art.images?.[0]?.url
              ? String(art.images[0].url).replace(/^http:\/\//i, 'https://')
              : '',
            url: sanitizeExternalUrl(
              art.links?.web?.href,
              `https://www.espn.com/nfl/team/_/name/${activeTeamRos.espnAbbr}/${activeTeamRos.otcSlug}`
            )
          }));

        const newPlayer = {
          id: espnId,
          gsisId,
          pfrId,
          otcId: null,
          otcSlug: slugName,
          otcUrl,
          espnUrl,
          pfrUrl,
          name: fullName,
          shortName: ath.shortName || fullName,
          jersey,
          position: posAbbr,
          unit,
          rosterBucket: 'active',
          age: ath.age || null,
          displayHeight: ath.displayHeight || '',
          displayWeight: ath.displayWeight || (ath.weight ? `${ath.weight} lbs` : ''),
          experienceYears: expYears ?? 0,
          college: ath.college?.name || 'NFL',
          draftInfo: ath.displayDraft || 'NFL Veteran',
          headshotUrl,
          capHit2026: 0,
          contractsByYear: {},
          snapSummary: {
            gamesLogged: peerEntry?.pfrGames || 0,
            offenseSnaps: 0,
            offenseSnapPct: unit === 'Offense' ? 65 : 0,
            defenseSnaps: 0,
            defenseSnapPct: unit === 'Defense' ? 65 : 0,
            stSnaps: 0,
            stSnapPct: unit === 'Special Teams' ? 50 : 0
          },
          primarySnapPct: 65,
          stats2026: null,
          careerSeasons: [],
          nextGenStats: null,
          pfrAdvStats: null,
          publicEfficiencyNote: null,
          spiderProfile: {
            positionGroup: posAbbr,
            compositeRas: 7.5,
            axes: [
              { label: 'Speed', percentile: 75 },
              { label: 'Explosion', percentile: 75 },
              { label: 'Agility', percentile: 78 },
              { label: 'Size', percentile: 74 },
              { label: 'Strength', percentile: 72 }
            ]
          },
          health: {
            status: inlineInj?.status && inlineInj.status !== 'Active' ? inlineInj.status : 'Active',
            injuryType: inlineInj?.details?.type || '',
            returnDate: null,
            isSeasonEnding: false,
            isPracticeWindowOpen: false,
            placedBeforeWeek: null,
            earliestEligibleWeek: null,
            projectedReturnWeek: null,
            byeWeekNote: null,
            irBeatNote: null,
            fantasyStatusAbbr: '',
            isIrReturnQuestionable: false,
            isOnPracticeReport: false,
            wed: '-',
            thu: '-',
            fri: '-',
            shortComment: '',
            longComment: '',
            playProbabilityPct: playProb.probabilityPct,
            playTier: playProb.tier,
            playBadgeLabel: playProb.badgeLabel,
            factors: playProb.factors,
            archetypeNote: playProb.priorUsed?.archetypeNote || '',
            weeklyHistory2026: []
          },
          recentNews: matchedNews
        };

        players.push(newPlayer);
        byId.set(espnId, newPlayer);
        byNorm.set(nk, newPlayer);
        changed = true;
      }
    }
  }

  if (changed) {
    players.sort((a, b) => a.name.localeCompare(b.name));
    appData.roster.count = players.length;
  }

  if (bucketChanged && appData.health && !appData.health.gameDayRoster?.isActive) {
    appData.health.practiceReport = players
      .filter(p => p.health?.isOnPracticeReport)
      .sort((a, b) => (a.health.playProbabilityPct ?? 99) - (b.health.playProbabilityPct ?? 99) || (b.capHit2026 || 0) - (a.capHit2026 || 0))
      .map(p => ({
        playerId: p.id,
        name: p.name,
        position: p.position,
        jersey: p.jersey,
        headshotUrl: p.headshotUrl || '',
        rosterBucket: p.rosterBucket || 'active',
        isIrReturnWindow: p.rosterBucket === 'ir' && Boolean(p.health.isPracticeWindowOpen),
        isRecentIrPlacement: p.rosterBucket === 'ir' && Boolean(p.health.isRecentIrPlacement),
        ...(p.health.irPlacedDateIso ? { irPlacedDateIso: p.health.irPlacedDateIso } : {}),
        ...(p.health.placedBeforeWeek != null ? { placedBeforeWeek: p.health.placedBeforeWeek } : {}),
        wed: p.health.wed || '-',
        thu: p.health.thu || '-',
        fri: p.health.fri || '-',
        injuryType: p.health.injuryType || 'Undisclosed',
        gameStatus: p.health.status,
        playProbabilityPct: p.health.playProbabilityPct,
        playBadgeLabel: p.health.playBadgeLabel,
        archetypeNote: p.health.archetypeNote || '',
        factors: p.health.factors || [],
        beatComment: pickMeaningfulInjuryComment(p.health.longComment, p.health.shortComment, p.health.irBeatNote)
      }));
    if (Array.isArray(appData.health.irAndReserveTracker)) {
      appData.health.irAndReserveTracker = rankAppDataIrTrackerEntries(
        players
          .filter(p => p.rosterBucket === 'ir' || p.rosterBucket === 'suspended')
          .map(p => ({
            playerId: p.id,
            name: p.name,
            position: p.position,
            jersey: p.jersey,
            headshotUrl: p.headshotUrl || '',
            injuryType: p.health.injuryType || 'Undisclosed',
            status: p.health.isIrReturnQuestionable
              ? 'IR — 21-Day Window Open (Questionable)'
              : p.health.status || 'Injured Reserve',
            isSeasonEnding: Boolean(p.health.isSeasonEnding),
            isPracticeWindowOpen: Boolean(p.health.isPracticeWindowOpen),
            isPracticeWindowExpected: Boolean(p.health.isPracticeWindowExpected),
            isRecentIrPlacement: Boolean(p.health.isRecentIrPlacement),
            ...(p.health.irPlacedDateIso ? { irPlacedDateIso: p.health.irPlacedDateIso } : {}),
            wed: p.health.wed || '-',
            thu: p.health.thu || '-',
            fri: p.health.fri || '-',
            placedBeforeWeek: p.health.placedBeforeWeek ?? 1,
            earliestEligibleWeek: p.health.earliestEligibleWeek ?? null,
            projectedReturnWeek: p.health.projectedReturnWeek || 'TBD',
            byeWeekNote: p.health.byeWeekNote || '4-game NFL minimum requirement',
            playProbabilityPct: p.health.playProbabilityPct ?? 0,
            playBadgeLabel:
              p.health.playBadgeLabel ||
              (p.health.isSeasonEnding
                ? '0% • Out for Season'
                : p.rosterBucket === 'suspended'
                  ? '0% • Suspended'
                  : '0% • IR'),
            beatNote: pickMeaningfulInjuryComment(p.health.irBeatNote, p.health.longComment, p.health.shortComment)
          })),
        appData
      );
    }
  }

  // Sync any newly added active players into `appData.depthChart.units` if present on ESPN's live depth chart
  if (Array.isArray(sfDepthRaw?.depthchart) && Array.isArray(appData.depthChart?.units)) {
    for (const dc of sfDepthRaw.depthchart) {
      const targetUnit = appData.depthChart.units.find(
        u =>
          String(u.id) === String(dc.id) ||
          (/\b(?:3WR|offense|2WR)\b/i.test(String(dc.name || '')) && String(u.unitName || '').includes('Offense')) ||
          (/\b(?:4-3|3-4|defense|nickel)\b/i.test(String(dc.name || '')) && String(u.unitName || '').includes('Defense'))
      );
      if (!targetUnit || !Array.isArray(targetUnit.rows)) continue;

      for (const [slotKey, posObj] of Object.entries(dc.positions || {})) {
        const row = targetUnit.rows.find(r => r.slotKey === slotKey);
        if (!row || !Array.isArray(row.baselineChain)) continue;
        const existingRowIds = new Set(row.baselineChain.map(c => String(c.playerId)));

        for (const ath of posObj?.athletes || []) {
          const matched =
            byId.get(String(ath.id || '')) || byNorm.get(normPlayerNameKey(ath.displayName || ''));
          if (!matched || existingRowIds.has(String(matched.id))) continue;
          const prob = matched.health?.playProbabilityPct ?? 95;
          const isAvailable =
            prob >= 40 && (matched.rosterBucket === 'active' || Boolean(matched.health?.isIrReturnQuestionable));
          const entry = {
            playerId: matched.id,
            name: matched.name,
            jersey: matched.jersey ?? null,
            headshotUrl: matched.headshotUrl || '',
            baselineRank: row.baselineChain.length + 1,
            playProbabilityPct: prob,
            statusBadge: matched.health?.playBadgeLabel || '95% • Full Go',
            isAvailable
          };
          row.baselineChain.push(entry);
          row.projectedActiveChain = [
            ...row.baselineChain.filter(x => x.isAvailable),
            ...row.baselineChain.filter(x => !x.isAvailable).map(x => ({ ...x, demotedDueToInjury: true }))
          ];
          row.starterPromoted =
            row.baselineChain.length > 1 &&
            row.projectedActiveChain[0]?.playerId !== row.baselineChain[0]?.playerId;
          existingRowIds.add(String(matched.id));
          changed = true;
        }
      }
    }
  }

  return changed;
}

/**
 * Zero-server real-time client hydration directly from CORS-enabled ESPN NFL APIs
 * (`site.api.espn.com` + `site.web.api.espn.com`). Automatically updates standings,
 * live game state & scores, week rollover (`upcomingMatchup` + Pickcenter odds), 49ers live
 * roster & depth chart additions, 49ers & opponent injury play probabilities, 10,000-run
 * Monte Carlo playoff odds, and ESPN beat articles.
 */
const cachedOfficialInjuryHtmlByTeam = new Map();

/**
 * Fetches the official weekly NFL injury report for ANY of the 32 teams (and its upcoming opponent).
 * - In browsers with our unified Edge Worker: calls `/api/injury-report` (3-min edge-cached JSON from
 *   NFL.com league-wide GSIS + optional nflverse body-part enrichment; 0 KV writes, ~1-2 KB response).
 * - On hosted production origins if the Worker fails/is absent: falls back to `nfl.com/injuries/league/...`
 *   (which serves `Access-Control-Allow-Origin: *` and SSR HTML tables for all 32 teams).
 * - Never stalls production browsers on broken client-rendered club `/team/injury-report/` HTML (no SSR `<table>`).
 * - In non-browser Node/unit-test runtimes: preserves direct `buildOfficialClubInjuryReportUrls` fetching.
 */
async function fetchOfficialInjuryReportHtmlClient(
  nowMs = Date.now(),
  teamInput = null,
  {
    week = null,
    season = 2026,
    seasonType = 'REG',
    oppAbbr = '',
    oppName = '',
    edgeApiBase = '',
    forceRefresh = false
  } = {}
) {
  const activeTeam = resolveTeamConfig(teamInput || getActiveTeamConfig());
  const wkNum = Number(week) || 0;
  const seasonYr = Number(season) || 2026;
  const st = String(seasonType || 'REG').trim().toUpperCase();
  const oppKey = normalizeTeamAbbrClient(oppAbbr || '') || '';
  const cacheKey = `${activeTeam.abbr}:${oppKey}:${seasonYr}:${st}:${wkNum || 'default'}`;
  const cached = cachedOfficialInjuryHtmlByTeam.get(cacheKey);
  if (!forceRefresh && cached && cached.value && nowMs - cached.fetchedAtMs < 45_000) {
    return cached.value;
  }

  const isBrowser = typeof window !== 'undefined';
  if (wkNum > 0 && edgeApiBase && /^https?:\/\//i.test(edgeApiBase)) {
    try {
      const qs = new URLSearchParams({
        season: String(seasonYr),
        week: String(wkNum),
        seasonType: st,
        team: activeTeam.abbr
      });
      if (oppKey) qs.set('opp', oppKey);
      const res = await fetchSingleWithTimeout(`${edgeApiBase}/api/injury-report?${qs.toString()}`, { cache: 'no-store' }, 5500);
      if (res?.ok) {
        const payload = await parseJsonSafeResponse(res);
        if (payload?.ok && payload?.teams && typeof payload.teams === 'object') {
          const val = { kind: 'league_json', payload, week: wkNum, seasonType: st };
          cachedOfficialInjuryHtmlByTeam.set(cacheKey, { value: val, fetchedAtMs: nowMs });
          return val;
        }
      }
    } catch {
      // Fall through cleanly
    }
  }

  if (isBrowser) {
    if (wkNum > 0 && isProductionHostedOrigin()) {
      try {
        const nflWeekSeg =
          st === 'POST' ? `POST${wkNum > 18 ? wkNum - 18 : wkNum}` : st === 'PRE' ? `PRE${wkNum}` : `REG${wkNum}`;
        const res = await fetchSingleWithTimeout(
          `https://www.nfl.com/injuries/league/${seasonYr}/${nflWeekSeg}`,
          { cache: 'no-store' },
          4000
        );
        if (res?.ok && typeof res.text === 'function') {
          const html = await res.text();
          if (typeof html === 'string' && html.includes('d3-o-section-sub-title')) {
            const val = { kind: 'nfl_html', html, week: wkNum, seasonType: st };
            cachedOfficialInjuryHtmlByTeam.set(cacheKey, { value: val, fetchedAtMs: nowMs });
            return val;
          }
        }
      } catch {
        // Ignore offline / network failures cleanly
      }
    }
    return '';
  }

  const candidateUrls = buildOfficialClubInjuryReportUrls(activeTeam.clubInjuryUrl, {
    week: wkNum || null,
    seasonType: st
  });
  let fallbackHtml = '';
  for (const url of candidateUrls) {
    try {
      const res = await fetchSingleWithTimeout(url, { cache: 'no-store' }, 6500);
      if (!res?.ok || typeof res.text !== 'function') continue;
      const html = await res.text();
      if (typeof html !== 'string' || !html.includes('<table')) continue;
      if (!fallbackHtml) fallbackHtml = html;
      if (!oppName) {
        cachedOfficialInjuryHtmlByTeam.set(cacheKey, { value: html, fetchedAtMs: nowMs });
        return html;
      }
      const parsed = parseOfficialClubInjuryReportHtml(html, oppName, activeTeam);
      if (parsed.reportMatchesCurrentOpponent && (parsed.hasSfReport || parsed.hasOppReport)) {
        cachedOfficialInjuryHtmlByTeam.set(cacheKey, { value: html, fetchedAtMs: nowMs });
        return html;
      }
    } catch {
      // Ignore offline / mock fetch environments cleanly
    }
  }
  if (fallbackHtml) {
    cachedOfficialInjuryHtmlByTeam.set(cacheKey, { value: fallbackHtml, fetchedAtMs: nowMs });
    return fallbackHtml;
  }
  return '';
}

function parseOfficialInjuryReportPayloadClient(
  rawPayload,
  { teamInput = null, oppAbbr = '', oppName = '', kickoffIso = '', expectedWeek = null, nowMs = Date.now() } = {}
) {
  if (!rawPayload) return null;
  if (typeof rawPayload === 'string') {
    return parseOfficialClubInjuryReportHtml(rawPayload, oppName, teamInput);
  }
  if (typeof rawPayload === 'object') {
    if (expectedWeek && rawPayload.week && Number(rawPayload.week) !== Number(expectedWeek)) {
      return {
        hasSfReport: false,
        hasOppReport: false,
        hasSfGameDesignations: false,
        hasOppGameDesignations: false,
        reportMatchesCurrentOpponent: false,
        sfByKey: new Map(),
        oppByKey: new Map()
      };
    }
    if (rawPayload.kind === 'league_json') {
      return buildOfficialInjuryReportFromLeaguePayload(rawPayload.payload, {
        teamInput,
        oppAbbr,
        oppName,
        kickoffIso,
        nowMs
      });
    }
    if (rawPayload.kind === 'nfl_html') {
      return buildOfficialInjuryReportFromLeaguePayload(parseNflComLeagueInjuryReportHtml(rawPayload.html), {
        teamInput,
        oppAbbr,
        oppName,
        kickoffIso,
        nowMs
      });
    }
  }
  return null;
}

function extractTeamInjuriesFromEspnPayload(payload, { isSf = false, oppAbbr = '', oppName = '', activeTeam = null } = {}) {
  if (!payload || !Array.isArray(payload.injuries)) return null;
  const teamCfg = resolveTeamConfig(activeTeam || getActiveTeamConfig());
  const espnIdStr = String(teamCfg.espnId);
  const nickRe = new RegExp(teamCfg.nickname, 'i');
  // Shape 1: Live per-team `?team=<slug|id>` response (`{ team: {...}, injuries: [athleteItem, ...] }`)
  const firstEntry = payload.injuries[0];
  const isPerTeamShape =
    Boolean(payload.team) ||
    payload.injuries.length === 0 ||
    (firstEntry && !Array.isArray(firstEntry.injuries) && Boolean(firstEntry.athlete || firstEntry.status || firstEntry.shortComment));
  if (isPerTeamShape) {
    if (payload.team) {
      const teamAbbr = normalizeTeamAbbrClient(payload.team.abbreviation || '');
      const teamIdStr = String(payload.team.id || '');
      const teamDisp = String(payload.team.displayName || '');
      if (isSf) {
        if (teamIdStr && teamIdStr !== espnIdStr && teamAbbr && teamAbbr !== teamCfg.abbr && !nickRe.test(teamDisp)) {
          return null;
        }
      } else if (oppAbbr) {
        if (teamAbbr && teamAbbr !== oppAbbr && (!oppName || teamDisp !== oppName)) {
          return null;
        }
      }
    }
    return { injuries: payload.injuries };
  }
  // Shape 2: Legacy / test-mock 32-team response (`{ injuries: [{ id: '25', displayName: 'San Francisco 49ers', injuries: [...] }] }`)
  if (isSf) {
    return (
      payload.injuries.find(t => String(t?.id) === espnIdStr || nickRe.test(t?.displayName || '')) || null
    );
  }
  if (!oppAbbr) return null;
  return (
    payload.injuries.find(t => {
      const sampleAbbr = normalizeTeamAbbrClient(t?.injuries?.[0]?.athlete?.team?.abbreviation || '');
      return sampleAbbr === oppAbbr || Boolean(oppName && t?.displayName === oppName);
    }) || null
  );
}

export function resolveLiveFranchiseHistoryForOpponent(
  existingHistory = null,
  {
    teamAbbr = 'SF',
    teamNickname = '',
    oppAbbr = '',
    oppShortName = '',
    scheduleGames = [],
    pfrQueryUrl = '',
    keepExistingGames = false
  } = {}
) {
  const normTeam = normalizeTeamAbbrClient(teamAbbr || 'SF');
  const normOpp = normalizeTeamAbbrClient(oppAbbr || '');
  const byOpponent =
    existingHistory?.byOpponent && typeof existingHistory.byOpponent === 'object' ? existingHistory.byOpponent : null;
  const cachedOpp = normOpp && byOpponent ? byOpponent[normOpp] : null;
  const baseGames = Array.isArray(cachedOpp?.recentGames)
    ? cachedOpp.recentGames
    : keepExistingGames && Array.isArray(existingHistory?.recentGames)
      ? existingHistory.recentGames
      : [];

  const fallbackPfrUrl = buildPfrHeadToHeadUrl(normTeam, normOpp);
  const resolvedPfrUrl =
    sanitizeExternalUrl(pfrQueryUrl || cachedOpp?.pfrQueryUrl || existingHistory?.pfrQueryUrl, fallbackPfrUrl) ||
    fallbackPfrUrl;
  const byDate = new Map();
  for (const g of baseGames) {
    if (!g || !g.date) continue;
    byDate.set(String(g.date), { ...g });
  }

  for (const sg of scheduleGames || []) {
    if (!sg || !sg.completed || sg.isByeWeek) continue;
    if (String(sg.seasonType || 'REG').toUpperCase() === 'PRE') continue;
    const sgOpp = normalizeTeamAbbrClient(sg.opponent?.abbr || '');
    if (!normOpp || sgOpp !== normOpp) continue;
    const teamPts = Number(sg.sfScore);
    const oppPts = Number(sg.oppScore);
    if (!Number.isFinite(teamPts) || !Number.isFinite(oppPts)) continue;
    const dateStr = String(sg.dateIso || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || byDate.has(dateStr)) continue;
    const tied = teamPts === oppPts;
    const teamWon = teamPts > oppPts;
    const espnId = sg.id && /^\d{6,}$/.test(String(sg.id).trim()) ? String(sg.id).trim() : '';
    byDate.set(dateStr, {
      season: Number(sg.season) || Number(dateStr.slice(0, 4)),
      date: dateStr,
      venue: sg.neutralSite ? 'Neutral' : sg.homeAway === 'home' ? 'Home' : 'Away',
      scoreDisplay: `${normTeam} ${teamPts}, ${normOpp} ${oppPts}`,
      sfWon: teamWon,
      tied,
      result: tied ? 'T' : teamWon ? 'W' : 'L',
      overtime: /\bOT\b/i.test(String(sg.statusDetail || '')),
      boxscoreUrl: sg.gameUrl || (espnId ? `https://www.espn.com/nfl/game/_/gameId/${espnId}` : resolvedPfrUrl)
    });
  }

  const recentGames = [...byDate.values()]
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
    .slice(0, 8);

  let wins = 0;
  let losses = 0;
  let ties = 0;
  for (const g of recentGames) {
    if (g.tied || g.result === 'T') ties += 1;
    else if (g.sfWon || g.result === 'W') wins += 1;
    else losses += 1;
  }
  const recentRecord =
    recentGames.length > 0
      ? `${ties > 0 ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`} in last ${recentGames.length} meeting${recentGames.length === 1 ? '' : 's'}`
      : '';

  const last = recentGames[0] || null;
  const lastMeetingNote = last
    ? `Most recent meeting (${last.date}): ${
        last.tied || last.result === 'T'
          ? `Tied ${last.scoreDisplay}`
          : last.sfWon || last.result === 'W'
            ? `${normTeam} won ${last.scoreDisplay}`
            : `${normOpp} won ${last.scoreDisplay}`
      }${last.overtime ? ' in OT' : ''} (${last.venue}).`
    : cachedOpp?.lastMeetingNote || 'First recent meeting on the current schedule cycle.';

  return {
    ...(existingHistory || {}),
    allTimeRecord: cachedOpp?.allTimeRecord || `${teamNickname || normTeam} vs. ${oppShortName || normOpp || 'Opponent'}`,
    recentRecord,
    lastMeetingNote,
    pfrQueryUrl: resolvedPfrUrl,
    recentGames,
    ...(byOpponent ? { byOpponent } : {})
  };
}

/**
 * Synchronizes `seedPathCards` (headline %, projected wins, Wild Card %) and `rootingLeverage`
 * immediately after `baselineSimulation` is recomputed on the client so Playoff Odds, Seeding
 * Scenarios, Standings, and Rooting Guide marginal `+X.X%` gains are 100% mutually consistent.
 */
export function syncPlayoffDerivedViewsAfterResim(
  playoffPicture,
  simIn,
  freshMc,
  activeTeam,
  { reselectGames = false } = {}
) {
  if (!playoffPicture || !freshMc?.sfOdds) return;
  const sf = freshMc.teamOdds || freshMc.sfOdds;

  if (Array.isArray(playoffPicture.seedPathCards)) {
    playoffPicture.seedPathCards = projectSeedPathCardsForOdds(playoffPicture.seedPathCards, sf);
  }

  if (simIn && Array.isArray(playoffPicture.rootingLeverage)) {
    const existingRows = playoffPicture.rootingLeverage;
    const shouldFullSelect =
      reselectGames ||
      existingRows.length === 0 ||
      playoffPicture.rootingSelectionVersion !== ROOTING_SELECTION_VERSION ||
      isRootingLeverageStale(playoffPicture, { activeTeamAbbr: activeTeam?.abbr || '' });
    const updatedRows = computeRootingGuideLeverage(
      {
        ...simIn,
        targetTeam: activeTeam.abbr,
        conference: activeTeam.conference
      },
      shouldFullSelect
        ? null
        : existingRows.map(r => ({
            ...r,
            id: r.gameId ?? r.id
          })),
      {
        currentSim: freshMc,
        iterations: freshMc?.iterations || getRecommendedPlayoffIterations((simIn.remainingGames || []).length),
        seed: 492026,
        fastAdaptive: false,
        preserveOrder: !shouldFullSelect
      }
    );
    if (Array.isArray(updatedRows) && updatedRows.length > 0) {
      playoffPicture.rootingLeverage = updatedRows.map(g => ({
        ...g,
        awayLogoUrl: g.awayLogoUrl || buildEspnTeamLogoUrl(g.away),
        homeLogoUrl: g.homeLogoUrl || buildEspnTeamLogoUrl(g.home)
      }));
      playoffPicture.rootingSelectionVersion = ROOTING_SELECTION_VERSION;
    }
  }
}

export async function syncPlayoffDerivedViewsAfterResimAsync(
  playoffPicture,
  simIn,
  freshMc,
  activeTeam,
  { reselectGames = false, yieldMs = 0 } = {}
) {
  if (!playoffPicture || !freshMc?.sfOdds) return false;
  const sf = freshMc.teamOdds || freshMc.sfOdds;

  if (Array.isArray(playoffPicture.seedPathCards)) {
    playoffPicture.seedPathCards = projectSeedPathCardsForOdds(playoffPicture.seedPathCards, sf);
  }

  if (simIn && Array.isArray(playoffPicture.rootingLeverage)) {
    const existingRows = playoffPicture.rootingLeverage;
    const shouldFullSelect =
      reselectGames ||
      existingRows.length === 0 ||
      playoffPicture.rootingSelectionVersion !== ROOTING_SELECTION_VERSION ||
      isRootingLeverageStale(playoffPicture, { activeTeamAbbr: activeTeam?.abbr || '' });
    const updatedRows = await computeRootingGuideLeverageAsync(
      {
        ...simIn,
        targetTeam: activeTeam.abbr,
        conference: activeTeam.conference
      },
      shouldFullSelect
        ? null
        : existingRows.map(r => ({
            ...r,
            id: r.gameId ?? r.id
          })),
      {
        currentSim: freshMc,
        iterations: freshMc?.iterations || getRecommendedPlayoffIterations((simIn.remainingGames || []).length),
        seed: 492026,
        fastAdaptive: false,
        preserveOrder: !shouldFullSelect,
        yieldMs
      }
    );
    if (Array.isArray(updatedRows) && updatedRows.length > 0) {
      playoffPicture.rootingLeverage = updatedRows.map(g => ({
        ...g,
        awayLogoUrl: g.awayLogoUrl || buildEspnTeamLogoUrl(g.away),
        homeLogoUrl: g.homeLogoUrl || buildEspnTeamLogoUrl(g.home)
      }));
      playoffPicture.rootingSelectionVersion = ROOTING_SELECTION_VERSION;
      return true;
    }
  }
  return false;
}

export async function triggerPendingRootingGuideRefresh(appData, onReady = null) {
  const pp = appData?.seasonal?.playoffPicture;
  if (!pp || typeof pp._pendingRootingRefreshFn !== 'function') return false;
  if (pp._pendingRootingRefreshPromise) {
    return pp._pendingRootingRefreshPromise;
  }
  const fn = pp._pendingRootingRefreshFn;
  pp._pendingRootingRefreshFn = null;
  pp._pendingRootingRefreshPromise = Promise.resolve()
    .then(() => fn())
    .then(updated => {
      if (updated && typeof onReady === 'function') {
        try {
          onReady();
        } catch {}
      }
      return Boolean(updated);
    })
    .catch(() => false)
    .finally(() => {
      if (pp._pendingRootingRefreshPromise) {
        pp._pendingRootingRefreshPromise = null;
      }
    });
  return pp._pendingRootingRefreshPromise;
}

export async function hydrateLiveEspnOverlay(
  appData,
  {
    skipPostReconcile = false,
    forceOfficialRefresh = false,
    deferRootingGuideRefresh = false,
    onRootingGuideReady = null
  } = {}
) {
  if (!appData?.meta || !appData?.scheduleMatchup) return false;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  let mutated = false;
  let needsBaselinePlayoffResim = false;
  let pendingRootingReselectGames = false;
  let pendingRootingRefresh = null;
  let standingsOrScoresChanged = false;

  const fetchCorsJson = async (url, timeoutMs = 7500) => {
    const res = await fetchSingleWithTimeout(url, { cache: 'no-store' }, timeoutMs);
    if (!res.ok) return null;
    return parseJsonSafeResponse(res);
  };

  let edgeApiBase = '';
  if (typeof window !== 'undefined') {
    try {
      edgeApiBase = String(resolveReadOnlyPlatformApiBase(loadUserPrefs()) || '').trim().replace(/\/+$/, '');
    } catch {}
  }

  // ESPN's `/teams/{id}/depthcharts` omits `Access-Control-Allow-Origin` headers in browsers.
  // Route live browser depth-chart fetches through our same-origin Edge Worker `/api/espn-depthchart`
  // (300s Cloudflare `caches.default` cache, 0 KV writes); skip direct browser CORS-blocked calls on localhost,
  // and keep direct fetches for non-browser Node/unit-test environments.
  const fetchLiveEspnDepthChart = async (teamIdOrSlug, timeoutMs = 6500) => {
    const cleanTeam = String(teamIdOrSlug || '').trim().toLowerCase();
    if (!cleanTeam) return null;
    if (edgeApiBase && /^https?:\/\//i.test(edgeApiBase)) {
      const proxied = await fetchCorsJson(
        `${edgeApiBase}/api/espn-depthchart?team=${encodeURIComponent(cleanTeam)}`,
        timeoutMs
      ).catch(() => null);
      if (Array.isArray(proxied?.depthchart) && proxied.depthchart.length > 0) {
        return proxied;
      }
    }
    if (typeof window === 'undefined') {
      return fetchCorsJson(
        `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/teams/${encodeURIComponent(cleanTeam)}/depthcharts`,
        timeoutMs
      ).catch(() => null);
    }
    return null;
  };

  // Same-origin static `/data/teams/{slug}/{file}.json`: provides 100% parity with each team's
  // own Depth Chart, Roster, and Health UI (zero CORS, CDN-cached).
  const fetchSiteTeamJson = async (teamAbbrInput, filename, timeoutMs = 5500) => {
    const cleanAbbr = normalizeTeamAbbrClient(teamAbbrInput || '');
    if (!cleanAbbr || cleanAbbr === 'TBD' || cleanAbbr === 'BYE') return null;
    const teamCfg = resolveTeamConfig(cleanAbbr);
    if (!teamCfg?.slug) return null;
    const basePath = resolveTeamDataBasePath(teamCfg);
    return fetchCorsJson(`${basePath}/${filename}`, timeoutMs).catch(() => null);
  };

  const fetchSiteTeamDepthChartJson = async (teamAbbrInput, timeoutMs = 5500) => {
    const json = await fetchSiteTeamJson(teamAbbrInput, 'depth-chart.json', timeoutMs);
    return Array.isArray(json?.units) && json.units.length > 0 ? json : null;
  };
  let oppSiteBundleCache = null;

  const initialOppAbbr = normalizeTeamAbbrClient(appData.scheduleMatchup?.upcomingMatchup?.oppAbbr || '');
  const initialOppSlug =
    initialOppAbbr && initialOppAbbr !== activeTeam.abbr && initialOppAbbr !== 'TBD' && initialOppAbbr !== 'BYE'
      ? toEspnTeamSlugClient(initialOppAbbr)
      : '';

  const [
    standingsRaw,
    scheduleRaw,
    sfInjuriesRaw,
    initialOppInjuriesRaw,
    espnNewsRaw,
    sfRosterRaw,
    sfDepthRaw,
    official49ersInjHtml,
    liveScoreboardRaw
  ] = await Promise.all([
    fetchCorsJson('https://site.web.api.espn.com/apis/v2/sports/football/nfl/standings').catch(() => null),
    fetchCorsJson(`https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/teams/${activeTeam.espnAbbr}/schedule`).catch(() => null),
    fetchCorsJson(`https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/injuries?team=${activeTeam.espnId}`).catch(() => null),
    initialOppSlug
      ? fetchCorsJson(
          `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/injuries?team=${encodeURIComponent(initialOppSlug)}`
        ).catch(() => null)
      : Promise.resolve(null),
    fetchCorsJson(`https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/news?team=${activeTeam.espnId}&limit=25`).catch(() => null),
    fetchCorsJson(`https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/teams/${activeTeam.espnId}/roster`).catch(() => null),
    fetchLiveEspnDepthChart(activeTeam.espnId).catch(() => null),
    fetchOfficialInjuryReportHtmlClient(Date.now(), activeTeam, {
      week: (() => {
        const umInit = appData.scheduleMatchup?.upcomingMatchup;
        const koMs = umInit?.dateIso || umInit?.kickoffIso ? Date.parse(umInit.dateIso || umInit.kickoffIso) : NaN;
        if (Number.isFinite(koMs) && Date.now() > koMs + 5.25 * 3_600_000 && Array.isArray(appData.scheduleMatchup?.schedule)) {
          const nextUn = appData.scheduleMatchup.schedule.find(
            g => g && !g.completed && !g.isByeWeek && Date.parse(g.dateIso || g.kickoffIso || '') + 5.25 * 3_600_000 >= Date.now()
          );
          if (nextUn?.week) return nextUn.week;
        }
        return umInit?.week || appData.health?.week || null;
      })(),
      season: appData.meta?.seasonYear || 2026,
      seasonType: appData.scheduleMatchup?.upcomingMatchup?.seasonType || 'REG',
      oppAbbr: initialOppAbbr,
      oppName: appData.scheduleMatchup?.upcomingMatchup?.oppName || '',
      edgeApiBase,
      forceRefresh: forceOfficialRefresh
    }).catch(() => ''),
    fetchCorsJson('https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard').catch(() => null)
  ]);
  if (liveScoreboardRaw?.events?.length && appData.seasonal?.playoffPicture) {
    const liveSbMap = extractLiveScoreboardMap(liveScoreboardRaw);
    if (Object.keys(liveSbMap).length > 0) {
      appData.seasonal.playoffPicture.liveScoresByMatchup = {
        ...(appData.seasonal.playoffPicture.liveScoresByMatchup || {}),
        ...liveSbMap
      };
      mutated = true;
    }
    if (appData.seasonal.playoffPicture.simulatorInputs) {
      const simInSb = appData.seasonal.playoffPicture.simulatorInputs;
      const sbRec = reconcileLiveScoreboardIntoPlayoffGames(simInSb, liveScoreboardRaw);
      if (sbRec.movedCount > 0 || sbRec.updatedLiveCount > 0 || sbRec.updatedSpreadCount > 0) {
        standingsOrScoresChanged = true;
        mutated = true;
      }
      // If static seasonal data lags behind the live ESPN week (e.g. Week 14 still missing from
      // `completedGames` while live scoreboard is already on Week 15), backfill up to 3 missing
      // prior weeks directly from ESPN's week scoreboard so exact H2H/SOV/SOS scores populate
      // `completedGames` and prior-week games are cleanly removed (0 extra fetches when fresh).
      const liveSbSeasonType = Number(liveScoreboardRaw?.season?.type ?? 2);
      const liveSbWeek = Number(liveScoreboardRaw?.week?.number ?? 0);
      if (liveSbSeasonType === 2 && liveSbWeek >= 2 && liveSbWeek <= 18) {
        const backfilledSet = new Set(
          Array.isArray(simInSb._backfilledScoreboardWeeks) ? simInSb._backfilledScoreboardWeeks : []
        );
        const compCountByWeek = new Map();
        for (const cg of simInSb.completedGames || []) {
          const wk = Number(cg?.week || 0);
          if (wk >= 1 && wk <= 18) compCountByWeek.set(wk, (compCountByWeek.get(wk) || 0) + 1);
        }
        const remPriorWeeks = (simInSb.remainingGames || [])
          .map(rg => Number(rg?.week || 0))
          .filter(wk => wk >= 1 && wk < liveSbWeek);
        const prunedPriorWeeks = (Array.isArray(simInSb._prunedPriorWeeks) ? simInSb._prunedPriorWeeks : []).filter(
          wk => wk >= 1 && wk < liveSbWeek
        );
        const candidatePriorWeeks = new Set([...remPriorWeeks, ...prunedPriorWeeks]);
        // For real full-season datasets, also backfill the immediately preceding week if incomplete (<12 games)
        if ((simInSb.completedGames || []).length >= 12) {
          const prevWk = liveSbWeek - 1;
          if ((compCountByWeek.get(prevWk) || 0) < 12) {
            candidatePriorWeeks.add(prevWk);
          }
        }
        const missingPriorWeeks = [...candidatePriorWeeks]
          .filter(wk => !backfilledSet.has(wk))
          .sort((a, b) => b - a)
          .slice(0, 3);
        if (missingPriorWeeks.length > 0) {
          const priorSbResults = await Promise.all(
            missingPriorWeeks.map(wk =>
              fetchCorsJson(
                `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=${wk}`,
                6500
              )
                .then(raw => ({ wk, raw }))
                .catch(() => ({ wk, raw: null }))
            )
          );
          for (const { wk, raw: priorSb } of priorSbResults) {
            if (!priorSb?.events?.length) continue;
            backfilledSet.add(wk);
            const priorRec = reconcileLiveScoreboardIntoPlayoffGames(simInSb, priorSb);
            if (priorRec.movedCount > 0) {
              standingsOrScoresChanged = true;
              mutated = true;
            }
          }
          simInSb._backfilledScoreboardWeeks = [...backfilledSet];
        }
      }
    }
  }
  let oppInjuriesRaw = initialOppInjuriesRaw;
  let combinedEspnArticles = Array.isArray(espnNewsRaw?.articles) ? [...espnNewsRaw.articles] : [];

  // Reconcile any newly traded/signed/claimed 49ers players on ESPN's live roster & depth chart immediately
  if (reconcileLiveEspnSfRosterAndDepthChart(appData, sfRosterRaw, sfDepthRaw, combinedEspnArticles)) {
    mutated = true;
  }

  const teamRecords = new Map();

  // 1. Live Standings & NFC West Rank
  if (standingsRaw?.children?.length) {
    for (const conf of standingsRaw.children) {
      for (const entry of conf.standings?.entries || []) {
        const abbr = normalizeTeamAbbrClient(entry.team?.abbreviation);
        const getStat = n => entry.stats?.find(s => s.name === n);
        const record = getStat('overall')?.displayValue || '0-0';
        const wins = Number(getStat('wins')?.value || 0);
        const losses = Number(getStat('losses')?.value || 0);
        const ties = Number(getStat('ties')?.value || 0);
        const winPct = Number(getStat('winPercent')?.value || 0);
        const pdStat = getStat('pointDifferential') || getStat('differential');
        const pfStat = getStat('pointsFor');
        const paStat = getStat('pointsAgainst');
        const hasPf = pfStat?.value != null && Number.isFinite(Number(pfStat.value));
        const hasPa = paStat?.value != null && Number.isFinite(Number(paStat.value));
        const pf = hasPf ? Number(pfStat.value) : null;
        const pa = hasPa ? Number(paStat.value) : null;
        const pd =
          pdStat?.value != null && Number.isFinite(Number(pdStat.value))
            ? Number(pdStat.value)
            : hasPf && hasPa
              ? pf - pa
              : 0;
        const seed = Number(getStat('playoffSeed')?.value || 1);
        const divRec = getStat('vs. Div.')?.displayValue || getStat('divisionRecord')?.displayValue || '0-0';
        const confRec = getStat('vs. Conf.')?.displayValue || getStat('conferenceRecord')?.displayValue || '0-0';
        const homeRec = getStat('Home')?.displayValue || getStat('home')?.displayValue || '';
        const awayRec = getStat('Road')?.displayValue || getStat('Away')?.displayValue || getStat('away')?.displayValue || '';
        const streak = getStat('streak')?.displayValue || '';
        const clincher = normalizeEspnClincherCode(getStat('clincher')?.displayValue || '');
        teamRecords.set(abbr, {
          record,
          wins,
          losses,
          ties,
          winPct,
          pd,
          pf,
          pa,
          seed,
          divRec,
          confRec,
          homeRec,
          awayRec,
          streak,
          clincher
        });
      }
    }

    const sfSt = teamRecords.get(activeTeam.abbr);
    if (sfSt) {
      const divPeerAbbrs = [activeTeam.abbr, ...(activeTeam.divisionRivals || [])];
      const nfcWestRanked = divPeerAbbrs
        .map(a => ({ abbr: a, ...(teamRecords.get(a) || { winPct: 0, wins: 0, pd: 0 }) }))
        .sort((a, b) => b.winPct - a.winPct || b.wins - a.wins || b.pd - a.pd);
      const divIdx = Math.max(0, nfcWestRanked.findIndex(t => t.abbr === activeTeam.abbr));
      const divOrd = ['1st', '2nd', '3rd', '4th'][divIdx] || '1st';
      const newSummary = `${divOrd} in ${activeTeam.division} • #${sfSt.seed} Seed in ${activeTeam.conference}`;
      const newPdDisp =
        sfSt.pf != null && sfSt.pa != null
          ? `${sfSt.pd >= 0 ? '+' : ''}${sfSt.pd} (${sfSt.pf} PF / ${sfSt.pa} PA)`
          : appData.meta.pointDifferential || `${sfSt.pd >= 0 ? '+' : ''}${sfSt.pd}`;

      if (appData.meta.teamRecord !== sfSt.record) standingsOrScoresChanged = true;
      appData.meta.teamRecord = sfSt.record;
      appData.meta.divisionRecord = sfSt.divRec;
      appData.meta.conferenceRecord = sfSt.confRec;
      appData.meta.standingSummary = newSummary;
      appData.meta.pointDifferential = newPdDisp;
      mutated = true;

      const parseWltRecord = str => {
        const parts = String(str || '0-0')
          .split('-')
          .map(x => Number(x) || 0);
        return { w: parts[0] || 0, l: parts[1] || 0, t: parts[2] || 0 };
      };

      const simInputsRef = appData.seasonal?.playoffPicture?.simulatorInputs;
      const confInputs =
        Array.isArray(simInputsRef?.conferenceTeams) && simInputsRef.conferenceTeams.length > 0
          ? simInputsRef.conferenceTeams
          : simInputsRef?.nfcTeams || [];
      const syncConfTeamList = list => {
        for (const nt of list) {
          const normAbbr = normalizeTeamAbbrClient(nt.abbr);
          const liveT = teamRecords.get(normAbbr);
          if (liveT) {
            if (
              Number(nt.wins || 0) !== liveT.wins ||
              Number(nt.losses || 0) !== liveT.losses ||
              Number(nt.ties || 0) !== liveT.ties ||
              Number(nt.pointDiff ?? 0) !== liveT.pd ||
              (liveT.divRec && liveT.divRec !== '0-0' && nt.divRec !== liveT.divRec) ||
              (liveT.confRec && liveT.confRec !== '0-0' && nt.confRec !== liveT.confRec) ||
              (liveT.clincher && nt.clincher !== liveT.clincher)
            ) {
              standingsOrScoresChanged = true;
            }
            nt.wins = liveT.wins;
            nt.losses = liveT.losses;
            nt.ties = liveT.ties;
            nt.pointDiff = liveT.pd;
            if (liveT.pf || liveT.pa) {
              nt.pointsFor = liveT.pf;
              nt.pointsAgainst = liveT.pa;
            }
            if (liveT.homeRec) nt.homeRec = liveT.homeRec;
            if (liveT.awayRec) nt.awayRec = liveT.awayRec;
            if (liveT.streak) nt.streak = liveT.streak;
            if (liveT.clincher) nt.clincher = liveT.clincher;
            if (liveT.seed) nt.playoffSeed = liveT.seed;
            if (liveT.divRec && liveT.divRec !== '0-0') {
              const dParsed = parseWltRecord(liveT.divRec);
              nt.divWins = dParsed.w;
              nt.divLosses = dParsed.l;
              nt.divTies = dParsed.t;
              nt.divRec = liveT.divRec;
            }
            if (liveT.confRec && liveT.confRec !== '0-0') {
              const cParsed = parseWltRecord(liveT.confRec);
              nt.confWins = cParsed.w;
              nt.confLosses = cParsed.l;
              nt.confTies = cParsed.t;
              nt.confRec = liveT.confRec;
            }
            // IMPORTANT: Do NOT overwrite Hierarchical-Bayesian SRS + injury `powerRating` here!
            // Step 3 (`computeLeaguePowerRatings`) owns all 32 teams' power ratings and recomputes
            // `baselineSimulation` + `rootingLeverage` atomically whenever `standingsOrScoresChanged`
            // is true; overwriting `nt.powerRating` here when no scores changed desyncs interactive
            // Monte Carlo clicks from `baselineSimulation` & `rootingLeverage`!
            if (!Number.isFinite(Number(nt.powerRating))) {
              nt.powerRating = computeCalibratedTeamPowerRating({
                wins: liveT.wins,
                losses: liveT.losses,
                ties: liveT.ties,
                pointDiff: liveT.pd,
                netEpaPerGame: nt.netEpaPerGame ?? null,
                sosSpreadAdj: nt.sosSpreadAdj ?? 0
              });
            }
          }
        }
      };
      syncConfTeamList(confInputs);
      if (
        Array.isArray(simInputsRef?.nfcTeams) &&
        simInputsRef.nfcTeams !== confInputs &&
        simInputsRef.nfcTeams.length > 0
      ) {
        syncConfTeamList(simInputsRef.nfcTeams);
      }

      if (simInputsRef) {
        const confAbbrSet = new Set(confInputs.map(t => normalizeTeamAbbrClient(t.abbr)));
        if (!simInputsRef.afcStandings || typeof simInputsRef.afcStandings !== 'object') {
          simInputsRef.afcStandings = {};
        }
        if (!simInputsRef.afcRatings || typeof simInputsRef.afcRatings !== 'object') {
          simInputsRef.afcRatings = {};
        }
        if (simInputsRef.otherConferenceStandings && typeof simInputsRef.otherConferenceStandings === 'object') {
          // Keep mirrored other-conference objects synchronized for AFC & NFC franchises
        }
        for (const [abbr, liveT] of teamRecords.entries()) {
          if (confAbbrSet.has(abbr)) continue;
          const prevOther = simInputsRef.otherConferenceStandings?.[abbr] || simInputsRef.afcStandings[abbr];
          if (
            prevOther &&
            (prevOther.wins !== liveT.wins ||
              prevOther.losses !== liveT.losses ||
              prevOther.ties !== liveT.ties ||
              Number(prevOther.pointDiff ?? 0) !== liveT.pd ||
              (liveT.clincher && prevOther.clincher !== liveT.clincher))
          ) {
            standingsOrScoresChanged = true;
          }
          // Preserve EPA, preseason priors, SOS, and injury metadata from `prevOther` instead of wiping them!
          const standingObj = {
            ...(prevOther || {}),
            wins: liveT.wins,
            losses: liveT.losses,
            ties: liveT.ties,
            pointDiff: liveT.pd,
            ...(liveT.pf || liveT.pa ? { pointsFor: liveT.pf, pointsAgainst: liveT.pa } : {}),
            ...(liveT.divRec && liveT.divRec !== '0-0' ? { divRec: liveT.divRec } : {}),
            ...(liveT.confRec && liveT.confRec !== '0-0' ? { confRec: liveT.confRec } : {}),
            ...(liveT.homeRec ? { homeRec: liveT.homeRec } : {}),
            ...(liveT.awayRec ? { awayRec: liveT.awayRec } : {}),
            ...(liveT.streak ? { streak: liveT.streak } : {}),
            ...(liveT.clincher ? { clincher: liveT.clincher } : {}),
            ...(liveT.seed ? { playoffSeed: liveT.seed } : {})
          };
          simInputsRef.afcStandings[abbr] = standingObj;
          if (simInputsRef.otherConferenceStandings && typeof simInputsRef.otherConferenceStandings === 'object') {
            simInputsRef.otherConferenceStandings[abbr] = standingObj;
          }
          // Only fill fallback rating if missing; Step 3 (`computeLeaguePowerRatings`) owns full ratings.
          const existingOtherRating =
            simInputsRef.otherConferencePowerRatings?.[abbr] ??
            simInputsRef.afcPowerRatings?.[abbr] ??
            simInputsRef.afcRatings?.[abbr];
          if (!Number.isFinite(Number(existingOtherRating))) {
            const ratingVal = computeCalibratedTeamPowerRating({
              wins: liveT.wins,
              losses: liveT.losses,
              ties: liveT.ties,
              pointDiff: liveT.pd,
              netEpaPerGame: prevOther?.netEpaPerGame ?? null,
              sosSpreadAdj: prevOther?.sosSpreadAdj ?? 0
            });
            simInputsRef.afcRatings[abbr] = ratingVal;
            if (simInputsRef.otherConferencePowerRatings && typeof simInputsRef.otherConferencePowerRatings === 'object') {
              simInputsRef.otherConferencePowerRatings[abbr] = ratingVal;
            }
            if (simInputsRef.afcPowerRatings && typeof simInputsRef.afcPowerRatings === 'object') {
              simInputsRef.afcPowerRatings[abbr] = ratingVal;
            }
          }
        }
      }

      // Immediately refresh live Standings-driven Team Stats (PPG, PAPG, PtDiff/Gm, 32-team modal records & unit composites)
      if (appData.scheduleMatchup?.teamStats) {
        const teamStatsUpdated = refreshLiveStandingsMetricsInTeamStats(
          appData.scheduleMatchup.teamStats,
          appData.scheduleMatchup.teamStatRankings,
          teamRecords,
          activeTeam.abbr
        );
        if (teamStatsUpdated) mutated = true;
      }
      if (teamRecords.size >= 16) {
        appData._liveStandingsHydrated = true;
        appData._liveStandingsMap = teamRecords;
      }
      if (teamRecords.size >= 24) {
        if (syncLiveDraftPickSlotsFromStandings(appData, teamRecords)) {
          mutated = true;
        }
      }
    }
  }

  let weekAdvancedFlag = false;
  let prefetchedCompBundlePromise = null;
  let preCompGameId = '';
  const preOverlayHealthWeek = Number(appData.health?.week || 0);
  let nextGameKickoffIso =
    appData.scheduleMatchup?.upcomingMatchup?.kickoffIso ||
    appData.scheduleMatchup?.upcomingMatchup?.dateIso ||
    '';

  // 2. Live Schedule Scores, In-Game Live State & Automatic Week Rollover (Preseason + Regular Season + Postseason)
  if (scheduleRaw?.events?.length && Array.isArray(appData.scheduleMatchup.schedule)) {
    const byId = new Map(
      appData.scheduleMatchup.schedule.filter(g => g?.id).map(g => [String(g.id), g])
    );
    const byTypeWeek = new Map(
      appData.scheduleMatchup.schedule.map(g => [`${g.seasonType || 'REG'}:${Number(g.week)}`, g])
    );

    const allEvents = [...scheduleRaw.events];
    const allRegDone = appData.scheduleMatchup.schedule
      .filter(g => (g.seasonType || 'REG') === 'REG' && !g.isByeWeek)
      .every(g => Boolean(g.completed));
    if (
      allRegDone &&
      !allEvents.some(e => Number(e.seasonType?.type ?? e.seasonType?.id ?? 0) === 3)
    ) {
      const postRaw = await fetchCorsJson(
        `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/teams/${activeTeam.espnAbbr}/schedule?seasontype=3`
      ).catch(() => null);
      if (Array.isArray(postRaw?.events) && postRaw.events.length > 0) {
        allEvents.push(...postRaw.events);
      }
    }

    for (const ev of allEvents) {
      const evStType = Number(ev.seasonType?.type ?? ev.seasonType?.id ?? 2);
      const rawWkNum = Number(ev.week?.number || 0);
      if (evStType === 3 && rawWkNum === 4) continue; // Skip Pro Bowl

      let stCode = 'REG';
      let wk = rawWkNum;
      let postRound = null;
      if (evStType === 1) {
        stCode = 'PRE';
        const preWk = Number(
          String(ev.week?.text || '').match(/(\d+)/)?.[1] || Math.max(1, rawWkNum - 1)
        );
        wk = -(4 - Math.min(3, preWk));
      } else if (evStType === 3) {
        stCode = 'POST';
        postRound = rawWkNum === 1 ? 'WC' : rawWkNum === 2 ? 'DIV' : rawWkNum === 3 ? 'CON' : 'SB';
        wk = rawWkNum === 1 ? 19 : rawWkNum === 2 ? 20 : rawWkNum === 3 ? 21 : 22;
      }

      const comp = ev.competitions?.[0] || {};
      const sfComp = (comp.competitors || []).find(
        c => normalizeTeamAbbrClient(c.team?.abbreviation) === activeTeam.abbr
      );
      const oppComp = (comp.competitors || []).find(
        c => normalizeTeamAbbrClient(c.team?.abbreviation) !== activeTeam.abbr
      );
      const completed = Boolean(comp.status?.type?.completed);
      const liveState = String(comp.status?.type?.state || '').toLowerCase();

      let item = (ev.id && byId.get(String(ev.id))) || byTypeWeek.get(`${stCode}:${wk}`) || null;
      if (!item && stCode === 'POST') {
        const oppAbbrRaw = normalizeTeamAbbrClient(oppComp?.team?.abbreviation || 'TBD');
        const isTbdOpp = !oppComp?.team?.abbreviation || oppAbbrRaw === 'TBD';
        const venueObj = comp.venue || {};
        item = normalizeScheduleGameItem(
          {
            id: ev.id || `post_${appData.meta.seasonYear || 2026}_${postRound.toLowerCase()}`,
            seasonType: 'POST',
            postseasonRound: postRound,
            week: wk,
            dateIso: ev.date,
            statusDetail: comp.status?.type?.shortDetail || 'Playoffs',
            statusState: liveState,
            completed,
            homeAway: sfComp?.homeAway || 'home',
            sfLogoUrl: buildEspnTeamLogoUrl(activeTeam.abbr),
            opponent: {
              abbr: isTbdOpp ? 'TBD' : oppAbbrRaw,
              name: oppComp?.team?.displayName || (isTbdOpp ? 'Opponent TBD' : oppAbbrRaw),
              logoUrl: isTbdOpp ? '' : buildEspnTeamLogoUrl(oppAbbrRaw),
              record: teamRecords.get(oppAbbrRaw)?.record || (isTbdOpp ? 'Matchup TBD' : '—'),
              isTbd: isTbdOpp
            },
            venue: {
              name: venueObj.fullName || (sfComp?.homeAway === 'home' ? activeTeam.stadium : 'Venue TBD'),
              city: venueObj.address?.city || (sfComp?.homeAway === 'home' ? activeTeam.city : ''),
              state: venueObj.address?.state || '',
              country: venueObj.address?.country || 'USA',
              isInternational: false,
              surface: 'Natural Grass'
            }
          },
          Number(appData.meta.seasonYear) || 2026
        );
        appData.scheduleMatchup.schedule.push(item);
        if (item.id) byId.set(String(item.id), item);
        byTypeWeek.set(`${stCode}:${wk}`, item);
      }

      if (!item) continue;
      // Upgrade synthetic postseason placeholder ID (`post_YYYY_wc`) to the authoritative numeric ESPN event ID
      if (ev.id && /^\d+$/.test(String(ev.id)) && (!item.id || String(item.id).startsWith('post_'))) {
        item.id = String(ev.id);
        byId.set(String(ev.id), item);
      }
      item.statusState = liveState;

      // Sync last-minute NFL flexes / rescheduled kickoff times & broadcast networks immediately!
      if (ev.date) {
        const liveEvMs = Date.parse(ev.date);
        const prevItemMs = item.dateIso ? Date.parse(item.dateIso) : NaN;
        if (Number.isFinite(liveEvMs) && (!Number.isFinite(prevItemMs) || Math.abs(liveEvMs - prevItemMs) >= 60_000)) {
          item.dateIso = ev.date;
          standingsOrScoresChanged = true;
        }
      }
      const liveBroadcast = comp.broadcasts?.[0]?.names?.[0] || comp.geoBroadcasts?.[0]?.media?.shortName || '';
      if (liveBroadcast && liveBroadcast !== item.broadcast) {
        item.broadcast = liveBroadcast;
      }

      if (completed && !item.completed) standingsOrScoresChanged = true;
      if (completed || liveState === 'in') {
        const sfSc = Number(sfComp?.score?.value ?? sfComp?.score?.displayValue ?? item.sfScore ?? 0);
        const opSc = Number(oppComp?.score?.value ?? oppComp?.score?.displayValue ?? item.oppScore ?? 0);
        item.sfScore = sfSc;
        item.oppScore = opSc;
        if (completed) {
          if (!item.completed && !item.completedAt) {
            const koCheckMs = item.dateIso ? Date.parse(item.dateIso) : NaN;
            // Widened to 8.5h to cover weather-delayed and overtime games finishing past ko + 5.5h
            if (Number.isFinite(koCheckMs) && Date.now() >= koCheckMs && Date.now() <= koCheckMs + 8.5 * 3600_000) {
              item.completedAt = new Date().toISOString();
            }
          }
          item.completed = true;
          item.result = sfSc > opSc ? 'W' : sfSc < opSc ? 'L' : 'T';
        }
      }
      if (comp.status?.type?.shortDetail) {
        item.statusDetail = comp.status.type.shortDetail;
      }
      if (stCode === 'POST' && oppComp?.team?.abbreviation && oppComp.team.abbreviation !== 'TBD') {
        const newOppAbbr = normalizeTeamAbbrClient(oppComp.team.abbreviation);
        item.opponent = {
          ...(item.opponent || {}),
          abbr: newOppAbbr,
          name: oppComp.team.displayName || newOppAbbr,
          logoUrl: buildEspnTeamLogoUrl(newOppAbbr),
          isTbd: false
        };
      }
      const oppLive = teamRecords.get(normalizeTeamAbbrClient(item.opponent?.abbr));
      if (oppLive && item.opponent && !item.opponent.isTbd) {
        item.opponent.record = oppLive.record;
        item.opponent.pointDiff = oppLive.pd;
      }
      mutated = true;
    }

    const allRegCompletedAfterSync = appData.scheduleMatchup.schedule
      .filter(g => (g.seasonType || 'REG') === 'REG' && !g.isByeWeek)
      .every(g => Boolean(g.completed));
    const schedModelAfterSync = allRegCompletedAfterSync ? resolveCompleteScheduleModel(appData) : null;
    const projectedNextPostGame = schedModelAfterSync
      ? schedModelAfterSync.upcomingGames.find(g => !g.isByeWeek) || null
      : null;

    const nextGame =
      appData.scheduleMatchup.schedule.find(g => !g.completed && !g.isByeWeek) ||
      projectedNextPostGame ||
      appData.scheduleMatchup.schedule[appData.scheduleMatchup.schedule.length - 1];

    if (nextGame) {
      const um = appData.scheduleMatchup.upcomingMatchup || {};
      const nextWk = Number(nextGame.week || appData.meta.currentWeek || 9);
      const weekAdvanced = Boolean(um.week && nextWk !== Number(um.week));
      if (weekAdvanced) weekAdvancedFlag = true;
      nextGameKickoffIso = nextGame.dateIso || um.kickoffIso || nextGameKickoffIso;

      const sbWonAfterSync = Boolean(
        schedModelAfterSync?.postseasonGames?.some(
          g => g.postseasonRound === 'SB' && g.completed && g.result === 'W'
        )
      );
      const isSeasonConcluded = Boolean(
        allRegCompletedAfterSync &&
          schedModelAfterSync &&
          (schedModelAfterSync.postseasonStatus.isEliminated ||
            sbWonAfterSync ||
            (!schedModelAfterSync.postseasonStatus.hasClinchedPlayoffs &&
              schedModelAfterSync.upcomingGames.filter(g => !g.isByeWeek).length === 0))
      );

      appData.meta.currentWeek = nextWk;
      if (appData.meta.teamStatus) {
        appData.meta.teamStatus.currentWeek = nextWk;
        appData.meta.teamStatus.seasonConcluded = isSeasonConcluded;
      }
      if (appData.health) appData.health.week = nextWk;

      const oppAbbr = normalizeTeamAbbrClient(nextGame.opponent?.abbr || um.oppAbbr || 'LV');
      const isTbdOpponent = Boolean(nextGame.opponent?.isTbd || oppAbbr === 'TBD' || oppAbbr === 'BYE');
      const oppLiveRec = !isTbdOpponent
        ? teamRecords.get(oppAbbr)?.record || nextGame.opponent?.record || um.oppRecord
        : nextGame.opponent?.record || 'Matchup TBD';
      if (oppLiveRec) um.oppRecord = oppLiveRec;
      // Reconcile `appData.meta.teamRecord` directly against completed regular-season schedule games
      // whenever ESPN `/schedule` reflects the just-finished Final before `/standings` catches up (10–45m lag),
      // eliminating stale pre-game records (e.g. 7-3-1 instead of 7-4-1) across headers, Matchup, Stats & Post-Game Briefs!
      const completedRegSched = (appData.scheduleMatchup.schedule || []).filter(
        g => g && g.completed && String(g.seasonType || 'REG').toUpperCase() === 'REG' && /^(?:W|L|T)$/i.test(String(g.result || '').trim())
      );
      if (completedRegSched.length > 0) {
        const curRecM = String(appData.meta.teamRecord || '').trim().match(/^(\d{1,2})-(\d{1,2})(?:-(\d))?$/);
        const curGamesPlayed = curRecM ? Number(curRecM[1]) + Number(curRecM[2]) + Number(curRecM[3] || 0) : 0;
        if (completedRegSched.length > curGamesPlayed) {
          let rw = 0;
          let rl = 0;
          let rt = 0;
          for (const g of completedRegSched) {
            const res = String(g.result || '').trim().toUpperCase();
            if (res === 'W') rw += 1;
            else if (res === 'L') rl += 1;
            else if (res === 'T') rt += 1;
          }
          appData.meta.teamRecord = rt > 0 ? `${rw}-${rl}-${rt}` : `${rw}-${rl}`;
          mutated = true;
        }
      }
      if (appData.meta.teamRecord) {
        const divOrdPart = (appData.meta.standingSummary || '').split('•')[0]?.trim() || activeTeam.division || 'NFC West';
        um.sfRecord = `${appData.meta.teamRecord} (${divOrdPart})`;
      }

      const oppHealthTeamAbbr = normalizeTeamAbbrClient(um.opponentHealth?.teamAbbr || '');
      const oppHealthNeedsReset = Boolean(
        um.opponentHealth &&
          !isTbdOpponent &&
          (oppHealthTeamAbbr !== oppAbbr || um.opponentHealth._needsHydrationForOpp === oppAbbr)
      );
      const oppHasAnyStarterTagged =
        (um.opponentHealth?.activeRoster || []).some(p => p?.isStarter === true) ||
        (um.opponentHealth?.keyStartersHealthy || []).length > 0;
      const oppHealthNeedsRosterFetch = Boolean(
        um.opponentHealth &&
          !isTbdOpponent &&
          (weekAdvanced ||
            oppHealthNeedsReset ||
            (um.opponentHealth.activeRoster || []).length === 0 ||
            !oppHasAnyStarterTagged)
      );
      const coachingNeedsRebuild = Boolean(
        weekAdvanced ||
          oppHealthNeedsReset ||
          hasCrossOpponentCoachLeak(
            [um.coachingMatchup?.headline, um.coachingMatchup?.summary, ...(um.coachingMatchup?.bullets || [])].join(' '),
            activeTeam,
            oppAbbr
          )
      );

      // Kick off independent upcoming-game summary (betting/weather/broadcast) and recent completed/live
      // game summary + core roster IN PARALLEL with the opponent fetch batch (collapses 3 serial round-trips into 1!)
      const prefetchedNextGameSummaryPromise =
        nextGame.id && !String(nextGame.id).startsWith('post_')
          ? fetchCachedEspnEventSummary(nextGame.id, { timeoutMs: 7500 })
          : Promise.resolve(null);
      const nowPreCompMs = Date.now();
      const preTargetCompGame = Array.isArray(appData.scheduleMatchup?.schedule)
        ? appData.scheduleMatchup.schedule
            .filter(g => {
              if (!g?.id || g.isByeWeek) return false;
              if (g.statusState === 'in') return true;
              if (!g.completed) return false;
              const ko = g.dateIso ? Date.parse(g.dateIso) : NaN;
              return Number.isFinite(ko) && ko <= nowPreCompMs + 6 * 3_600_000;
            })
            .sort((a, b) => (Date.parse(b.dateIso || '') || 0) - (Date.parse(a.dateIso || '') || 0))[0] || null
        : null;
      const preCompKickoffMs = preTargetCompGame?.dateIso ? Date.parse(preTargetCompGame.dateIso) : NaN;
      const shouldPrefetchCompGame = Boolean(
        preTargetCompGame?.id &&
          (preTargetCompGame.statusState === 'in' ||
            (Number.isFinite(preCompKickoffMs) && nowPreCompMs - preCompKickoffMs <= 6.8 * 86_400_000))
      );
      preCompGameId = shouldPrefetchCompGame ? String(preTargetCompGame.id) : '';
      prefetchedCompBundlePromise = shouldPrefetchCompGame
        ? Promise.all([
            fetchCachedEspnEventSummary(preCompGameId, { timeoutMs: 7500 }),
            preTargetCompGame.completed
              ? fetchCorsJson(
                  `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${encodeURIComponent(preCompGameId)}/competitions/${encodeURIComponent(preCompGameId)}/competitors/${encodeURIComponent(String(activeTeam.espnId || 25))}/roster`
                ).catch(() => null)
              : Promise.resolve(null)
          ])
        : null;

      if (weekAdvanced || coachingNeedsRebuild || oppHealthNeedsRosterFetch) {
        if (weekAdvanced) {
          const dt = nextGame.dateIso ? new Date(nextGame.dateIso) : null;
          const tz = activeTeam.timezone || 'America/Los_Angeles';
          const tzShort = tz === 'America/Los_Angeles' ? 'PT' : tz === 'America/New_York' || tz === 'America/Detroit' ? 'ET' : tz === 'America/Chicago' ? 'CT' : tz === 'America/Denver' ? 'MT' : 'ET';
          const kickoffFmt = dt && !Number.isNaN(dt.getTime())
            ? `${dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: tz })} • ${dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz })} ${tzShort} (${nextGame.broadcast || 'NFL'})`
            : nextGame.statusDetail || '';

          um.week = nextWk;
          um.seasonType = nextGame.seasonType || 'REG';
          um.gameId = nextGame.id || um.gameId;
          um.gameUrl = nextGame.gameUrl || um.gameUrl;
          um.oppAbbr = oppAbbr;
          um.oppName = nextGame.opponent?.name || oppAbbr;
          um.oppLogoUrl = isTbdOpponent ? '' : nextGame.opponent?.logoUrl || buildEspnTeamLogoUrl(oppAbbr);
          um.homeAway = nextGame.homeAway || 'home';
          um.dateIso = nextGame.dateIso || um.dateIso || um.kickoffIso;
          um.kickoffIso = nextGame.dateIso || um.kickoffIso;
          um.kickoffDisplay = kickoffFmt;
          um.venue = nextGame.venue?.name
            ? `${nextGame.venue.name}${nextGame.venue?.city ? ` (${nextGame.venue.city})` : ''} • ${nextGame.venue?.surface || 'Grass'}`
            : nextGame.venue?.city
              ? `${nextGame.venue.city} • ${nextGame.venue?.surface || 'Grass'}`
              : 'Venue TBD';
          um.broadcast = nextGame.broadcast || '';
          um.betting = null;
          um.weather = null;
          if (isTbdOpponent) {
            um.franchiseHistory = null;
          }
          if (appData.depthChart && nextWk > 0) {
            appData.depthChart.week = nextWk;
          }
          appData.liveGameDay = null;
          appData._oppNewsWire = [];
        }

        if (coachingNeedsRebuild) {
          um.aiMatchupMeta = null;
          um.coachingMatchup = buildDeterministicCoachingMatchup({
            team: activeTeam,
            metaCoaches: appData.meta?.coaches || null,
            week: nextWk,
            oppAbbr,
            oppName: um.oppName || nextGame.opponent?.name || oppAbbr,
            sfRecord: um.sfRecord || appData.meta?.teamRecord || '',
            oppRecord: um.oppRecord,
            oppCoachName: nextGame.opponent?.coach || '',
            homeAway: nextGame.homeAway || um.homeAway || 'home',
            teamStats: appData.scheduleMatchup?.teamStats || null,
            betting: um.betting || null
          });
          um.keyMatchupsMatrix = [];
          if (um.franchiseHistory && !isTbdOpponent) {
            um.franchiseHistory = resolveLiveFranchiseHistoryForOpponent(um.franchiseHistory, {
              teamAbbr: activeTeam.abbr,
              teamNickname: activeTeam.nickname,
              oppAbbr,
              oppShortName: nextGame.opponent?.shortName || um.oppName,
              scheduleGames: appData.scheduleMatchup.schedule || [],
              pfrQueryUrl: buildPfrHeadToHeadUrl(activeTeam.abbr, oppAbbr),
              keepExistingGames: oppAbbr === initialOppAbbr && !oppHealthNeedsReset
            });
          }
          mutated = true;
        }

        if (um.opponentHealth && (weekAdvanced || oppHealthNeedsRosterFetch)) {
          const isDifferentOppTeam = weekAdvanced || oppHealthTeamAbbr !== oppAbbr || um.opponentHealth._needsHydrationForOpp === oppAbbr;
          if (isDifferentOppTeam) {
            um.opponentHealth.teamAbbr = oppAbbr;
            um.opponentHealth.teamName = um.oppName || nextGame.opponent?.name || oppAbbr;
            um.opponentHealth.teamInjuriesUrl = isTbdOpponent
              ? 'https://www.espn.com/nfl/injuries'
              : buildEspnTeamInjuriesUrl(oppAbbr);
            um.opponentHealth.gameDayRoster = null;
            um.opponentHealth.liveInGameInjuries = [];
            um.opponentHealth._hasLiveOfficialCurrentWeekReport = false;
            um.opponentHealth._officialCoveredSlots = {};
            um.opponentHealth._hasOfficialGameDesignations = false;
            um.opponentHealth._liveHealthOverlayApplied = false;
            delete um.opponentHealth._preGameInjuryReport;
            delete um.opponentHealth._preGameKeyStartersHealthy;
            delete um.opponentHealth._needsHydrationForOpp;
            appData.liveGameDay = null;
            um.opponentHealth.injuryReport = [];
            um.opponentHealth.keyStartersHealthy = [];
            um.opponentHealth.irReserve = [];
            um.opponentHealth.activeRoster = [];
            mutated = true;
          }

          if (!isTbdOpponent) {
            const oppSlug = toEspnTeamSlugClient(oppAbbr);
            const [oppRosterRaw, oppDepthRaw, oppSiteDepthJson, oppSiteRosterJson, oppSiteHealthJson, nextOppInjRaw] = await Promise.all([
              fetchCorsJson(`https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/teams/${oppSlug}/roster`).catch(() => null),
              fetchLiveEspnDepthChart(oppSlug).catch(() => null),
              fetchSiteTeamDepthChartJson(oppAbbr).catch(() => null),
              fetchSiteTeamJson(oppAbbr, 'roster.json').catch(() => null),
              fetchSiteTeamJson(oppAbbr, 'health.json').catch(() => null),
              oppAbbr !== initialOppAbbr || !oppInjuriesRaw
                ? fetchCorsJson(
                    `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/injuries?team=${encodeURIComponent(oppSlug)}`
                  ).catch(() => null)
                : Promise.resolve(oppInjuriesRaw)
            ]);
            oppSiteBundleCache = {
              abbr: oppAbbr,
              roster: oppSiteRosterJson,
              depthChart: oppSiteDepthJson,
              health: oppSiteHealthJson
            };
            if (nextOppInjRaw) oppInjuriesRaw = nextOppInjRaw;

            const oppSnapByKey = extractDepthChartSnapPctMap(oppSiteDepthJson, normPlayerNameKey);
            const getOppSnap = nk => (oppSnapByKey.has(nk) ? oppSnapByKey.get(nk) : null);

            const liveSel = select22OffDefStartersFromDepthChart(
              oppDepthRaw?.depthchart || [],
              getOppSnap,
              normPlayerNameKey
            );
            const siteSel = select22OffDefStartersFromDepthChart(
              oppSiteDepthJson,
              getOppSnap,
              normPlayerNameKey
            );

            // Guarantee 100% parity with BOTH ESPN's live depth chart AND our own team depth-chart.json:
            // every #1 listed Offensive/Defensive starter (including 12th base/sub-package starters like NT, SLB, NB)
            // is tagged `isStarter: true` so no listed depth-chart starter is ever labeled `Depth`.
            const oppListedStarterSet = new Set([
              ...(liveSel.listedStarterNames || liveSel.allStarterNames || []),
              ...(siteSel.listedStarterNames || siteSel.allStarterNames || [])
            ]);
            const oppCanonical22Set =
              (liveSel.allStarterNames?.size || 0) > 0
                ? liveSel.allStarterNames
                : siteSel.allStarterNames || oppListedStarterSet;

            const oppDepthSlotMap = new Map(siteSel.slotByNormKey || []);
            for (const dc of oppDepthRaw?.depthchart || []) {
              if (String(dc?.name || '').toLowerCase().includes('special')) continue;
              for (const [slotRaw, posObj] of Object.entries(dc?.positions || {})) {
                const slotUpper = String(slotRaw || '').trim().toUpperCase();
                if (/^(?:PK|K|P|LS|H|PR|KR)\b/.test(slotUpper)) continue;
                (posObj?.athletes || []).slice(0, 3).forEach((ath, idx) => {
                  const nk = normPlayerNameKey(ath?.displayName || ath?.fullName || '');
                  if (!nk) return;
                  if (idx > 0 && oppDepthSlotMap.has(nk)) return;
                  const lbl = /\d$/.test(slotUpper)
                    ? idx === 0
                      ? slotUpper
                      : `${slotUpper} (${idx + 1}nd)`
                    : idx === 0
                      ? /^(?:QB|RB|WR|TE)$/.test(slotUpper)
                        ? `${slotUpper}1`
                        : slotUpper
                      : `${slotUpper}${idx + 1}`;
                  oppDepthSlotMap.set(nk, lbl);
                });
              }
            }

            if (oppRosterRaw?.athletes?.length) {
              const activeOppList = extractActiveRosterFromEspnTeamRoster(oppRosterRaw, oppListedStarterSet).map(p => {
                const nk = normPlayerNameKey(p.name);
                const snapVal = oppSnapByKey.has(nk) ? oppSnapByKey.get(nk) : (p.snapPct ?? null);
                return {
                  ...p,
                  snapPct: snapVal,
                  depthSlot: oppDepthSlotMap.get(nk) || null
                };
              });
              um.opponentHealth.activeRoster = activeOppList;

              // Self-heal any already-populated opponent injury rows whose `isStarter` / `snapPct` were previously missing
              if (Array.isArray(um.opponentHealth.injuryReport) && um.opponentHealth.injuryReport.length > 0) {
                for (const row of um.opponentHealth.injuryReport) {
                  const nk = normPlayerNameKey(row?.name || '');
                  if (!nk) continue;
                  const isSt = oppListedStarterSet.has(nk);
                  if (isSt) {
                    row.isStarter = true;
                    row.role = 'Starter';
                  }
                  if ((row.snapPct == null || row.snapPct === 0) && oppSnapByKey.has(nk)) {
                    row.snapPct = oppSnapByKey.get(nk);
                  }
                  if (!row.depthSlot && oppDepthSlotMap.has(nk)) {
                    row.depthSlot = oppDepthSlotMap.get(nk);
                  }
                }
              }

              const notClearedOppKeys = new Set(
                (um.opponentHealth.injuryReport || [])
                  .filter(r => {
                    const pct = Number(r?.playProbabilityPct ?? 95);
                    const st = String(r?.gameStatus || r?.status || '');
                    const isCleared =
                      /Full Go|Cleared|Likely|In \(Active\)/i.test(String(r?.playBadgeLabel || '')) ||
                      (pct >= 85 && !/\b(?:Out|Doubtful|IR)\b/i.test(st));
                    return !isCleared;
                  })
                  .map(r => normPlayerNameKey(r?.name || ''))
                  .filter(Boolean)
              );

              const starterRolePrio = pos => (['QB', 'WR', 'RB', 'TE', 'DE', 'OLB', 'CB', 'DT', 'S'].includes(pos) ? 0 : 1);
              um.opponentHealth.keyStartersHealthy = activeOppList
                .filter(p => p.isStarter && p.unit !== 'Special Teams' && !notClearedOppKeys.has(normPlayerNameKey(p.name)))
                .sort((a, b) => {
                  const aCanon = oppCanonical22Set.has(normPlayerNameKey(a.name)) ? 0 : 1;
                  const bCanon = oppCanonical22Set.has(normPlayerNameKey(b.name)) ? 0 : 1;
                  if (aCanon !== bCanon) return aCanon - bCanon;
                  return starterRolePrio(a.position) - starterRolePrio(b.position);
                })
                .slice(0, 22)
                .map(p => ({
                  ...p,
                  gameStatus: 'Active • Off Injury Report',
                  playProbabilityPct: 95,
                  playBadgeLabel: '95% • Full Go',
                  shortComment: 'Listed 1st-string on depth chart; active without game designation.'
                }));

              const irList = [];
              for (const grp of oppRosterRaw.athletes) {
                const gKey = String(grp.position || '');
                if (gKey !== 'injuredReserveOrOut' && gKey !== 'suspended') continue;
                for (const ath of grp.items || []) {
                  const nm = ath.fullName || ath.displayName || '';
                  if (!nm) continue;
                  const id = String(ath.id || '');
                  const hs = ath.headshot?.href || (/^\d+$/.test(id) ? `https://a.espncdn.com/i/headshots/nfl/players/full/${id}.png` : '');
                  irList.push({
                    name: nm,
                    position: ath.position?.abbreviation || 'ATH',
                    jersey: ath.jersey != null && ath.jersey !== '' ? Number(ath.jersey) : null,
                    headshotUrl: hs.startsWith('http://') ? `https://${hs.slice(7)}` : hs,
                    espnUrl: buildEspnPlayerUrl(id, nm),
                    status: gKey === 'suspended' ? 'Reserve / Suspended' : 'Injured Reserve',
                    injuryType: ath.injuries?.[0]?.details?.type || (gKey === 'suspended' ? 'League Suspension' : 'Injured Reserve'),
                    projectedReturnWeek: 'TBD',
                    playProbabilityPct: 0,
                    playBadgeLabel: gKey === 'suspended' ? '0% • Suspended' : '0% • IR'
                  });
                }
              }
              um.opponentHealth.irReserve = irList;
              um.opponentHealth.summary = computeTeamHealthSummary({
                injuryReport: um.opponentHealth.injuryReport || [],
                irReserve: irList,
                totalStarters: 22
              });
              mutated = true;
            } else if (oppListedStarterSet.size > 0 && Array.isArray(um.opponentHealth.activeRoster) && um.opponentHealth.activeRoster.length > 0) {
              // Even if live ESPN roster fetch failed while cached activeRoster exists, still self-heal starters from depth chart!
              for (const p of um.opponentHealth.activeRoster) {
                const nk = normPlayerNameKey(p?.name || '');
                if (!nk) continue;
                if (oppListedStarterSet.has(nk)) p.isStarter = true;
                if ((p.snapPct == null || p.snapPct === 0) && oppSnapByKey.has(nk)) {
                  p.snapPct = oppSnapByKey.get(nk);
                }
                if (!p.depthSlot && oppDepthSlotMap.has(nk)) {
                  p.depthSlot = oppDepthSlotMap.get(nk);
                }
              }
              for (const row of um.opponentHealth.injuryReport || []) {
                const nk = normPlayerNameKey(row?.name || '');
                if (!nk) continue;
                if (oppListedStarterSet.has(nk)) {
                  row.isStarter = true;
                  row.role = 'Starter';
                }
                if ((row.snapPct == null || row.snapPct === 0) && oppSnapByKey.has(nk)) {
                  row.snapPct = oppSnapByKey.get(nk);
                }
              }
              um.opponentHealth.summary = computeTeamHealthSummary({
                injuryReport: um.opponentHealth.injuryReport || [],
                irReserve: um.opponentHealth.irReserve || [],
                totalStarters: 22
              });
              mutated = true;
            }
          }
        }
      }

      // Always synchronize live in-game, final-score, flexed kickoff time, TBD, and season-concluded telemetry onto `upcomingMatchup`
      if (nextGame.id && !String(nextGame.id).startsWith('post_')) {
        um.gameId = nextGame.id;
      }
      if (nextGame.dateIso) {
        const nextMs = Date.parse(nextGame.dateIso);
        const prevUmMs = Date.parse(um.dateIso || um.kickoffIso || '');
        const flexedTime = Number.isFinite(nextMs) && (!Number.isFinite(prevUmMs) || Math.abs(nextMs - prevUmMs) >= 60_000);
        if (flexedTime || !um.dateIso || !um.kickoffIso) {
          um.dateIso = nextGame.dateIso;
          um.kickoffIso = nextGame.dateIso;
          const dtFlex = new Date(nextGame.dateIso);
          if (!Number.isNaN(dtFlex.getTime())) {
            const tzFlex = activeTeam.timezone || 'America/Los_Angeles';
            const tzShortFlex = tzFlex === 'America/Los_Angeles' ? 'PT' : /New_York|Detroit|Indiana/i.test(tzFlex) ? 'ET' : /Chicago/i.test(tzFlex) ? 'CT' : 'MT';
            um.kickoffDisplay = `${dtFlex.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: tzFlex })} • ${dtFlex.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tzFlex })} ${tzShortFlex} (${nextGame.broadcast || 'NFL'})`;
          }
        }
      }
      const resolvedState = String(nextGame.statusState || (nextGame.completed ? 'post' : 'pre')).toLowerCase();
      um.liveState = resolvedState;
      um.isGameInProgress = resolvedState === 'in';
      um.completed = Boolean(nextGame.completed);
      if (nextGame.completedAt) um.completedAt = nextGame.completedAt;
      um.isTbd = isTbdOpponent;
      um.seasonConcluded = isSeasonConcluded;
      if (nextGame.statusDetail) {
        um.statusDetail = nextGame.statusDetail;
      }
      if (um.isGameInProgress || um.completed) {
        if (nextGame.sfScore != null) um.sfScore = Number(nextGame.sfScore);
        if (nextGame.oppScore != null) um.oppScore = Number(nextGame.oppScore);
        if (nextGame.result) um.result = nextGame.result;
      } else {
        um.sfScore = null;
        um.oppScore = null;
        um.result = null;
      }

      if (nextGame.id && !String(nextGame.id).startsWith('post_')) {
        const summaryRaw = await prefetchedNextGameSummaryPromise;
        const pc = summaryRaw?.pickcenter?.[0] || null;
        if (um.betting || pc) {
          const activeCfgBet = getActiveTeamConfig();
          const enrichedBet = computeMatchupBettingFields({
            teamAbbr: activeCfgBet.abbr || 'SF',
            oppAbbr: um.oppAbbr || nextGame.opponent?.abbr || 'OPP',
            isHome: (um.homeAway || nextGame.homeAway || 'home') !== 'away',
            spreadRaw: um.betting?.spread || '',
            overUnderRaw: um.betting?.overUnder ?? null,
            openingSpreadRaw: pc ? '' : um.betting?.openingSpread || '',
            moneylineRaw: pc ? '' : um.betting?.moneyline || '',
            restAdvantageRaw: '',
            restAdvantageDays: nextGame.restAdvantageDays ?? null,
            pickcenter: pc,
            schedule: appData.scheduleMatchup?.schedule || [],
            nextGame,
            completedGames: appData.seasonal?.playoffPicture?.simulatorInputs?.completedGames || []
          });
          um.betting = {
            ...(um.betting || {}),
            ...enrichedBet
          };
        }
        // Sync live broadcast & official ESPN outdoor kickoff weather (0 extra requests!)
        const sumComp = summaryRaw?.header?.competitions?.[0];
        const sumBroadcast =
          sumComp?.broadcasts?.[0]?.media?.shortName ||
          sumComp?.broadcasts?.[0]?.names?.[0] ||
          nextGame.broadcast ||
          '';
        if (sumBroadcast) um.broadcast = sumBroadcast;
        const sumVenueIndoor = summaryRaw?.gameInfo?.venue?.indoor;
        const sumWeather = summaryRaw?.gameInfo?.weather || null;
        if (sumVenueIndoor === true) {
          um.weather = { ...(um.weather || {}), indoor: true, source: 'espn' };
        } else if (sumWeather && sumWeather.temperature != null) {
          um.weather = {
            ...(um.weather || {}),
            indoor: false,
            tempF: Math.round(Number(sumWeather.temperature)),
            condition: String(sumWeather.displayValue || um.weather?.condition || '').trim(),
            source: 'espn'
          };
        }
        if (Array.isArray(summaryRaw?.news?.articles) && summaryRaw.news.articles.length > 0) {
          combinedEspnArticles = [...summaryRaw.news.articles, ...combinedEspnArticles];
        }
      }
    }
  }

  // 2b. Authoritative Active/Completed Game Participation (`didNotPlay`), Recap Story & Instant HD Highlight Clips
  const playedInCompletedGameIds = new Set();
  const dnpInCompletedGameIds = new Set();
  let latestCompletedKickoffMsForOverlay = null;
  let latestCompletedSchedGame = null;
  if (Array.isArray(appData.scheduleMatchup?.schedule)) {
    const nowOverlayMs = Date.now();
    const recentTargetGames = appData.scheduleMatchup.schedule
      .filter(g => {
        if (!g?.id || g.isByeWeek) return false;
        if (g.statusState === 'in') return true;
        if (!g.completed) return false;
        const ko = g.dateIso ? Date.parse(g.dateIso) : NaN;
        return Number.isFinite(ko) && ko <= nowOverlayMs + 6 * 3_600_000;
      })
      .sort((a, b) => (Date.parse(b.dateIso || '') || 0) - (Date.parse(a.dateIso || '') || 0));

    const targetGame = recentTargetGames[0] || null;
    if (targetGame?.completed) {
      latestCompletedSchedGame = targetGame;
      if (targetGame.dateIso) {
        const parsedKo = Date.parse(targetGame.dateIso);
        if (Number.isFinite(parsedKo)) latestCompletedKickoffMsForOverlay = parsedKo;
      }
    }

    if (
      targetGame?.id &&
      (targetGame.statusState === 'in' ||
        (latestCompletedKickoffMsForOverlay && nowOverlayMs - latestCompletedKickoffMsForOverlay <= 6.8 * 86_400_000))
    ) {
      const overlayTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
      const evIdEnc = encodeURIComponent(String(targetGame.id));
      const [compSummaryRaw, compCoreRosterRaw] =
        prefetchedCompBundlePromise && preCompGameId === String(targetGame.id)
          ? await prefetchedCompBundlePromise
          : await Promise.all([
              fetchCachedEspnEventSummary(targetGame.id, { timeoutMs: 7500 }),
              targetGame.completed
                ? fetchCorsJson(
                    `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${evIdEnc}/competitions/${evIdEnc}/competitors/${encodeURIComponent(String(overlayTeam.espnId || 25))}/roster`
                  ).catch(() => null)
                : Promise.resolve(null)
            ]);

      const liveOnFieldJerseyById = new Map();
      const liveOnFieldJerseyByNorm = new Map();
      const recordOnFieldJersey = (pid, name, rawJersey) => {
        if (rawJersey === null || rawJersey === undefined || rawJersey === '') return;
        const jStr = String(rawJersey).replace(/^#/, '').trim();
        if (!/^\d{1,2}$/.test(jStr)) return;
        const jNum = Number(jStr);
        if (!Number.isInteger(jNum) || jNum < 0 || jNum > 99) return;
        if (pid) liveOnFieldJerseyById.set(String(pid), jNum);
        const nk = normPlayerNameKey(name || '');
        if (nk) liveOnFieldJerseyByNorm.set(nk, jNum);
      };

      const sfBoxAnyState = (compSummaryRaw?.boxscore?.players || []).find(
        b => normalizeTeamAbbrClient(b?.team?.abbreviation || '') === overlayTeam.abbr
      );
      if (compSummaryRaw && (targetGame.statusState === 'in' || targetGame.completed)) {
        syncLiveGameParticipationIntoAppData(appData, compSummaryRaw, {
          eventId: String(targetGame.id || ''),
          nowMs: nowOverlayMs
        });
      }
      const liveInGamePlayedIds = new Set();
      for (const statGrp of sfBoxAnyState?.statistics || []) {
        for (const athEntry of statGrp?.athletes || []) {
          const pid = athEntry?.athlete?.id != null ? String(athEntry.athlete.id) : '';
          const nm = athEntry?.athlete?.displayName || athEntry?.athlete?.fullName || '';
          recordOnFieldJersey(pid, nm, athEntry?.athlete?.jersey);
          if (pid && targetGame.statusState === 'in') {
            liveInGamePlayedIds.add(pid);
          }
        }
      }
      if (targetGame.statusState === 'in' && liveInGamePlayedIds.size > 0) {
        const mergedInGame = new Set([...(appData._liveInGamePlayedPlayerIds || []).map(String), ...liveInGamePlayedIds]);
        appData._liveInGamePlayedPlayerIds = [...mergedInGame];
      } else if (targetGame.completed) {
        appData._liveInGamePlayedPlayerIds = [];
      }

      const oppBoxAnyState = (compSummaryRaw?.boxscore?.players || []).find(
        b => b?.team?.abbreviation && normalizeTeamAbbrClient(b.team.abbreviation) !== overlayTeam.abbr
      );
      if (targetGame.statusState === 'in' && oppBoxAnyState) {
        const mergedOppInGame = new Set((appData._liveInGameOppPlayedPlayerIds || []).map(String));
        for (const statGrp of oppBoxAnyState.statistics || []) {
          for (const athEntry of statGrp?.athletes || []) {
            const pid = athEntry?.athlete?.id != null ? String(athEntry.athlete.id) : '';
            if (pid) mergedOppInGame.add(pid);
          }
        }
        if (mergedOppInGame.size > 0) {
          appData._liveInGameOppPlayedPlayerIds = [...mergedOppInGame];
        }
      } else if (targetGame.completed) {
        appData._liveInGameOppPlayedPlayerIds = [];
      }

      if (targetGame.completed) {
        for (const entry of compCoreRosterRaw?.entries || []) {
          const pid = entry?.playerId != null ? String(entry.playerId) : '';
          if (!pid) continue;
          if (entry.didNotPlay === false) {
            playedInCompletedGameIds.add(pid);
            recordOnFieldJersey(pid, entry.displayName || '', entry.jersey);
          } else if (entry.didNotPlay === true) {
            dnpInCompletedGameIds.add(pid);
          }
        }
        for (const statGrp of sfBoxAnyState?.statistics || []) {
          for (const athEntry of statGrp?.athletes || []) {
            const pid = athEntry?.athlete?.id != null ? String(athEntry.athlete.id) : '';
            if (pid) {
              playedInCompletedGameIds.add(pid);
              dnpInCompletedGameIds.delete(pid);
            }
          }
        }
        if (playedInCompletedGameIds.size > 0) {
          appData._livePlayedPlayerIds = [...playedInCompletedGameIds];
        }
        if (dnpInCompletedGameIds.size > 0) {
          appData._liveDnpPlayerIds = [...dnpInCompletedGameIds];
        }
        if (compSummaryRaw && appData.scheduleMatchup) {
          primeGamecastCacheFromSummary(compSummaryRaw, { gameMeta: targetGame, appData });
          const parsedRecap = extractCompletedGameRecapSummary(compSummaryRaw, targetGame);
          if (parsedRecap) {
            appData.scheduleMatchup.lastCompletedGameRecap = parsedRecap;
            mutated = true;
          }
        }
      }

      if (liveOnFieldJerseyById.size > 0 || liveOnFieldJerseyByNorm.size > 0) {
        for (const p of appData.roster?.players || []) {
          // Never revert an official club-roster verified jersey back to a stale ESPN boxscore number!
          if (p?.jerseySource === 'club' && p.jersey != null) continue;
          const liveJ =
            (p?.id && liveOnFieldJerseyById.get(String(p.id))) ??
            (p?.name && liveOnFieldJerseyByNorm.get(normPlayerNameKey(p.name))) ??
            null;
          if (liveJ !== null && liveJ !== p.jersey) {
            p.jersey = liveJ;
            mutated = true;
          }
        }
        for (const row of appData.health?.practiceReport || []) {
          const liveJ =
            (row?.playerId && liveOnFieldJerseyById.get(String(row.playerId))) ??
            (row?.name && liveOnFieldJerseyByNorm.get(normPlayerNameKey(row.name))) ??
            null;
          if (liveJ !== null && liveJ !== row.jersey) {
            row.jersey = liveJ;
            mutated = true;
          }
        }
        for (const unit of appData.depthChart?.units || []) {
          for (const row of unit?.rows || []) {
            for (const cand of [...(row?.baselineChain || []), ...(row?.projectedActiveChain || [])]) {
              if (!cand) continue;
              const liveJ =
                (cand.playerId && liveOnFieldJerseyById.get(String(cand.playerId))) ??
                (cand.id && liveOnFieldJerseyById.get(String(cand.id))) ??
                (cand.name && liveOnFieldJerseyByNorm.get(normPlayerNameKey(cand.name))) ??
                null;
              if (liveJ !== null && liveJ !== cand.jersey) {
                cand.jersey = liveJ;
                mutated = true;
              }
            }
          }
        }
      }

      if (compSummaryRaw?.article && compSummaryRaw.article.headline) {
        const recapArt = compSummaryRaw.article;
        const recapHref =
          recapArt.links?.web?.href ||
          `https://www.espn.com/nfl/recap/_/gameId/${encodeURIComponent(String(targetGame.id))}`;
        const recapDesc =
          recapArt.description ||
          appData.scheduleMatchup?.lastCompletedGameRecap?.recapLeadExcerpt ||
          '';
        combinedEspnArticles = [
          {
            id: recapArt.id || `recap_${targetGame.id}`,
            headline: recapArt.headline,
            description: recapDesc,
            published: recapArt.published || new Date().toISOString(),
            byline: recapArt.byline || 'ESPN / AP',
            images: recapArt.images || [],
            links: { web: { href: recapHref } }
          },
          ...combinedEspnArticles
        ];
      }
      if (Array.isArray(compSummaryRaw?.news?.articles) && compSummaryRaw.news.articles.length > 0) {
        combinedEspnArticles = [...compSummaryRaw.news.articles, ...combinedEspnArticles];
      }

      // Ingest instant ESPN HD 16x9 MP4 49ers game & player highlight clips (`summary.videos`) directly into rawStream!
      if (Array.isArray(compSummaryRaw?.videos) && compSummaryRaw.videos.length > 0 && Array.isArray(appData.news?.rawStream)) {
        const rosterPlayers = appData.roster?.players || [];
        const existingUrls = new Set(appData.news.rawStream.map(it => it.url).filter(Boolean));
        const existingStreams = new Set(appData.news.rawStream.map(it => it.videoStreamUrl).filter(Boolean));
        const oppNick = String(targetGame.opponent?.name || '').trim().split(/\s+/).pop() || '';
        const newHighlightClips = [];

        for (const vid of compSummaryRaw.videos) {
          const headline = cleanSensationalistText(vid?.headline || '');
          if (!headline) continue;
          const mp4Raw =
            vid?.links?.source?.HD?.href ||
            vid?.links?.source?.full?.href ||
            vid?.links?.source?.href ||
            '';
          const mp4Https = mp4Raw.startsWith('http://') ? `https://${mp4Raw.slice(7)}` : mp4Raw;
          const webRaw = vid?.links?.web?.href || '';
          const safeWeb = sanitizeExternalUrl(webRaw, mp4Https.startsWith('https://') ? mp4Https : null);
          if (!mp4Https.startsWith('https://') || !safeWeb) continue;
          if (existingUrls.has(safeWeb) || existingStreams.has(mp4Https)) continue;

          const vidFullText = `${headline} ${vid.description || ''}`;
          const mentioned = matchPlayersClient(vidFullText, rosterPlayers, 8);
          const teamVidRe = getTeamEntityRegex(appData);
          const mentionsTeamExplicitly = teamVidRe.test(vidFullText);
          // Exclude opponent-TD celebration clips (e.g. "Dak Prescott lets it fly to George Pickens for a Cowboys TD")
          const isOpponentScoringClip =
            oppNick &&
            new RegExp(`\\bfor\\s+(?:a\\s+|their\\s+|an\\s+)?${escapeClientRegex(oppNick)}\\b`, 'i').test(headline) &&
            !teamVidRe.test(headline) &&
            mentioned.length === 0;
          if (isOpponentScoringClip || (!mentionsTeamExplicitly && mentioned.length === 0)) continue;

          const durNum = Number(vid.duration || 0);
          const durStr =
            durNum > 0
              ? `${Math.floor(durNum / 60)}:${String(Math.round(durNum % 60)).padStart(2, '0')}`
              : '';
          let thumbHttps = String(vid.thumbnail || '');
          if (thumbHttps.startsWith('http://')) thumbHttps = `https://${thumbHttps.slice(7)}`;
          const pubIso = vid.lastModified || vid.originalPublishDate || new Date().toISOString();

          existingUrls.add(safeWeb);
          existingStreams.add(mp4Https);
          newHighlightClips.push({
            id: `espn_hl_vid_${vid.id || hashWireKey(mp4Https)}`,
            type: 'video',
            title: headline,
            summary: cleanSensationalistText(vid.description || ''),
            videoStreamUrl: mp4Https,
            isHighlightClip: true,
            duration: durStr,
            embeddable: true,
            imageUrl: thumbHttps.startsWith('https://') ? thumbHttps : '',
            imageAlt: headline,
            mentionedPlayers: mentioned,
            publishedAt: pubIso,
            url: safeWeb,
            outletId: 'espn',
            outletName: 'ESPN',
            reporterId: null,
            reporterName: 'ESPN Game Highlights',
            author: 'ESPN',
            authorHandle: '@ESPNNFL',
            authorProfileUrl: 'https://x.com/ESPNNFL',
            trustTier: 1,
            wireSource: 'espn_live_highlights',
            isBreaking: false,
            isInGameInjury: false,
            breakingBadge: null,
            breakingPriority: 0,
            category: 'beat',
            signalScore: 90,
            fluffScore: 0,
            isClickbait: false
          });
        }

        if (newHighlightClips.length > 0) {
          appData.news.rawStream = sortNewsWithBreakingPriority(
            dedupeRawStreamAtomically([...newHighlightClips, ...appData.news.rawStream]),
            Date.now(),
            { appData }
          );
          mutated = true;
        }
      }
    }
  }

  // 3. Re-run 10,000-trial Playoff Monte Carlo if standings/scores changed OR if boot-snapshot
  //    patching / stale remainingGames / stale rootingLeverage still need reconciliation.
  if (appData.seasonal?.playoffPicture?.simulatorInputs) {
    try {
      const simIn = appData.seasonal.playoffPicture.simulatorInputs;
      const activeTeamAbbr = normalizeTeamAbbrClient(activeTeam.abbr || 'SF');
      const completedTeamWeeks = new Set(
        (appData.scheduleMatchup?.schedule || [])
          .filter(g => g.completed && (g.seasonType || 'REG') === 'REG' && Number(g.week) >= 1 && Number(g.week) <= 18)
          .map(g => Number(g.week))
      );
      const liveSbMinWeek =
        Number(liveScoreboardRaw?.season?.type ?? 0) === 2 &&
        Number(liveScoreboardRaw?.week?.number ?? 0) >= 2 &&
        Number(liveScoreboardRaw?.week?.number ?? 0) <= 18
          ? Number(liveScoreboardRaw.week.number)
          : null;
      const pruneResult = pruneStalePlayoffRemainingGames(simIn, {
        activeTeamAbbr,
        completedTeamWeeks,
        scheduleGames: appData.scheduleMatchup?.schedule || [],
        minLiveWeek: liveSbMinWeek
      });
      const prunedRemainingCount = pruneResult.prunedCount;
      const rootingIsStale = isRootingLeverageStale(appData.seasonal.playoffPicture, {
        activeTeamAbbr,
        completedTeamWeeks
      });
      const needsPlayoffStep3 = Boolean(
        standingsOrScoresChanged ||
          prunedRemainingCount > 0 ||
          rootingIsStale ||
          simIn._needsPlayoffResync
      );

      if (needsPlayoffStep3) {
        // Recompute 32-team Hierarchical Bayesian Iterative SRS + MOV-Elo + Preseason Prior + QB/Injury ratings
        // so BOTH conferences preserve EPA, venue-adjusted SOS, remaining SOS, and live injury adjustments!
        const standingsForRatings = {};
        const aggEpaByTeam = {};
        const activeConfListForSync =
          Array.isArray(simIn.conferenceTeams) && simIn.conferenceTeams.length > 0
            ? simIn.conferenceTeams
            : simIn.nfcTeams || [];
        for (const nt of activeConfListForSync) {
          const ab = normalizeTeamAbbrClient(nt.abbr);
          standingsForRatings[ab] = {
            wins: Number(nt.wins || 0),
            losses: Number(nt.losses || 0),
            ties: Number(nt.ties || 0),
            pointDiff: Number(nt.pointDiff || 0),
            pointsFor: nt.pointsFor ?? null,
            pointsAgainst: nt.pointsAgainst ?? null,
            netEpaPerGame: nt.netEpaPerGame ?? null
          };
          if (nt.netEpaPerGame != null && Number.isFinite(Number(nt.netEpaPerGame))) {
            aggEpaByTeam[ab] = { netEpaPerGame: Number(nt.netEpaPerGame) };
          }
        }
        const otherStForRatings =
          simIn.otherConferenceStandings && Object.keys(simIn.otherConferenceStandings).length > 0
            ? simIn.otherConferenceStandings
            : simIn.afcStandings || {};
        for (const [rawAb, st] of Object.entries(otherStForRatings)) {
          const ab = normalizeTeamAbbrClient(rawAb);
          standingsForRatings[ab] = {
            wins: Number(st.wins || 0),
            losses: Number(st.losses || 0),
            ties: Number(st.ties || 0),
            pointDiff: Number(st.pointDiff || 0),
            pointsFor: st.pointsFor ?? null,
            pointsAgainst: st.pointsAgainst ?? null,
            netEpaPerGame: st.netEpaPerGame ?? null
          };
          if (st.netEpaPerGame != null && Number.isFinite(Number(st.netEpaPerGame))) {
            aggEpaByTeam[ab] = { netEpaPerGame: Number(st.netEpaPerGame) };
          }
        }
        const leagueRatingsLive = computeLeaguePowerRatings({
          completedGames: simIn.completedGames || [],
          remainingGames: simIn.remainingGames || [],
          preseasonPriors: simIn.preseasonPriors || {},
          weeklyTeamStats: simIn.weeklyTeamStats || null,
          teamAggregateEpa: Object.keys(aggEpaByTeam).length > 0 ? aggEpaByTeam : null,
          standingsByAbbr: standingsForRatings,
          injuryAdjustmentsByTeam: simIn.injuryAdjustmentsByTeam || null,
          currentWeek: Number(appData.meta?.currentWeek || 0) || null
        }).byAbbr;

        const applyRatingsToTeamList = list => {
          for (const nt of list) {
            const ab = normalizeTeamAbbrClient(nt.abbr);
            const lr = leagueRatingsLive[ab];
            if (!lr) continue;
            nt.powerRating = lr.powerRating;
            nt.preseasonPriorSpread = lr.preseasonPriorSpread;
            nt.preseasonPriorElo = lr.preseasonPriorElo;
            nt.sosSpreadAdj = lr.sosSpreadAdj;
            nt.remainingSosSpread = lr.remainingSosSpread;
            nt.remainingSosRank = lr.remainingSosRank;
            nt.qbInjuryEloAdj = lr.qbInjuryEloAdj;
            nt.nonQbInjuryEloAdj = lr.nonQbInjuryEloAdj;
            nt.nextGameEloDelta = lr.nextGameEloDelta;
            if (lr.qbStatusNote) nt.qbStatusNote = lr.qbStatusNote;
          }
        };
        applyRatingsToTeamList(activeConfListForSync);
        if (Array.isArray(simIn.nfcTeams) && simIn.nfcTeams !== activeConfListForSync) {
          applyRatingsToTeamList(simIn.nfcTeams);
        }
        if (!simIn.otherConferenceNextGameDeltas) simIn.otherConferenceNextGameDeltas = {};
        for (const rawAb of Object.keys(otherStForRatings)) {
          const ab = normalizeTeamAbbrClient(rawAb);
          const lr = leagueRatingsLive[ab];
          if (!lr) continue;
          if (simIn.afcRatings) simIn.afcRatings[ab] = lr.powerRating;
          if (simIn.afcPowerRatings) simIn.afcPowerRatings[ab] = lr.powerRating;
          if (simIn.otherConferencePowerRatings) simIn.otherConferencePowerRatings[ab] = lr.powerRating;
          simIn.otherConferenceNextGameDeltas[ab] = lr.nextGameEloDelta;
          const stObj = otherStForRatings[rawAb];
          if (stObj) {
            stObj.preseasonPriorSpread = lr.preseasonPriorSpread;
            stObj.preseasonPriorElo = lr.preseasonPriorElo;
            stObj.sosSpreadAdj = lr.sosSpreadAdj;
            stObj.remainingSosSpread = lr.remainingSosSpread;
            stObj.remainingSosRank = lr.remainingSosRank;
            stObj.qbInjuryEloAdj = lr.qbInjuryEloAdj;
            stObj.nonQbInjuryEloAdj = lr.nonQbInjuryEloAdj;
            stObj.nextGameEloDelta = lr.nextGameEloDelta;
            if (lr.qbStatusNote) stObj.qbStatusNote = lr.qbStatusNote;
          }
        }

        // Defer the single baseline `runPlayoffMonteCarlo` until Step 5 (right after live injury adjustments)
        // so we NEVER run two redundant 10,000-trial simulations back-to-back during the same ESPN overlay pass!
        needsBaselinePlayoffResim = true;
        pendingRootingReselectGames = Boolean(
          pendingRootingReselectGames || prunedRemainingCount > 0 || standingsOrScoresChanged || rootingIsStale
        );
        mutated = true;
      }
    } catch {
      // Keep baseline simulation on error
    }
  }

  // Hydrate any cached post-game injury snapshot now that Step 2 has synced live schedule `completed` flags
  hydrateCachedPostGameInjurySnapshot(appData);

  // 4. Live ESPN Injury Designations (49ers + Upcoming Opponent — ~277 KB per team instead of 8.76 MB league-wide)
  const earlyWeekBlankPractice = isBeforeWeeklyPracticeWindow(nextGameKickoffIso);
  const activeOppAbbr = normalizeTeamAbbrClient(appData.scheduleMatchup.upcomingMatchup?.oppAbbr || '');
  const activeOppName = appData.scheduleMatchup.upcomingMatchup?.oppName || '';
  const sfTeamInj = extractTeamInjuriesFromEspnPayload(sfInjuriesRaw, { isSf: true });
  const oppTeamInj =
    activeOppAbbr && activeOppAbbr !== 'TBD' && activeOppAbbr !== 'BYE' && oppInjuriesRaw
      ? extractTeamInjuriesFromEspnPayload(oppInjuriesRaw, {
          isSf: false,
          oppAbbr: activeOppAbbr,
          oppName: activeOppName
        })
      : null;

  const espnLiveDesignatedSfKeys = new Set();
  const espnLiveDesignatedOppKeys = new Set();
  if (sfTeamInj?.injuries || oppTeamInj?.injuries) {
    if (oppTeamInj?.injuries) {
      for (const item of oppTeamInj.injuries) {
        const stL = String(item?.status || '').trim().toLowerCase();
        if (['out', 'doubtful', 'questionable'].includes(stL)) {
          const ck = canonicalInjuryPlayerKey(item?.athlete?.displayName || '');
          if (ck) espnLiveDesignatedOppKeys.add(ck);
        }
      }
    }

    if (sfTeamInj?.injuries && Array.isArray(appData.roster?.players)) {
      const rosterByNorm = new Map(appData.roster.players.map(p => [normPlayerNameKey(p.name), p]));
      for (const item of sfTeamInj.injuries) {
        const stL = String(item?.status || '').trim().toLowerCase();
        if (['out', 'doubtful', 'questionable'].includes(stL)) {
          const ck = canonicalInjuryPlayerKey(item?.athlete?.displayName || '');
          if (ck) espnLiveDesignatedSfKeys.add(ck);
        }
      }
      const sfRosterNamesForSig = appData.roster.players.map(p => p?.name).filter(Boolean);
      const postKoSigCache = new Map();
      const completedGameEndMsForSig = Number.isFinite(latestCompletedKickoffMsForOverlay)
        ? latestCompletedKickoffMsForOverlay + 3 * 3_600_000
        : 0;
      const resolvePostKickoffWireInjuryForPlayer = playerObj => {
        if (!latestCompletedKickoffMsForOverlay || !playerObj?.name) return null;
        const cacheKey = String(playerObj.id || playerObj.name);
        if (postKoSigCache.has(cacheKey)) return postKoSigCache.get(cacheKey);
        const priorWkNum = latestCompletedSchedGame?.week ? Number(latestCompletedSchedGame.week) : null;
        const priorHist = priorWkNum
          ? (playerObj.health?.weeklyHistory2026 || []).find(h => Number(h?.week) === priorWkNum) || null
          : null;
        const pool = [
          ...(Array.isArray(appData.news?.rawStream) ? appData.news.rawStream : []),
          ...(Array.isArray(playerObj.recentNews) ? playerObj.recentNews : [])
        ];
        const sig = evaluateCorroboratedNewsInjurySignal({
          playerName: playerObj.name,
          playerId: playerObj.id,
          rosterBucket: playerObj.rosterBucket || 'active',
          newsItems: pool,
          rosterPlayerNames: sfRosterNamesForSig,
          nowMs: Date.now(),
          windowStartMs: completedGameEndMsForSig,
          lastCompletedGameKickoffMs: latestCompletedKickoffMsForOverlay,
          lastCompletedWeek: priorWkNum,
          priorWeekInjuryType: priorHist?.injury || ''
        });
        postKoSigCache.set(cacheKey, sig);
        return sig;
      };

      // Preserve a snapshot of the just-completed week's injury report before early-week rollover mutates it
      // so multi-week chronic injury carryover stays idempotent across repeat 60s polls until the new week's official report posts!
      const latestCompWk = Number(latestCompletedSchedGame?.week || 0);
      const upcomingWkNumForRoll = Number(appData.scheduleMatchup.upcomingMatchup?.week || appData.health?.week || 0);
      const teamByeWkForRoll = Number(appData.health?.byeWeek || 0);
      if (
        appData.health &&
        latestCompWk > 0 &&
        preOverlayHealthWeek === latestCompWk &&
        Array.isArray(appData.health.practiceReport) &&
        appData.health.practiceReport.length > 0
      ) {
        appData.health._priorCompletedWeekReport = {
          week: latestCompWk,
          rows: appData.health.practiceReport.map(r => ({ ...r }))
        };
      }
      const priorCompletedHealthByNorm = new Map(
        (appData.health?._priorCompletedWeekReport?.week === latestCompWk
          ? appData.health._priorCompletedWeekReport.rows || []
          : []
        ).map(r => [normPlayerNameKey(r?.name || ''), r])
      );
      const espnItemByNorm = new Map();
      for (const item of sfTeamInj.injuries) {
        const k = normPlayerNameKey(item?.athlete?.displayName || '');
        if (k) espnItemByNorm.set(k, item);
      }

      const applyChronicCarryoverToPlayer = (playerObj, carryInfo) => {
        const prob = computePlayerPlayProbability({
          name: playerObj.name,
          position: playerObj.position,
          experienceYears: playerObj.experienceYears ?? null,
          snapPct: playerObj.primarySnapPct ?? null,
          gameStatus: 'Questionable',
          rosterBucket: 'active',
          sustainedInLastGame: false,
          exitedPriorGameWithoutReturn: false,
          missedPriorGame: false,
          injuryType: carryInfo.injuryType,
          wed: '-',
          thu: '-',
          fri: '-',
          kickoffIso: nextGameKickoffIso,
          weeklyHistory: playerObj.health.weeklyHistory2026 || [],
          weeklyLog: playerObj.weeklyLog2026 || [],
          currentWeek: upcomingWkNumForRoll || undefined,
          byeWeek: teamByeWkForRoll || undefined,
          beatNote: carryInfo.summaryNote
        });
        playerObj.health.isOnPracticeReport = true;
        playerObj.health.isMultiWeekCarryover = true;
        playerObj.health.sustainedInLastGame = false;
        playerObj.health.exitedPriorGameWithoutReturn = false;
        playerObj.health.missedPriorGame = false;
        playerObj.health.isInGameInjury = false;
        playerObj.health.isInGameReturned = false;
        playerObj.health.isHealthyScratch = false;
        playerObj.health.wed = '-';
        playerObj.health.thu = '-';
        playerObj.health.fri = '-';
        playerObj.health._estimatedSlots = {};
        playerObj.health._officialSlots = {};
        playerObj.health.status = 'Questionable';
        playerObj.health.injuryType = carryInfo.injuryType;
        playerObj.health.shortComment = carryInfo.summaryNote;
        playerObj.health.longComment = carryInfo.summaryNote;
        playerObj.health.playProbabilityPct = prob.probabilityPct;
        playerObj.health.playTier = prob.tier;
        playerObj.health.playBadgeLabel = String(prob.badgeLabel || `${prob.probabilityPct}% • GTD`).replace(
          /•\s*Cleared\b/i,
          '• Likely'
        );
        playerObj.health.factors = [
          `Ongoing multi-week ${carryInfo.injuryType} management (${carryInfo.consecutiveWeeks} straight weeks; played Week ${latestCompWk})`,
          ...(prob.factors || []).filter(f => !/missed prior game/i.test(String(f || '')))
        ].slice(0, 4);
      };

      // When rolling over to a new upcoming week (before Wednesday practice), drop prior-week cleared / Vet Rest entries
      if (weekAdvancedFlag || earlyWeekBlankPractice) {
        if (appData.health) {
          appData.health._hasLiveOfficialCurrentWeekSfReport = false;
          appData.health._officialCoveredSlots = {};
          appData.health._hasOfficialGameDesignations = false;
        }
        const liveInjuredKeys = new Set();
        for (const item of sfTeamInj.injuries) {
          const nm = item.athlete?.displayName || '';
          const k = normPlayerNameKey(nm);
          const stL = String(item.status || '').toLowerCase();
          const bPart = item.details?.type || extractBodyPartSafe(item.shortComment || '') || '';
          const isRest =
            isRestOrPersonalInjuryLabel(bPart) || /coach['’]?s?\s+decision|healthy\s+scratch/i.test(bPart);
          if (k && !isRest && (['out', 'doubtful', 'questionable'].includes(stL) || Boolean(bPart))) {
            liveInjuredKeys.add(k);
          }
        }
        for (const p of appData.roster.players) {
          if (!p?.health) continue;
          const k = normPlayerNameKey(p.name);
          const wasVetRest =
            (p.health.wed === 'Vet Rest' && isRestOrPersonalInjuryLabel(p.health.injuryType || '')) ||
            isRestOrPersonalInjuryLabel(p.health.injuryType || '') ||
            /coach['’]?s?\s+decision|healthy\s+scratch/i.test(p.health.injuryType || '');
          // Clear stale prior-week `sustainedInLastGame` / `exitedPriorGameWithoutReturn` flags when the player's
          // injury blurb/stamp predates the just-completed game (e.g. Week 12 Seahawks injuries after Week 13 Giants!).
          const blurbMsCheck = p.health.blurbDateIso ? Date.parse(p.health.blurbDateIso) : NaN;
          const isStalePriorWeekSustained =
            Boolean(p.health.sustainedInLastGame) &&
            !p.health.isInGameInjury &&
            ((latestCompWk > 0 && Number(p.health.sustainedInWeek || 0) > 0 && Number(p.health.sustainedInWeek) < latestCompWk) ||
              (Number.isFinite(latestCompletedKickoffMsForOverlay) &&
                Number.isFinite(blurbMsCheck) &&
                blurbMsCheck < latestCompletedKickoffMsForOverlay - 12 * 3_600_000));
          if (isStalePriorWeekSustained) {
            p.health.sustainedInLastGame = false;
            p.health.exitedPriorGameWithoutReturn = false;
          }
          if (earlyWeekBlankPractice) {
            p.health.wed = '-';
            p.health.thu = '-';
            p.health.fri = '-';
          }
          if (p.rosterBucket === 'active' && !liveInjuredKeys.has(k)) {
            const postKoNotInEspn = resolvePostKickoffWireInjuryForPlayer(p);
            const hasSustainedWireInjury =
              Boolean(p.health.sustainedInLastGame || p.health.isInGameInjury) ||
              Boolean(
                postKoNotInEspn?.hasSignal &&
                  postKoNotInEspn.confidence >= 0.42 &&
                  (postKoNotInEspn.signalType === 'SUSTAINED_IN_GAME_INJURY' || postKoNotInEspn.direction < 0)
              );
            if (hasSustainedWireInjury) {
              continue;
            }
            const chronicCarry = earlyWeekBlankPractice
              ? resolveChronicMultiWeekCarryover({
                  player: p,
                  priorWeekHealthRow: priorCompletedHealthByNorm.get(k) || null,
                  espnItem: espnItemByNorm.get(k) || null,
                  lastCompletedWeek: latestCompWk,
                  upcomingWeek: upcomingWkNumForRoll,
                  byeWeek: teamByeWkForRoll
                })
              : { shouldCarryOver: false };
            if (chronicCarry.shouldCarryOver) {
              applyChronicCarryoverToPlayer(p, chronicCarry);
              continue;
            }
            const hasActiveDesig = ['out', 'doubtful', 'questionable'].includes(
              String(p.health.status || '').toLowerCase()
            );
            const playedCleanlyInLastGame = Boolean(p.id && playedInCompletedGameIds.has(String(p.id)));
            if (weekAdvancedFlag || wasVetRest || !hasActiveDesig || playedCleanlyInLastGame) {
              p.health.isOnPracticeReport = false;
              p.health.isMultiWeekCarryover = false;
              p.health.status = 'Active';
              p.health.injuryType = '';
              p.health.shortComment = '';
              p.health.longComment = '';
              p.health.blurbDateIso = '';
              p.health.factors = [];
              p.health.isHealthyScratch = false;
              p.health.fantasyStatusAbbr = '';
              p.health.isInGameInjury = false;
              p.health.isInGameReturned = false;
              p.health.playProbabilityPct = 95;
              p.health.playTier = 'ACTIVE';
              p.health.playBadgeLabel = '95% • Full Go';
            }
          }
        }
      }

      for (const item of sfTeamInj.injuries) {
        const nm = item.athlete?.displayName || '';
        const rp = rosterByNorm.get(normPlayerNameKey(nm));
        if (!rp || !rp.health) continue;
        const rawStatus = item.status || rp.health.status || 'Active';
        const rawLower = rawStatus.toLowerCase();
        const rawShortIn = cleanSensationalistText(item.shortComment || '');
        const rawLongField = cleanSensationalistText(item.longComment || '');
        const rawLongIn = rawLongField || rawShortIn;
        const freshShortProvided = !isBareStatusPlaceholderComment(rawShortIn);
        const shortC = pickMeaningfulInjuryComment(rawShortIn, rp.health.shortComment);
        const longC =
          freshShortProvided && isBareStatusPlaceholderComment(rawLongField)
            ? rawShortIn
            : pickMeaningfulInjuryComment(rawLongIn, rp.health.longComment, shortC);
        const combinedText = `${shortC} ${longC}`.trim();
        const postKoSig = earlyWeekBlankPractice ? resolvePostKickoffWireInjuryForPlayer(rp) : null;
        const hasPostKickoffInjurySignal = Boolean(
          postKoSig?.hasSignal &&
            postKoSig.confidence >= 0.42 &&
            (postKoSig.signalType === 'SUSTAINED_IN_GAME_INJURY' || postKoSig.direction < 0)
        );
        const bodyPart =
          item.details?.type ||
          extractBodyPartSafe(shortC) ||
          (hasPostKickoffInjurySignal ? postKoSig.inferredInjuryType : '') ||
          rp.health.injuryType ||
          '';
        const fantasyAbbr = item.details?.fantasyStatus?.abbreviation || rp.health.fantasyStatusAbbr || '';
        const pidStr = String(rp.id || '');
        const playedInCompletedGame = playedInCompletedGameIds.has(pidStr)
          ? true
          : dnpInCompletedGameIds.has(pidStr) &&
              (Boolean(rp.health.isOnPracticeReport) || ['out', 'doubtful', 'questionable'].includes(rawLower))
            ? false
            : null;
        const blurbDateIso = item.date || item.notes?.items?.[0]?.date || rp.health.blurbDateIso || null;
        const sfEarlyRoll =
          earlyWeekBlankPractice && rp.rosterBucket === 'active'
            ? resolveEarlyWeekRolloverInput({
                playerName: rp.name,
                rawStatus,
                injuryType: bodyPart,
                shortComment: freshShortProvided ? rawShortIn : shortC,
                longComment: !isBareStatusPlaceholderComment(rawLongField) ? rawLongField : longC,
                upcomingWeek: appData.scheduleMatchup.upcomingMatchup?.week,
                lastCompletedWeek: latestCompletedSchedGame?.week || null,
                blurbDateIso,
                lastCompletedGameKickoffMs: latestCompletedKickoffMsForOverlay,
                playedInCompletedGame,
                hasPostKickoffInjurySignal,
                postKickoffInjuryNote: postKoSig?.leadClause || ''
              })
            : null;
        if (sfEarlyRoll?.skip) {
          const kSkip = normPlayerNameKey(rp.name);
          const chronicCarrySkip = resolveChronicMultiWeekCarryover({
            player: rp,
            priorWeekHealthRow: priorCompletedHealthByNorm.get(kSkip) || null,
            espnItem: item,
            lastCompletedWeek: latestCompWk,
            upcomingWeek: upcomingWkNumForRoll,
            byeWeek: teamByeWkForRoll
          });
          if (chronicCarrySkip.shouldCarryOver) {
            applyChronicCarryoverToPlayer(rp, chronicCarrySkip);
            continue;
          }
          rp.health.isOnPracticeReport = false;
          rp.health.isMultiWeekCarryover = false;
          rp.health.status = 'Active';
          rp.health.injuryType = '';
          rp.health.shortComment = '';
          rp.health.longComment = '';
          rp.health.playProbabilityPct = 95;
          rp.health.playTier = 'ACTIVE';
          rp.health.playBadgeLabel = '95% • Full Go';
          rp.health.factors = [];
          continue;
        }
        if (blurbDateIso) rp.health.blurbDateIso = blurbDateIso;

        const curWkForIrWin = Number(
          appData.scheduleMatchup.upcomingMatchup?.week || appData.health?.week || appData.meta?.currentWeek || 0
        ) || null;
        if (
          rp.rosterBucket === 'ir' &&
          !rp.health.isSeasonEnding &&
          String(fantasyAbbr).toUpperCase() !== 'RESERVE-EX' &&
          (rp.health.isPracticeWindowOpen ||
            hasConfirmedOpen21DayIrWindowSignal(combinedText, { currentWeek: curWkForIrWin })) &&
          !/\bnot\s+(?:yet\s+)?ready\s+to\s+return\s+to\s+practice\b/i.test(combinedText)
        ) {
          rp.health.isPracticeWindowOpen = true;
          if (weekAdvancedFlag && appData.scheduleMatchup.upcomingMatchup?.week) {
            rp.health.projectedReturnWeek = `Week ${appData.scheduleMatchup.upcomingMatchup.week} Activation Window`;
          }
        }

        const isFutureWeekActivationProse =
          /\b(?:expected|likely|slated|projected|on\s+track|set|poised|hoping|plans?)\s+to\s+(?:be\s+activated|activate)\b[^.;]{0,42}\b(?:next\s+week|in\s+week\s+(\d{1,2})|for\s+week\s+(\d{1,2})|ahead\s+of\s+week\s+(\d{1,2})|by\s+week\s+(\d{1,2})|in\s+(?:the\s+)?(?:playoffs?|postseason))\b/i.test(
            combinedText
          ) &&
          (!curWkForIrWin ||
            Number(combinedText.match(/\b(?:in|for|ahead\s+of|by)\s+week\s+(\d{1,2})\b/i)?.[1] || curWkForIrWin + 1) > curWkForIrWin);
        const isIrReturnQ =
          rp.rosterBucket === 'ir' &&
          !rp.health.isSeasonEnding &&
          String(fantasyAbbr).toUpperCase() !== 'RESERVE-EX' &&
          !isFutureWeekActivationProse &&
          !hasDefiniteIrNonActivationOrWindowClosedSignal(combinedText) &&
          (/(listed as questionable|questionable for sunday|questionable for monday|questionable for thursday|questionable for saturday|questionable ahead of)/i.test(
            combinedText
          ) ||
            (Boolean(rp.health.isPracticeWindowOpen) &&
              hasAffirmativePlayOrActivationSignal(combinedText, curWkForIrWin)));

        const hasExplicitGameDesignation = ['out', 'doubtful', 'questionable'].includes(rawLower);
        const isEspnLiveIrStatus =
          rawLower === 'injured reserve' ||
          rawLower === 'ir' ||
          /\binjured\s+reserve\b/i.test(rawLower);
        const espnIrBlurbMs = blurbDateIso ? Date.parse(blurbDateIso) : NaN;
        const seasonYrForOverlayIr = Number(appData.meta?.seasonYear || 2026);
        const preseasonCutoffMs = Date.UTC(seasonYrForOverlayIr, 7, 25);
        const isStalePreseasonEspnIr =
          Number.isFinite(espnIrBlurbMs) &&
          espnIrBlurbMs < preseasonCutoffMs &&
          rp._liveEspnRosterBucket !== 'ir';
        const shouldTransitionActiveToIr =
          rp.rosterBucket === 'active' &&
          !isStalePreseasonEspnIr &&
          (isEspnLiveIrStatus ||
            hasPlacedOnIrSignal(combinedText, {
              currentWeek: appData.scheduleMatchup.upcomingMatchup?.week || appData.health?.week || null,
              lastCompletedWeek: latestCompletedSchedGame?.week || null,
              playerName: rp.name,
              rosterPlayerNames: (appData.roster?.players || []).map(x => x.name)
            }));

        if (shouldTransitionActiveToIr) {
          const txPlacementMapOverlay = extractIrPlacementMapFromLedger(appData?.roster?.transactions || [], {
            rosterPlayers: appData?.roster?.players || [],
            seasonYear: seasonYrForOverlayIr
          });
          const txInfoOverlay = lookupAuthoritativeIrPlacement(rp.name, rp.id, txPlacementMapOverlay);
          const txPlacedIso = txInfoOverlay?.placedOnIrDate || null;
          const validBlurbIso =
            Number.isFinite(espnIrBlurbMs) && espnIrBlurbMs >= Date.UTC(seasonYrForOverlayIr, 7, 1)
              ? new Date(espnIrBlurbMs).toISOString()
              : null;
          const placedIso = txPlacedIso || rp.health.irPlacedDateIso || validBlurbIso || null;
          const curWkNum = Number(
            appData.scheduleMatchup.upcomingMatchup?.week || appData.health?.week || appData.meta?.currentWeek || 1
          );
          const irClass = classifyIrAndReserveTimeline({
            playerName: rp.name,
            rosterPlayerNames: (appData.roster?.players || []).map(x => x.name),
            statusRaw: isEspnLiveIrStatus ? rawStatus : 'Injured Reserve',
            fantasyStatusAbbr: fantasyAbbr || 'IR',
            injuryType: bodyPart || rp.health.injuryType || 'Undisclosed',
            returnDateIso: item.details?.returnDate || null,
            placedDateIso: placedIso,
            txPlacedDateIso: txPlacedIso,
            designatedDateIso: txInfoOverlay?.designatedToReturnDate || null,
            beatNote: combinedText,
            isDesignatedToReturnOpen: Boolean(txInfoOverlay?.designatedToReturnOpen),
            isActivated: false,
            currentWeek: curWkNum,
            byeWeek: appData.health?.byeWeek || 8,
            seasonYear: seasonYrForOverlayIr,
            scheduleEvents: appData.scheduleMatchup?.schedule || []
          });
          rp.rosterBucket = 'ir';
          rp.health.status = irClass.status;
          rp.health.injuryType = irClass.injuryType || bodyPart || rp.health.injuryType || 'Undisclosed';
          rp.health.isSeasonEnding = Boolean(irClass.isSeasonEnding);
          rp.health.isPracticeWindowOpen = Boolean(irClass.isPracticeWindowOpen);
          rp.health.isPracticeWindowExpected = false;
          rp.health.isIrReturnQuestionable = false;
          rp.health.irPlacedDateIso = irClass.irPlacedDateIso || txPlacedIso || null;
          rp.health._irDateSource = txPlacedIso ? 'tx' : validBlurbIso ? 'espn_blurb' : 'unknown';
          rp.health.placedBeforeWeek = irClass.placedBeforeWeek ?? (placedIso ? curWkNum : null);
          rp.health.earliestEligibleWeek = irClass.earliestEligibleWeek ?? null;
          rp.health.projectedReturnWeek = irClass.projectedReturnWeek;
          rp.health.byeWeekNote = irClass.byeWeekNote;
          rp.health.irBeatNote = irClass.beatNote || combinedText;
          rp.health.wed = '-';
          rp.health.thu = '-';
          rp.health.fri = '-';
        }

        const hasEarlyWeekSustainedInjury = earlyWeekBlankPractice && Boolean(bodyPart) && !sfEarlyRoll?.skip;
        const wasOnOfficialReport = Boolean(rp.health.isOnPracticeReport) && !weekAdvancedFlag;

        // Guard against ESPN's T-90m game-day inactives dump marking healthy scratches (e.g. Demarcus Robinson)
        // as `status: "Out"` with no medical body part: keep them in Declared Inactives as Healthy Scratch, NOT on the medical injury report!
        if (
          rp.rosterBucket === 'active' &&
          isEspnHealthyScratchEntry({
            rawStatusLower: rawLower,
            bodyPart,
            shortC: freshShortProvided ? rawShortIn : shortC,
            longC: !isBareStatusPlaceholderComment(rawLongField) ? rawLongField : longC,
            wasPreviouslyOnReport: wasOnOfficialReport
          })
        ) {
          continue;
        }

        if (
          rp.rosterBucket === 'active' &&
          !wasOnOfficialReport &&
          !hasExplicitGameDesignation &&
          !hasEarlyWeekSustainedInjury
        ) {
          continue;
        }

        if (earlyWeekBlankPractice) {
          rp.health.wed = '-';
          rp.health.thu = '-';
          rp.health.fri = '-';
          rp.health._estimatedSlots = {};
          rp.health._officialSlots = {};
        } else if (rp.rosterBucket === 'active' || isIrReturnQ || rp.health.isPracticeWindowOpen) {
          const freshProseText = `${!isBareStatusPlaceholderComment(rawShortIn) ? rawShortIn : ''} ${!isBareStatusPlaceholderComment(rawLongIn) ? rawLongIn : ''}`.trim();
          if (freshProseText) {
            const parsedDays = extractPracticeDaysFromText({
              statusRaw: rawStatus,
              injuryType: bodyPart,
              shortComment: !isBareStatusPlaceholderComment(rawShortIn) ? rawShortIn : '',
              longComment: !isBareStatusPlaceholderComment(rawLongIn) ? rawLongIn : '',
              kickoffIso: nextGameKickoffIso,
              blurbDateIso: item.date || item.notes?.items?.[0]?.date || blurbDateIso || '',
              allowHeuristicFill: false
            });
            const sfOfficialCovered = appData.health?._officialCoveredSlots || {};
            if (!rp.health._estimatedSlots || typeof rp.health._estimatedSlots !== 'object') {
              rp.health._estimatedSlots = {};
            }
            if (!rp.health._slotPubMs || typeof rp.health._slotPubMs !== 'object') {
              rp.health._slotPubMs = { wed: 0, thu: 0, fri: 0 };
            }
            const espnBlurbMs = Date.parse(item.date || item.notes?.items?.[0]?.date || blurbDateIso || '') || 0;
            for (const slot of ['wed', 'thu', 'fri']) {
              const isBlankSlot = !rp.health[slot] || rp.health[slot] === '-';
              const canReplaceStaleEstimate =
                !rp.health._officialSlots?.[slot] &&
                Boolean(rp.health._estimatedSlots?.[slot]) &&
                parsedDays[slot] !== rp.health[slot] &&
                (Boolean(rp.health._estimatedFromCache?.[slot]) ||
                  (espnBlurbMs > 0 && espnBlurbMs >= (rp.health._slotPubMs?.[slot] || 0)));
              if (
                !sfOfficialCovered[slot] &&
                !rp.health._supersededEstSlots?.[slot] &&
                (isBlankSlot || canReplaceStaleEstimate) &&
                parsedDays[slot] &&
                parsedDays[slot] !== '-'
              ) {
                rp.health[slot] = parsedDays[slot];
                rp.health._estimatedSlots[slot] = true;
                if (rp.health._estimatedFromCache) {
                  rp.health._estimatedFromCache[slot] = false;
                }
                if (espnBlurbMs > 0) rp.health._slotPubMs[slot] = espnBlurbMs;
              }
            }
          }
        }

        const effectiveStatusForModel = isIrReturnQ
          ? 'Questionable'
          : rp.rosterBucket === 'ir' || rp.rosterBucket === 'suspended'
            ? rp.health.status || rawStatus
            : sfEarlyRoll
              ? sfEarlyRoll.effectiveStatus
              : hasExplicitGameDesignation
                ? rawStatus
                : hasEarlyWeekSustainedInjury
                  ? 'Questionable'
                  : rp.health.status || rawStatus;

        const pgSnapOverlay = appData.health?._postGameInjurySnapshot || null;
        const pgSnapMatchesOverlayWk =
          Boolean(pgSnapOverlay && Array.isArray(pgSnapOverlay.entries) && pgSnapOverlay.entries.length > 0) &&
          (!latestCompletedSchedGame?.week ||
            !pgSnapOverlay.week ||
            Number(pgSnapOverlay.week) === Number(latestCompletedSchedGame.week));
        const pgSnapOverlayEntry = pgSnapMatchesOverlayWk
          ? pgSnapOverlay.entries.find(
              e =>
                e &&
                e.returnOutcome !== 'returned' &&
                ((e.playerId && rp.id && String(e.playerId) === String(rp.id)) ||
                  (e.key && normPlayerNameKey(rp.name) === normPlayerNameKey(e.name || e.key)))
            ) || null
          : null;
        const overlaySustainedInLastGame = sfEarlyRoll?.missedPriorGame
          ? false
          : Boolean(sfEarlyRoll?.sustainedInLastGame || rp.health.sustainedInLastGame || pgSnapOverlayEntry);
        const overlayExitedWithoutReturn = sfEarlyRoll?.missedPriorGame
          ? false
          : Boolean(
              sfEarlyRoll?.exitedWithoutReturn ||
                postKoSig?.exitedWithoutReturn ||
                rp.health.exitedPriorGameWithoutReturn ||
                pgSnapOverlayEntry?.returnOutcome === 'did_not_return'
            );
        const overlayPostGameDiag =
          rp.health.postGameDiagnosticLabel || pgSnapOverlayEntry?.diagnosticLabel || '';

        const playProb = computePlayerPlayProbability({
          name: rp.name,
          position: rp.position,
          experienceYears: rp.experienceYears ?? null,
          snapPct: rp.primarySnapPct ?? null,
          rosterBucket: rp.rosterBucket,
          isSeasonEnding: Boolean(rp.health.isSeasonEnding),
          isPracticeWindowOpen: Boolean(rp.health.isPracticeWindowOpen),
          designatedDateIso: rp.health.designatedDateIso || '',
          kickoffIso: nextGameKickoffIso,
          schedule: appData.scheduleMatchup?.schedule || [],
          upcomingOppName: appData.scheduleMatchup.upcomingMatchup?.oppName || '',
          upcomingOppAbbr: appData.scheduleMatchup.upcomingMatchup?.oppAbbr || '',
          blurbDateIso,
          lastCompletedGameKickoffMs: latestCompletedKickoffMsForOverlay,
          fantasyStatusAbbr: fantasyAbbr,
          gameStatus: effectiveStatusForModel,
          priorWeekStatus: rawStatus,
          missedPriorGame: sfEarlyRoll
            ? sfEarlyRoll.missedPriorGameKnown
              ? sfEarlyRoll.missedPriorGame
              : undefined
            : undefined,
          priorWeekPracticed: sfEarlyRoll ? sfEarlyRoll.priorWeekPracticed : undefined,
          sustainedInLastGame: overlaySustainedInLastGame,
          exitedPriorGameWithoutReturn: overlayExitedWithoutReturn,
          postGameDiagnosticLabel: overlayPostGameDiag,
          weeklyHistory: rp.health.weeklyHistory2026 || [],
          weeklyLog: rp.weeklyLog2026 || [],
          currentWeek: appData.scheduleMatchup.upcomingMatchup?.week,
          byeWeek: appData.health?.byeWeek || 8,
          isIrReturnQuestionable: isIrReturnQ,
          injuryType: bodyPart,
          wed: rp.health.wed,
          thu: rp.health.thu,
          fri: rp.health.fri,
          estimatedSlots: rp.health._estimatedSlots || null,
          beatNote: sfEarlyRoll ? sfEarlyRoll.beatNoteForModel : combinedText
        });

        // Preserve authoritative IR sub-status ('Season-Ending IR', 'IR — 21-Day Window Open', 'Reserve / PUP', 'Reserve / Roster Exemption', etc.)
        if (rp.rosterBucket === 'active') {
          rp.health.status = sfEarlyRoll
            ? sfEarlyRoll.effectiveStatus
            : hasExplicitGameDesignation
              ? rawStatus
              : hasEarlyWeekSustainedInjury
                ? 'Questionable'
                : rp.health.status;
        } else if (isIrReturnQ && playProb.probabilityPct > 0) {
          rp.health.status = 'IR — 21-Day Window Open (Questionable)';
        } else if (rp.rosterBucket === 'ir' && rp.health.isPracticeWindowOpen) {
          rp.health.status = 'IR — 21-Day Window Open';
        }
        if (fantasyAbbr) rp.health.fantasyStatusAbbr = fantasyAbbr;
        if (bodyPart && (rp.rosterBucket === 'active' || !rp.health.injuryType || rp.health.injuryType === 'Undisclosed')) {
          rp.health.injuryType = bodyPart;
        }
        if (sfEarlyRoll?.missedPriorGame) {
          rp.health.sustainedInLastGame = false;
          rp.health.exitedPriorGameWithoutReturn = false;
        } else if (hasPostKickoffInjurySignal) {
          rp.health.sustainedInLastGame = true;
          if (latestCompletedSchedGame?.week) rp.health.sustainedInWeek = Number(latestCompletedSchedGame.week);
          if (postKoSig?.exitedWithoutReturn) rp.health.exitedPriorGameWithoutReturn = true;
        } else if (overlaySustainedInLastGame) {
          rp.health.sustainedInLastGame = true;
          if (latestCompletedSchedGame?.week) rp.health.sustainedInWeek = Number(latestCompletedSchedGame.week);
          if (overlayExitedWithoutReturn) rp.health.exitedPriorGameWithoutReturn = true;
          if (overlayPostGameDiag) rp.health.postGameDiagnosticLabel = overlayPostGameDiag;
        }
        if (sfEarlyRoll?.missedPriorGameKnown) {
          rp.health.missedPriorGame = Boolean(sfEarlyRoll.missedPriorGame);
        }
        if (sfEarlyRoll && sfEarlyRoll.priorWeekPracticed != null) {
          rp.health.priorWeekPracticed = sfEarlyRoll.priorWeekPracticed;
        }
        const stalePregameClearanceInEspn =
          hasPostKickoffInjurySignal &&
          /\b(is active for (?:sunday|monday|thursday|saturday)|given the green light to play|cleared by medical staff to play)\b/i.test(
            combinedText
          );
        if (stalePregameClearanceInEspn && postKoSig?.leadClause) {
          rp.health.shortComment = postKoSig.leadClause;
          rp.health.longComment = postKoSig.leadClause;
        } else {
          if (shortC && !isBareStatusPlaceholderComment(shortC)) rp.health.shortComment = shortC;
          if (longC && !isBareStatusPlaceholderComment(longC)) rp.health.longComment = longC;
        }
        rp.health.playProbabilityPct = playProb.probabilityPct;
        rp.health.playTier = playProb.tier;
        rp.health.playBadgeLabel = playProb.badgeLabel;
        rp.health.factors = playProb.factors;
        const recentIrEvalForOverlay =
          rp.rosterBucket === 'ir'
            ? evaluateRecentIrInjuryReportWindow({
                rosterBucket: 'ir',
                status: rp.health.status,
                fantasyStatusAbbr: rp.health.fantasyStatusAbbr || fantasyAbbr || '',
                isPracticeWindowOpen: Boolean(rp.health.isPracticeWindowOpen),
                irPlacedDateIso: rp.health.irPlacedDateIso || null,
                placedBeforeWeek: rp.health.placedBeforeWeek ?? null,
                schedule: appData.scheduleMatchup?.schedule || [],
                currentWeek: appData.scheduleMatchup.upcomingMatchup?.week || appData.health?.week || null,
                seasonConcluded: Boolean(appData.scheduleMatchup.upcomingMatchup?.seasonConcluded)
              })
            : { shouldStayOnReport: false };
        if (rp.rosterBucket === 'ir') {
          rp.health.isRecentIrPlacement = recentIrEvalForOverlay.shouldStayOnReport;
        }
        rp.health.isOnPracticeReport =
          (rp.rosterBucket === 'active' &&
            (wasOnOfficialReport || hasExplicitGameDesignation || hasEarlyWeekSustainedInjury)) ||
          Boolean(
            rp.rosterBucket === 'ir' &&
              ((rp.health.isPracticeWindowOpen && playProb.probabilityPct > 0) ||
                recentIrEvalForOverlay.shouldStayOnReport)
          );
      }

      if (appData.health) {
        appData.health.practiceReport = appData.roster.players
          .filter(p => p.health?.isOnPracticeReport)
          .sort((a, b) => a.health.playProbabilityPct - b.health.playProbabilityPct || (b.capHit2026 || 0) - (a.capHit2026 || 0))
          .map(p => ({
            playerId: p.id,
            name: p.name,
            position: p.position,
            jersey: p.jersey,
            headshotUrl: p.headshotUrl || '',
            rosterBucket: p.rosterBucket || 'active',
            isIrReturnWindow: p.rosterBucket === 'ir' && Boolean(p.health.isPracticeWindowOpen),
            isRecentIrPlacement: p.rosterBucket === 'ir' && Boolean(p.health.isRecentIrPlacement),
            ...(p.health.irPlacedDateIso ? { irPlacedDateIso: p.health.irPlacedDateIso } : {}),
            ...(p.health.placedBeforeWeek != null ? { placedBeforeWeek: p.health.placedBeforeWeek } : {}),
            wed: earlyWeekBlankPractice ? '-' : p.health.wed || '-',
            thu: earlyWeekBlankPractice ? '-' : p.health.thu || '-',
            fri: earlyWeekBlankPractice ? '-' : p.health.fri || '-',
            estimatedSlots: {
              wed: Boolean(!earlyWeekBlankPractice && p.health._estimatedSlots?.wed && p.health.wed && p.health.wed !== '-'),
              thu: Boolean(!earlyWeekBlankPractice && p.health._estimatedSlots?.thu && p.health.thu && p.health.thu !== '-'),
              fri: Boolean(!earlyWeekBlankPractice && p.health._estimatedSlots?.fri && p.health.fri && p.health.fri !== '-')
            },
            injuryType:
              p.health.injuryType ||
              (p.health.wed === 'Vet Rest'
                ? 'NIR - Veteran Rest'
                : /^(?:active|no designation)/i.test(String(p.health.status || '').trim())
                  ? 'Cleared — No Designation'
                  : 'Undisclosed'),
            gameStatus: p.health.status,
            playProbabilityPct: p.health.playProbabilityPct,
            playBadgeLabel: p.health.playBadgeLabel,
            archetypeNote: p.health.archetypeNote || '',
            factors: p.health.factors || [],
            blurbDateIso: p.health.blurbDateIso || null,
            sustainedInLastGame: Boolean(p.health.sustainedInLastGame),
            ...(p.health.sustainedInWeek ? { sustainedInWeek: Number(p.health.sustainedInWeek) } : {}),
            exitedPriorGameWithoutReturn: Boolean(p.health.exitedPriorGameWithoutReturn),
            beatComment: pickMeaningfulInjuryComment(p.health.longComment, p.health.shortComment, p.health.irBeatNote)
          }));
        if (Array.isArray(appData.health.irAndReserveTracker)) {
          appData.health.irAndReserveTracker = rankAppDataIrTrackerEntries(
            appData.roster.players
              .filter(p => p.rosterBucket === 'ir' || p.rosterBucket === 'suspended')
              .map(p => ({
                playerId: p.id,
                name: p.name,
                position: p.position,
                jersey: p.jersey,
                headshotUrl: p.headshotUrl || '',
                injuryType: p.health.injuryType || 'Undisclosed',
                status: p.health.isIrReturnQuestionable
                  ? 'IR — 21-Day Window Open (Questionable)'
                  : p.health.status || 'Injured Reserve',
                isSeasonEnding: Boolean(p.health.isSeasonEnding),
                isPracticeWindowOpen: Boolean(p.health.isPracticeWindowOpen),
                isPracticeWindowExpected: Boolean(p.health.isPracticeWindowExpected),
                isRecentIrPlacement: Boolean(p.health.isRecentIrPlacement),
                ...(p.health.irPlacedDateIso ? { irPlacedDateIso: p.health.irPlacedDateIso } : {}),
                wed: earlyWeekBlankPractice ? '-' : p.health.wed || '-',
                thu: earlyWeekBlankPractice ? '-' : p.health.thu || '-',
                fri: earlyWeekBlankPractice ? '-' : p.health.fri || '-',
                estimatedSlots: {
                  wed: Boolean(!earlyWeekBlankPractice && p.health._estimatedSlots?.wed && p.health.wed && p.health.wed !== '-'),
                  thu: Boolean(!earlyWeekBlankPractice && p.health._estimatedSlots?.thu && p.health.thu && p.health.thu !== '-'),
                  fri: Boolean(!earlyWeekBlankPractice && p.health._estimatedSlots?.fri && p.health.fri && p.health.fri !== '-')
                },
                placedBeforeWeek: p.health.placedBeforeWeek ?? 1,
                earliestEligibleWeek: p.health.earliestEligibleWeek ?? null,
                projectedReturnWeek: p.health.projectedReturnWeek || 'TBD',
                byeWeekNote: p.health.byeWeekNote || '4-game NFL minimum requirement',
                playProbabilityPct: p.health.playProbabilityPct ?? 0,
                playBadgeLabel:
                  p.health.playBadgeLabel ||
                  (p.health.isSeasonEnding
                    ? '0% • Out for Season'
                    : p.rosterBucket === 'suspended'
                      ? '0% • Suspended'
                      : '0% • IR'),
                beatNote: pickMeaningfulInjuryComment(p.health.irBeatNote, p.health.longComment, p.health.shortComment)
              })),
            appData
          );
        }
        if (Array.isArray(appData.health._preGamePracticeReport)) {
          appData.health._preGamePracticeReport = mergeNonDestructivePreGameRows(
            appData.health._preGamePracticeReport,
            appData.health.practiceReport
          );
        }
      }
      mutated = true;
    }

    if (oppTeamInj?.injuries && appData.scheduleMatchup.upcomingMatchup?.opponentHealth) {
      const oh = appData.scheduleMatchup.upcomingMatchup.opponentHealth;
      const ohMatchesActiveOpp =
        !activeOppAbbr || !oh.teamAbbr || normalizeTeamAbbrClient(oh.teamAbbr) === activeOppAbbr;
      if (!ohMatchesActiveOpp) {
        oh.teamAbbr = activeOppAbbr;
        oh.teamName = activeOppName || activeOppAbbr;
        oh.injuryReport = [];
        oh.keyStartersHealthy = [];
        oh.irReserve = [];
        oh.activeRoster = [];
        delete oh._preGameInjuryReport;
        delete oh._preGameKeyStartersHealthy;
      }
      // Roster membership cross-check so players from a prior week's opponent (e.g. Giants players inside Rams table)
      // can NEVER survive in `existingReportByKey` when the active opponent's live roster is loaded!
      const liveOppRosterKeySet =
        Array.isArray(oh.activeRoster) && oh.activeRoster.length >= 25
          ? new Set(
              [
                ...oh.activeRoster.map(p => normPlayerNameKey(p?.name || '')),
                ...(oh.irReserve || []).map(p => normPlayerNameKey(p?.name || '')),
                ...oppTeamInj.injuries.map(it => normPlayerNameKey(it?.athlete?.displayName || ''))
              ].filter(Boolean)
            )
          : null;
      const existingReportByKey = new Map(
        (ohMatchesActiveOpp ? oh.injuryReport || [] : [])
          .filter(p => {
            if (!p?.name) return false;
            const nk = normPlayerNameKey(p.name);
            if (liveOppRosterKeySet && !liveOppRosterKeySet.has(nk)) return false;
            if (!earlyWeekBlankPractice && !weekAdvancedFlag) return true;
            const stL = String(p.preGameStatus || p.gameStatus || '').toLowerCase();
            const injL = String(p.injuryType || '').toLowerCase();
            if (isRestOrPersonalInjuryLabel(injL) || (p.wed === 'Vet Rest' && isRestOrPersonalInjuryLabel(injL))) return false;
            return ['out', 'inactive', 'doubtful', 'questionable'].includes(stL) || Boolean(p.isIrReturnQuestionable);
          })
          .map(p => [
            normPlayerNameKey(p.name),
            earlyWeekBlankPractice ? { ...p, wed: '-', thu: '-', fri: '-' } : p
          ])
      );
      // Merge opponent roster/starter metadata non-destructively so a stale `injuryReport` or `irReserve` row
      // with `isStarter: false` / `snapPct: null` NEVER overwrites verified starter status from `activeRoster` or `keyStartersHealthy`!
      const prevByName = new Map();
      for (const p of [
        ...(oh.irReserve || []),
        ...(oh.injuryReport || []),
        ...(oh.keyStartersHealthy || []),
        ...(oh.activeRoster || [])
      ]) {
        const nk = normPlayerNameKey(p?.name || '');
        if (!nk) continue;
        const cur = prevByName.get(nk);
        if (!cur) {
          prevByName.set(nk, { ...p });
        } else {
          prevByName.set(nk, {
            ...cur,
            ...p,
            isStarter: Boolean(cur.isStarter || p.isStarter),
            snapPct:
              (Number.isFinite(Number(p.snapPct)) && Number(p.snapPct) > 0 ? Number(p.snapPct) : null) ??
              (Number.isFinite(Number(cur.snapPct)) && Number(cur.snapPct) > 0 ? Number(cur.snapPct) : null) ??
              p.snapPct ??
              cur.snapPct ??
              null,
            depthSlot: p.depthSlot || cur.depthSlot || null,
            jersey: p.jersey ?? cur.jersey ?? null,
            headshotUrl: p.headshotUrl || cur.headshotUrl || '',
            espnUrl: p.espnUrl || cur.espnUrl || '',
            injuryType: p.injuryType || cur.injuryType || ''
          });
        }
      }
      const mergedByKey = new Map(existingReportByKey);

      for (const item of oppTeamInj.injuries) {
        const ath = item.athlete || {};
        const nm = ath.displayName || '';
        const nKey = normPlayerNameKey(nm);
        if (!nKey) continue;
        const prevEntry = prevByName.get(nKey) || null;
        const existingRep = existingReportByKey.get(nKey) || null;
        const rawSt = item.status || 'Active';
        const stLower = rawSt.toLowerCase();
        const rawOppShort = cleanSensationalistText(item.shortComment || '');
        const rawOppLong = cleanSensationalistText(item.longComment || rawOppShort);
        const shortC = pickMeaningfulInjuryComment(rawOppShort, existingRep?.shortComment);
        const longC = pickMeaningfulInjuryComment(rawOppLong, existingRep?.longComment, shortC);
        const combinedLower = `${shortC} ${longC}`.toLowerCase();
        const oppWkForIrWin = Number(appData.scheduleMatchup.upcomingMatchup?.week || appData.meta?.currentWeek || 0) || null;
        const isOppFutureWeekActivation =
          /\b(?:expected|likely|slated|projected|on\s+track|set|poised|hoping|plans?)\s+to\s+(?:be\s+activated|activate)\b[^.;]{0,42}\b(?:next\s+week|in\s+week\s+(\d{1,2})|for\s+week\s+(\d{1,2})|ahead\s+of\s+week\s+(\d{1,2})|by\s+week\s+(\d{1,2})|in\s+(?:the\s+)?(?:playoffs?|postseason))\b/i.test(
            combinedLower
          ) &&
          (!oppWkForIrWin ||
            Number(combinedLower.match(/\b(?:in|for|ahead\s+of|by)\s+week\s+(\d{1,2})\b/i)?.[1] || oppWkForIrWin + 1) > oppWkForIrWin);
        const oppHasOpenWindow =
          Boolean(existingRep?.isPracticeWindowOpen || existingRep?.isIrReturnWindow) ||
          hasConfirmedOpen21DayIrWindowSignal(`${shortC} ${longC}`, { currentWeek: oppWkForIrWin });
        const isIrRetQ =
          stLower.includes('injured reserve') &&
          !isOppFutureWeekActivation &&
          !hasDefiniteIrNonActivationOrWindowClosedSignal(`${shortC} ${longC}`) &&
          (/listed as questionable|questionable for (?:sunday|monday|thursday|saturday)|questionable ahead of/i.test(
            combinedLower
          ) ||
            (oppHasOpenWindow && hasAffirmativePlayOrActivationSignal(`${shortC} ${longC}`, oppWkForIrWin)));
        if (stLower.includes('injured reserve') && !isIrRetQ) continue;

        const bodyPart = item.details?.type || extractBodyPartSafe(shortC) || existingRep?.injuryType || prevEntry?.injuryType || '';
        const oppEarlyRoll =
          earlyWeekBlankPractice && !isIrRetQ
            ? resolveEarlyWeekRolloverInput({
                playerName: nm,
                rawStatus: rawSt,
                injuryType: bodyPart,
                shortComment: !isBareStatusPlaceholderComment(rawOppShort) ? rawOppShort : shortC,
                longComment: !isBareStatusPlaceholderComment(rawOppLong) ? rawOppLong : longC,
                upcomingWeek: appData.scheduleMatchup.upcomingMatchup?.week,
                lastCompletedWeek: latestCompletedSchedGame?.week || null,
                blurbDateIso: item.date || item.notes?.items?.[0]?.date || null,
                lastCompletedGameKickoffMs: latestCompletedKickoffMsForOverlay
              })
            : null;
        if (oppEarlyRoll?.skip) {
          mergedByKey.delete(nKey);
          continue;
        }

        // Guard against ESPN's T-90m game-day inactives dump marking opponent healthy scratches (e.g. Emergency 3rd QB)
        // as `status: "Out"` / `"Undisclosed"` on the medical Injury Report!
        if (
          !isIrRetQ &&
          isEspnHealthyScratchEntry({
            rawStatusLower: stLower,
            bodyPart,
            shortC: !isBareStatusPlaceholderComment(rawOppShort) ? rawOppShort : shortC,
            longC: !isBareStatusPlaceholderComment(rawOppLong) ? rawOppLong : longC,
            wasPreviouslyOnReport: Boolean(existingRep)
          })
        ) {
          continue;
        }

        const isReportWorthy =
          Boolean(existingRep) ||
          isIrRetQ ||
          ['out', 'doubtful', 'questionable'].includes(stLower) ||
          (earlyWeekBlankPractice && Boolean(bodyPart) && !oppEarlyRoll?.skip) ||
          (existingReportByKey.size === 0 &&
            Boolean(bodyPart) &&
            /(designation|questionable|ruled out|will miss|doubtful)/i.test(shortC));
        if (!isReportWorthy) continue;

        const headshot = ath.headshot?.href || prevEntry?.headshotUrl || '';
        const espnIdM = headshot.match(/\/(\d+)\.png/);
        const espnId = String(ath.id || (espnIdM ? espnIdM[1] : '') || '');
        const freshOppProse = `${!isBareStatusPlaceholderComment(rawOppShort) ? rawOppShort : ''} ${
          !isBareStatusPlaceholderComment(rawOppLong) ? rawOppLong : ''
        }`.trim();
        const oppBlurbDateIso = item.date || item.notes?.items?.[0]?.date || existingRep?.blurbDateIso || null;
        const parsedOppDays =
          !earlyWeekBlankPractice && (freshOppProse || !existingRep)
            ? extractPracticeDaysFromText({
                statusRaw: isIrRetQ ? 'Questionable' : rawSt,
                injuryType: bodyPart,
                shortComment: !isBareStatusPlaceholderComment(rawOppShort) ? rawOppShort : shortC,
                longComment: !isBareStatusPlaceholderComment(rawOppLong) ? rawOppLong : longC,
                kickoffIso: nextGameKickoffIso,
                blurbDateIso: oppBlurbDateIso || '',
                allowHeuristicFill: false
              })
            : { wed: '-', thu: '-', fri: '-' };
        const oppOfficialCoveredNow = oh._officialCoveredSlots || {};
        const pickOppEspnSlot = slot => {
          if (earlyWeekBlankPractice) return { val: '-', est: false };
          if (existingRep?.[slot] && existingRep[slot] !== '-') {
            return { val: existingRep[slot], est: Boolean(existingRep.estimatedSlots?.[slot]) };
          }
          if (!oppOfficialCoveredNow[slot] && parsedOppDays[slot] && parsedOppDays[slot] !== '-') {
            return { val: parsedOppDays[slot], est: true };
          }
          return { val: '-', est: false };
        };
        const oppW = pickOppEspnSlot('wed');
        const oppT = pickOppEspnSlot('thu');
        const oppF = pickOppEspnSlot('fri');
        const wed = oppW.val;
        const thu = oppT.val;
        const fri = oppF.val;
        const oppEspnEstimatedSlots = { wed: oppW.est, thu: oppT.est, fri: oppF.est };
        const effectiveOppGameSt = isIrRetQ
          ? 'Questionable'
          : oppEarlyRoll
            ? oppEarlyRoll.effectiveStatus
            : ['out', 'doubtful', 'questionable'].includes(stLower)
              ? rawSt
              : earlyWeekBlankPractice && Boolean(bodyPart)
                ? 'Questionable'
                : existingRep?.gameStatus && ['Out', 'Doubtful', 'Questionable'].includes(existingRep.gameStatus)
                  ? existingRep.gameStatus
                  : rawSt;

        const prob = computePlayerPlayProbability({
          name: nm,
          position: ath.position?.abbreviation || prevEntry?.position || 'ATH',
          snapPct: prevEntry?.snapPct ?? null,
          gameStatus: effectiveOppGameSt,
          priorWeekStatus: rawSt,
          kickoffIso: nextGameKickoffIso,
          lastCompletedGameKickoffMs: latestCompletedKickoffMsForOverlay,
          missedPriorGame: oppEarlyRoll
            ? oppEarlyRoll.missedPriorGameKnown
              ? oppEarlyRoll.missedPriorGame
              : undefined
            : undefined,
          priorWeekPracticed: oppEarlyRoll ? oppEarlyRoll.priorWeekPracticed : undefined,
          sustainedInLastGame: oppEarlyRoll ? Boolean(oppEarlyRoll.sustainedInLastGame) : undefined,
          exitedPriorGameWithoutReturn: oppEarlyRoll ? Boolean(oppEarlyRoll.exitedWithoutReturn) : undefined,
          rosterBucket: isIrRetQ ? 'ir' : 'active',
          injuryType: bodyPart,
          wed,
          thu,
          fri,
          estimatedSlots: oppEspnEstimatedSlots,
          beatNote: oppEarlyRoll ? oppEarlyRoll.beatNoteForModel : `${shortC} ${longC}`
        });

        const resolvedOppRowId =
          espnId || existingRep?.id || existingRep?.playerId || prevEntry?.id || prevEntry?.playerId || undefined;
        mergedByKey.set(nKey, {
          ...(resolvedOppRowId ? { id: String(resolvedOppRowId), playerId: String(resolvedOppRowId) } : {}),
          name:
            prevEntry?.name && existingRep?.name && prevEntry.name.length > existingRep.name.length
              ? prevEntry.name
              : existingRep?.name || prevEntry?.name || nm,
          position: ath.position?.abbreviation || prevEntry?.position || 'ATH',
          unit: prevEntry?.unit || classifyRosterUnit(ath.position?.abbreviation || prevEntry?.position || '', ''),
          jersey: prevEntry?.jersey ?? null,
          headshotUrl: headshot.startsWith('http://') ? `https://${headshot.slice(7)}` : headshot,
          espnUrl: prevEntry?.espnUrl || buildEspnPlayerUrl(espnId, nm),
          snapPct: prevEntry?.snapPct ?? null,
          wed,
          thu,
          fri,
          estimatedSlots: oppEspnEstimatedSlots,
          ...(existingRep?._officialSlots ? { _officialSlots: { ...existingRep._officialSlots } } : {}),
          injuryType: bodyPart || 'Undisclosed',
          gameStatus: isIrRetQ
            ? 'IR Return Window (Q)'
            : effectiveOppGameSt.toLowerCase() === 'active'
              ? 'No Designation (Cleared)'
              : effectiveOppGameSt,
          shortComment: shortC || existingRep?.shortComment || '',
          longComment: longC || existingRep?.longComment || '',
          blurbDateIso: oppBlurbDateIso || existingRep?.blurbDateIso || null,
          isStarter: Boolean(prevEntry?.isStarter || existingRep?.isStarter),
          role: Boolean(prevEntry?.isStarter || existingRep?.isStarter) ? 'Starter' : 'Depth',
          depthSlot: prevEntry?.depthSlot || existingRep?.depthSlot || null,
          isIrReturnQuestionable: isIrRetQ,
          playProbabilityPct: prob.probabilityPct,
          playTier: prob.tier,
          playBadgeLabel: prob.badgeLabel,
          factors: prob.factors || [],
          archetypeNote: prob.priorUsed?.archetypeNote || ''
        });
      }
      const liveOppReport = [...mergedByKey.values()];
      if (liveOppReport.length > 0 || weekAdvancedFlag) {
        liveOppReport.sort((a, b) => a.playProbabilityPct - b.playProbabilityPct);
        oh.injuryReport = liveOppReport;
        if (Array.isArray(oh.keyStartersHealthy) && oh.keyStartersHealthy.length > 0) {
          const unresolvedOppKeys = new Set(
            liveOppReport
              .filter(r => {
                const pct = Number(r?.playProbabilityPct ?? 95);
                const st = String(r?.gameStatus || r?.status || '');
                const isCleared =
                  /Full Go|Cleared|Likely|In \(Active\)/i.test(String(r?.playBadgeLabel || '')) ||
                  (pct >= 85 && !/\b(?:Out|Doubtful|IR)\b/i.test(st));
                return !isCleared;
              })
              .map(r => normPlayerNameKey(r?.name || ''))
              .filter(Boolean)
          );
          if (unresolvedOppKeys.size > 0) {
            oh.keyStartersHealthy = oh.keyStartersHealthy.filter(
              s => !unresolvedOppKeys.has(normPlayerNameKey(s?.name || ''))
            );
          }
        }
        if (Array.isArray(oh._preGameInjuryReport)) {
          oh._preGameInjuryReport = mergeNonDestructivePreGameRows(oh._preGameInjuryReport, liveOppReport);
        }
        oh.summary = computeTeamHealthSummary({
          injuryReport: liveOppReport,
          irReserve: oh.irReserve || [],
          totalStarters: oh.summary?.totalStarters || 22
        });
        oh._liveHealthOverlayApplied = true;
        mutated = true;
      }
    }
  }

  // 4b. Authoritative Live Club Weekly Practice & Injury Report Reconciliation (Team + Opponent)
  // If schedule rollover advanced `upcomingMatchup` to a newer week (e.g. Sunday W14 -> Monday W15 TNF short week),
  // immediately fetch the week-specific `/week/REG-<N>` GSIS report so Mon/Tue official cells never wait for Wed!
  let effectiveOfficialInjHtml = official49ersInjHtml || '';
  if (!earlyWeekBlankPractice) {
    const resolvedOppNameForOff = appData.scheduleMatchup?.upcomingMatchup?.oppName || '';
    const resolvedOppAbbrForOff = normalizeTeamAbbrClient(appData.scheduleMatchup?.upcomingMatchup?.oppAbbr || '');
    const resolvedWkForOff = appData.scheduleMatchup?.upcomingMatchup?.week || appData.health?.week || null;
    const resolvedStForOff = appData.scheduleMatchup?.upcomingMatchup?.seasonType || 'REG';
    const initialParsedCheck = effectiveOfficialInjHtml
      ? parseOfficialInjuryReportPayloadClient(effectiveOfficialInjHtml, {
          teamInput: activeTeam,
          oppAbbr: resolvedOppAbbrForOff,
          oppName: resolvedOppNameForOff,
          kickoffIso: nextGameKickoffIso,
          expectedWeek: resolvedWkForOff
        })
      : null;
    if ((!initialParsedCheck || !initialParsedCheck.reportMatchesCurrentOpponent) && resolvedWkForOff) {
      const rolledHtml = await fetchOfficialInjuryReportHtmlClient(Date.now(), activeTeam, {
        week: resolvedWkForOff,
        season: appData.meta?.seasonYear || 2026,
        seasonType: resolvedStForOff,
        oppAbbr: resolvedOppAbbrForOff,
        oppName: resolvedOppNameForOff,
        edgeApiBase
      }).catch(() => '');
      if (rolledHtml) effectiveOfficialInjHtml = rolledHtml;
    }
  }
  if (!earlyWeekBlankPractice && effectiveOfficialInjHtml) {
    const liveOfficial =
      parseOfficialInjuryReportPayloadClient(effectiveOfficialInjHtml, {
        teamInput: activeTeam,
        oppAbbr: normalizeTeamAbbrClient(appData.scheduleMatchup?.upcomingMatchup?.oppAbbr || ''),
        oppName: appData.scheduleMatchup?.upcomingMatchup?.oppName || '',
        kickoffIso: nextGameKickoffIso,
        expectedWeek: appData.scheduleMatchup?.upcomingMatchup?.week || appData.health?.week || null
      }) || {
        hasSfReport: false,
        hasOppReport: false,
        hasSfGameDesignations: false,
        hasOppGameDesignations: false,
        reportMatchesCurrentOpponent: false,
        sfByKey: new Map(),
        oppByKey: new Map()
      };

    if (liveOfficial.hasSfReport && Array.isArray(appData.roster?.players)) {
      const hasSfWedOfficial = [...liveOfficial.sfByKey.values()].some(r => r.wed && r.wed !== '-');
      const hasSfThuOfficial = [...liveOfficial.sfByKey.values()].some(r => r.thu && r.thu !== '-');
      const hasSfFridayOfficial = [...liveOfficial.sfByKey.values()].some(r => r.fri && r.fri !== '-');
      const hasAnyLiveSfPractice = hasSfWedOfficial || hasSfThuOfficial || hasSfFridayOfficial;
      if (appData.health) {
        appData.health._hasLiveOfficialCurrentWeekSfReport = Boolean(hasAnyLiveSfPractice);
        appData.health._officialCoveredSlots = {
          wed: hasSfWedOfficial,
          thu: hasSfThuOfficial,
          fri: hasSfFridayOfficial
        };
        appData.health._hasOfficialGameDesignations = Boolean(liveOfficial.hasSfGameDesignations);
      }
      const sfRosterPlayerNames = appData.roster.players.map(p => p.name).filter(Boolean);
      const DOWNGRADE_PROSE_RE =
        /\b(?:downgraded\s+to\s+(?:out|doubtful|questionable)|(?<!not\s+)(?<!n['’]?t\s+(?:been\s+)?)ruled\s+out|did\s+not\s+travel|didn['’]?t\s+travel|added\s+to\s+(?:the\s+)?injury\s+report\s+(?:friday|saturday|late)|suffered\s+a\s+setback|setback\s+(?:at|in|during)\s+practice|(?:late[- ]week|friday|saturday)\s+illness)\b/i;
      for (const rp of appData.roster.players) {
        if (!rp?.health || !rp.name) continue;
        const sfCanonKey = canonicalInjuryPlayerKey(rp.name);
        const offRec = liveOfficial.sfByKey.get(sfCanonKey) || null;
        if (offRec) {
          if (!rp.health._officialSlots || typeof rp.health._officialSlots !== 'object') {
            rp.health._officialSlots = {};
          }
          if (!rp.health._estimatedSlots || typeof rp.health._estimatedSlots !== 'object') {
            rp.health._estimatedSlots = {};
          }
          if (offRec.wed && offRec.wed !== '-') {
            rp.health.wed = offRec.wed;
            rp.health._officialSlots.wed = true;
            rp.health._estimatedSlots.wed = false;
            if (rp.health._estimatedFromCache) rp.health._estimatedFromCache.wed = false;
          } else if (hasSfWedOfficial && rp.health._estimatedSlots.wed) {
            rp.health.wed = '-';
            rp.health._estimatedSlots.wed = false;
            if (rp.health._estimatedFromCache) rp.health._estimatedFromCache.wed = false;
          } else if (!rp.health.wed) {
            rp.health.wed = '-';
          }
          if (offRec.thu && offRec.thu !== '-') {
            rp.health.thu = offRec.thu;
            rp.health._officialSlots.thu = true;
            rp.health._estimatedSlots.thu = false;
            if (rp.health._estimatedFromCache) rp.health._estimatedFromCache.thu = false;
          } else if (hasSfThuOfficial && rp.health._estimatedSlots.thu) {
            rp.health.thu = '-';
            rp.health._estimatedSlots.thu = false;
            if (rp.health._estimatedFromCache) rp.health._estimatedFromCache.thu = false;
          } else if (!rp.health.thu) {
            rp.health.thu = '-';
          }
          if (offRec.fri && offRec.fri !== '-') {
            rp.health.fri = offRec.fri;
            rp.health._officialSlots.fri = true;
            rp.health._estimatedSlots.fri = false;
            if (rp.health._estimatedFromCache) rp.health._estimatedFromCache.fri = false;
          } else if (hasSfFridayOfficial && rp.health._estimatedSlots.fri) {
            rp.health.fri = '-';
            rp.health._estimatedSlots.fri = false;
            if (rp.health._estimatedFromCache) rp.health._estimatedFromCache.fri = false;
          } else if (!rp.health.fri) {
            rp.health.fri = '-';
          }

          if (rp.rosterBucket === 'active') {
            const rawExistingInj = String(rp.health.injuryType || '').trim();
            const cleanExistingInj = /^(?:undisclosed|reason\s+pending|injury\s+report)$/i.test(rawExistingInj)
              ? ''
              : rawExistingInj;
            const offIsRest = isRestOrPersonalInjuryLabel(offRec.injuryType || '');
            const existingIsRealMedical = isRealMedicalInjuryLabel(cleanExistingInj);
            const fallbackMedicalFromProse = extractBodyPartSafe(
              `${rp.health.shortComment || ''} ${rp.health.longComment || ''}`
            );
            const hasMidweekInjuryPattern =
              rp.health.thu === 'LP' ||
              rp.health.thu === 'DNP' ||
              rp.health.fri === 'LP' ||
              rp.health.fri === 'DNP' ||
              ['Questionable', 'Doubtful', 'Out'].includes(offRec.gameStatus || '');
            const hasSecondaryMidweekMedical = offIsRest && hasMidweekInjuryPattern;
            const effectiveInj = hasSecondaryMidweekMedical
              ? existingIsRealMedical
                ? cleanExistingInj
                : fallbackMedicalFromProse || 'Injury (Reported)'
              : offRec.injuryType || cleanExistingInj || '';

            // Guard against NFL.com's blank mid-week `Injuries` column turning pure veteran rest days
            // into false `"Undisclosed"` 33% injury penalties when no club article, nflverse CSV, ESPN,
            // or beat wire has reported an injury or game designation yet.
            const hasRestrictiveOffDesig = ['Questionable', 'Doubtful', 'Out'].includes(offRec.gameStatus || '');
            const hasLiveEspnDesigForSf = espnLiveDesignatedSfKeys.has(sfCanonKey);
            if (
              !effectiveInj &&
              !hasRestrictiveOffDesig &&
              !hasLiveEspnDesigForSf &&
              !rp.health.sustainedInLastGame &&
              offRec.source === 'nfl_league'
            ) {
              if (!cleanExistingInj) {
                rp.health.isOnPracticeReport = false;
                rp.health.status = 'Active';
                rp.health.injuryType = '';
                rp.health.wed = '-';
                rp.health.thu = '-';
                rp.health.fri = '-';
                if (rp.health._officialSlots) {
                  rp.health._officialSlots.wed = false;
                  rp.health._officialSlots.thu = false;
                  rp.health._officialSlots.fri = false;
                }
                rp.health.playProbabilityPct = 98;
                rp.health.playTier = 'ACTIVE';
                rp.health.playBadgeLabel = '98% • Full Go';
              }
              continue;
            }
            rp.health.injuryType = effectiveInj;

            const combinedBeat = pickMeaningfulInjuryComment(rp.health.longComment, rp.health.shortComment);
            const effGameStatus = resolveOfficialReportGameStatus({
              offRec: { ...offRec, wed: rp.health.wed, thu: rp.health.thu, fri: rp.health.fri },
              teamHasGameDesignations: Boolean(liveOfficial.hasSfGameDesignations),
              existingStatus: rp.health.status,
              effectiveInjuryType: effectiveInj,
              hasSecondaryMedical: hasSecondaryMidweekMedical,
              isPureRest: offIsRest,
              espnHasDowngradeProse: DOWNGRADE_PROSE_RE.test(combinedBeat)
            });

            rp.health.status =
              effGameStatus === 'Active'
                ? rp.health.wed === 'Vet Rest' && !hasSecondaryMidweekMedical
                  ? 'Active'
                  : 'No Designation (Cleared)'
                : effGameStatus;
            rp.health.isOnPracticeReport = true;

            const playProb = computePlayerPlayProbability({
              name: rp.name,
              position: rp.position,
              experienceYears: rp.experienceYears ?? null,
              snapPct: rp.primarySnapPct ?? null,
              rosterBucket: rp.rosterBucket,
              isSeasonEnding: false,
              fantasyStatusAbbr: rp.health.fantasyStatusAbbr || '',
              gameStatus: effGameStatus,
              hasOfficialGameDesignations: Boolean(liveOfficial.hasSfGameDesignations),
              weeklyHistory: rp.health.weeklyHistory2026 || [],
              weeklyLog: rp.weeklyLog2026 || [],
              currentWeek: appData.scheduleMatchup?.upcomingMatchup?.week,
              byeWeek: appData.health?.byeWeek || 8,
              isIrReturnQuestionable: false,
              injuryType: effectiveInj,
              wed: rp.health.wed,
              thu: rp.health.thu,
              fri: rp.health.fri,
              estimatedSlots: rp.health._estimatedSlots || null,
              hasSideFieldRehab: Boolean(rp.health.hasSideFieldRehab),
              kickoffIso: nextGameKickoffIso,
              blurbDateIso: rp.health.blurbDateIso || null,
              beatNote: combinedBeat
            });
            rp.health.playProbabilityPct = playProb.probabilityPct;
            rp.health.playTier = playProb.tier;
            rp.health.playBadgeLabel = playProb.badgeLabel;
            rp.health.factors = playProb.factors;
            rp.health.hasPreReportPracticeReturn = Boolean(playProb.appliedPreReportPracticeReturn);
          } else if (rp.rosterBucket === 'ir' && !rp.health.isSeasonEnding) {
            if (rp.health.wed !== '-' || rp.health.thu !== '-' || rp.health.fri !== '-') {
              rp.health.isPracticeWindowOpen = true;
              rp.health.isPracticeWindowExpected = false;
              if (offRec.injuryType && (!rp.health.injuryType || rp.health.injuryType === 'Undisclosed')) {
                rp.health.injuryType = offRec.injuryType;
              }
              if (offRec.gameStatus === 'Questionable') {
                rp.health.isIrReturnQuestionable = true;
                rp.health.status = 'IR — 21-Day Window Open (Questionable)';
              } else if (offRec.gameStatus === 'Out') {
                rp.health.isIrReturnQuestionable = false;
                rp.health.status = 'IR — 21-Day Window Open';
              } else if (!rp.health.isIrReturnQuestionable) {
                rp.health.status = 'IR — 21-Day Window Open';
              }

              const irCombinedBeat = pickMeaningfulInjuryComment(
                rp.health.irBeatNote,
                rp.health.longComment,
                rp.health.shortComment
              );
              const irPlayProb = computePlayerPlayProbability({
                name: rp.name,
                position: rp.position,
                experienceYears: rp.experienceYears ?? null,
                snapPct: rp.primarySnapPct ?? null,
                rosterBucket: rp.rosterBucket,
                isSeasonEnding: false,
                isPracticeWindowOpen: true,
                designatedDateIso: rp.health.designatedDateIso || '',
                kickoffIso: nextGameKickoffIso,
                schedule: appData.scheduleMatchup?.schedule || [],
                upcomingOppName: appData.scheduleMatchup?.upcomingMatchup?.oppName || '',
                upcomingOppAbbr: appData.scheduleMatchup?.upcomingMatchup?.oppAbbr || '',
                blurbDateIso: rp.health.blurbDateIso || null,
                lastCompletedGameKickoffMs: latestCompletedKickoffMsForOverlay,
                fantasyStatusAbbr: rp.health.fantasyStatusAbbr || '',
                gameStatus: offRec.gameStatus === 'Out' ? 'Out' : offRec.gameStatus === 'Questionable' ? 'Questionable' : rp.health.status,
                weeklyHistory: rp.health.weeklyHistory2026 || [],
                earliestEligibleWeek: rp.health.earliestEligibleWeek ?? null,
                rosterPlayerNames: sfRosterPlayerNames,
                currentWeek: appData.scheduleMatchup?.upcomingMatchup?.week,
                byeWeek: appData.health?.byeWeek || 8,
                isIrReturnQuestionable: Boolean(rp.health.isIrReturnQuestionable),
                injuryType: rp.health.injuryType || '',
                wed: rp.health.wed,
                thu: rp.health.thu,
                fri: rp.health.fri,
                beatNote: irCombinedBeat
              });
              rp.health.playProbabilityPct = irPlayProb.probabilityPct;
              rp.health.playTier = irPlayProb.tier;
              rp.health.playBadgeLabel = irPlayProb.badgeLabel;
              rp.health.factors = irPlayProb.factors;
              rp.health.isOnPracticeReport =
                irPlayProb.probabilityPct > 0 || Boolean(rp.health.isRecentIrPlacement);
            }
          }
        } else if (hasAnyLiveSfPractice && rp.rosterBucket === 'active' && rp.health.isOnPracticeReport) {
          // Clear any pre-official beat estimates for days whose official club report has already published!
          if (rp.health._estimatedSlots) {
            if (hasSfWedOfficial && rp.health._estimatedSlots.wed) {
              rp.health.wed = '-';
              rp.health._estimatedSlots.wed = false;
            }
            if (hasSfThuOfficial && rp.health._estimatedSlots.thu) {
              rp.health.thu = '-';
              rp.health._estimatedSlots.thu = false;
            }
            if (hasSfFridayOfficial && rp.health._estimatedSlots.fri) {
              rp.health.fri = '-';
              rp.health._estimatedSlots.fri = false;
            }
          }
          // NEVER wipe a player explicitly listed Out/Doubtful/Questionable on live ESPN `/injuries`
          // or added via a newer later-day live wire observation while `49ers.com` HTML lags!
          const hasLiveEspnDesig = espnLiveDesignatedSfKeys.has(sfCanonKey);
          const hasNewerDayWirePractice =
            (!hasSfFridayOfficial && rp.health.fri && rp.health.fri !== '-') ||
            (!hasSfThuOfficial && !hasSfFridayOfficial && rp.health.thu && rp.health.thu !== '-');
          if (!hasLiveEspnDesig && !hasNewerDayWirePractice) {
            rp.health.isOnPracticeReport = false;
            rp.health.isMultiWeekCarryover = false;
            delete rp.health.sustainedInLastGame;
            delete rp.health.exitedPriorGameWithoutReturn;
            rp.health.wed = '-';
            rp.health.thu = '-';
            rp.health.fri = '-';
            rp.health._estimatedSlots = {};
            rp.health._officialSlots = {};
            rp.health.status = 'Active';
            rp.health.injuryType = '';
            rp.health.playProbabilityPct = 95;
            rp.health.playTier = 'ACTIVE';
            rp.health.playBadgeLabel = '95% • Full Go';
          }
        }
      }

      if (appData.health) {
        appData.health.practiceReport = appData.roster.players
          .filter(p => p.health?.isOnPracticeReport)
          .sort((a, b) => a.health.playProbabilityPct - b.health.playProbabilityPct || (b.capHit2026 || 0) - (a.capHit2026 || 0))
          .map(p => ({
            playerId: p.id,
            name: p.name,
            position: p.position,
            jersey: p.jersey,
            headshotUrl: p.headshotUrl || '',
            rosterBucket: p.rosterBucket || 'active',
            isIrReturnWindow: p.rosterBucket === 'ir' && Boolean(p.health.isPracticeWindowOpen),
            isRecentIrPlacement: p.rosterBucket === 'ir' && Boolean(p.health.isRecentIrPlacement),
            ...(p.health.irPlacedDateIso ? { irPlacedDateIso: p.health.irPlacedDateIso } : {}),
            ...(p.health.placedBeforeWeek != null ? { placedBeforeWeek: p.health.placedBeforeWeek } : {}),
            wed: p.health.wed || '-',
            thu: p.health.thu || '-',
            fri: p.health.fri || '-',
            estimatedSlots: {
              wed: Boolean(p.health._estimatedSlots?.wed && p.health.wed && p.health.wed !== '-'),
              thu: Boolean(p.health._estimatedSlots?.thu && p.health.thu && p.health.thu !== '-'),
              fri: Boolean(p.health._estimatedSlots?.fri && p.health.fri && p.health.fri !== '-')
            },
            injuryType:
              p.health.injuryType ||
              (p.health.wed === 'Vet Rest'
                ? 'NIR - Veteran Rest'
                : /^(?:active|no designation)/i.test(String(p.health.status || '').trim())
                  ? 'Cleared — No Designation'
                  : 'Undisclosed'),
            gameStatus: p.health.status,
            playProbabilityPct: p.health.playProbabilityPct,
            playBadgeLabel: p.health.playBadgeLabel,
            archetypeNote: p.health.archetypeNote || '',
            factors: p.health.factors || [],
            beatComment: pickMeaningfulInjuryComment(p.health.longComment, p.health.shortComment, p.health.irBeatNote)
          }));
        if (Array.isArray(appData.health._preGamePracticeReport)) {
          appData.health._preGamePracticeReport = mergeNonDestructivePreGameRows(
            appData.health._preGamePracticeReport,
            appData.health.practiceReport
          );
        }
      }
      mutated = true;
    }

    if (liveOfficial.hasOppReport && appData.scheduleMatchup.upcomingMatchup?.opponentHealth) {
      const oh = appData.scheduleMatchup.upcomingMatchup.opponentHealth;
      const hasOppWedOfficial = [...liveOfficial.oppByKey.values()].some(r => r.wed && r.wed !== '-');
      const hasOppThuOfficial = [...liveOfficial.oppByKey.values()].some(r => r.thu && r.thu !== '-');
      const hasOppFridayOfficial = [...liveOfficial.oppByKey.values()].some(r => r.fri && r.fri !== '-');
      const hasAnyLiveOppPractice = hasOppWedOfficial || hasOppThuOfficial || hasOppFridayOfficial;
      oh._hasLiveOfficialCurrentWeekReport = Boolean(hasAnyLiveOppPractice);
      oh._officialCoveredSlots = {
        wed: hasOppWedOfficial,
        thu: hasOppThuOfficial,
        fri: hasOppFridayOfficial
      };
      oh._hasOfficialGameDesignations = Boolean(liveOfficial.hasOppGameDesignations);
      const irKeySet = new Set((oh.irReserve || []).map(ir => canonicalInjuryPlayerKey(ir.name)));
      const rosterMetaByKey = new Map();
      for (const p of [
        ...(oh.injuryReport || []),
        ...(oh.keyStartersHealthy || []),
        ...(oh.activeRoster || [])
      ]) {
        const ck = canonicalInjuryPlayerKey(p?.name || '');
        if (!ck) continue;
        const cur = rosterMetaByKey.get(ck);
        if (!cur) {
          rosterMetaByKey.set(ck, { ...p });
        } else {
          rosterMetaByKey.set(ck, {
            ...cur,
            ...p,
            isStarter: Boolean(cur.isStarter || p.isStarter),
            snapPct:
              (Number.isFinite(Number(p.snapPct)) && Number(p.snapPct) > 0 ? Number(p.snapPct) : null) ??
              (Number.isFinite(Number(cur.snapPct)) && Number(cur.snapPct) > 0 ? Number(cur.snapPct) : null) ??
              p.snapPct ??
              cur.snapPct ??
              null,
            depthSlot: p.depthSlot || cur.depthSlot || null
          });
        }
      }
      const oppReportByKey = new Map(
        (oh.injuryReport || []).map(r => [canonicalInjuryPlayerKey(r.name), r])
      );

      const oppDowngradeProseRe =
        /\b(?:downgraded\s+to\s+(?:out|doubtful|questionable)|(?<!not\s+)(?<!n['’]?t\s+(?:been\s+)?)ruled\s+out|did\s+not\s+travel|didn['’]?t\s+travel|added\s+to\s+(?:the\s+)?injury\s+report\s+(?:friday|saturday|late)|suffered\s+a\s+setback|setback\s+(?:at|in|during)\s+practice|(?:late[- ]week|friday|saturday)\s+illness)\b/i;

      for (const [oppKey, offOppRec] of liveOfficial.oppByKey.entries()) {
        if (irKeySet.has(oppKey) && offOppRec.gameStatus !== 'Questionable') continue;
        const existing = oppReportByKey.get(oppKey) || null;
        const meta = rosterMetaByKey.get(oppKey) || existing || {};
        const resolveOfficialOppSlot = (slot, dayHasOfficial) => {
          if (offOppRec[slot] && offOppRec[slot] !== '-') {
            return { val: offOppRec[slot], est: false, off: true };
          }
          if (dayHasOfficial && existing?.estimatedSlots?.[slot]) {
            return { val: '-', est: false, off: false };
          }
          const exVal = existing?.[slot] && existing[slot] !== '-' ? existing[slot] : '-';
          return {
            val: exVal,
            est: Boolean(exVal !== '-' && existing?.estimatedSlots?.[slot]),
            off: Boolean(exVal !== '-' && existing?._officialSlots?.[slot])
          };
        };
        const oppWedRes = resolveOfficialOppSlot('wed', hasOppWedOfficial);
        const oppThuRes = resolveOfficialOppSlot('thu', hasOppThuOfficial);
        const oppFriRes = resolveOfficialOppSlot('fri', hasOppFridayOfficial);
        const mergedWed = oppWedRes.val;
        const mergedThu = oppThuRes.val;
        const mergedFri = oppFriRes.val;
        const officialSlots = {
          ...(existing?._officialSlots || {}),
          ...(oppWedRes.off ? { wed: true } : {}),
          ...(oppThuRes.off ? { thu: true } : {}),
          ...(oppFriRes.off ? { fri: true } : {})
        };
        const oppEstimatedSlots = {
          wed: oppWedRes.est,
          thu: oppThuRes.est,
          fri: oppFriRes.est
        };

        const rawExOppInj = String(existing?.injuryType || '').trim();
        const cleanExOppInj = /^(?:undisclosed|reason\s+pending|injury\s+report)$/i.test(rawExOppInj) ? '' : rawExOppInj;
        const offIsRest = isRestOrPersonalInjuryLabel(offOppRec.injuryType || '');
        const existingRealMed = isRealMedicalInjuryLabel(cleanExOppInj);
        const hasMidweekInjOpp =
          mergedThu === 'LP' ||
          mergedThu === 'DNP' ||
          mergedFri === 'LP' ||
          mergedFri === 'DNP' ||
          ['Questionable', 'Doubtful', 'Out'].includes(offOppRec.gameStatus || '');
        const hasSecondaryMed = offIsRest && hasMidweekInjOpp;
        if (
          !offOppRec.injuryType &&
          !cleanExOppInj &&
          !['Questionable', 'Doubtful', 'Out'].includes(offOppRec.gameStatus || '') &&
          !espnLiveDesignatedOppKeys.has(oppKey) &&
          offOppRec.source === 'nfl_league'
        ) {
          continue;
        }
        const effInj = hasSecondaryMed
          ? existingRealMed
            ? cleanExOppInj
            : extractBodyPartSafe(`${existing?.shortComment || ''} ${existing?.longComment || ''}`) || 'Injury Report'
          : offOppRec.injuryType || cleanExOppInj || 'Injury Report';

        const existingOppBeat = `${existing?.shortComment || ''} ${existing?.longComment || ''}`.trim();
        const effSt = resolveOfficialReportGameStatus({
          offRec: { ...offOppRec, wed: mergedWed, thu: mergedThu, fri: mergedFri },
          teamHasGameDesignations: Boolean(liveOfficial.hasOppGameDesignations),
          existingStatus: existing?.gameStatus || '',
          effectiveInjuryType: effInj,
          hasSecondaryMedical: hasSecondaryMed,
          isPureRest: offIsRest,
          espnHasDowngradeProse: oppDowngradeProseRe.test(existingOppBeat)
        });

        const isIrRetQ = irKeySet.has(oppKey) && offOppRec.gameStatus === 'Questionable';
        const prob = computePlayerPlayProbability({
          name: existing?.name || offOppRec.name,
          position: existing?.position || meta.position || offOppRec.position || 'ATH',
          snapPct: existing?.snapPct ?? meta.snapPct ?? null,
          isStarter: Boolean(existing?.isStarter || meta.isStarter),
          gameStatus: isIrRetQ ? 'Questionable' : effSt,
          hasOfficialGameDesignations: Boolean(liveOfficial.hasOppGameDesignations),
          rosterBucket: isIrRetQ ? 'ir' : 'active',
          isIrReturnQuestionable: isIrRetQ,
          injuryType: effInj,
          wed: mergedWed,
          thu: mergedThu,
          fri: mergedFri,
          estimatedSlots: oppEstimatedSlots,
          kickoffIso: nextGameKickoffIso,
          blurbDateIso: existing?.blurbDateIso || null,
          beatNote: existingOppBeat
        });

        const resolvedOffOppId =
          existing?.id || existing?.playerId || meta.id || meta.playerId || undefined;
        const resolvedOffOppName =
          meta.name && existing?.name && meta.name.length > existing.name.length
            ? meta.name
            : existing?.name || meta.name || offOppRec.name;
        const nextOppRow = {
          ...(resolvedOffOppId ? { id: String(resolvedOffOppId), playerId: String(resolvedOffOppId) } : {}),
          name: resolvedOffOppName,
          position: existing?.position || meta.position || offOppRec.position || 'ATH',
          unit: existing?.unit || meta.unit || classifyRosterUnit(offOppRec.position || '', ''),
          jersey: existing?.jersey ?? meta.jersey ?? null,
          headshotUrl: existing?.headshotUrl || meta.headshotUrl || '',
          espnUrl:
            existing?.espnUrl ||
            meta.espnUrl ||
            buildEspnTeamInjuriesUrl(appData.scheduleMatchup.upcomingMatchup?.oppAbbr || ''),
          snapPct: existing?.snapPct ?? meta.snapPct ?? null,
          wed: mergedWed,
          thu: mergedThu,
          fri: mergedFri,
          _officialSlots: officialSlots,
          estimatedSlots: oppEstimatedSlots,
          injuryType: effInj,
          gameStatus: isIrRetQ
            ? 'IR Return Window (Q)'
            : effSt === 'Active'
              ? 'No Designation (Cleared)'
              : effSt,
          shortComment: existing?.shortComment || '',
          longComment: existing?.longComment || '',
          isStarter: Boolean(existing?.isStarter || meta.isStarter),
          rosterBucket: isIrRetQ ? 'ir' : existing?.rosterBucket || 'active',
          isIrReturnWindow: Boolean(isIrRetQ || existing?.isIrReturnWindow),
          isRecentIrPlacement: Boolean(existing?.isRecentIrPlacement),
          isIrReturnQuestionable: isIrRetQ,
          playProbabilityPct: prob.probabilityPct,
          playTier: prob.tier,
          playBadgeLabel: prob.badgeLabel,
          hasPreReportPracticeReturn: Boolean(prob.appliedPreReportPracticeReturn),
          factors: prob.factors || [],
          archetypeNote: prob.priorUsed?.archetypeNote || existing?.archetypeNote || ''
        };
        const oppFilledCnt = [mergedWed, mergedThu, mergedFri].filter(v => v && v !== '-' && v !== '—').length;
        nextOppRow.priorDayPlayProbabilityPct = computeOpponentPriorDayPlayProbability(nextOppRow, {
          currentWeek: appData.scheduleMatchup.upcomingMatchup?.week || null,
          kickoffIso: nextGameKickoffIso
        });
        nextOppRow.hasPreReportPracticeReturnDelta = Boolean(
          oppFilledCnt === 1 && nextOppRow.hasPreReportPracticeReturn
        );
        nextOppRow.isMidWeekAdditionDelta = Boolean(
          oppFilledCnt === 1 && isMidWeekHealthyAdditionRow(nextOppRow)
        );
        oppReportByKey.set(oppKey, nextOppRow);
      }

      // Prune active opponent rows omitted from an authoritative official club practice report
      // (mirroring active-team Step 4b logic so healthy backups never linger after official report publishes!)
      if (hasAnyLiveOppPractice) {
        for (const [existingKey, existingRow] of [...oppReportByKey.entries()]) {
          if (liveOfficial.oppByKey.has(existingKey)) continue;
          if (existingRow?.estimatedSlots) {
            if (hasOppWedOfficial && existingRow.estimatedSlots.wed) {
              existingRow.wed = '-';
              existingRow.estimatedSlots.wed = false;
            }
            if (hasOppThuOfficial && existingRow.estimatedSlots.thu) {
              existingRow.thu = '-';
              existingRow.estimatedSlots.thu = false;
            }
            if (hasOppFridayOfficial && existingRow.estimatedSlots.fri) {
              existingRow.fri = '-';
              existingRow.estimatedSlots.fri = false;
            }
          }
          if (existingRow?.rosterBucket === 'ir' || existingRow?.isIrReturnWindow || existingRow?.isIrReturnQuestionable) {
            continue;
          }
          const hasLiveOppEspnDesig = espnLiveDesignatedOppKeys.has(existingKey);
          const hasNewerDayOppWire =
            (!hasOppFridayOfficial && existingRow?.fri && existingRow.fri !== '-') ||
            (!hasOppThuOfficial && !hasOppFridayOfficial && existingRow?.thu && existingRow.thu !== '-');
          if (!hasLiveOppEspnDesig && !hasNewerDayOppWire) {
            oppReportByKey.delete(existingKey);
          }
        }
      }

      const reconciledOppReport = [...oppReportByKey.values()].sort(
        (a, b) => a.playProbabilityPct - b.playProbabilityPct
      );
      oh.injuryReport = reconciledOppReport;
      if (Array.isArray(oh._preGameInjuryReport)) {
        oh._preGameInjuryReport = mergeNonDestructivePreGameRows(oh._preGameInjuryReport, reconciledOppReport);
      }
      oh.summary = computeTeamHealthSummary({
        injuryReport: reconciledOppReport,
        irReserve: oh.irReserve || [],
        totalStarters: oh.summary?.totalStarters || 22
      });
      oh._liveHealthOverlayApplied = true;
      mutated = true;
    }
  }

  // 4c. Live Opponent Per-Player Practice Wire Fallback (fills missing W/T/F slots when opponent leaves NFL CMS blank)
  if (!earlyWeekBlankPractice) {
    const oppPracticeMutated = await hydrateLiveOpponentWeeklyPracticeWire(appData, nextGameKickoffIso).catch(() => false);
    if (oppPracticeMutated) mutated = true;
  }

  // 5. Live ESPN 49ers Beat Articles
  if (combinedEspnArticles.length > 0 && Array.isArray(appData.news?.rawStream)) {
    const existingUrls = new Set(appData.news.rawStream.map(it => it.url).filter(Boolean));
    const rosterPlayers = appData.roster?.players || [];
    const newArts = [];
    for (const art of combinedEspnArticles) {
      const title = cleanSensationalistText(art.headline || '');
      if (!title) continue;
      const url = sanitizeExternalUrl(art.links?.web?.href, null);
      if (!url || existingUrls.has(url)) continue;

      const summary = cleanSensationalistText(art.description || '');
      const mentioned = matchPlayersClient(`${title} ${summary}`, rosterPlayers, 12);
      if (isOffTopicLeagueFiller({ url, title, summary, hasRosterMatch: mentioned.length > 0 })) continue;
      const sig = scoreContentSignal(title, summary, { url, type: 'article' });
      if (sig.isClickbait) continue;
      let imgUrl = art.images?.[0]?.url || '';
      if (imgUrl.startsWith('http://')) imgUrl = `https://${imgUrl.slice(7)}`;
      const bylineClean = art.byline
        ? cleanSensationalistText(String(art.byline).replace(/^By\s+/i, '').split(/\s+and\s+|,/i)[0].trim())
        : 'ESPN';
      const bylineLower = bylineClean.toLowerCase();
      const matchedRep = (appData.reporters?.reporters || []).find(
        r => r.name && !isPodiumSubjectId(r.id) && r.name.toLowerCase() === bylineLower
      );
      const rawDirEntry = resolveReporterFromNameOrHandle(matchedRep?.id || bylineClean, activeTeam);
      const dirEntry = rawDirEntry && !isPodiumSubjectId(rawDirEntry.id) ? rawDirEntry : null;
      const resolvedReporterId =
        matchedRep?.id || dirEntry?.id || (/schefter/i.test(bylineClean) ? 'adam_schefter' : null);
      const resolvedTrustTier = dirEntry?.isOtherTeamBeat ? 3 : dirEntry?.trustTier || 1;
      const pubIso = art.published || new Date().toISOString();
      if (isStaleCompletedGameAvailabilityItem({ type: 'article', title, summary, publishedAt: pubIso }, appData)) {
        continue;
      }
      if (isOpposingTeamOnlyInjuryOrRosterStory({ type: 'article', title, summary, mentionedPlayers: mentioned }, activeTeam)) {
        continue;
      }
      const brk = classifyBreakingItem(
        {
          type: 'article',
          title,
          summary,
          publishedAt: pubIso,
          mentionedPlayers: mentioned,
          author: bylineClean,
          reporterId: resolvedReporterId,
          trustTier: resolvedTrustTier
        },
        Date.now(),
        { appData }
      );

      existingUrls.add(url);
      const itemDraft = {
        id: `espn_live_${art.id || Date.now()}`,
        type: 'article',
        title,
        summary,
        imageUrl: imgUrl.startsWith('https://') ? imgUrl : '',
        imageAlt: title,
        mentionedPlayers: mentioned,
        publishedAt: pubIso,
        url,
        outletId: matchedRep?.outletId || dirEntry?.outletId || 'espn',
        outletName: 'ESPN',
        reporterId: resolvedReporterId,
        reporterName: bylineClean,
        author: bylineClean,
        authorHandle: matchedRep?.handle || dirEntry?.handle || '',
        authorProfileUrl: matchedRep?.xUrl || dirEntry?.xUrl || null,
        trustTier: resolvedTrustTier,
        isBreaking: brk.isBreaking,
        isInGameInjury: brk.isInGameInjury,
        breakingBadge: brk.breakingBadge,
        breakingPriority: brk.breakingPriority,
        category: brk.isInGameInjury || /injur|questionable|doubtful|ruled out|return/i.test(title) ? 'injury' : 'beat',
        signalScore: Math.max(70, sig.signalScore),
        fluffScore: sig.fluffScore,
        isClickbait: false
      };
      itemDraft.authorProfileUrl = resolveItemAuthorProfileUrl(itemDraft, url);
      newArts.push(itemDraft);
    }
    if (newArts.length > 0) {
      appData.news.rawStream = sortNewsWithBreakingPriority(
        filterOutOpposingTeamInjuryItems(
          filterOutCompletedGameAvailabilityItems([...newArts, ...appData.news.rawStream], appData),
          appData
        ),
        Date.now(),
        { appData }
      );
      propagateLiveItemsToPlayerMentions(newArts, rosterPlayers, appData);
      mutated = true;
    }
  }

  if (Array.isArray(appData.news?.rawStream)) {
    const beforeLen = appData.news.rawStream.length;
    appData.news.rawStream = filterOutOpposingTeamInjuryItems(
      filterOutCompletedGameAvailabilityItems(appData.news.rawStream, appData),
      appData
    );
    if (appData.news.rawStream.length !== beforeLen) mutated = true;
  }
  if (Array.isArray(appData.news?.clusteredBriefs)) {
    appData.news.clusteredBriefs = filterAndCleanSynthesisClusters(appData.news.clusteredBriefs, appData);
  }

  // 5b. Immediately reconcile IR placement dates, 4-game minimums, and recent-IR Injury Report visibility
  //     against official transactions after live schedule/week advancement so zero stale IR frames render.
  if (reconcileIrTimelinesFromTransactions(appData)) {
    mutated = true;
  }

  // 6. Reconcile Play Likelihood & IR Return Windows with Corroborated Beat/Coaching News
  // (Skipped when `hydrateLiveMultiSourceBeatWire` runs immediately afterward in the same pass)
  if (!skipPostReconcile) {
    if (reconcileRosterAndHealthWithNews(appData)) {
      mutated = true;
    }

    // Persist non-destructive weekly W/T/F practice snapshot before applying game-day In/Out overrides
    persistWeeklyPracticeSnapshot(appData);

    // 7. Game-Day Inactives & Active Roster Window ([T-90m, Final)) + 24h Post-Game Injury Report
    const gdMutated = await hydrateLiveGameDayRosters(appData).catch(() => false);
    const pgMutated = syncPostGameInjuryReport(appData);
    if (gdMutated || pgMutated) mutated = true;
  }

  // 7a. Sync Live Impact-Weighted Health (%) for BOTH own team and upcoming opponent so
  //     Home, Matchup, Health tab & cross-team sites (`chiefs.joshal.com` vs `49ers.joshal.com`) match identically.
  try {
    const activeAbbrLive = normalizeTeamAbbrClient(activeTeam.abbr || 'SF');
    const ownLiveModel = buildWeeklyImpactHealthModel(appData, { teamAbbr: activeAbbrLive });
    if (ownLiveModel?.latest && Number.isFinite(ownLiveModel.latest.score) && ownLiveModel.poolSize > 0) {
      if (!appData.health.leagueHealthBenchmark) appData.health.leagueHealthBenchmark = {};
      if (!appData.health.leagueHealthBenchmark.teamScoresCurrent) {
        appData.health.leagueHealthBenchmark.teamScoresCurrent = {};
      }
      appData.health.leagueHealthBenchmark.teamScoresCurrent[activeAbbrLive] =
        Math.round(ownLiveModel.latest.score * 10) / 10;
    }
    const umLive = appData.scheduleMatchup?.upcomingMatchup || null;
    const oppAbbrLive = normalizeTeamAbbrClient(umLive?.oppAbbr || umLive?.opponentHealth?.teamAbbr || '');
    if (umLive?.opponentHealth && oppAbbrLive && oppAbbrLive !== 'TBD' && oppAbbrLive !== 'BYE') {
      if (!oppSiteBundleCache || oppSiteBundleCache.abbr !== oppAbbrLive) {
        const [rJson, dJson, hJson] = await Promise.all([
          fetchSiteTeamJson(oppAbbrLive, 'roster.json').catch(() => null),
          fetchSiteTeamDepthChartJson(oppAbbrLive).catch(() => null),
          fetchSiteTeamJson(oppAbbrLive, 'health.json').catch(() => null)
        ]);
        oppSiteBundleCache = { abbr: oppAbbrLive, roster: rJson, depthChart: dJson, health: hJson };
      }
      if (oppSiteBundleCache?.roster) {
        const oppImpact = computeOpponentImpactWeightedHealthScore({
          oppAbbr: oppAbbrLive,
          oppHealth: umLive.opponentHealth,
          oppRoster: oppSiteBundleCache.roster,
          oppDepthChart: oppSiteBundleCache.depthChart,
          oppHealthBundle: oppSiteBundleCache.health,
          currentWeek: Number(umLive.week || appData.meta?.currentWeek || 0) || null
        });
        if (oppImpact && Number.isFinite(oppImpact.exact)) {
          umLive.opponentHealth.impactWeightedHealthScore = oppImpact.exact;
          if (!appData.health.leagueHealthBenchmark) appData.health.leagueHealthBenchmark = {};
          if (!appData.health.leagueHealthBenchmark.teamScoresCurrent) {
            appData.health.leagueHealthBenchmark.teamScoresCurrent = {};
          }
          appData.health.leagueHealthBenchmark.teamScoresCurrent[oppAbbrLive] = oppImpact.exact;
          mutated = true;
        }
      }
    }
  } catch {
    // Non-fatal; retain existing benchmark score
  }

  // 7b. Live Injury-Triggered Monte Carlo Recalculation (e.g. starting QB ruled Out/IR mid-week or game-day!)
  if (appData.seasonal?.playoffPicture?.simulatorInputs) {
    try {
      const simInInj = appData.seasonal.playoffPicture.simulatorInputs;
      const activeAbbrInj = normalizeTeamAbbrClient(activeTeam.abbr || 'SF');
      const oppAbbrInj = normalizeTeamAbbrClient(appData.scheduleMatchup?.upcomingMatchup?.oppAbbr || '');
      const remListInj = Array.isArray(simInInj.remainingGames) ? simInInj.remainingGames : [];
      const countRemFor = ab =>
        remListInj.filter(
          g => normalizeTeamAbbrClient(g.home) === ab || normalizeTeamAbbrClient(g.away) === ab
        ).length || 6;

      const confListForGp =
        Array.isArray(simInInj.conferenceTeams) && simInInj.conferenceTeams.length > 0
          ? simInInj.conferenceTeams
          : simInInj.nfcTeams || [];
      const otherStForGp =
        simInInj.otherConferenceStandings && Object.keys(simInInj.otherConferenceStandings).length > 0
          ? simInInj.otherConferenceStandings
          : simInInj.afcStandings || {};
      const getTeamGpFor = ab => {
        const cHit = confListForGp.find(t => normalizeTeamAbbrClient(t?.abbr) === ab);
        if (cHit) return (Number(cHit.wins) || 0) + (Number(cHit.losses) || 0) + (Number(cHit.ties) || 0);
        const oHit = otherStForGp[ab];
        if (oHit) return (Number(oHit.wins) || 0) + (Number(oHit.losses) || 0) + (Number(oHit.ties) || 0);
        return null;
      };

      if (!simInInj.injuryAdjustmentsByTeam || typeof simInInj.injuryAdjustmentsByTeam !== 'object') {
        simInInj.injuryAdjustmentsByTeam = {};
      }
      const prevSfAdj = simInInj.injuryAdjustmentsByTeam[activeAbbrInj] || null;
      let injuryRatingChanged = false;
      if (sfTeamInj || !prevSfAdj) {
        const liveSfAdj = estimateTeamInjurySpreadAdjustments({
          healthData: {
            practiceReport: appData.health?.practiceReport || [],
            injuryReport: appData.health?.injuryReport || [],
            irReserve: appData.health?.irAndReserveTracker || appData.health?.irReserve || []
          },
          rosterPlayers: appData.roster?.players || [],
          remainingGamesCount: countRemFor(activeAbbrInj),
          teamGamesPlayed: getTeamGpFor(activeAbbrInj)
        });
        const sfDeltaChanged =
          Math.abs(Number(liveSfAdj.totalGameSpreadAdj || 0) - Number(prevSfAdj?.totalGameSpreadAdj || 0)) >= 0.15 ||
          Math.abs(Number(liveSfAdj.totalSeasonSpreadAdj || 0) - Number(prevSfAdj?.totalSeasonSpreadAdj || 0)) >= 0.15;
        if (sfDeltaChanged) {
          simInInj.injuryAdjustmentsByTeam[activeAbbrInj] = liveSfAdj;
          injuryRatingChanged = true;
        }
      }

      if (
        oppAbbrInj &&
        oppAbbrInj !== 'TBD' &&
        oppAbbrInj !== 'BYE' &&
        appData.scheduleMatchup?.upcomingMatchup?.opponentHealth &&
        (oppTeamInj || !simInInj.injuryAdjustmentsByTeam[oppAbbrInj])
      ) {
        const prevOppAdj = simInInj.injuryAdjustmentsByTeam[oppAbbrInj] || null;
        const oppHealth = appData.scheduleMatchup.upcomingMatchup.opponentHealth;
        if (!prevOppAdj) {
          const liveOppAdj = estimateTeamInjurySpreadAdjustments({
            healthData: oppHealth,
            remainingGamesCount: countRemFor(oppAbbrInj),
            teamGamesPlayed: getTeamGpFor(oppAbbrInj)
          });
          if (Math.abs(Number(liveOppAdj.totalGameSpreadAdj || 0)) >= 0.15 || Math.abs(Number(liveOppAdj.totalSeasonSpreadAdj || 0)) >= 0.15) {
            simInInj.injuryAdjustmentsByTeam[oppAbbrInj] = liveOppAdj;
            injuryRatingChanged = true;
          }
        } else if (prevOppAdj.qbName) {
          // Preserve roster-backed APY/snap non-QB injury profile from the 32-team pipeline;
          // only update live opponent QB1 injury status (e.g. Stafford/Goff ruled Out/Questionable mid-week).
          const qbNormKey = normPlayerNameKey(prevOppAdj.qbName);
          const oppQbRows = [
            ...(Array.isArray(oppHealth.irReserve) ? oppHealth.irReserve : []),
            ...(Array.isArray(oppHealth.injuryReport) ? oppHealth.injuryReport : [])
          ].filter(r => r?.name && normPlayerNameKey(r.name) === qbNormKey);
          const qbOnlyHealth = {
            irReserve: oppQbRows.filter(r => /ir|injured reserve|pup|nfi/i.test(`${r.status || ''} ${r.gameStatus || ''}`)),
            injuryReport: oppQbRows.filter(r => !/ir|injured reserve|pup|nfi/i.test(`${r.status || ''} ${r.gameStatus || ''}`))
          };
          const liveOppQbAdj = estimateTeamInjurySpreadAdjustments({
            healthData: qbOnlyHealth,
            rosterPlayers: [{ name: prevOppAdj.qbName, position: 'QB', depthRank: 1, primarySnapPct: 100 }],
            remainingGamesCount: countRemFor(oppAbbrInj),
            teamGamesPlayed: getTeamGpFor(oppAbbrInj),
            qbValueAboveReplacement: Number(prevOppAdj.qbDropBase || 3.6)
          });
          const qbDeltaChanged =
            Math.abs(Number(liveOppQbAdj.qbSpreadGame || 0) - Number(prevOppAdj.qbSpreadGame || 0)) >= 0.15 ||
            Math.abs(Number(liveOppQbAdj.qbSpreadSeason || 0) - Number(prevOppAdj.qbSpreadSeason || 0)) >= 0.15;
          if (qbDeltaChanged) {
            const nonQbG = Number(prevOppAdj.nonQbSpreadGame || 0);
            const nonQbS = Number(prevOppAdj.nonQbSpreadSeason || 0);
            simInInj.injuryAdjustmentsByTeam[oppAbbrInj] = {
              ...prevOppAdj,
              qbSpreadGame: liveOppQbAdj.qbSpreadGame,
              qbSpreadSeason: liveOppQbAdj.qbSpreadSeason,
              totalGameSpreadAdj: Number((Number(liveOppQbAdj.qbSpreadGame || 0) + nonQbG).toFixed(3)),
              totalSeasonSpreadAdj: Number((Number(liveOppQbAdj.qbSpreadSeason || 0) + nonQbS).toFixed(3)),
              ...(liveOppQbAdj.qbStatusNote ? { qbStatusNote: liveOppQbAdj.qbStatusNote } : {})
            };
            injuryRatingChanged = true;
          }
        }
      }

      const needsModelUpgrade = simInInj.modelVersion !== PLAYOFF_MODEL_VERSION;
      if (injuryRatingChanged || needsModelUpgrade || needsBaselinePlayoffResim) {
        if (injuryRatingChanged || needsModelUpgrade) {
          const confTeamsInj =
            Array.isArray(simInInj.conferenceTeams) && simInInj.conferenceTeams.length > 0
              ? simInInj.conferenceTeams
              : simInInj.nfcTeams || [];
          const otherStInj =
            simInInj.otherConferenceStandings && Object.keys(simInInj.otherConferenceStandings).length > 0
              ? simInInj.otherConferenceStandings
              : simInInj.afcStandings || {};
          const stMapInj = {};
          const aggEpaInj = {};
          for (const nt of confTeamsInj) {
            const ab = normalizeTeamAbbrClient(nt.abbr);
            stMapInj[ab] = { wins: nt.wins, losses: nt.losses, ties: nt.ties, pointDiff: nt.pointDiff, pointsFor: nt.pointsFor, pointsAgainst: nt.pointsAgainst, netEpaPerGame: nt.netEpaPerGame ?? null };
            if (nt.netEpaPerGame != null) aggEpaInj[ab] = { netEpaPerGame: Number(nt.netEpaPerGame) };
          }
          for (const [rab, st] of Object.entries(otherStInj)) {
            const ab = normalizeTeamAbbrClient(rab);
            stMapInj[ab] = { wins: st.wins, losses: st.losses, ties: st.ties, pointDiff: st.pointDiff, pointsFor: st.pointsFor, pointsAgainst: st.pointsAgainst, netEpaPerGame: st.netEpaPerGame ?? null };
            if (st.netEpaPerGame != null) aggEpaInj[ab] = { netEpaPerGame: Number(st.netEpaPerGame) };
          }
          const reRated = computeLeaguePowerRatings({
            completedGames: simInInj.completedGames || [],
            remainingGames: simInInj.remainingGames || [],
            preseasonPriors: simInInj.preseasonPriors || {},
            weeklyTeamStats: simInInj.weeklyTeamStats || null,
            teamAggregateEpa: Object.keys(aggEpaInj).length > 0 ? aggEpaInj : null,
            standingsByAbbr: stMapInj,
            injuryAdjustmentsByTeam: simInInj.injuryAdjustmentsByTeam,
            currentWeek: Number(appData.meta?.currentWeek || 0) || null
          }).byAbbr;
          for (const list of [confTeamsInj, ...(simInInj.nfcTeams && simInInj.nfcTeams !== confTeamsInj ? [simInInj.nfcTeams] : [])]) {
            for (const nt of list) {
              const lr = reRated[normalizeTeamAbbrClient(nt.abbr)];
              if (!lr) continue;
              nt.powerRating = lr.powerRating;
              nt.preseasonPriorSpread = lr.preseasonPriorSpread;
              nt.preseasonPriorElo = lr.preseasonPriorElo;
              nt.sosSpreadAdj = lr.sosSpreadAdj;
              nt.remainingSosSpread = lr.remainingSosSpread;
              nt.remainingSosRank = lr.remainingSosRank;
              nt.qbInjuryEloAdj = lr.qbInjuryEloAdj;
              nt.nonQbInjuryEloAdj = lr.nonQbInjuryEloAdj;
              nt.nextGameEloDelta = lr.nextGameEloDelta;
              if (lr.qbStatusNote) nt.qbStatusNote = lr.qbStatusNote;
              else delete nt.qbStatusNote;
            }
          }
          if (!simInInj.otherConferenceNextGameDeltas) simInInj.otherConferenceNextGameDeltas = {};
          for (const rab of Object.keys(otherStInj)) {
            const ab = normalizeTeamAbbrClient(rab);
            const lr = reRated[ab];
            if (!lr) continue;
            if (simInInj.afcRatings) simInInj.afcRatings[ab] = lr.powerRating;
            if (simInInj.afcPowerRatings) simInInj.afcPowerRatings[ab] = lr.powerRating;
            if (simInInj.otherConferencePowerRatings) simInInj.otherConferencePowerRatings[ab] = lr.powerRating;
            simInInj.otherConferenceNextGameDeltas[ab] = lr.nextGameEloDelta;
          }
        }
        await yieldToMainLoop();
        const reSim = runPlayoffMonteCarlo({
          ...simInInj,
          targetTeam: activeTeam.abbr,
          conference: activeTeam.conference,
          iterations: getRecommendedPlayoffIterations((simInInj.remainingGames || []).length),
          seed: 492026
        });
        if (reSim?.sfOdds) {
          const simTs = new Date().toISOString();
          simInInj.modelVersion = PLAYOFF_MODEL_VERSION;
          simInInj.lastSimulatedAt = simTs;
          delete simInInj._needsPlayoffResync;
          appData.seasonal.playoffPicture.lastSimulatedAt = simTs;
          appData.seasonal.playoffPicture.baselineSimulation = reSim;
          if (Array.isArray(appData.seasonal.playoffPicture.seedPathCards)) {
            appData.seasonal.playoffPicture.seedPathCards = projectSeedPathCardsForOdds(
              appData.seasonal.playoffPicture.seedPathCards,
              reSim.teamOdds || reSim.sfOdds
            );
          }
          pendingRootingRefresh = {
            simIn: simInInj,
            freshMc: reSim,
            reselectGames: Boolean(pendingRootingReselectGames)
          };
          mutated = true;
        }
      }
    } catch {
      // Non-fatal; keep existing simulation
    }
  }

  if (pendingRootingRefresh && appData.seasonal?.playoffPicture) {
    const rootingTask = () =>
      syncPlayoffDerivedViewsAfterResimAsync(
        appData.seasonal.playoffPicture,
        pendingRootingRefresh.simIn,
        pendingRootingRefresh.freshMc,
        activeTeam,
        {
          reselectGames: pendingRootingRefresh.reselectGames,
          yieldMs: deferRootingGuideRefresh ? 24 : 0
        }
      );
    if (deferRootingGuideRefresh) {
      // Queue lazily instead of pegging mobile CPU on Home/News/Matchup boot!
      // Runs immediately if the user opens the Playoffs sub-tab, or quietly after idle settle.
      appData.seasonal.playoffPicture._pendingRootingRefreshFn = rootingTask;
      appData.seasonal.playoffPicture._pendingRootingRefreshOnReady = onRootingGuideReady;
    } else {
      await rootingTask().catch(() => false);
    }
  }

  if (mutated) {
    appData.meta.updatedAt = new Date().toISOString();
  }
  return mutated;
}

const oppWeeklyPracticeWirePollState = new Map();

/**
 * Hydrates missing Opponent `W / T / F` practice participation slots directly from ESPN's CORS-enabled
 * per-player news feed (`apis/fantasy/v2/games/ffl/news/players?playerId=...`) when an opponent club
 * leaves Friday or midweek cells blank in NFL CMS (e.g. Dallas Cowboys `UNSPECIFIED` Friday rows).
 */
export async function hydrateLiveOpponentWeeklyPracticeWire(
  appData,
  nextGameKickoffIso = '',
  nowMs = Date.now()
) {
  const um = appData?.scheduleMatchup?.upcomingMatchup;
  const oh = um?.opponentHealth;
  if (!oh || !Array.isArray(oh.injuryReport) || oh.injuryReport.length === 0) return false;
  if (isBeforeWeeklyPracticeWindow(nextGameKickoffIso || um.kickoffIso || um.dateIso || '', nowMs)) {
    return false;
  }

  const oppAbbr = normalizeTeamAbbrClient(um.oppAbbr || '');
  const week = Number(um.week || appData.meta?.currentWeek || 0);
  const pollKey = `${week}:${oppAbbr}`;
  const prevPollMs = oppWeeklyPracticeWirePollState.get(pollKey) || 0;
  if (nowMs - prevPollMs < 180_000) return false;

  const idByKey = new Map();
  for (const p of [...(oh.activeRoster || []), ...(oh.keyStartersHealthy || []), ...oh.injuryReport]) {
    const k = canonicalInjuryPlayerKey(p?.name || '');
    const rawId = String(
      p?.id ||
        p?.playerId ||
        (String(p?.espnUrl || '').match(/\/id\/(\d+)/)?.[1] || '') ||
        (String(p?.headshotUrl || '').match(/\/(\d+)\.png/)?.[1] || '')
    );
    if (k && /^\d{4,10}$/.test(rawId) && !idByKey.has(k)) {
      idByKey.set(k, rawId);
    }
  }

  // Poll ALL injured / Questionable / Doubtful / Out / missing-slot opponent players (up to 16),
  // prioritizing missing W/T/F slots and Questionable/Doubtful starters so Saturday trending/downgrade
  // updates are captured even after Fri practice is populated!
  const targetRows = [...oh.injuryReport]
    .filter(r => idByKey.has(canonicalInjuryPlayerKey(r.name)))
    .sort((a, b) => {
      const aMiss = !a.wed || a.wed === '-' || !a.thu || a.thu === '-' || !a.fri || a.fri === '-' ? 0 : 1;
      const bMiss = !b.wed || b.wed === '-' || !b.thu || b.thu === '-' || !b.fri || b.fri === '-' ? 0 : 1;
      if (aMiss !== bMiss) return aMiss - bMiss;
      const aBare = isBareStatusPlaceholderComment(a.longComment || a.shortComment) ? 0 : 1;
      const bBare = isBareStatusPlaceholderComment(b.longComment || b.shortComment) ? 0 : 1;
      if (aBare !== bBare) return aBare - bBare;
      return (b.isStarter ? 1 : 0) - (a.isStarter ? 1 : 0);
    })
    .slice(0, 16);

  if (targetRows.length === 0) return false;
  oppWeeklyPracticeWirePollState.set(pollKey, nowMs);

  const kickoffMs = Date.parse(nextGameKickoffIso || um.kickoffIso || um.dateIso || '');
  const weekWindowFloorMs = Number.isFinite(kickoffMs)
    ? kickoffMs - 5.5 * 86_400_000
    : nowMs - 5 * 86_400_000;
  let updatedAny = false;

  await Promise.all(
    targetRows.map(async row => {
      const pid = idByKey.get(canonicalInjuryPlayerKey(row.name));
      if (!pid) return;
      try {
        const res = await fetchSingleWithTimeout(
          `https://site.web.api.espn.com/apis/fantasy/v2/games/ffl/news/players?playerId=${encodeURIComponent(pid)}&limit=4`,
          { cache: 'no-store' },
          4500
        );
        if (!res.ok) return;
        const json = await res.json();
        const entries = Array.isArray(json?.feed) ? [...json.feed].reverse() : [];
        let rowUpdated = false;
        for (const entry of entries) {
          const pubMs = Date.parse(entry.published || entry.lastModified || '');
          if (!Number.isFinite(pubMs) || pubMs < weekWindowFloorMs) continue;
          const headline = cleanSensationalistText(decodeXmlEntitiesClient(entry.headline || ''));
          const desc = cleanSensationalistText(decodeXmlEntitiesClient(entry.description || ''));
          const story = cleanSensationalistText(decodeXmlEntitiesClient(entry.story || ''));
          const leadText = desc || headline;
          if (leadText && leadText.length >= 16) {
            const parsedAttr = extractBeatAttributionFromText(`${desc} ${story}`.trim(), {
              reporterId: null,
              reporterName: entry.byline ? String(entry.byline).replace(/^By\s+/i, '').trim() : `${oppAbbr} Beat Wire`,
              outletId: 'espn',
              outletName: 'ESPN / X Beat Wire'
            });
            const buffered = bufferOpponentNewsWireItem(appData, {
              id: `espn_pwire_${pid}_${entry.id || hashWireKey(`${pid}_${pubMs}_${leadText.slice(0, 40)}`)}`,
              type: 'tweet',
              title: leadText,
              fullText: leadText,
              summary:
                story && story !== leadText
                  ? buildBoundedWireSummary(story, WIRE_BLURB_SUMMARY_MAX_CHARS)
                  : headline !== leadText
                    ? buildBoundedWireSummary(headline, WIRE_ARTICLE_EXCERPT_MAX_CHARS)
                    : '',
              publishedAt: new Date(pubMs).toISOString(),
              url:
                sanitizeExternalUrl(entry.links?.web?.href, null) ||
                buildEspnPlayerNewsAnchorUrl(pid, row.name, leadText),
              author: parsedAttr.author || `${oppAbbr} Beat Wire`,
              authorHandle: parsedAttr.authorHandle || '',
              outletName: parsedAttr.outletName || 'ESPN / X Beat Wire',
              trustTier: parsedAttr.trustTier || 1,
              wireSource: 'espn_player_wire',
              primaryPlayer: { id: pid, name: row.name }
            });
            if (buffered) updatedAny = true;
            // Upgrade bare `"out"` / `"questionable"` placeholder comments with genuine player wire prose!
            if (isBareStatusPlaceholderComment(row.longComment) && !isBareStatusPlaceholderComment(story || leadText)) {
              row.longComment = story || leadText;
              if (isBareStatusPlaceholderComment(row.shortComment)) {
                row.shortComment = leadText;
              }
              rowUpdated = true;
              updatedAny = true;
            }
          }
          const parsed = extractPracticeDaysFromText({
            statusRaw: row.gameStatus || 'Questionable',
            injuryType: row.injuryType || '',
            shortComment: `${headline} ${desc}`.trim(),
            longComment: story,
            kickoffIso: nextGameKickoffIso || um.kickoffIso || um.dateIso || '',
            publishedAtMs: pubMs,
            allowHeuristicFill: false
          });
          const rowOfficialSlots = row._officialSlots || {};
          for (const slot of ['wed', 'thu', 'fri']) {
            // Allow blank `'-'` cells AND stale cache-restored/older estimated cells to update from fresh player wire
            // (never overwrite an official slot for this player!).
            const oppSlotBlank = !row[slot] || row[slot] === '-';
            const oppCanReplaceStaleEst =
              Boolean(row.estimatedSlots?.[slot]) &&
              parsed[slot] !== row[slot] &&
              (Boolean(row._estimatedFromCache?.[slot]) ||
                (Number.isFinite(pubMs) && pubMs > 0 && pubMs >= (row._slotPubMs?.[slot] || 0)));
            if (
              !rowOfficialSlots[slot] &&
              (oppSlotBlank || oppCanReplaceStaleEst) &&
              parsed[slot] &&
              parsed[slot] !== '-'
            ) {
              row[slot] = parsed[slot];
              if (!row.estimatedSlots || typeof row.estimatedSlots !== 'object') {
                row.estimatedSlots = {};
              }
              row.estimatedSlots[slot] = true;
              if (row._estimatedFromCache) {
                row._estimatedFromCache[slot] = false;
              }
              if (!row._slotPubMs || typeof row._slotPubMs !== 'object') {
                row._slotPubMs = { wed: 0, thu: 0, fri: 0 };
              }
              if (Number.isFinite(pubMs) && pubMs > 0) row._slotPubMs[slot] = pubMs;
              rowUpdated = true;
              updatedAny = true;
            }
          }
          if (!isRealMedicalInjuryLabel(row.injuryType)) {
            const bp = extractBodyPartSafe(`${headline} ${desc}`);
            if (isRealMedicalInjuryLabel(bp)) {
              row.injuryType = bp;
              rowUpdated = true;
              updatedAny = true;
            }
          }
        }
        if (rowUpdated) {
          const stClean =
            row.gameStatus === 'No Designation (Cleared)'
              ? 'Active'
              : row.gameStatus === 'IR Return Window (Q)'
                ? 'Questionable'
                : row.gameStatus || 'Questionable';
          const prob = computePlayerPlayProbability({
            name: row.name,
            position: row.position || 'ATH',
            snapPct: row.snapPct ?? null,
            isStarter: Boolean(row.isStarter),
            gameStatus: stClean,
            rosterBucket: row.isIrReturnQuestionable ? 'ir' : 'active',
            isIrReturnQuestionable: Boolean(row.isIrReturnQuestionable),
            injuryType: row.injuryType || '',
            wed: row.wed || '-',
            thu: row.thu || '-',
            fri: row.fri || '-',
            estimatedSlots: row.estimatedSlots || null,
            kickoffIso: nextGameKickoffIso || um.kickoffIso || um.dateIso || '',
            blurbDateIso: row.blurbDateIso || null,
            beatNote: `${row.shortComment || ''} ${row.longComment || ''}`.trim()
          });
          row.playProbabilityPct = prob.probabilityPct;
          row.playTier = prob.tier;
          row.playBadgeLabel = prob.badgeLabel;
          row.factors = prob.factors || [];
          row.hasPreReportPracticeReturn = Boolean(prob.appliedPreReportPracticeReturn);
          const oppFilled = [row.wed, row.thu, row.fri].filter(v => v && v !== '-' && v !== '—').length;
          row.priorDayPlayProbabilityPct = computeOpponentPriorDayPlayProbability(row, {
            currentWeek: um.week || null,
            kickoffIso: nextGameKickoffIso || um.kickoffIso || um.dateIso || ''
          });
          row.hasPreReportPracticeReturnDelta = Boolean(oppFilled === 1 && row.hasPreReportPracticeReturn);
          row.isMidWeekAdditionDelta = Boolean(oppFilled === 1 && isMidWeekHealthyAdditionRow(row));
        }
      } catch {}
    })
  );

  if (updatedAny) {
    oh.injuryReport.sort((a, b) => a.playProbabilityPct - b.playProbabilityPct);
    if (Array.isArray(oh._preGameInjuryReport)) {
      oh._preGameInjuryReport = mergeNonDestructivePreGameRows(oh._preGameInjuryReport, oh.injuryReport);
    }
    oh.summary = computeTeamHealthSummary({
      injuryReport: oh.injuryReport,
      irReserve: oh.irReserve || [],
      totalStarters: oh.summary?.totalStarters || 22
    });
    oh._liveHealthOverlayApplied = true;
  }
  return updatedAny;
}

/**
 * Live client-side refresh of the 6 flagship 49ers podcasts over the last 7 days
 * directly from Apple Podcasts' CORS-enabled Lookup API (`itunes.apple.com/lookup`).
 */
export async function hydrateLive49ersPodcasts(appData) {
  if (!appData) return false;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const teamShows =
    Array.isArray(appData?.beatPodcasts?.shows) && appData.beatPodcasts.shows.length > 0
      ? appData.beatPodcasts.shows
      : Array.isArray(activeTeam.beatPodcastShows) && activeTeam.beatPodcastShows.length > 0
        ? activeTeam.beatPodcastShows
        : activeTeam.abbr === 'SF'
          ? FLAGSHIP_PODCAST_SHOWS_CLIENT
          : [];
  try {
    const ids = teamShows.map(s => s.collectionId).filter(Boolean).join(',');
    if (!ids) return false;
    const res = await fetchSingleWithTimeout(
      `https://itunes.apple.com/lookup?id=${ids}&entity=podcastEpisode&limit=12`,
      { cache: 'no-cache' },
      8500
    );
    if (!res.ok) return false;
    const payload = await res.json();
    const results = Array.isArray(payload?.results) ? payload.results : [];
    if (results.length === 0) return false;

    const nowMs = Date.now();
    const windowMs = 7 * 86_400_000;
    const showMetaById = new Map();
    for (const r of results) {
      if (r.wrapperType === 'track' && r.kind === 'podcast') {
        showMetaById.set(Number(r.collectionId), r);
      }
    }

    const episodes = [];
    for (const r of results) {
      if (r.wrapperType !== 'podcastEpisode') continue;
      const showCfg = teamShows.find(s => Number(s.collectionId) === Number(r.collectionId));
      if (!showCfg) continue;
      const pubMs = r.releaseDate ? new Date(r.releaseDate).getTime() : 0;
      if (!pubMs || nowMs - pubMs > windowMs) continue;

      const showMeta = showMetaById.get(Number(showCfg.collectionId)) || {};
      const durMin = r.trackTimeMillis ? Math.max(1, Math.round(r.trackTimeMillis / 60000)) : null;
      const rawDesc = String(r.description || r.shortDescription || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\b(Learn more about your ad choices[\s\S]*|Visit podcastchoices\.com[\s\S]*|Support Us By Supporting Our Sponsors[\s\S]*)/i, '')
        .replace(/\s+/g, ' ')
        .trim();
      const summary = rawDesc.length > 280 ? `${rawDesc.slice(0, 277).replace(/\s+\S*$/, '')}…` : rawDesc;

      episodes.push({
        id: `pod_${showCfg.id}_${r.trackId}`,
        trackId: r.trackId,
        collectionId: showCfg.collectionId,
        showId: showCfg.id,
        showName: showCfg.name,
        showFullTitle: showMeta.collectionName || r.collectionName || showCfg.name,
        hosts: showCfg.hosts,
        network: showCfg.network,
        title: cleanSensationalistText(r.trackName || 'Episode'),
        summary: summary || `${showCfg.name} episode analyzing the latest ${activeTeam.fullName} news and film.`,
        publishedAt: new Date(pubMs).toISOString(),
        durationMinutes: durMin,
        durationDisplay: durMin ? `${durMin} min` : 'Podcast',
        artworkUrl: r.artworkUrl160 || showMeta.artworkUrl600 || showMeta.artworkUrl100 || '',
        appleEpisodeUrl: r.trackViewUrl || showCfg.appleShowUrl,
        appleShowUrl: showMeta.collectionViewUrl || showCfg.appleShowUrl,
        feedUrl: r.feedUrl || showMeta.feedUrl || showCfg.feedUrl,
        audioStreamUrl: r.episodeUrl || ''
      });
    }

    episodes.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

    const shows = teamShows.map(s => {
      const meta = showMetaById.get(s.collectionId) || {};
      const count = episodes.filter(e => e.showId === s.id).length;
      return {
        ...s,
        fullTitle: meta.collectionName || s.name,
        artworkUrl: meta.artworkUrl600 || meta.artworkUrl100 || '',
        feedUrl: meta.feedUrl || s.feedUrl,
        appleShowUrl: meta.collectionViewUrl || s.appleShowUrl,
        episodeCount7d: count
      };
    });

    const prevTopId = appData.beatPodcasts?.episodes?.[0]?.id || '';
    appData.beatPodcasts = {
      updatedAt: new Date().toISOString(),
      windowDays: 7,
      totalEpisodes: episodes.length,
      shows,
      episodes
    };
    return Boolean(episodes[0]?.id && episodes[0].id !== prevTopId);
  } catch {
    return false;
  }
}

/* ============================================================================
 * GAMECAST LOW-LATENCY LIVE & HISTORICAL GAME DATA LAYER
 * - 2-tier live fetching:
 *   1) Tiny ~2 KB `situation` trigger poll (2s edge TTL via `/api/gamecast` or direct ESPN core)
 *   2) Atomic `summary?event=<id>` fetch on play change / 6s box-score cadence (3s live edge TTL)
 * - Completed games are immutable: cached in memory + bounded 4-game `localStorage` LRU (<2ms reopen)
 * ============================================================================ */

const GAMECAST_CACHE_SCHEMA_VERSION = 3;
const GAMECAST_LOCAL_MAX_GAMES = 6;
const GAMECAST_MEMORY_MAX_GAMES = 8;
const gamecastMemoryCache = new Map(); // key `${teamAbbr}:${gameId}` -> { model, fetchedAtMs }
const gamecastInFlightMap = new Map(); // key `${teamAbbr}:${gameId}` -> Promise<model>

function setBoundedGamecastMemoryCache(key, value) {
  gamecastMemoryCache.delete(key);
  gamecastMemoryCache.set(key, value);
  while (gamecastMemoryCache.size > GAMECAST_MEMORY_MAX_GAMES) {
    const oldest = gamecastMemoryCache.keys().next().value;
    gamecastMemoryCache.delete(oldest);
  }
}

function getGamecastLocalCacheKey(teamAbbr = '') {
  const abbr = String(teamAbbr || getActiveTeamConfig().abbr || 'SF').toLowerCase();
  return `joshal_${abbr}_gamecast_cache_v${GAMECAST_CACHE_SCHEMA_VERSION}`;
}

function buildGamecastCacheKey(gameId, teamAbbr = '') {
  const abbr = String(teamAbbr || getActiveTeamConfig().abbr || 'SF').toUpperCase();
  return `${abbr}:${String(gameId || '').trim()}`;
}

function readLocalGamecastStore(teamAbbr = '') {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(getGamecastLocalCacheKey(teamAbbr));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalGamecastEntry(cacheKey, model, teamAbbr = '') {
  if (!model || !model.isFinal || model.isFallback) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const store = readLocalGamecastStore(teamAbbr);
    store[cacheKey] = { v: GAMECAST_CACHE_SCHEMA_VERSION, savedAtMs: Date.now(), model };
    const entries = Object.entries(store).sort(
      (a, b) => Number(b[1]?.savedAtMs || 0) - Number(a[1]?.savedAtMs || 0)
    );
    const trimmed = Object.fromEntries(entries.slice(0, GAMECAST_LOCAL_MAX_GAMES));
    localStorage.setItem(getGamecastLocalCacheKey(teamAbbr), JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function getCachedGamecastModel(gameId, { teamAbbr = '' } = {}) {
  if (!isNumericEspnGameId(gameId)) return null;
  const key = buildGamecastCacheKey(gameId, teamAbbr);
  const mem = gamecastMemoryCache.get(key);
  if (mem?.model) return mem.model;
  const store = readLocalGamecastStore(teamAbbr);
  const entry = store[key];
  const persisted = entry?.v === GAMECAST_CACHE_SCHEMA_VERSION ? entry.model : null;
  if (persisted && persisted.gameId === String(gameId) && persisted.isFinal && !persisted.isFallback) {
    gamecastMemoryCache.set(key, { model: persisted, fetchedAtMs: Number(entry?.savedAtMs || Date.now()) });
    return persisted;
  }
  return null;
}

export function primeGamecastCacheFromSummary(summaryJson, { gameMeta = {}, appData = null } = {}) {
  if (!summaryJson || typeof summaryJson !== 'object') return null;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const parsed = parseEspnSummaryToGamecast(summaryJson, { gameMeta, activeTeam });
  if (!parsed || !parsed.gameId) return null;
  if (appData && (parsed.isLive || parsed.isFinal)) {
    syncLiveGameParticipationIntoAppData(appData, summaryJson, { eventId: parsed.gameId });
  }
  const key = buildGamecastCacheKey(parsed.gameId, activeTeam.abbr);
  gamecastMemoryCache.set(key, { model: parsed, fetchedAtMs: Date.now() });
  if (parsed.isFinal) {
    writeLocalGamecastEntry(key, parsed, activeTeam.abbr);
  }
  return parsed;
}

export function syncGamecastScoresBackToAppData(appData, model) {
  if (!appData?.scheduleMatchup || !model?.gameId) return;
  const sfScore = model.activeSide?.score;
  const oppScore = model.oppSide?.score;
  const schedule = Array.isArray(appData.scheduleMatchup.schedule) ? appData.scheduleMatchup.schedule : [];
  const schedRow = schedule.find(g => g && String(g.id || '') === String(model.gameId));
  if (schedRow && (model.isLive || model.isFinal)) {
    if (sfScore != null && Number.isFinite(sfScore)) schedRow.sfScore = sfScore;
    if (oppScore != null && Number.isFinite(oppScore)) schedRow.oppScore = oppScore;
    schedRow.statusState = model.state;
    if (model.statusDetail) schedRow.statusDetail = model.statusDetail;
    schedRow.isLive = model.isLive;
    if (model.isFinal) {
      schedRow.completed = true;
      if (!schedRow.completedAt) {
        const koMsG = schedRow.dateIso ? Date.parse(schedRow.dateIso) : NaN;
        if (Number.isFinite(koMsG) && Date.now() >= koMsG && Date.now() <= koMsG + 8.5 * 3_600_000) {
          schedRow.completedAt = new Date().toISOString();
        }
      }
      if (sfScore != null && oppScore != null) {
        schedRow.result = sfScore > oppScore ? 'W' : sfScore < oppScore ? 'L' : 'T';
      }
    }
  }
  const um = appData.scheduleMatchup.upcomingMatchup;
  if (um && String(um.gameId || '') === String(model.gameId) && (model.isLive || model.isFinal)) {
    if (sfScore != null && Number.isFinite(sfScore)) um.sfScore = sfScore;
    if (oppScore != null && Number.isFinite(oppScore)) um.oppScore = oppScore;
    um.liveState = model.state;
    um.isGameInProgress = model.isLive;
    if (model.isFinal) {
      um.completed = true;
      if (!um.completedAt && schedRow?.completedAt) um.completedAt = schedRow.completedAt;
      if (sfScore != null && oppScore != null) {
        um.result = sfScore > oppScore ? 'W' : sfScore < oppScore ? 'L' : 'T';
      }
    }
    if (model.statusDetail) um.statusDetail = model.statusDetail;
  }
}

/**
 * Fetches & parses the full atomic ESPN Gamecast summary (`Box Score`, `Team Stats`, `Play-by-Play`).
 * Uses Worker edge cache (`/api/gamecast`) when available, falling back directly to ESPN CORS JSON.
 * Completed games resolve from memory/localStorage in <2ms with 0 network calls unless `forceRefresh`
 * or within the first 24h post-kickoff when final stats/recap may still be settling (>15m old).
 */
export async function fetchGamecastForGame(
  gameMeta,
  { appData = null, prefs = null, forceRefresh = false } = {}
) {
  const gameId = String(gameMeta?.id || '').trim();
  if (!isNumericEspnGameId(gameId)) return null;

  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const cacheKey = buildGamecastCacheKey(gameId, activeTeam.abbr);

  if (!forceRefresh) {
    const cached = getCachedGamecastModel(gameId, { teamAbbr: activeTeam.abbr });
    if (cached) {
      const memEntry = gamecastMemoryCache.get(cacheKey);
      const ageMs = memEntry ? Date.now() - memEntry.fetchedAtMs : Infinity;
      const gameKoMs = gameMeta?.dateIso ? Date.parse(gameMeta.dateIso) : NaN;
      const isRecentlyFinished24h =
        cached.isFinal &&
        Number.isFinite(gameKoMs) &&
        Date.now() - gameKoMs <= 24 * 3_600_000;
      const finalStillFresh = cached.isFinal && (!isRecentlyFinished24h || ageMs < 15 * 60_000);
      // Settled completed games are immutable; recently-Final games revalidate every 15m; live games reuse within 1.5s
      if (finalStillFresh || ageMs < 1500) {
        return cached;
      }
    }
  }

  if (gamecastInFlightMap.has(cacheKey)) {
    return gamecastInFlightMap.get(cacheKey);
  }

  const runFetch = (async () => {
    const apiBase = resolveReadOnlyPlatformApiBase(prefs || {});
    const urlsToTry = [];
    if (apiBase) {
      urlsToTry.push(`${apiBase}/api/gamecast?event=${encodeURIComponent(gameId)}&mode=summary`);
    }
    urlsToTry.push(
      `https://site.web.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${encodeURIComponent(gameId)}`
    );

    let summaryJson = null;
    const expectLiveNow =
      Boolean(gameMeta?.isLive) ||
      (() => {
        const koMs = Date.parse(gameMeta?.dateIso || '');
        return !gameMeta?.completed && Number.isFinite(koMs) && Date.now() >= koMs - 2 * 60_000 && Date.now() <= koMs + 4.5 * 3_600_000;
      })();
    for (let idx = 0; idx < urlsToTry.length; idx += 1) {
      const url = urlsToTry[idx];
      try {
        const res = await fetchSingleWithTimeout(url, { cache: 'no-store' }, 5200);
        if (!res.ok) continue;
        const json = await parseJsonSafeResponse(res);
        if (json && typeof json === 'object' && (json.header || json.boxscore || json.drives)) {
          const st = String(json?.header?.competitions?.[0]?.status?.type?.state || '').toLowerCase();
          // If the game is already live/past kickoff but the Edge Worker returned a stale cached `pre` snapshot,
          // immediately try direct ESPN JSON before settling on `pre`!
          if (expectLiveNow && st === 'pre' && idx < urlsToTry.length - 1) {
            if (!summaryJson) summaryJson = json;
            continue;
          }
          summaryJson = json;
          break;
        }
      } catch {
        // Fall through cleanly to next transport or local fallback
      }
    }

    if (summaryJson) {
      const parsed = parseEspnSummaryToGamecast(summaryJson, { gameMeta, activeTeam });
      if (parsed) {
        setBoundedGamecastMemoryCache(cacheKey, { model: parsed, fetchedAtMs: Date.now() });
        if (parsed.isFinal) {
          writeLocalGamecastEntry(cacheKey, parsed, activeTeam.abbr);
        }
        if (appData) {
          syncGamecastScoresBackToAppData(appData, parsed);
          if (parsed.isLive || parsed.isFinal) {
            syncLiveGameParticipationIntoAppData(appData, summaryJson, { eventId: parsed.gameId });
          }
        }
        return parsed;
      }
    }

    // Preserve any existing parsed model before degrading to fallback
    const prev = gamecastMemoryCache.get(cacheKey)?.model;
    if (prev) return prev;
    return buildFallbackGamecastFromSchedule(gameMeta, appData || {});
  })();

  gamecastInFlightMap.set(cacheKey, runFetch);
  try {
    return await runFetch;
  } finally {
    gamecastInFlightMap.delete(cacheKey);
  }
}

/**
 * Ultra-lightweight (~2 KB) live situation check for 2-second Play-by-Play polling.
 * Returns a deterministic fingerprint so we only trigger a full `summary` fetch on actual changes.
 */
export async function fetchLiveSituationFingerprint(gameId, { prefs = null } = {}) {
  const cleanId = String(gameId || '').trim();
  if (!isNumericEspnGameId(cleanId)) return null;

  const apiBase = resolveReadOnlyPlatformApiBase(prefs || {});
  const urlsToTry = [];
  if (apiBase) {
    urlsToTry.push(`${apiBase}/api/gamecast?event=${encodeURIComponent(cleanId)}&mode=situation`);
  }
  urlsToTry.push(
    `https://sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/${encodeURIComponent(cleanId)}/competitions/${encodeURIComponent(cleanId)}/situation`
  );

  for (const url of urlsToTry) {
    try {
      const res = await fetchSingleWithTimeout(url, { cache: 'no-store' }, 2600);
      if (!res.ok) continue;
      const json = await res.json();
      const fp = extractFastSituationFingerprint(json);
      if (fp) return fp;
    } catch {
      // Silent retry on next 2s tick
    }
  }
  return null;
}
