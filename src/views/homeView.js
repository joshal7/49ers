/**
 * Modular, Reorderable Home Dashboard View
 * Renders summary cards for all active Year-Round, In-Season, and Temporal blocks.
 * Supports both touch/click Up/Down reordering and HTML5 drag-and-drop customization.
 */

import {
  esc,
  escJargon,
  jargonTerm,
  relTime,
  playProbBadgeClass,
  renderPlayerAvatarHtml,
  renderTeamLogoHtml,
  renderAvatarStackHtml,
  renderPlayerChipsStripHtml,
  renderPreservedTweetTextHtml,
  renderTweetBodyWithInlineLinksHtml,
  renderSalientThumbHtml,
  renderTweetLinkedArticleCardHtml,
  renderMiniMeterHtml,
  registerRosterPlayersForInlineLinks
} from './uiHelpers.js';
import {
  getItemInlineSocialPhotoUrls,
  optimizeImageUrlForSlot,
  resolveSalientCardVisual
} from '../engine/salientMediaEngine.js';
import { iconSvg, blockIconName } from './icons.js';
import { getActiveTeamConfig } from '../config/teamRegistry.js';
import { buildCrossTeamLinkAttrs } from '../services/crossTeamLinkService.js';
import { resolveUpcomingMatchupBetting } from '../services/dataService.js';
import { formatCompactDollars } from '../engine/capSimulator.js';
import { resolveConsistentPowerRankings } from '../engine/powerRankingsEngine.js';
import {
  partitionCompletedTradesByWindow,
  resolveCompleteScheduleModel,
  resolveFirstPickMockDatabase
} from '../engine/seasonStateMachine.js';
import { isNumericEspnGameId, resolveGamecastGamesList } from '../engine/gamecastEngine.js';
import {
  SHORT_TWEET_FULL_TEXT_LIMIT,
  isUrgentBreakingBadge,
  sortNewsWithBreakingPriority,
  assembleAuthorTweetThreads,
  deduplicateAndGroupWireItems,
  balanceFeedTopSalience,
  stripRedundantAuthorBoilerplate,
  isRedundantProfileSelfLink,
  resolveTweetLinkedArticlePreview,
  formatTweetBodyForDisplay,
  filterOutCompletedGameAvailabilityItems,
  filterFreshVideosForCurrentSlate,
  partitionBreakingNewsAboveBrief
} from '../engine/breakingClassifier.js';
import { computeNewsSalienceScore } from '../engine/antiFluffFilter.js';
import {
  buildMockDraftTeamUrl,
  buildPfrTeamDraftUrl,
  formatWireSourceDisplayName,
  isCommercialFantasyOrBettingFiller,
  isGenericLeagueWideRoundupWithoutTeam,
  isPaywalledPublisher,
  sanitizeExternalUrl
} from '../engine/linkIntegrity.js';
import {
  resolveGameDayInjuryRows,
  resolveTeamGameDayModel
} from '../engine/gameDayRosterEngine.js';
import {
  HOME_HEALTH_CONCERN_THRESHOLD_PCT,
  canonicalOpponentHealthSnapshotKey,
  computeOpponentPriorDayPlayProbability,
  computeTeamHealthSummary,
  isMidWeekHealthyAdditionRow,
  selectHomeHealthConcernRows
} from '../engine/injuryProbabilityModel.js';
import { resolveTeamImpactWeightedHealth } from '../engine/rosterHealthTrendEngine.js';
import {
  buildXBeatListSearchUrl,
  resolveItemAuthorProfileUrl,
  resolveOriginalTweetUrl
} from '../engine/beatAttributionEngine.js';
import {
  renderDailyTopNewsBriefHtml,
  renderWireItemCardHtml,
  resolveDeterministicDailyTopNewsBriefMemo
} from './newsView.js';
import {
  extractEspnPlayerIdFromRecord,
  resolveNflTeamMeta
} from '../services/remoteTeamDossierService.js';
import {
  getItemReadKey,
  isItemRead,
  computeCatchUpState,
  computePracticeTrajectoryDelta,
  formatRankDeltaCue,
  formatPlayoffOddsDeltaCue
} from '../engine/digestExperienceEngine.js';

export function isWithinHomeGameDayElevationWindow(appData, nowMs = Date.now()) {
  const um = appData?.scheduleMatchup?.upcomingMatchup || {};
  if (um.isGameInProgress) return true;
  const koMs = um.kickoffIso ? Date.parse(um.kickoffIso) : NaN;
  if (Number.isFinite(koMs)) {
    const diff = koMs - nowMs;
    // [T-24h before kickoff, T+7h after kickoff (~4h post-final)]
    if (diff <= 24 * 3_600_000 && diff >= -7 * 3_600_000) return true;
  }
  const sched = Array.isArray(appData?.scheduleMatchup?.schedule) ? appData.scheduleMatchup.schedule : [];
  return sched.some(g => {
    if (!g || g.isByeWeek) return false;
    if (g.statusState === 'in' || g.isLive) return true;
    const t = g.dateIso ? Date.parse(g.dateIso) : NaN;
    if (!Number.isFinite(t)) return false;
    const diff = t - nowMs;
    return diff <= 24 * 3_600_000 && diff >= -7 * 3_600_000;
  });
}

export function renderHomeDashboardHtml({
  orderedBlocks,
  hiddenBlocks = [],
  isCustomizingLayout = false,
  appData,
  simCapResult,
  mcSimResult,
  filteredClusters,
  filteredRawItems,
  userPrefs = null,
  activeVideosSet = new Set(),
  sessionLastVisitedAt = null,
  allEpisodes = [],
  audioState = null,
  nowMs = Date.now()
}) {
  registerRosterPlayersForInlineLinks(appData?.roster?.players);

  // Context-aware game-day IA: pin Matchup above News during [T-24h, Final+4h] unless user explicitly customized order
  let effectiveBlocks = Array.isArray(orderedBlocks) ? [...orderedBlocks] : [];
  const hasCustomOrder =
    (Array.isArray(userPrefs?.dashboardOrder) && userPrefs.dashboardOrder.length > 0) ||
    (Array.isArray(userPrefs?.blockOrder) && userPrefs.blockOrder.length > 0);
  const gameDayElevated = !hasCustomOrder && isWithinHomeGameDayElevationWindow(appData, nowMs);
  if (gameDayElevated) {
    const mIdx = effectiveBlocks.findIndex(b => b?.id === 'upcoming_matchup');
    if (mIdx > 0) {
      const [mBlock] = effectiveBlocks.splice(mIdx, 1);
      effectiveBlocks.unshift(mBlock);
    }
  }

  const cardsHtml = effectiveBlocks
    .map((block, idx) =>
      renderSingleDashboardCard({
        block,
        idx,
        total: effectiveBlocks.length,
        isCustomizingLayout,
        gameDayElevated: gameDayElevated && block?.id === 'upcoming_matchup',
        appData,
        simCapResult,
        mcSimResult,
        filteredClusters,
        filteredRawItems,
        userPrefs,
        activeVideosSet,
        sessionLastVisitedAt,
        allEpisodes,
        audioState,
        nowMs
      })
    )
    .join('');

  return `<div class="dashboard-grid${gameDayElevated ? ' is-gameday-elevated' : ''}">${cardsHtml}</div>`;
}

function renderHomeHealthRowHtml({
  player,
  avatarPlayer = player,
  rowAttrs = '',
  nameHtml = '',
  delta = null,
  deltaExtraAttrs = '',
  rowDataAttr = 'data-home-health-row'
}) {
  const isIrRow =
    player?.rosterBucket === 'ir' ||
    Boolean(player?.isIrReturnWindow) ||
    Boolean(player?.isRecentIrPlacement);
  const irTagHtml = isIrRow
    ? ' <span class="badge badge-danger mono ir-inline-tag" data-ir-name-tag>IR</span>'
    : '';
  const deltaChipHtml = delta
    ? `<span class="delta-chip ${delta.tone} mono" data-health-delta${deltaExtraAttrs ? ` ${deltaExtraAttrs}` : ''} title="${esc(delta.tooltipLabel || delta.displayLabel)}">${esc(delta.displayLabel)}</span>`
    : '';
  const isClickable = Boolean(rowAttrs);
  const injuryMeta = [player?.position, player?.injuryType || player?.gameStatus || 'Undisclosed']
    .filter(Boolean)
    .join(' • ');
  return `
    <div class="home-health-row${isClickable ? ' is-clickable' : ''}"${isClickable ? ` role="button" tabindex="0" ${rowAttrs}` : ''} ${rowDataAttr}>
      <div class="home-health-row-left">
        ${renderPlayerAvatarHtml(avatarPlayer, 28)}
        <span class="home-health-row-name">
          ${nameHtml || `<strong>${esc(player?.name || '')}</strong>`}${irTagHtml}${injuryMeta ? ` <span class="home-health-row-meta">(${esc(injuryMeta)})</span>` : ''}
        </span>
      </div>
      <span class="home-health-row-right">
        ${deltaChipHtml}
        <span class="badge ${playProbBadgeClass(player?.playProbabilityPct, player)} mono">${esc(player?.playBadgeLabel || '')}</span>
      </span>
    </div>
  `;
}

function renderOwnTeamHealthSectionHtml({
  appData,
  userPrefs = null,
  activeTeam = getActiveTeamConfig(),
  nowMs = Date.now(),
  showHeader = true
}) {
  const sfGameDay = resolveTeamGameDayModel(appData, { is49ers: true, nowMs });
  const rawPr = sfGameDay?.isActive
    ? appData?.health?._preGamePracticeReport || appData?.health?.practiceReport || []
    : appData?.health?.practiceReport || [];
  const sfActive53 = (appData?.roster?.players || []).filter(p => !p.rosterBucket || p.rosterBucket === 'active');
  const resolvedPr = sfGameDay?.isActive
    ? resolveGameDayInjuryRows(rawPr, sfGameDay, { activeRosterPlayers: sfActive53 })
    : rawPr;
  const pr = selectHomeHealthConcernRows(resolvedPr, {
    thresholdPct: HOME_HEALTH_CONCERN_THRESHOLD_PCT
  });
  const snapWeek = Number(userPrefs?.deltaSnapshots?.healthWeek || 0);
  const curHealthWeek = Number(appData?.health?.week || 0);
  const snapMatchesWeek = !curHealthWeek || !snapWeek || snapWeek === curHealthWeek;
  const healthSnapMap =
    snapMatchesWeek && !sfGameDay?.isActive ? userPrefs?.deltaSnapshots?.healthByPlayer || {} : {};
  const irTracker = Array.isArray(appData?.health?.irAndReserveTracker)
    ? appData.health.irAndReserveTracker
    : [];
  const irTrackerCount = irTracker.length;
  const ownHealthSummary = computeTeamHealthSummary({
    injuryReport: resolvedPr,
    irReserve: irTracker,
    totalStarters: appData?.health?.summary?.totalStarters || 22
  });
  const listOrStatusHtml = pr.length > 0
    ? `
        <div class="home-health-list" data-home-health-list data-health-threshold-pct="${HOME_HEALTH_CONCERN_THRESHOLD_PCT}">
          ${pr
            .map(p => {
              const delta = computePracticeTrajectoryDelta(p, healthSnapMap[String(p.playerId)] || null);
              return renderHomeHealthRowHtml({
                player: p,
                rowAttrs: `data-action="open-player-sheet" data-player-id="${esc(p.playerId)}"`,
                delta,
                rowDataAttr: 'data-home-health-row'
              });
            })
            .join('')}
        </div>
      `
    : `
        <div class="home-status-note" data-home-health-all-clear>
          ${
            resolvedPr.length > 0
              ? `All ${resolvedPr.length} listed active players cleared (${HOME_HEALTH_CONCERN_THRESHOLD_PCT}%+)${irTrackerCount > 0 ? ` • ${irTrackerCount} on IR` : ''}`
              : `No active-roster injury concerns below ${HOME_HEALTH_CONCERN_THRESHOLD_PCT}%${irTrackerCount > 0 ? ` • ${irTrackerCount} on IR` : ''}`
          }
        </div>
      `;
  if (!showHeader) return listOrStatusHtml;
  const ownTeamLabel = activeTeam?.nickname || 'Team';
  const ownAbbr = activeTeam?.abbr || 'TEAM';
  const ownLogoUrl = appData?.scheduleMatchup?.upcomingMatchup?.sfLogoUrl || activeTeam?.logoUrl || '';
  const ownImpactHealth = resolveTeamImpactWeightedHealth(appData, {
    teamAbbr: ownAbbr,
    isOwnTeam: true,
    fallbackScore: ownHealthSummary.overallAvailabilityScore
  });
  const ownImpactTip = `Impact-Weighted Health: ${ownImpactHealth.exact.toFixed(1)}%${ownImpactHealth.leagueRank && ownImpactHealth.leagueSize >= 16 ? ` (#${ownImpactHealth.leagueRank} of ${ownImpactHealth.leagueSize} NFL)` : ''}`;
  return `
        <div class="home-opp-health-section home-own-health-section" data-home-own-health-section>
          <div class="home-opp-health-head home-health-band">
            <button type="button" class="home-health-title-btn" data-action="jump-season-sub" data-season-sub="health" title="${esc(ownImpactTip)}">
              ${renderTeamLogoHtml(ownAbbr, ownLogoUrl, 20)}
              <span class="home-health-head-text">
                <strong class="home-health-team-name">${esc(ownTeamLabel)} Health</strong>
                <span class="mono home-health-avail-pill" data-home-own-impact-health="${ownImpactHealth.pct}">(${ownImpactHealth.pct}%)</span>
              </span>
            </button>
            <button type="button" class="source-chip-link" data-action="jump-season-sub" data-season-sub="health">
              ${iconSvg('heartPulse', 11)}<span>${esc(ownAbbr)} Health</span>${iconSvg('arrowRight', 10)}
            </button>
          </div>
          ${listOrStatusHtml}
        </div>
      `;
}

const HOME_CARD_CTA_LABELS = {
  news_briefs: 'All News',
  upcoming_matchup: 'Full Matchup',
  team_health: 'Full Health',
  team_stats: 'Full Stats',
  salary_cap: 'Cap Simulator',
  autopodcast_ai: 'Audio & AI',
  schedule_overview: 'Full Schedule',
  trade_deadline: 'Trade Window',
  playoff_picture: 'Playoff Odds',
  draft_prep: 'Draft Board',
  draft_live_udfa: 'Draft Recap',
  roster_depth: 'Full Roster'
};

let HOME_NEWS_PIPELINE_MEMO = {
  sig: '',
  value: null
};

function computeHomeNewsSignature(items = [], appData = null, activeTeam = null, groupSimilar = true, nowMs = Date.now()) {
  const arr = Array.isArray(items) ? items : [];
  let h = 2166136261 ^ arr.length;
  for (let i = 0; i < arr.length; i += 1) {
    const it = arr[i];
    if (!it) continue;
    const s = `${it.id || ''}|${it.url || ''}|${it.publishedAt || ''}|${it.breakingBadge || ''}|${it.category || ''}|${it._triagePending ? 1 : 0}|${it.aiTriage?.isBreaking ? 1 : 0}`;
    for (let j = 0; j < s.length; j += 1) {
      h ^= s.charCodeAt(j);
      h = Math.imul(h, 16777619);
    }
  }
  const sched = Array.isArray(appData?.scheduleMatchup?.schedule) ? appData.scheduleMatchup.schedule : [];
  let completedCnt = 0;
  let liveCnt = 0;
  for (let i = 0; i < sched.length; i += 1) {
    if (sched[i]?.completed) completedCnt += 1;
    if (sched[i]?.isLive || sched[i]?.statusState === 'in') liveCnt += 1;
  }
  const um = appData?.scheduleMatchup?.upcomingMatchup;
  const gdr = appData?.health?.gameDayRoster || um?.gameDayRoster;
  const brief = appData?.news?.dailyTopNewsBrief;
  const briefSig = brief ? `${brief.generatedAt || brief.publishedAt || ''}|${brief.source || ''}|${(brief.headline || '').slice(0, 32)}` : '';
  const timeBucket = Math.floor((Number.isFinite(nowMs) ? nowMs : Date.now()) / 15_000);
  return `${activeTeam?.abbr || 'SF'}|${groupSimilar ? 1 : 0}|${timeBucket}|${sched.length}:${completedCnt}:${liveCnt}|${um?.week || ''}:${um?.dateIso || ''}|${gdr?.officialPosted ? 1 : 0}|${briefSig}|${arr.length}|${h >>> 0}`;
}

function renderSingleDashboardCard({
  block,
  idx = 0,
  total = 1,
  isCustomizingLayout = false,
  gameDayElevated = false,
  appData,
  simCapResult,
  mcSimResult,
  filteredClusters,
  filteredRawItems,
  userPrefs = null,
  activeVideosSet = new Set(),
  sessionLastVisitedAt = null,
  allEpisodes = [],
  audioState = null,
  nowMs = Date.now()
}) {
  const activeTeam = getActiveTeamConfig();
  let bodyHtml = '';
  let deepDiveAttr = '';
  let cardExtraClass = gameDayElevated ? ' temporal-highlight home-gameday-pinned' : '';

  switch (block.id) {
    case 'news_briefs': {
      const nowHomeMs = Number.isFinite(nowMs) ? nowMs : Date.now();
      const sourceItems = filteredRawItems || appData?.news?.rawStream || [];
      const groupSimilarOnHome = userPrefs?.groupSimilarStories !== false;
      const homeNewsSig = computeHomeNewsSignature(sourceItems, appData, activeTeam, groupSimilarOnHome, nowHomeMs);

      let prioritizedHomeStream;
      let rawList;
      let dailyBrief;
      let breakingAboveBrief;
      let gameDayLiveMode;
      let topWireItems;

      if (HOME_NEWS_PIPELINE_MEMO.sig === homeNewsSig && HOME_NEWS_PIPELINE_MEMO.value) {
        ({
          prioritizedHomeStream,
          rawList,
          dailyBrief,
          breakingAboveBrief,
          gameDayLiveMode,
          topWireItems
        } = HOME_NEWS_PIPELINE_MEMO.value);
      } else {
        const rawPrioritizedHomeStream = sortNewsWithBreakingPriority(
          filterFreshVideosForCurrentSlate(
            filterOutCompletedGameAvailabilityItems(
              sourceItems.filter(i => {
                if (!i || i.filmOnlyScope) return false;
                if (isCommercialFantasyOrBettingFiller(i.title, i.summary, i.url)) return false;
                if (isGenericLeagueWideRoundupWithoutTeam(i.title, i.summary, activeTeam)) return false;
                return true;
              }),
              appData,
              nowHomeMs
            ),
            appData,
            nowHomeMs
          ),
          nowHomeMs,
          { appData }
        );
        prioritizedHomeStream = assembleAuthorTweetThreads(rawPrioritizedHomeStream, { nowMs: nowHomeMs });
        rawList = balanceFeedTopSalience(
          deduplicateAndGroupWireItems(prioritizedHomeStream, {
            nowMs: nowHomeMs,
            appData,
            groupSimilarStories: groupSimilarOnHome
          }),
          { nowMs: nowHomeMs, appData }
        );
        dailyBrief =
          appData?.news?.dailyTopNewsBrief || resolveDeterministicDailyTopNewsBriefMemo(appData, rawList, nowHomeMs);
        const part = partitionBreakingNewsAboveBrief(rawList, dailyBrief, nowHomeMs, {
          appData,
          promoteAllGameDayNews: true,
          requireAiPostGameBrief: true
        });
        breakingAboveBrief = part.breakingAboveBrief;
        gameDayLiveMode = part.gameDayLiveMode;
        const promotedIds = new Set();
        const promotedUrls = new Set();
        for (const it of breakingAboveBrief) {
          if (it?.id) promotedIds.add(it.id);
          if (it?.url) promotedUrls.add(it.url);
          for (const mid of it?.threadMemberIds || []) if (mid) promotedIds.add(mid);
          for (const mu of it?.threadMemberUrls || []) if (mu) promotedUrls.add(mu);
        }

        const rankHomeSalience = (a, b) => {
          const srDiff = Number(b.storyRank || 0) - Number(a.storyRank || 0);
          if (Math.abs(srDiff) >= 0.5) return srDiff;
          const salDiff = computeNewsSalienceScore(b) - computeNewsSalienceScore(a);
          if (Math.abs(salDiff) >= 1.5) return salDiff;
          return new Date(b.publishedAt || 0).getTime() - new Date(a.publishedAt || 0).getTime();
        };
        // Reuse already-deduplicated `rawList` instead of running a second full O(N^2) `deduplicateAndGroupWireItems` pass!
        const topWirePool = balanceFeedTopSalience(
          rawList
            .filter(
              it =>
                (it.type === 'tweet' || it.type === 'social' || it.type === 'article' || it.type === 'post') &&
                sanitizeExternalUrl(it.url, null) &&
                !isPaywalledPublisher(it.outletName, it.url) &&
                !promotedIds.has(it.id) &&
                !promotedUrls.has(it.url)
            )
            .sort(rankHomeSalience),
          { nowMs: nowHomeMs, appData, maxConsecutiveInjuries: 2 }
        );
        // Anti-redundancy scrub & blend top 4 high-signal wire items (tweets + articles) into a tight scannable strip
        const seenNormUrls = new Set();
        topWireItems = [];
        for (const it of topWirePool) {
          const normU = String(it.url || '').trim().toLowerCase().replace(/\/+$/, '');
          const normExt = String(it.externalUrl || '').trim().toLowerCase().replace(/\/+$/, '');
          if ((normU && seenNormUrls.has(normU)) || (normExt && seenNormUrls.has(normExt))) continue;
          if (normU) seenNormUrls.add(normU);
          if (normExt) seenNormUrls.add(normExt);
          topWireItems.push(it);
          if (topWireItems.length >= 4) break;
        }
        HOME_NEWS_PIPELINE_MEMO = {
          sig: homeNewsSig,
          value: {
            prioritizedHomeStream,
            rawList,
            dailyBrief,
            breakingAboveBrief,
            gameDayLiveMode,
            topWireItems
          }
        };
      }

      const readKeysSet = new Set(Array.isArray(userPrefs?.readItemKeys) ? userPrefs.readItemKeys : []);
      const homeCatchUp = computeCatchUpState(
        rawList,
        { lastVisitedAt: sessionLastVisitedAt, readKeys: readKeysSet },
        nowHomeMs
      );
      const homeCatchUpBarHtml = homeCatchUp.hasWatermark
        ? `<div class="home-catchup-pill-row">
             <button type="button" class="catchup-home-chip" data-action="jump-view" data-target-tab="news">
               <span class="new-item-dot" aria-hidden="true"></span>
               <span><strong>${homeCatchUp.newCount} new</strong> since ${esc(homeCatchUp.lastVisitedLabel)}</span>
               ${iconSvg('chevronRight', 12)}
             </button>
           </div>`
        : '';

      const rosterPlayers = appData?.roster?.players || [];
      const homeVisibleAboveBrief = gameDayLiveMode ? breakingAboveBrief.slice(0, 4) : breakingAboveBrief.slice(0, 3);
      const homeMoreGameDayHtml =
        gameDayLiveMode && breakingAboveBrief.length > homeVisibleAboveBrief.length
          ? `<button type="button" class="btn-ghost btn-compact" data-action="jump-view" data-target-tab="news" style="align-self:flex-start">
               <span>View all ${breakingAboveBrief.length} game-day updates</span>
               ${iconSvg('chevronRight', 12)}
             </button>`
          : '';

      const renderCompactHomeWireRow = (it, idx) => {
        const isTw = it.type === 'tweet' || it.type === 'social';
        const rawAuthor = it.author || it.reporterName || it.outletName || `${activeTeam.nickname} Beat`;
        const authorLabel = formatWireSourceDisplayName(rawAuthor, it);
        const href = isTw
          ? sanitizeExternalUrl(resolveOriginalTweetUrl(it, prioritizedHomeStream), '#')
          : sanitizeExternalUrl(it.url, '#');
        const readKey = getItemReadKey(it);
        const isRead = isItemRead(it, readKeysSet);
        const isUrgent = isUrgentBreakingBadge(it.breakingBadge);
        const rawTitle = isTw
          ? formatTweetBodyForDisplay(
              stripRedundantAuthorBoilerplate(it.fullText || it.title || '', rawAuthor),
              165
            ).text
          : it.title || '';
        const visual = resolveSalientCardVisual(it, {
          rosterPlayers,
          slot: 'thumb',
          allowTeamFallback: false
        });
        const thumbHtml = visual
          ? renderSalientThumbHtml(visual, {
              size: 'sm',
              asStatic: true,
              eager: idx === 0,
              extraClass: 'home-article-thumb'
            })
          : '';
        const badgeHtml = isUrgent
          ? `<span class="badge ${it.isInGameInjury ? 'badge-danger' : 'badge-scarlet'}" style="font-size:9px;padding:1px 5px">${esc(it.breakingBadge)}</span>`
          : it.breakingBadge === 'RETURNED TO GAME'
            ? `<span class="badge badge-positive" data-returned-to-game-badge style="font-size:9px;padding:1px 5px">RETURNED TO GAME</span>`
            : '';
        const returnNoteHtml =
          it.inGameReturned &&
          it.inGameReturnUpdate?.detail &&
          !/\b(?:returned\s+to\s+(?:the\s+)?(?:game|action|field)|back\s+(?:in|into)\s+the\s+(?:game|huddle|lineup)|back\s+on\s+the\s+field|came\s+back\s+in)\b/i.test(
            rawTitle
          )
            ? `<div class="home-return-update-note" data-in-game-return-update>${iconSvg('check', 10)}<span>${esc(it.inGameReturnUpdate.detail)}</span></div>`
            : '';
        return `
          <a href="${esc(href)}" target="_blank" rel="noopener noreferrer"
             class="home-article-row home-wire-compact-row ${isUrgent ? 'breaking-elevated' : ''} ${isRead ? 'is-read-item' : ''}"
             data-read-key="${esc(readKey)}" data-mark-read-key="${esc(readKey)}"${it.inGameReturned ? ' data-in-game-returned="true"' : ''}>
            <div style="min-width:0;flex:1">
              <div class="home-article-byline" style="margin-top:0;margin-bottom:2px">
                <span style="display:inline-flex;align-items:center;gap:5px;min-width:0;flex-wrap:wrap">
                  ${badgeHtml}
                  <strong class="home-article-author">${esc(authorLabel)}</strong>
                </span>
                <span class="mono home-article-age">${esc(relTime(it.publishedAt))}</span>
              </div>
              <div class="home-article-title">${esc(rawTitle)}</div>
              ${returnNoteHtml}
            </div>
            ${thumbHtml}
          </a>
        `;
      };

      const breakingTopHomeHtml =
        homeVisibleAboveBrief.length > 0
          ? `<div class="home-wire-list" data-breaking-above-brief${gameDayLiveMode ? ' data-gameday-live-above-brief="true"' : ''}>
              ${homeVisibleAboveBrief.map((item, idx) => renderCompactHomeWireRow(item, idx)).join('')}
              ${homeMoreGameDayHtml}
            </div>`
          : '';

      const homeDailyBriefHtml = renderDailyTopNewsBriefHtml(dailyBrief, {
        rawStream: prioritizedHomeStream,
        appData,
        nowMs: nowHomeMs,
        asSubcard: true,
        readKeysSet
      });

      bodyHtml = `
        <div style="display:flex;flex-direction:column;gap:9px">
          ${homeCatchUpBarHtml}
          ${breakingTopHomeHtml}
          ${homeDailyBriefHtml}
          ${
            topWireItems.length
              ? `
            <div class="home-wire-section" data-home-section="top_wire">
              <div class="home-wire-heading">
                <span>Top Wire</span>
                <span class="mono" style="font-size:10.5px;color:var(--text-muted)">${topWireItems.length} stories</span>
              </div>
              <div class="home-wire-list home-top-wire-list">
                ${topWireItems.map((it, idx) => renderCompactHomeWireRow(it, idx)).join('')}
              </div>
            </div>
          `
              : ''
          }
        </div>
      `;
      deepDiveAttr = `data-action="jump-view" data-target-tab="news"`;
      break;
    }

    case 'upcoming_matchup': {
      const um = appData?.scheduleMatchup?.upcomingMatchup || {};
      const sfIsAway = um.homeAway === 'away';
      const sfRecShort = um.sfRecord?.split(' ')[0] || appData?.meta?.teamRecord || '—';
      const oppHealth = um.opponentHealth || {};
      const oppGameDay = resolveTeamGameDayModel(appData, { is49ers: false, nowMs });
      const rawOppInj = oppGameDay?.isActive
        ? oppHealth._preGameInjuryReport || oppHealth.injuryReport || []
        : oppHealth.injuryReport || [];
      const oppActivePool = [
        ...(oppHealth.activeRoster || []),
        ...(oppHealth._preGameKeyStartersHealthy || oppHealth.keyStartersHealthy || []),
        ...rawOppInj
      ];
      const resolvedOppInjAll = oppGameDay?.isActive
        ? resolveGameDayInjuryRows(rawOppInj, oppGameDay, { activeRosterPlayers: oppActivePool })
        : rawOppInj;
      const oppInj = selectHomeHealthConcernRows(resolvedOppInjAll, {
        thresholdPct: HOME_HEALTH_CONCERN_THRESHOLD_PCT
      });
      const homeOppSummary = computeTeamHealthSummary({
        injuryReport: resolvedOppInjAll,
        irReserve: oppHealth.irReserve || [],
        totalStarters: oppHealth.summary?.totalStarters || 22
      });
      const gcHomeInfo = resolveGamecastGamesList(appData, mcSimResult);
      const homeGamecastTarget =
        (um.isGameInProgress && isNumericEspnGameId(um.gameId) ? { id: String(um.gameId), isLive: true } : null) ||
        gcHomeInfo.liveGame ||
        gcHomeInfo.latestCompleted ||
        null;
      const homeGamecastBtnHtml = homeGamecastTarget
        ? `<button type="button" class="source-chip-link gc-home-chip-btn ${homeGamecastTarget.isLive ? 'is-live' : ''}" data-action="open-gamecast-game" data-game-id="${esc(homeGamecastTarget.id)}">
             ${homeGamecastTarget.isLive ? '<span class="gc-live-dot" aria-hidden="true"></span>' : ''}
             <span>${homeGamecastTarget.isLive ? 'Live Plays &amp; Box' : 'Last Box Score'}</span>
             ${iconSvg('chevronRight', 11)}
           </button>`
        : '';
      const homeInactivesBtnHtml =
        gameDayElevated || oppGameDay?.isActive
          ? `<button type="button" class="source-chip-link" data-action="jump-season-sub" data-season-sub="health">
               ${iconSvg('heartPulse', 11)}
               <span>Inactives</span>
               ${iconSvg('chevronRight', 11)}
             </button>`
          : '';
      const activeTeam = getActiveTeamConfig();
      const homeOppMatchupCrossAttrs = buildCrossTeamLinkAttrs(um.oppAbbr || '', {
        tab: 'season',
        sub: 'matchup'
      });
      const renderHomeMatchupTeamCol = ({ isOwn, isHome }) => {
        const cls = isHome ? 'sb-team-col home' : 'sb-team-col';
        const abbr = isOwn ? activeTeam.abbr : um.oppAbbr || 'NFL';
        const logoUrl = isOwn ? um.sfLogoUrl : um.oppLogoUrl;
        const name = isOwn ? activeTeam.nickname : um.oppName || 'Opponent';
        const rec = isOwn ? sfRecShort : um.oppRecord || '—';
        const inner = isHome
          ? `<div class="sb-team-meta">
               <div class="sb-team-abbr">${esc(name)}</div>
               <div class="sb-team-rec mono">${esc(rec)}</div>
             </div>
             ${renderTeamLogoHtml(abbr, logoUrl, 36)}`
          : `${renderTeamLogoHtml(abbr, logoUrl, 36)}
             <div class="sb-team-meta">
               <div class="sb-team-abbr">${esc(name)}</div>
               <div class="sb-team-rec mono">${esc(rec)}</div>
             </div>`;
        if (isOwn) {
          return `<div class="${cls}" role="button" tabindex="0" data-action="jump-season-sub" data-season-sub="matchup" style="cursor:pointer" aria-label="Open ${esc(activeTeam.nickname)} Matchup">${inner}</div>`;
        }
        if (homeOppMatchupCrossAttrs) {
          return `<a ${homeOppMatchupCrossAttrs} class="${cls}" style="text-decoration:none;color:inherit" aria-label="Open ${esc(name)} Matchup">${inner}</a>`;
        }
        return `<div class="${cls}">${inner}</div>`;
      };
      const awayTeamCol = sfIsAway
        ? renderHomeMatchupTeamCol({ isOwn: true, isHome: false })
        : renderHomeMatchupTeamCol({ isOwn: false, isHome: false });
      const homeTeamCol = sfIsAway
        ? renderHomeMatchupTeamCol({ isOwn: false, isHome: true })
        : renderHomeMatchupTeamCol({ isOwn: true, isHome: true });
      const homeHasScore = um.sfScore != null && um.oppScore != null;
      const homeAwayScore = sfIsAway ? um.sfScore : um.oppScore;
      const homeHomeScore = sfIsAway ? um.oppScore : um.sfScore;
      const homeSbPill =
        um.isGameInProgress && homeHasScore
          ? `LIVE • ${homeAwayScore}–${homeHomeScore}`
          : um.isGameInProgress
            ? 'LIVE'
            : um.completed && homeHasScore
              ? `FINAL • ${homeAwayScore}–${homeHomeScore}`
              : um.completed
                ? 'FINAL'
                : '@';
      const homeKickoffSub = um.isGameInProgress
        ? `${um.statusDetail || 'LIVE'} • ${um.kickoffDisplay || ''}`.replace(/\s*•\s*$/, '')
        : um.completed
          ? `${um.statusDetail || 'Final'}${um.seasonConcluded ? ' • Season Complete' : ''}`
          : um.kickoffDisplay;
      const homeResolvedBet = !um.completed ? resolveUpcomingMatchupBetting(appData, activeTeam) : null;
      const homeRestText =
        homeResolvedBet?.restAdvantage && !/^Even Rest/i.test(homeResolvedBet.restAdvantage)
          ? homeResolvedBet.restAdvantage
          : '';
      bodyHtml = `
        <div class="matchup-scoreboard">
          ${awayTeamCol}
          <span class="sb-vs-pill mono">${esc(homeSbPill)}</span>
          ${homeTeamCol}
        </div>
        ${
          homeGamecastBtnHtml || homeInactivesBtnHtml
            ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:7px">${homeGamecastBtnHtml}${homeInactivesBtnHtml}</div>`
            : ''
        }
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:7px">
          <div class="inline-icon-meta">
            ${iconSvg('stadium', 14)}
            <span>${esc(homeKickoffSub)}${!um.completed && homeRestText ? ` • <strong>${esc(homeRestText)}</strong>` : ''}</span>
          </div>
          ${
            !um.completed
              ? `<span class="badge badge-positive mono">${esc(homeResolvedBet?.spread && homeResolvedBet.spread !== 'TBD' ? homeResolvedBet.spread : 'Pick')} • O/U ${esc(homeResolvedBet?.overUnder != null && homeResolvedBet.overUnder !== 'TBD' ? String(homeResolvedBet.overUnder) : '—')}</span>`
              : `<span class="badge badge-neutral mono">Final</span>`
          }
        </div>
        ${
          !um.completed && um.coachingMatchup?.headline
            ? `<div class="home-editorial-note">
                 <strong>Coaching Matchup:</strong> ${escJargon(um.coachingMatchup.headline)}
               </div>`
            : ''
        }
        ${renderOwnTeamHealthSectionHtml({ appData, userPrefs, activeTeam, nowMs, showHeader: true })}
        <div class="home-opp-health-section" data-home-opp-health-section>
          <div class="home-opp-health-head home-health-band">
            ${(() => {
              const oppHealthCrossAttrs = buildCrossTeamLinkAttrs(um.oppAbbr || '', {
                tab: 'season',
                sub: 'health'
              });
              const oppLogoHtml = renderTeamLogoHtml(um.oppAbbr || 'NFL', um.oppLogoUrl || '', 20);
              const oppImpactHealth = resolveTeamImpactWeightedHealth(appData, {
                teamAbbr: um.oppAbbr || '',
                isOwnTeam: false,
                fallbackScore: homeOppSummary.overallAvailabilityScore
              });
              const oppImpactTip = `Impact-Weighted Health: ${oppImpactHealth.exact.toFixed(1)}%${oppImpactHealth.leagueRank && oppImpactHealth.leagueSize >= 16 ? ` (#${oppImpactHealth.leagueRank} of ${oppImpactHealth.leagueSize} NFL)` : ''}`;
              const titleInnerHtml = `${oppLogoHtml}<span class="home-health-head-text"><strong class="home-health-team-name">${esc(um.oppName)} Health</strong><span class="mono home-health-avail-pill" data-home-opp-impact-health="${oppImpactHealth.pct}">(${oppImpactHealth.pct}%)</span></span>`;
              return oppHealthCrossAttrs
                ? `<a ${oppHealthCrossAttrs} class="home-health-title-btn" style="text-decoration:none;color:inherit" title="${esc(oppImpactTip)}">${titleInnerHtml}</a>
                   <a ${oppHealthCrossAttrs} class="source-chip-link">${iconSvg('heartPulse', 11)}<span>${esc(um.oppAbbr || 'OPP')} Health</span>${iconSvg('arrowRight', 10)}</a>`
                : `<div class="home-health-title-btn" title="${esc(oppImpactTip)}">${titleInnerHtml}</div>
                   <a href="${esc(oppHealth.teamInjuriesUrl || um.injurySourceUrl || 'https://www.espn.com/nfl/injuries')}" target="_blank" rel="noopener noreferrer" class="source-chip-link">
                     ${iconSvg('heartPulse', 11)}<span>Injury Wire</span>${iconSvg('external', 10)}
                   </a>`;
            })()}
          </div>
          ${
            oppInj.length
              ? (() => {
                  const oppTeamMeta = resolveNflTeamMeta(um.oppAbbr || '');
                  const expectedOppKey =
                    um.week && um.oppAbbr ? `${um.week}:${String(um.oppAbbr).trim().toUpperCase()}` : null;
                  const oppSnapObj = userPrefs?.deltaSnapshots || {};
                  const oppSnapValid =
                    !expectedOppKey || !oppSnapObj.oppHealthKey || oppSnapObj.oppHealthKey === expectedOppKey;
                  const oppSnapMap = oppSnapValid && !oppGameDay?.isActive ? oppSnapObj.oppHealthByPlayer || {} : {};
                  const oppAvatarMetaByName = new Map();
                  for (const ap of oppActivePool) {
                    const k = String(ap?.name || '').trim().toLowerCase();
                    if (!k) continue;
                    const existing = oppAvatarMetaByName.get(k);
                    if (!existing || (!existing.headshotUrl && ap.headshotUrl)) {
                      oppAvatarMetaByName.set(k, {
                        headshotUrl: ap.headshotUrl || existing?.headshotUrl || '',
                        jersey: ap.jersey ?? existing?.jersey ?? null
                      });
                    }
                  }
                  return `<div class="home-health-list" data-home-opp-health-list data-health-threshold-pct="${HOME_HEALTH_CONCERN_THRESHOLD_PCT}">
                  ${oppInj
                    .map(op => {
                      const oppPid = extractEspnPlayerIdFromRecord(op);
                      const oppTrigger = oppTeamMeta && op.name
                        ? `data-action="open-opponent-player-sheet" data-opp-team="${esc(oppTeamMeta.abbr)}"${oppPid ? ` data-opp-player-id="${esc(oppPid)}"` : ''} data-opp-player-name="${esc(op.name)}"${op.position ? ` data-opp-player-pos="${esc(op.position)}"` : ''}${op.espnUrl ? ` data-opp-espn-url="${esc(sanitizeExternalUrl(op.espnUrl, '') || '')}"` : ''}`
                        : '';
                      const oppKey = canonicalOpponentHealthSnapshotKey(op, um.oppAbbr || 'OPP');
                      const isResolvedGameDayBadge = /in \(active\)|out \(inactive\)/i.test(
                        String(op.playBadgeLabel || '')
                      );
                      const resolvedPriorDayPct =
                        op.priorDayPlayProbabilityPct !== null && op.priorDayPlayProbabilityPct !== undefined
                          ? op.priorDayPlayProbabilityPct
                          : computeOpponentPriorDayPlayProbability(op, {
                              currentWeek: um.week || null,
                              kickoffIso: um.kickoffIso || um.dateIso || ''
                            });
                      const resolvedMidWeekAdd =
                        typeof op.isMidWeekAdditionDelta === 'boolean'
                          ? op.isMidWeekAdditionDelta
                          : isMidWeekHealthyAdditionRow(op);
                      const oppDelta =
                        oppGameDay?.isActive || isResolvedGameDayBadge
                          ? null
                          : computePracticeTrajectoryDelta(
                              resolvedPriorDayPct !== null && resolvedPriorDayPct !== undefined
                                ? {
                                    ...op,
                                    priorDayPlayProbabilityPct: resolvedPriorDayPct,
                                    isMidWeekAdditionDelta: resolvedMidWeekAdd
                                  }
                                : op,
                              oppKey ? oppSnapMap[oppKey] || null : null
                            );
                      const poolAvatarMeta = oppAvatarMetaByName.get(String(op.name || '').trim().toLowerCase());
                      const avatarPlayer =
                        op.headshotUrl || !poolAvatarMeta
                          ? op
                          : {
                              ...op,
                              headshotUrl: op.headshotUrl || poolAvatarMeta.headshotUrl || '',
                              jersey: op.jersey ?? poolAvatarMeta.jersey ?? null
                            };
                      const fallbackNameHtml =
                        !oppTrigger && op.espnUrl
                          ? `<a href="${esc(sanitizeExternalUrl(op.espnUrl, '#'))}" target="_blank" rel="noopener noreferrer" class="ext-link"><strong>${esc(op.name)}</strong></a>`
                          : `<strong>${esc(op.name)}</strong>`;
                      return renderHomeHealthRowHtml({
                        player: op,
                        avatarPlayer,
                        rowAttrs: oppTrigger,
                        nameHtml: fallbackNameHtml,
                        delta: oppDelta,
                        deltaExtraAttrs: 'data-opp-health-delta',
                        rowDataAttr: 'data-home-opp-health-row'
                      });
                    })
                    .join('')}
                </div>`;
                })()
              : oppHealth._needsHydrationForOpp
                ? `<div class="home-status-note" data-home-opp-health-syncing>Syncing ${esc(um.oppName || 'opponent')} injury report…</div>`
                : `<div class="home-status-note" data-home-opp-health-all-clear>Active starters cleared (${homeOppSummary.activeStartersHealthy}/${homeOppSummary.totalStarters}) • ${homeOppSummary.irCount} on IR</div>`
          }
        </div>
      `;
      deepDiveAttr = `data-action="jump-season-sub" data-season-sub="matchup"`;
      break;
    }

    case 'team_health': {
      bodyHtml = renderOwnTeamHealthSectionHtml({ appData, userPrefs, activeTeam, nowMs, showHeader: false });
      deepDiveAttr = `data-action="jump-season-sub" data-season-sub="health"`;
      break;
    }

    case 'schedule_overview': {
      const schedModel = resolveCompleteScheduleModel(appData, mcSimResult);
      const sched = schedModel.allGames;
      const intl = sched.filter(g => g.venue?.isInternational);
      const upcoming4 = schedModel.upcomingGames.filter(g => !g.isByeWeek).slice(0, 4);
      const homeSchedTeam = getActiveTeamConfig();
      const overallRec = appData?.meta?.teamRecord || '—';
      const divRec = appData?.meta?.divisionRecord ? ` (${appData.meta.divisionRecord} ${homeSchedTeam.division})` : '';
      const intlNotesHtml = intl
        .map(g => {
          const scoreTxt = g.completed ? `${g.result} ${g.sfScore}-${g.oppScore}` : `${g.homeAway === 'home' ? 'vs' : '@'} ${g.opponent?.abbr || ''}`;
          const label = `${g.venue?.city || g.venue?.country || 'Intl'} Wk ${g.week} (${scoreTxt})`;
          if (g.completed && isNumericEspnGameId(g.id)) {
            return `<button type="button" class="inline-player-link" style="background:none;border:0;padding:0;font:inherit" data-action="open-gamecast-game" data-game-id="${esc(g.id)}">${esc(label)}</button>`;
          }
          const intlOppCross = g.opponent?.abbr
            ? buildCrossTeamLinkAttrs(g.opponent.abbr, { tab: 'season', sub: 'schedule' })
            : '';
          if (intlOppCross) {
            return `<a ${intlOppCross} class="ext-link">${esc(label)}</a>`;
          }
          const safeGameUrl = sanitizeExternalUrl(g.gameUrl, null);
          return safeGameUrl
            ? `<a href="${esc(safeGameUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link">${esc(label)}</a>`
            : esc(label);
        })
        .join(' &amp; ');
      bodyHtml = `
        ${
          upcoming4.length
            ? `<div style="display:grid;grid-template-columns:repeat(${upcoming4.length},minmax(0,1fr));gap:6px;margin-bottom:7px">
                ${upcoming4
                  .map((g, idx) => {
                    const oppCrossAttrs = g.opponent?.abbr
                      ? buildCrossTeamLinkAttrs(g.opponent.abbr, {
                          tab: 'season',
                          sub: idx === 0 ? 'matchup' : 'schedule'
                        })
                      : '';
                    const safeGameUrl = !oppCrossAttrs && idx === 0 ? sanitizeExternalUrl(g.gameUrl, null) : null;
                    const wkLbl = g.seasonType === 'REG' ? `WK ${g.week}` : g.weekLabel || `WK ${g.week}`;
                    const locPref = g.homeAway === 'home' ? 'vs' : g.homeAway === 'away' ? '@' : 'vs/@';
                    const inner = `
                      <span class="mono" style="font-size:10px;color:var(--text-muted)">${esc(wkLbl)}</span>
                      ${renderTeamLogoHtml(g.opponent?.abbr || 'NFL', g.oppLogoUrl || g.opponent?.logoUrl, 24)}
                      <span class="mono" style="font-size:11px;font-weight:700">${locPref} ${esc(g.opponent?.abbr || 'TBD')}</span>
                    `;
                    return oppCrossAttrs
                      ? `<a ${oppCrossAttrs} class="kpi-box" style="display:flex;flex-direction:column;align-items:center;gap:3px;padding:7px 4px;text-align:center;text-decoration:none;color:inherit">${inner}</a>`
                      : safeGameUrl
                        ? `<a href="${esc(safeGameUrl)}" target="_blank" rel="noopener noreferrer" class="kpi-box" style="display:flex;flex-direction:column;align-items:center;gap:3px;padding:7px 4px;text-align:center;text-decoration:none;color:inherit">${inner}</a>`
                        : `<div class="kpi-box" style="display:flex;flex-direction:column;align-items:center;gap:3px;padding:7px 4px;text-align:center">${inner}</div>`;
                  })
                  .join('')}
              </div>`
            : ''
        }
        <div style="font-size:12.5px;color:var(--text-secondary)">
          <strong>${esc(overallRec)} Overall${esc(divRec)}</strong>${intlNotesHtml ? ` • International Series: ${intlNotesHtml}` : ''}
        </div>
      `;
      deepDiveAttr = `data-action="jump-season-sub" data-season-sub="schedule"`;
      break;
    }

    case 'trade_deadline': {
      const tw = appData?.seasonal?.tradeWarRoom || {};
      const curSeasonYr = Number(appData?.meta?.seasonYear) || 2026;
      const nextSeasonYr = curSeasonYr + 1;
      const nextShortYr = `'${String(nextSeasonYr).slice(-2)}`;
      const tzLabel = activeTeam.timezone === 'America/Los_Angeles' ? '1PM PT' : activeTeam.timezone === 'America/Denver' || activeTeam.timezone === 'America/Phoenix' ? '2PM MT' : activeTeam.timezone === 'America/Chicago' ? '3PM CT' : '4PM ET';
      const deadlineLabel = tw.deadlineShortDisplay || (curSeasonYr === 2026 ? `Tue Nov 10 • ${tzLabel}` : `Tue Post-Wk 9 • ${tzLabel}`);
      const { recentTrades } = partitionCompletedTradesByWindow(
        tw.completed2026Moves || [],
        appData?.meta?.updatedAt || Date.now(),
        30
      );
      const moves = recentTrades.slice(0, 2);
      bodyHtml = `
        <div class="kpi-grid kpi-grid-2">
          <div class="kpi-box">
            <div class="kpi-label">NFL Deadline</div>
            <div class="kpi-val" style="font-size:13px">${esc(deadlineLabel)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">${curSeasonYr} Cap / ${nextSeasonYr} Horizon</div>
            <div class="kpi-val mono" style="font-size:12.5px">${formatCompactDollars(tw.availableGrossCap)}${tw.projected2027CapSpace != null ? ` <span style="color:var(--crimson)">(${formatCompactDollars(tw.projected2027CapSpace, true)} ${nextShortYr})</span>` : ''}</div>
          </div>
        </div>
        ${
          moves.length
            ? `<div class="home-trade-move-list">
                ${moves
                  .map(
                    m => `
                  <div class="home-trade-move-row${m.playerId ? ' is-clickable' : ''}"
                       ${m.playerId ? `data-action="open-player-sheet" data-player-id="${esc(m.playerId)}"` : ''}>
                    <div style="display:flex;align-items:center;gap:8px;min-width:0">
                      ${renderPlayerAvatarHtml({ name: m.player, jersey: m.jersey, headshotUrl: m.headshotUrl }, 30)}
                      <div style="min-width:0">
                        <div style="font-weight:700;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(m.player)} <span style="color:var(--gold-bright)">(${esc(m.position)})</span></div>
                        <div style="font-size:11px;color:var(--text-muted)">${esc(m.timing || '')} • ${esc(m.costSummary || '')}</div>
                      </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:5px;flex-shrink:0">
                      ${
                        m.acquiredFrom
                          ? (() => {
                              const partnerCross = buildCrossTeamLinkAttrs(m.acquiredFrom, {
                                tab: 'season',
                                sub: 'trade'
                              });
                              const logo = renderTeamLogoHtml(m.acquiredFrom, m.acquiredFromLogoUrl, 18);
                              return partnerCross
                                ? `<a ${partnerCross} onclick="event.stopPropagation()" style="display:inline-flex" aria-label="Open ${esc(m.acquiredFrom)} Trade Window">${logo}</a>`
                                : logo;
                            })()
                          : ''
                      }
                      <span class="badge badge-positive mono">${esc(m.schemeGrade || 'A')}</span>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>`
            : ''
        }
        <div style="font-size:12px;color:var(--text-secondary)">
          <strong>Top Remaining Watch:</strong> ${esc(tw.topNeeds?.[0]?.positionGroup || 'Evaluating roster needs')}
        </div>
      `;
      deepDiveAttr = `data-action="jump-season-sub" data-season-sub="trade"`;
      break;
    }

    case 'playoff_picture': {
      const sf =
        mcSimResult?.teamOdds ||
        mcSimResult?.sfOdds ||
        appData?.seasonal?.playoffPicture?.baselineSimulation?.teamOdds ||
        appData?.seasonal?.playoffPicture?.baselineSimulation?.sfOdds ||
        {};
      const berthPct = sf.makePlayoffsPct ?? 0;
      const divPct = sf.winDivisionPct ?? 0;
      const byePct = sf.seed1ByePct ?? 0;
      const baseSf =
        appData?.seasonal?.playoffPicture?.baselineSimulation?.teamOdds ||
        appData?.seasonal?.playoffPicture?.baselineSimulation?.sfOdds ||
        {};
      const overrideCount = Object.keys(userPrefs?.playoffForcedWinners || {}).length;
      const berthDelta = overrideCount > 0 ? formatPlayoffOddsDeltaCue(berthPct, baseSf.makePlayoffsPct) : null;
      const divDelta = overrideCount > 0 ? formatPlayoffOddsDeltaCue(divPct, baseSf.winDivisionPct) : null;
      const byeDelta = overrideCount > 0 ? formatPlayoffOddsDeltaCue(byePct, baseSf.seed1ByePct) : null;
      bodyHtml = `
        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">Playoff Berth</div>
            <div class="kpi-val mono" style="color:var(--emerald)">${berthPct}%${berthDelta ? ` <span class="delta-chip ${berthDelta.tone}">${esc(berthDelta.text)}</span>` : ''}</div>
            ${renderMiniMeterHtml(berthPct, 'emerald')}
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Win ${esc(activeTeam.division || 'Division')}</div>
            <div class="kpi-val mono" style="color:var(--gold-bright)">${divPct}%${divDelta ? ` <span class="delta-chip ${divDelta.tone}">${esc(divDelta.text)}</span>` : ''}</div>
            ${renderMiniMeterHtml(divPct, 'gold')}
          </div>
          <div class="kpi-box">
            <div class="kpi-label">#1 Seed Bye</div>
            <div class="kpi-val mono">${byePct}%${byeDelta ? ` <span class="delta-chip ${byeDelta.tone}">${esc(byeDelta.text)}</span>` : ''}</div>
            ${renderMiniMeterHtml(byePct, 'scarlet')}
          </div>
        </div>
      `;
      deepDiveAttr = `data-action="jump-season-sub" data-season-sub="playoffs"`;
      break;
    }

    case 'draft_prep': {
      const dp = appData?.seasonal?.draftPrep2027 || {};
      const nextDraftYr = Number(dp.draftYear) || (Number(appData?.meta?.seasonYear) || 2026) + 1;
      const dpTeamUrl = sanitizeExternalUrl(dp.sources?.[0]?.url, null) || buildMockDraftTeamUrl(nextDraftYr);
      const mockDb = resolveFirstPickMockDatabase(dp.firstPickMockDatabase || [], {
        appData,
        now: appData?.meta?.now,
        draftYear: nextDraftYr,
        consensusBigBoard: dp.consensusBigBoard || []
      });
      const topMock = mockDb.players[0] || null;
      bodyHtml = `
        <div style="font-size:12.5px;color:var(--text-secondary)">
          <strong>Top ${nextDraftYr} Horizons:</strong> ${(dp.topNeeds2027 || []).slice(0, 3).map(n => esc(n.pos)).join(' • ')}${
            topMock
              ? `<div style="margin-top:4px;font-size:12px"><strong>1st-Pick Consensus (${esc(mockDb.shortWindowBadge)}):</strong> ${esc(topMock.playerName)} (${esc(topMock.pos)} • ${esc(topMock.school)}) — <span class="mono" style="color:var(--gold-bright)">${topMock.siteCount} ${topMock.siteCount === 1 ? 'site' : 'sites'}</span></div>`
              : ''
          }
        </div>
      `;
      deepDiveAttr = `data-action="jump-season-sub" data-season-sub="draft_prep"`;
      break;
    }

    case 'draft_live_udfa': {
      const dc = appData?.seasonal?.draftClass2026 || {};
      const curDraftYr = Number(dc.draftYear) || Number(appData?.meta?.seasonYear) || 2026;
      const dcUrl = sanitizeExternalUrl(dc.sourceUrl, null) || buildPfrTeamDraftUrl(activeTeam.abbr, curDraftYr);
      const pickAvatars = (dc.picks || [])
        .slice(0, 6)
        .map(pk => ({ id: pk.playerId, name: pk.name, position: pk.position, jersey: pk.jersey, headshotUrl: pk.headshotUrl }));
      bodyHtml = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
          <div style="font-size:12.5px;color:var(--text-secondary);min-width:0;flex:1">
            <strong>${(dc.picks || []).length} Draft Picks + Priority ${jargonTerm('UDFAs', 'udfa')}:</strong> ${(dc.picks || [])
        .slice(0, 4)
        .map(p =>
          p.playerId
            ? `<span class="inline-player-link" role="button" tabindex="0" data-action="open-player-sheet" data-player-id="${esc(p.playerId)}">${esc(p.name)}</span>`
            : esc(p.name)
        )
        .join(', ')}…
          </div>
          ${pickAvatars.length ? renderAvatarStackHtml(pickAvatars, 28, 6) : ''}
        </div>
      `;
      deepDiveAttr = `data-action="jump-season-sub" data-season-sub="draft_class"`;
      break;
    }

    case 'team_stats': {
      const tsUnits = appData?.scheduleMatchup?.teamStats?.units || [];
      const flatByKey = appData?.scheduleMatchup?.teamStats?.flatByKey || {};
      const offU = tsUnits.find(u => u.id === 'offense');
      const defU = tsUnits.find(u => u.id === 'defense');
      const toDiff = flatByKey.margin_turnover_diff;
      const topRanks =
        offU && defU && toDiff
          ? [
              { key: offU.overall.key, label: 'Offense Overall', rank: offU.overall.rank, displayValue: flatByKey.off_pts_game?.displayValue ? `${flatByKey.off_pts_game.displayValue} PPG` : offU.overall.displayValue },
              { key: defU.overall.key, label: 'Defense Overall', rank: defU.overall.rank, displayValue: flatByKey.def_pts_allowed_game?.displayValue ? `${flatByKey.def_pts_allowed_game.displayValue} PA/G` : defU.overall.displayValue },
              { key: toDiff.key, label: 'Turnover Diff', rank: toDiff.rank, displayValue: toDiff.displayValue }
            ]
          : (appData?.scheduleMatchup?.teamStatRankings || []).slice(0, 3);
      const pwr = resolveConsistentPowerRankings(
        appData?.scheduleMatchup?.powerRankings || {},
        appData?.scheduleMatchup?.schedule || [],
        {
          currentWeek: appData?.meta?.currentWeek || null,
          sfRecord: appData?.meta?.teamRecord || null
        }
      );
      const pwrDelta = formatRankDeltaCue(pwr.consensusRank, pwr.previousRank);
      const statSnaps = userPrefs?.deltaSnapshots?.statsByKey || {};
      bodyHtml = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:12.5px">
          ${
            pwr.consensusRank != null
              ? `<span><strong>Consensus Power Rank:</strong> #${pwr.consensusRank} NFL${pwrDelta ? ` <span class="delta-chip ${pwrDelta.tone} mono">${esc(pwrDelta.text)}</span>` : ''}</span>
          ${pwr.rangeShort && /[–-]/.test(pwr.rangeShort) ? `<span class="badge badge-gold mono">Range ${esc(pwr.rangeShort)}</span>` : ''}`
              : `<span><strong>Power Rankings:</strong> Updating post-Week ${esc(String(pwr.latestCompletedWeek || ''))}</span>
          <span class="badge badge-gold mono">Syncing</span>`
          }
        </div>
        <div class="kpi-grid">
          ${topRanks
            .map(r => {
              const rDelta = formatRankDeltaCue(r.rank, statSnaps[r.key]?.rank);
              return `
            <div class="kpi-box" ${r.key ? `style="cursor:pointer" role="button" tabindex="0" data-action="open-stat-rank-modal" data-rank-scope="team" data-rank-key="${esc(r.key)}"` : ''}>
              <div class="kpi-label">${escJargon(r.label.replace('Offensive ', ''))}</div>
              <div class="kpi-val mono" style="font-size:13px">#${r.rank}${rDelta ? ` <span class="delta-chip ${rDelta.tone}">${esc(rDelta.text)}</span>` : ''} (${esc(r.displayValue)})</div>
              ${renderMiniMeterHtml(((33 - Number(r.rank || 16)) / 32) * 100, r.rank <= 8 ? 'emerald' : 'gold')}
            </div>
          `;
            })
            .join('')}
        </div>
      `;
      deepDiveAttr = `data-action="jump-season-sub" data-season-sub="stats"`;
      break;
    }

    case 'roster_depth': {
      const allP = appData?.roster?.players || [];
      const count = allP.length || 88;
      const activeCnt = allP.filter(p => p.rosterBucket === 'active').length || 53;
      const depthWk = appData?.depthChart?.week || appData?.meta?.currentWeek || '';
      const starAvatars = allP
        .filter(p => p.rosterBucket === 'active' && p.headshotUrl)
        .sort((a, b) => (b.capHit2026 || 0) - (a.capHit2026 || 0))
        .slice(0, 7);
      bodyHtml = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">
          ${starAvatars.length ? renderAvatarStackHtml(starAvatars, 30, 7) : ''}
        </div>
        <div style="font-size:12.5px;color:var(--text-secondary)">
          <strong>${count} Players</strong> (${activeCnt} Active · IR · Practice Squad) — ${jargonTerm('EPA', 'epa')}, NextGen, ${jargonTerm('RAS', 'ras')}, Contracts &amp; ${depthWk ? `Wk ${depthWk} ` : ''}Depth Chart.
        </div>
      `;
      deepDiveAttr = `data-action="jump-view" data-target-tab="roster"`;
      break;
    }

    case 'salary_cap': {
      const activeMoveCount = Number(simCapResult?.moveCount || 0);
      const sum = activeMoveCount > 0 ? simCapResult?.summary || {} : {};
      const baseYr = String(simCapResult?.baseYear || appData?.meta?.seasonYear || '2026');
      const nextYr = String(Number(baseYr) + 1);
      const yCur = appData?.cap?.years?.[baseYr] || appData?.cap?.years?.['2026'] || {};
      const yNext = appData?.cap?.years?.[nextYr] || {};
      const ceiling = Math.max(1, Number(yCur.capCeiling || 304000000));
      const grossCapVal =
        activeMoveCount > 0 && sum.updatedCapSpace !== undefined
          ? Number(sum.updatedCapSpace)
          : Number(yCur.teamCapSpace ?? simCapResult?.summary?.updatedCapSpace ?? 0);
      const nextCapVal =
        activeMoveCount > 0 && sum.updatedNextYearCapSpace !== undefined
          ? Number(sum.updatedNextYearCapSpace)
          : Number(yNext.teamCapSpace ?? simCapResult?.summary?.updatedNextYearCapSpace ?? 0);
      const openSpace = Math.max(0, grossCapVal);
      const deadCap = Math.max(0, Number(yCur.deadMoneyTotal || 0) + (activeMoveCount > 0 ? Number(sum.baseYearDeadMoneyAdded || 0) : 0));
      const activeUsed = Math.max(0, ceiling - openSpace - deadCap);
      const activePct = Math.min(100, (activeUsed / ceiling) * 100);
      const deadPct = Math.min(100 - activePct, (deadCap / ceiling) * 100);
      const spacePct = Math.max(0, 100 - activePct - deadPct);
      const topCapStars = (appData?.cap?.players || []).filter(p => p.headshotUrl).slice(0, 5);
      bodyHtml = `
        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">${esc(baseYr)} Gross Space</div>
            <div class="kpi-val mono" style="color:${grossCapVal >= 0 ? 'var(--emerald)' : 'var(--crimson)'}">${formatCompactDollars(grossCapVal)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">${esc(baseYr)} ${jargonTerm('Dead Cap', 'dead_money')}</div>
            <div class="kpi-val mono" style="color:var(--amber)">${formatCompactDollars(deadCap)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">${esc(nextYr)} Projected</div>
            <div class="kpi-val mono" style="color:${nextCapVal >= 0 ? 'var(--emerald)' : 'var(--crimson)'}">${formatCompactDollars(nextCapVal)}</div>
          </div>
        </div>
        <div class="cap-alloc-wrap">
          <div class="cap-alloc-bar" aria-label="${esc(baseYr)} Salary Cap Allocation">
            <span class="cap-seg-active" style="width:${activePct.toFixed(1)}%"></span>
            <span class="cap-seg-dead" style="width:${deadPct.toFixed(1)}%"></span>
            <span class="cap-seg-space" style="width:${spacePct.toFixed(1)}%"></span>
          </div>
          <div class="cap-alloc-legend">
            <span><i class="cap-legend-dot" style="background:var(--scarlet-bright)"></i>Active ${activePct.toFixed(0)}%</span>
            <span><i class="cap-legend-dot" style="background:var(--amber)"></i>Dead ${deadPct.toFixed(0)}%</span>
            <span><i class="cap-legend-dot" style="background:var(--emerald)"></i>Open ${spacePct.toFixed(0)}%</span>
          </div>
        </div>
        ${
          topCapStars.length
            ? `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <span style="font-size:11.5px;color:var(--text-muted)">Top ${esc(baseYr)} Cap Hits:</span>
                ${renderAvatarStackHtml(topCapStars, 25, 5)}
              </div>`
            : ''
        }
        ${
          simCapResult?.moveCount > 0
            ? `<div class="inline-icon-meta" style="color:var(--gold-bright);margin-top:4px">${iconSvg('bolt', 13)}<span>GM Simulator Active: ${simCapResult.moveCount} contract move(s) applied</span></div>`
            : ''
        }
      `;
      deepDiveAttr = `data-action="jump-roster-sub" data-roster-sub="cap"`;
      break;
    }

    case 'autopodcast_ai': {
      const eps = Array.isArray(allEpisodes) && allEpisodes.length > 0 ? allEpisodes : appData?.podcastIndex?.episodes || [];
      const epCount = eps.length;
      const beatShows = (appData?.beatPodcasts?.shows || []).filter(s => s?.artworkUrl && /^https:\/\//i.test(s.artworkUrl)).slice(0, 4);
      const beatEpsCount = (appData?.beatPodcasts?.episodes || []).length;
      const latestEp = eps[0];
      const isPlayingLatest = Boolean(latestEp && audioState?.isPlaying && audioState?.episode?.id === latestEp.id);
      const showArtStackHtml = beatShows.length
        ? `<div class="home-pod-art-stack" role="button" tabindex="0" data-action="jump-studio-sub" data-studio-sub="beat_podcasts" aria-label="Open ${esc(getActiveTeamConfig().nickname)} Beat Podcasts">
            ${beatShows
              .map(s => {
                const opt = optimizeImageUrlForSlot(s.artworkUrl, 'artwork');
                return `<span class="home-pod-art-item" title="${esc(s.name)}">
                  <img src="${esc(opt.src || s.artworkUrl)}" ${opt.fallbackSrc ? `data-fallback-src="${esc(opt.fallbackSrc)}"` : ''} alt="${esc(s.name)}" width="28" height="28" loading="lazy" decoding="async" />
                </span>`;
              })
              .join('')}
          </div>`
        : '';
      bodyHtml = `
        <div class="episode-row-head">
          ${
            latestEp?.id
              ? `<button type="button" class="home-quick-play-btn ${isPlayingLatest ? 'is-playing' : ''}"
                         data-action="${isPlayingLatest ? 'toggle-mini-play' : 'play-podcast-episode'}"
                         data-episode-id="${esc(latestEp.id)}"
                         aria-label="${isPlayingLatest ? 'Pause' : 'Play'} ${esc(latestEp.title || 'Latest Auto Podcast')}">
                   ${iconSvg(isPlayingLatest ? 'pause' : 'play', 16)}
                 </button>`
              : `<div class="studio-cover-art" aria-hidden="true">
                   ${iconSvg('mic', 17)}
                 </div>`
          }
          <div style="min-width:0;flex:1;font-size:12.5px;color:var(--text-secondary)">
            <div style="color:var(--text-primary);font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
              <span class="inline-player-link" role="button" tabindex="0" style="border-bottom-style:none" data-action="jump-studio-sub" data-studio-sub="podcast">${esc(latestEp?.title || `${epCount} Two-Host Audio Briefings Ready`)}</span>
            </div>
            <div>
              <span class="inline-player-link" role="button" tabindex="0" data-action="jump-studio-sub" data-studio-sub="beat_podcasts">${beatEpsCount} Beat Podcasts</span> ·
              <span class="inline-player-link" role="button" tabindex="0" data-action="jump-studio-sub" data-studio-sub="podcast">${epCount} Auto Pods</span> ·
              <span class="inline-player-link" role="button" tabindex="0" data-action="jump-studio-sub" data-studio-sub="analysis">AI Analysis</span>
            </div>
          </div>
          ${showArtStackHtml}
        </div>
      `;
      deepDiveAttr = `data-action="jump-view" data-target-tab="audio"`;
      break;
    }
  }

  const iconName = blockIconName(block.id);
  const ctaLabel = HOME_CARD_CTA_LABELS[block.id] || `Open ${block.shortTitle}`;
  const headerRightHtml = isCustomizingLayout
    ? `<div class="home-customize-btns">
         <button type="button" class="icon-btn btn-compact" data-action="move-block-up" data-block-id="${esc(block.id)}" ${idx === 0 ? 'disabled' : ''} aria-label="Move ${esc(block.title)} up">${iconSvg('arrowUp', 13)}</button>
         <button type="button" class="icon-btn btn-compact" data-action="move-block-down" data-block-id="${esc(block.id)}" ${idx >= total - 1 ? 'disabled' : ''} aria-label="Move ${esc(block.title)} down">${iconSvg('arrowDown', 13)}</button>
         <button type="button" class="icon-btn btn-compact" data-action="hide-home-block" data-block-id="${esc(block.id)}" aria-label="Hide ${esc(block.title)}">${iconSvg('close', 13)}</button>
       </div>`
    : `<button type="button" class="card-header-cta-link" ${deepDiveAttr}>
         <span>${esc(ctaLabel)}</span>
         ${iconSvg('chevronRight', 13)}
       </button>`;

  return `
    <article class="card${cardExtraClass}"
             data-dashboard-block="${esc(block.id)}">
      <div class="card-header">
        <div class="card-header-left" style="cursor:pointer" ${deepDiveAttr}>
          <div class="card-icon-badge" aria-hidden="true">
            ${iconSvg(iconName, 18)}
          </div>
          <div class="card-title-group">
            ${gameDayElevated ? '<div class="card-eyebrow">Game Day Focus</div>' : ''}
            <h2 class="card-title">${esc(block.title)}</h2>
          </div>
        </div>
        ${headerRightHtml}
      </div>
      ${bodyHtml}
    </article>
  `;
}
