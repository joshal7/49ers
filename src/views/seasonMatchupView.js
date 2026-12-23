/**
 * In-Season & Seasonal Views
 * Sub-modules:
 * - matchup     : Upcoming Matchup (Betting, Opponent Health & Play Likelihood, Coaching H2H, Trench Matrix, Franchise H2H)
 * - health      : Team Health & Play Probability (Wed/Thu/Fri Practice, Player Priors, IR 4-Game Return Tracker)
 * - schedule    : Full 2026 Schedule (Melbourne & Mexico City International Venues, Turf, Rest Deltas, Gamecast Links)
 * - trade       : Trade Window (Oct 1 – Nov 10: Buckner/Odighizuwa Grades, Needs, Fits, Pick Costs, Insider Reports)
 * - playoffs    : Playoff Probabilities (10,000-Run Monte Carlo Simulator, Explicit Seed Paths & Interactive Rooting Guide)
 * - draft_prep  : Draft (2027 Needs, Consensus Mocks, Shanahan/Lynch Fit Score, Combine Hub)
 * - draft_class : Draft Recap (2026 Draft Picks & Priority UDFAs, Spider Charts & Verified Highlight Reels)
 * - stats       : Team Stats (1st–32nd NFL Standard & Advanced EPA Rankings + Aggregated Power Rankings)
 */

import {
  esc,
  escJargon,
  formatRelativeAge,
  jargonTerm,
  jargonInfoIcon,
  playProbBadgeClass,
  rankBadgeClass,
  renderPlayerAvatarHtml,
  renderAvatarStackHtml,
  renderTeamLogoHtml,
  renderMiniMeterHtml,
  renderReporterSourceLinksHtml,
  lookupRosterPlayerByName,
  registerRosterPlayersForInlineLinks,
  registerOpponentPlayersForInlineLinks,
  clearOpponentPlayersForInlineLinks
} from './uiHelpers.js';
import { iconSvg } from './icons.js';
import { getActiveTeamConfig, getTeamCoaches } from '../config/teamRegistry.js';
import {
  formatMatchupWeatherInline,
  formatStadiumAltitudeLabel,
  resolveNflStadiumMeta
} from '../config/nflStadiums.js';
import { resolveUpcomingMatchupBetting } from '../services/dataService.js';
import {
  TEAM_PLAYER_STATS_CATEGORIES,
  buildTeamPlayerStatsModel,
  buildWeeklySnapMatrixModel,
  lookupRootingGameLiveScore
} from '../engine/teamDeepDiveEngine.js';
import { renderVideoEmbedOrFacade } from './newsView.js';
import { renderSpiderChartHtml } from '../components/spiderChart.js';
import {
  resolveDistinctTeamBarColors,
  renderPracticePipsHtml,
  renderPracticePipsKeyHtml,
  renderHealthAvailabilityTrendSvg,
  renderIrProgressTrackerHtml,
  renderMatchupSplitBarRowHtml,
  renderLeagueEpaQuadrantSvg,
  renderPowerRankingsTrackHtml,
  renderScheduleMomentumSvg,
  renderConferenceBracketHtml
} from '../components/uxVisuals.js';
import { resolveTeamImpactWeightedHealth } from '../engine/rosterHealthTrendEngine.js';
import { formatCompactDollars } from '../engine/capSimulator.js';
import {
  canonicalPlayoffGameKey,
  buildLeagueStandingsSnapshot,
  computeSimulationRivalImpacts,
  isNeutralRivalClashRow,
  projectSeedPathCardsForOdds
} from '../engine/playoffMonteCarlo.js';
import { resolveConsistentPowerRankings } from '../engine/powerRankingsEngine.js';
import {
  evaluateCombineLeaderboardWindow,
  evaluateTradeDeadlineStatus,
  partitionCompletedTradesByWindow,
  resolveCompleteScheduleModel,
  resolveFirstPickMockDatabase
} from '../engine/seasonStateMachine.js';
import {
  BIG_BOARD_LENSES,
  BIG_BOARD_LENS_ORDER,
  BIG_BOARD_SORT_FIELDS,
  BIG_BOARD_QUICK_POS_PILLS,
  BIG_BOARD_OFFENSE_POSITIONS,
  BIG_BOARD_DEFENSE_POSITIONS,
  getBigBoardRangeOptions,
  BIG_BOARD_AGREEMENT_OPTIONS,
  formatShortBoardDate,
  queryBigBoardProspects
} from '../engine/draftBigBoardEngine.js';
import {
  buildMockDraftTeamUrl,
  buildPfrHeadToHeadUrl,
  buildPfrTeamDraftUrl,
  buildPfrTeamSeasonUrl,
  sanitizeExternalUrl
} from '../engine/linkIntegrity.js';
import {
  evaluateGameDayWindow,
  resolveGameDayInjuryRows,
  resolveTeamGameDayModel,
  resolveTeamPostGameInjuryModel
} from '../engine/gameDayRosterEngine.js';
import {
  buildTeamInjuryNewsFeed,
  canonicalOpponentHealthSnapshotKey,
  computeIrReturnAllotmentSummary,
  computeOpponentPriorDayPlayProbability,
  computeTeamHealthSummary,
  isEffectiveOffDefStarter,
  isMidWeekHealthyAdditionRow,
  resolvePracticeDayColumnLabels
} from '../engine/injuryProbabilityModel.js';
import { rankIrTrackerEntries } from '../engine/irReturnRankingEngine.js';
import { renderInjuryNewsItemCardHtml } from './playerSheetView.js';
import {
  extractEspnPlayerIdFromRecord,
  resolveNflTeamMeta
} from '../services/remoteTeamDossierService.js';
import {
  buildCrossTeamLinkAttrs,
  lookupPeerDirectoryPlayer,
  parseTeamPlayerExampleLabel
} from '../services/crossTeamLinkService.js';
import {
  computePracticeTrajectoryDelta,
  formatRankDeltaCue,
  formatPlayoffOddsDeltaCue
} from '../engine/digestExperienceEngine.js';
import { isNumericEspnGameId, resolveGamecastGamesList } from '../engine/gamecastEngine.js';
import { renderGamecastViewHtml } from './gamecastView.js';

function buildOppSheetTriggerAttrs(player = {}, teamAbbr = '', { initialTab = 'overview' } = {}) {
  const team = resolveNflTeamMeta(teamAbbr);
  const name = String(player?.name || '').trim();
  if (!team || !name) return '';
  const pid = extractEspnPlayerIdFromRecord(player);
  const pos = String(player?.position || '').trim();
  const espnUrl = sanitizeExternalUrl(player?.espnUrl, '') || '';
  return [
    'data-action="open-opponent-player-sheet"',
    `data-opp-team="${esc(team.abbr)}"`,
    pid ? `data-opp-player-id="${esc(pid)}"` : '',
    `data-opp-player-name="${esc(name)}"`,
    pos ? `data-opp-player-pos="${esc(pos)}"` : '',
    espnUrl ? `data-opp-espn-url="${esc(espnUrl)}"` : '',
    initialTab && initialTab !== 'overview' ? `data-initial-tab="${esc(initialTab)}"` : ''
  ]
    .filter(Boolean)
    .join(' ');
}

function formatPracCell(val, isEstimated = false) {
  const s = String(val ?? '').trim();
  if (!s || s === '-') return '—';
  const base = /^vet\s*rest$/i.test(s) ? 'Rest' : s;
  return isEstimated ? `Est ${base}` : base;
}

function renderPracCellHtml(val, isEstimated = false) {
  const label = formatPracCell(val, isEstimated);
  if (!isEstimated || label === '—') return esc(label);
  return `<span class="prac-est" data-practice-est title="Early beat report estimate — updates automatically when the official club injury report posts">${esc(label)}</span>`;
}

function renderPracticeRowTripleHtml(row = {}) {
  const est = row?.estimatedSlots || row?._estimatedSlots || {};
  return `${renderPracCellHtml(row?.wed, Boolean(est.wed))} / ${renderPracCellHtml(row?.thu, Boolean(est.thu))} / ${renderPracCellHtml(row?.fri, Boolean(est.fri))}`;
}

function hasAnyEstimatedPracticeSlot(rows = []) {
  return (Array.isArray(rows) ? rows : []).some(r => {
    const est = r?.estimatedSlots || r?._estimatedSlots;
    if (!est) return false;
    return (
      (est.wed && r.wed && r.wed !== '-') ||
      (est.thu && r.thu && r.thu !== '-') ||
      (est.fri && r.fri && r.fri !== '-')
    );
  });
}

function formatCompactPlayBadge(label) {
  return String(label || '').replace(/Vet Rest\s*\(Full Go\)/i, 'Vet Rest');
}

function formatCoachingBulletHtml(bullet = '', seenJargon = null) {
  let raw = String(bullet || '').replace(/^(?:[-•*]\s+|\d+[.)]\s+)/, '').trim();
  const placeholderPrefixRe =
    /^(?:\*\*|\[)?\s*(?:bold\s+subtopic|bold\s+heading|bold\s+title|subtopic(?:\s+title|\s+name)?|topic\s+title|section\s+title|bullet\s*\d+)\s*(?:\*\*|\])?\s*[:—–-]\s*/i;
  let guard = 0;
  while (guard < 4 && placeholderPrefixRe.test(raw)) {
    raw = raw.replace(placeholderPrefixRe, '').trim();
    guard += 1;
  }
  const colonIdx = raw.indexOf(':');
  const opts = { maxTerms: 20, maxPlayers: 6, seenKeys: seenJargon };
  if (colonIdx > 0 && colonIdx <= 95) {
    const headClean = raw.slice(0, colonIdx).replace(/\*\*/g, '').trim();
    const bodyClean = raw.slice(colonIdx + 1).replace(/^\*\*\s*/, '').trim();
    if (
      headClean &&
      !/^(?:bold\s+subtopic|subtopic|topic\s+title|section\s+title|bullet\s*\d+|topic)$/i.test(headClean)
    ) {
      return `<li><strong>${escJargon(headClean, opts)}:</strong> ${escJargon(bodyClean, opts)}</li>`;
    }
    return `<li>${escJargon(bodyClean, opts)}</li>`;
  }
  return `<li>${escJargon(raw, opts)}</li>`;
}

function matchupAdvantageBadgeClass(advantage = '') {
  const s = String(advantage || '').trim();
  if (/\beven\b|\btoss[-\s]?up\b|\bpush\b|\bsplit\b|strength\s+vs\.?\s+strength/i.test(s)) return 'badge-gold';
  const t = getActiveTeamConfig();
  // Exclude shared/generic cities ("New York", "Los Angeles") so "New York Jets" never colors green on NYG!
  const includeCity = !t?.keywordRules?.excludeGenericCity && t.city && !/^(?:new york|los angeles)$/i.test(t.city);
  const teamTokens = [t.abbr, t.nickname, ...(includeCity ? [t.city] : []), ...(t.abbr === 'SF' ? ['niners'] : [])]
    .filter(Boolean)
    .map(tok => String(tok).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (teamTokens.length > 0 && new RegExp(`\\b(?:${teamTokens.join('|')})\\b`, 'i').test(s)) {
    return 'badge-positive';
  }
  return 'badge-warning';
}

function resolveKeyMatchupSfPlayers(matchupItem = {}, rosterPlayers = []) {
  if (!Array.isArray(rosterPlayers) || rosterPlayers.length === 0) return [];
  const byId = new Map(rosterPlayers.map(p => [String(p.id), p]));
  const out = [];
  const seen = new Set();

  const explicitNames = Array.isArray(matchupItem.sfPlayers) ? matchupItem.sfPlayers : [];
  for (const nm of explicitNames) {
    const found = lookupRosterPlayerByName(nm);
    const full = found ? byId.get(String(found.id)) : null;
    if (full && !seen.has(full.id)) {
      seen.add(full.id);
      out.push(full);
    }
  }
  if (out.length > 0) return out.slice(0, 3);

  const rawHaystack = `${matchupItem.unitMatchup || ''} ${matchupItem.tacticalDetail || ''}`
    .replace(/[’‘]/g, "'")
    .replace(/\b([A-Za-z])\.\s*([A-Za-z])\./g, '$1$2')
    .toLowerCase();
  for (const p of rosterPlayers) {
    if (!p?.name || p.name.length < 6) continue;
    const lowerName = p.name
      .replace(/[’‘]/g, "'")
      .replace(/\b([A-Za-z])\.\s*([A-Za-z])\./g, '$1$2')
      .toLowerCase();
    const noSuffix = lowerName.replace(/,?\s+\b(?:jr\.?|sr\.?|ii|iii|iv|v)\b\.?$/i, '').trim();
    const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matched =
      new RegExp(`(?<![a-z0-9])${escRe(lowerName)}(?![a-z0-9])`, 'i').test(rawHaystack) ||
      (noSuffix.length >= 6 && new RegExp(`(?<![a-z0-9])${escRe(noSuffix)}(?![a-z0-9])`, 'i').test(rawHaystack)) ||
      (/^christian mccaffrey$/i.test(noSuffix) && /\bcmc\b/i.test(rawHaystack)) ||
      (/^deebo samuel$/i.test(noSuffix) && /\bdeebo\b/i.test(rawHaystack));
    if (matched) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        out.push(p);
        if (out.length >= 3) break;
      }
    }
  }
  return out;
}

function renderKeyMatchupStatStripHtml(statComparison = '') {
  const raw = String(statComparison || '').trim();
  if (!raw) return '';
  const parts = raw
    .split(/\s*\|\s*/)
    .map(s => s.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    return `
      <div class="matchup-tape-strip mono" data-matchup-stat-strip>
        <span class="matchup-tape-sf">${escJargon(parts[0], { maxTerms: 4, maxPlayers: 0 })}</span>
        <span class="matchup-tape-sep" aria-hidden="true">vs.</span>
        <span class="matchup-tape-opp">${escJargon(parts.slice(1).join(' · '), { maxTerms: 4, maxPlayers: 0 })}</span>
      </div>
    `;
  }
  return `<div class="matchup-tape-strip mono" data-matchup-stat-strip><span class="matchup-tape-sf">${escJargon(raw, { maxTerms: 6, maxPlayers: 0 })}</span></div>`;
}

function formatOppImportanceTag(op) {
  const pos = String(op?.position || '').trim().toUpperCase();
  if (['PK', 'K', 'P', 'LS'].includes(pos)) return 'Specialist';
  const snap = Number(op?.snapPct || 0);
  const isStarter = isEffectiveOffDefStarter(op);
  if (isStarter && snap > 0) return `Starter · ${snap}%`;
  if (isStarter) return 'Starter';
  if (snap >= 25) return `Rotation · ${snap}%`;
  if (snap > 0) return `${snap}% snaps`;
  return 'Depth';
}

function renderGameDayRosterCard(
  gameDayModel,
  { is49ers = false, asSubcard = false, teamName = '', teamAbbr = '', teamLogoUrl = null } = {}
) {
  if (!gameDayModel?.isActive) return '';
  const fallbackTeam = getActiveTeamConfig();
  teamName = teamName || fallbackTeam.nickname || 'Team';
  teamAbbr = teamAbbr || fallbackTeam.abbr || 'NFL';

  const inactives = gameDayModel.inactives || [];
  const activesByUnit = gameDayModel.activesByUnit || {
    Offense: [],
    Defense: [],
    'Special Teams': []
  };
  const unitOrder = ['Offense', 'Defense', 'Special Teams'];
  const totalActives =
    gameDayModel.totalActives ||
    unitOrder.reduce((acc, u) => acc + (activesByUnit[u]?.length || 0), 0);

  const win = gameDayModel.windowInfo || {};
  const timingLabel =
    win.phase === 'in_game'
      ? win.isOvertime
        ? 'Overtime • Live'
        : 'Live Game'
      : win.isDelayed
        ? 'Kickoff Delayed'
        : typeof win.minutesToKickoff === 'number' && win.minutesToKickoff > 0
          ? `Kickoff in ${win.minutesToKickoff}m`
          : 'Pre-Kickoff';

  const statusBadgeCls = gameDayModel.officialPosted ? 'badge-positive' : 'badge-warning';
  const statusLabel =
    gameDayModel.statusLabel ||
    (gameDayModel.officialPosted ? 'Official Inactives Declared' : 'Official Inactives Pending');

  const tagName = asSubcard ? 'div' : 'section';
  const outerCls = asSubcard
    ? 'subcard-panel gameday-roster-card gameday-subcard'
    : 'card temporal-highlight gameday-roster-card';

  const injuredInactiveCount = inactives.filter(
    p =>
      !p.isHealthyScratch &&
      !/^(?:healthy\s*scratch|coach['’]?s?\s*decision|(?:emergency\s*)?(?:3rd|third)\s*qb)/i.test(
        String(p.injuryType || p.reason || '').trim()
      )
  ).length;
  const healthyScratchCount = inactives.length - injuredInactiveCount;
  const inactivesSplitHtml =
    inactives.length > 0 && healthyScratchCount > 0
      ? `<span class="gameday-inact-split mono">${
          injuredInactiveCount > 0
            ? `<span class="gameday-inact-key"><span class="gameday-dot-injury" aria-hidden="true"></span>${injuredInactiveCount} Inj</span><span aria-hidden="true">·</span>`
            : ''
        }<span class="gameday-inact-key"><span class="gameday-dot-scratch" aria-hidden="true"></span>${healthyScratchCount} Healthy</span></span>`
      : '';

  return `
    <${tagName} class="${outerCls}" data-gameday-roster-block="${is49ers ? 'sf' : 'opp'}">
      <div class="gameday-roster-head">
        <div class="gameday-roster-title-wrap">
          ${renderTeamLogoHtml(teamAbbr, teamLogoUrl, 24)}
          <div>
            <div class="card-eyebrow">${esc(timingLabel)}</div>
            <div class="gameday-roster-title">${esc(teamName)} Inactives &amp; Active Roster</div>
          </div>
        </div>
        <span class="badge ${statusBadgeCls} mono">${esc(statusLabel)}</span>
      </div>

      ${
        !gameDayModel.officialPosted
          ? `<div class="gameday-pending-note">
              Official game-day inactives are due ~90 min pre-kickoff (auto-updating live as announced).${
                (gameDayModel.pendingQuestionables || []).length > 0
                  ? ` Watching ${gameDayModel.pendingQuestionables.length} GTD designation${gameDayModel.pendingQuestionables.length > 1 ? 's' : ''}.`
                  : ''
              }
            </div>`
          : ''
      }

      <div class="gameday-inactives-section" data-gameday-inactives>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:5px">
          <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
            <div class="sub-label" style="margin-bottom:0">
              ${gameDayModel.officialPosted ? `Declared Inactives (${inactives.length})` : `Pre-Declared Out / Inactives (${inactives.length})`}
            </div>
            ${inactivesSplitHtml}
          </div>
          ${
            gameDayModel.sourceUrl && sanitizeExternalUrl(gameDayModel.sourceUrl, null)
              ? `<a href="${esc(sanitizeExternalUrl(gameDayModel.sourceUrl, ''))}" target="_blank" rel="noopener noreferrer" class="source-chip-link" style="font-size:10.5px;padding:2px 7px"><span>${esc(gameDayModel.sourceLabel || 'Official List')}</span>${iconSvg('externalLink', 9)}</a>`
              : ''
          }
        </div>
        ${
          inactives.length > 0
            ? `<div class="gameday-inactives-grid">
                ${inactives
                  .map(p => {
                    const oppTriggerAttrs = !is49ers ? buildOppSheetTriggerAttrs(p, teamAbbr) : '';
                    const clickAttrs =
                      is49ers && p.playerId
                        ? `role="button" tabindex="0" style="cursor:pointer" data-action="open-player-sheet" data-player-id="${esc(p.playerId)}" data-initial-tab="health"`
                        : oppTriggerAttrs
                          ? `role="button" tabindex="0" style="cursor:pointer" ${oppTriggerAttrs}`
                          : '';
                    const nameHtml =
                      !is49ers && oppTriggerAttrs
                        ? `<span class="inline-player-link"><strong>${esc(p.name)}</strong></span>`
                        : !is49ers && p.espnUrl
                          ? `<a href="${esc(p.espnUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link"><strong>${esc(p.name)}</strong></a>`
                          : `<strong>${esc(p.name)}</strong>`;
                    const rawReason = String(p.injuryType || p.reason || '').trim();
                    const isHealthyScratchChip =
                      Boolean(p.isHealthyScratch) ||
                      /^(?:healthy\s*scratch|coach['’]?s?\s*decision|(?:emergency\s*)?(?:3rd|third)\s*qb)/i.test(rawReason);
                    const displayReason = isHealthyScratchChip
                      ? p.isEmergencyQb || /emergency\s*(?:3rd|third)\s*qb/i.test(rawReason)
                        ? 'Healthy Scratch (Emergency 3rd QB)'
                        : "Healthy Scratch (Coach's Decision)"
                      : rawReason || 'Injury (Out)';
                    const chipKindCls = isHealthyScratchChip ? 'is-healthy-scratch' : 'is-injury-scratch';
                    return `
                      <div class="gameday-inactive-chip ${chipKindCls}" data-inactive-kind="${isHealthyScratchChip ? 'healthy_scratch' : 'injury'}" ${clickAttrs}>
                        ${renderPlayerAvatarHtml(p, 24)}
                        <div class="gameday-inactive-meta">
                          <div class="gameday-inactive-name">${nameHtml} <span class="gameday-pos">${esc(p.position)}${p.jersey != null ? ` #${p.jersey}` : ''}</span></div>
                          <div class="gameday-inactive-reason">${esc(displayReason)}</div>
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>`
            : `<div style="font-size:12px;color:var(--text-muted)">Awaiting official game-day scratch list from stadium press box…</div>`
        }
      </div>

      ${
        gameDayModel.officialPosted
          ? `<details class="gameday-active-collapsible" data-gameday-active-roster>
              <summary class="gameday-active-summary">
                <span>Active Game-Day Roster (${totalActives} Players)</span>
              </summary>
              <div class="gameday-units-wrap">
                ${unitOrder
                  .map(unitName => {
                    const list = activesByUnit[unitName] || [];
                    return `
                      <div class="gameday-unit-group" data-gameday-unit="${esc(unitName)}">
                        <div class="gameday-unit-title">${esc(unitName)} (${list.length})</div>
                        ${
                          list.length > 0
                            ? `<div class="gameday-active-chips">
                                ${list
                                  .map(ap => {
                                    const inner = `${
                                      ap.jersey != null ? `<span class="mono gameday-pill-num">#${ap.jersey}</span>` : ''
                                    }<span>${esc(ap.name)}</span><span class="gameday-pos">${esc(ap.position)}</span>${
                                      ap.isExplicitActiveGtd ? `<span class="badge badge-warning mono" style="font-size:9px;padding:1px 4px">GTD</span>` : ''
                                    }`;
                                    if (is49ers && ap.playerId) {
                                      return `<button type="button" class="gameday-active-pill gameday-active-chip" data-action="open-player-sheet" data-player-id="${esc(ap.playerId)}">${inner}</button>`;
                                    }
                                    const oppActiveAttrs = !is49ers ? buildOppSheetTriggerAttrs(ap, teamAbbr) : '';
                                    if (oppActiveAttrs) {
                                      return `<button type="button" class="gameday-active-pill gameday-active-chip" ${oppActiveAttrs}>${inner}</button>`;
                                    }
                                    const safeOppUrl = !is49ers ? sanitizeExternalUrl(ap.espnUrl, null) : null;
                                    if (safeOppUrl) {
                                      return `<a href="${esc(safeOppUrl)}" target="_blank" rel="noopener noreferrer" class="gameday-active-pill gameday-active-chip" style="text-decoration:none;color:inherit">${inner}</a>`;
                                    }
                                    return `<span class="gameday-active-pill gameday-active-chip">${inner}</span>`;
                                  })
                                  .join('')}
                              </div>`
                            : `<div style="font-size:11.5px;color:var(--text-muted)">Roster unit populating…</div>`
                        }
                      </div>
                    `;
                  })
                  .join('')}
              </div>
            </details>`
          : `<div class="gameday-active-pending mono" data-gameday-active-pending style="font-size:11.5px;color:var(--text-muted);padding:6px 10px;border-radius:8px;background:var(--bg-card-alt);border:1px dashed var(--border-subtle)">
              48-man Active Game-Day Roster unlocks once official scratches are confirmed
            </div>`
      }
    </${tagName}>
  `;
}

function renderPostGameInjuryReportCard(
  postGameModel,
  { teamName = '', teamAbbr = '', teamLogoUrl = null } = {}
) {
  if (!postGameModel?.isActive) return '';
  const fallbackTeam = getActiveTeamConfig();
  teamName = teamName || fallbackTeam.nickname || 'Team';
  teamAbbr = teamAbbr || fallbackTeam.abbr || 'NFL';

  const entries = Array.isArray(postGameModel.entries) ? postGameModel.entries : [];
  const loc = postGameModel.homeAway === 'away' ? '@' : 'vs.';
  const wkPrefix = postGameModel.weekLabel || (postGameModel.week ? `Wk ${postGameModel.week}` : 'Post-Game');
  const oppLabel = postGameModel.oppAbbr || postGameModel.oppShortName || 'OPP';
  const scorePart = postGameModel.scoreDisplay ? ` (${postGameModel.scoreDisplay})` : '';
  const eyebrow = `${teamAbbr} ${wkPrefix} ${loc} ${oppLabel}${scorePart}`;
  const remainingBadge = postGameModel.remainingLabel ? `Live • ${postGameModel.remainingLabel}` : 'Live • 48h';
  const lastUpdatedAge = postGameModel.lastUpdatedAt ? formatRelativeAge(postGameModel.lastUpdatedAt) : '';

  const splitParts = [];
  if (postGameModel.didNotReturnCount > 0) {
    splitParts.push(
      `<span class="gameday-inact-key"><span class="gameday-dot-injury" aria-hidden="true"></span>${postGameModel.didNotReturnCount} Didn&apos;t Return</span>`
    );
  }
  if (postGameModel.returnedCount > 0) {
    splitParts.push(
      `<span class="gameday-inact-key"><span class="postgame-dot-returned" aria-hidden="true"></span>${postGameModel.returnedCount} Returned</span>`
    );
  }
  if (postGameModel.postGameReportedCount > 0) {
    splitParts.push(
      `<span class="gameday-inact-key"><span class="postgame-dot-postgame" aria-hidden="true"></span>${postGameModel.postGameReportedCount} Post-Game</span>`
    );
  }
  const splitHtml =
    splitParts.length > 0
      ? `<span class="gameday-inact-split mono">${splitParts.join('<span aria-hidden="true">·</span>')}</span>`
      : '';

  const syncBtnHtml = `
    <button type="button" class="source-chip-link postgame-sync-btn" data-action="sync-live-wire-now" title="Check for latest post-game injury &amp; MRI updates">
      ${iconSvg('bolt', 10)}
      <span>${lastUpdatedAge ? `Updated ${esc(lastUpdatedAge)}` : 'Sync Updates'}</span>
    </button>
  `;

  return `
    <section class="card temporal-highlight gameday-roster-card postgame-injury-card"
             id="postGameInjuryReportCard"
             data-postgame-injury-report="active"
             data-postgame-game-id="${esc(postGameModel.gameId || '')}"
             data-postgame-week="${esc(String(postGameModel.week || ''))}">
      <div class="gameday-roster-head">
        <div class="gameday-roster-title-wrap">
          ${renderTeamLogoHtml(teamAbbr, teamLogoUrl, 24)}
          <div style="min-width:0">
            <div class="card-eyebrow">${esc(eyebrow)}</div>
            <div class="gameday-roster-title">${esc(teamName)} Post-Game Injury Report</div>
          </div>
        </div>
        <span class="badge badge-gold mono" data-postgame-remaining>${esc(remainingBadge)}</span>
      </div>

      ${
        entries.length > 0
          ? `
        <div class="postgame-subbar">
          <div class="postgame-subbar-left">
            <div class="sub-label" style="margin-bottom:0">In-Game Injuries (${entries.length})</div>
            ${splitHtml}
          </div>
          ${syncBtnHtml}
        </div>
        <div class="postgame-injury-list" data-postgame-injury-list>
          ${entries
            .map(p => {
              const outcomeCls =
                p.returnOutcome === 'did_not_return'
                  ? 'is-did-not-return'
                  : p.returnOutcome === 'returned'
                    ? 'is-returned'
                    : 'is-postgame-reported';
              const outcomeBadgeCls =
                p.returnOutcome === 'did_not_return'
                  ? 'badge-danger'
                  : p.returnOutcome === 'returned'
                    ? 'badge-positive'
                    : 'badge-warning';
              const diagTone = p.diagnosticTone || 'neutral';
              const safeSrcUrl = sanitizeExternalUrl(p.latestSourceUrl, null);
              const latestAge = p.latestUpdatedAt ? formatRelativeAge(p.latestUpdatedAt) : '';
              const sourceMetaText = [p.latestSourceName || '', latestAge].filter(Boolean).join(' · ');
              const sourceElHtml = sourceMetaText
                ? safeSrcUrl
                  ? `<a href="${esc(safeSrcUrl)}" target="_blank" rel="noopener noreferrer" class="postgame-source-link mono"><span>${esc(sourceMetaText)}</span>${iconSvg('externalLink', 9)}</a>`
                  : `<span class="postgame-source-meta mono">${esc(sourceMetaText)}</span>`
                : '';

              const playerIdentInner = `
                ${renderPlayerAvatarHtml(p, 26)}
                <div class="postgame-player-meta">
                  <div class="postgame-player-name-row">
                    <strong>${esc(p.name)}</strong>
                    <span class="gameday-pos">${esc(p.position)}${p.jersey != null ? ` #${p.jersey}` : ''}</span>
                  </div>
                  <div class="postgame-inj-part">${esc(p.injuryType)}</div>
                </div>
              `;
              const playerIdentHtml = p.playerId
                ? `<button type="button" class="postgame-player-trigger" data-action="open-player-sheet" data-player-id="${esc(p.playerId)}" data-initial-tab="health">${playerIdentInner}</button>`
                : `<div class="postgame-player-trigger is-static">${playerIdentInner}</div>`;

              const earlierUpdates = Array.isArray(p.updates) && p.updates.length > 1 ? p.updates.slice(1) : [];

              return `
                <div class="postgame-injury-item ${outcomeCls}"
                     data-postgame-player="${esc(p.key)}"
                     data-return-outcome="${esc(p.returnOutcome)}"
                     data-diagnostic-tone="${esc(diagTone)}">
                  <div class="postgame-item-head">
                    ${playerIdentHtml}
                    <span class="badge ${outcomeBadgeCls} mono postgame-return-badge" data-postgame-return-badge>${esc(p.returnLabel)}</span>
                  </div>
                  <div class="postgame-update-body">
                    ${
                      p.diagnosticLabel
                        ? `<div class="postgame-diag-row">
                            <span class="postgame-diag-pill is-${esc(diagTone)} mono" data-postgame-diagnostic>${
                              diagTone === 'positive' ? `${iconSvg('check', 10)} ` : ''
                            }${esc(p.diagnosticLabel)}</span>
                            ${sourceElHtml}
                          </div>`
                        : ''
                    }
                    ${
                      p.latestSummary
                        ? `<div class="postgame-update-summary">${escJargon(p.latestSummary, {
                            maxTerms: 4,
                            maxPlayers: 0
                          })}${!p.diagnosticLabel && sourceElHtml ? ` ${sourceElHtml}` : ''}</div>`
                        : !p.diagnosticLabel && sourceElHtml
                          ? `<div class="postgame-update-summary">${sourceElHtml}</div>`
                          : ''
                    }
                  </div>
                  ${
                    earlierUpdates.length > 0
                      ? `<details class="postgame-updates-details" data-postgame-earlier-updates>
                          <summary class="postgame-updates-summary mono">Earlier updates (${earlierUpdates.length})</summary>
                          <div class="postgame-timeline-list">
                            ${earlierUpdates
                              .map(u => {
                                const uUrl = sanitizeExternalUrl(u.sourceUrl, null);
                                const uAge = u.publishedAt ? formatRelativeAge(u.publishedAt) : '';
                                const uSrcTxt = [u.sourceName || '', uAge].filter(Boolean).join(' · ');
                                const uSrcHtml = uSrcTxt
                                  ? uUrl
                                    ? `<a href="${esc(uUrl)}" target="_blank" rel="noopener noreferrer" class="postgame-source-link mono"><span>${esc(uSrcTxt)}</span>${iconSvg('externalLink', 9)}</a>`
                                    : `<span class="postgame-source-meta mono">${esc(uSrcTxt)}</span>`
                                  : '';
                                return `
                                  <div class="postgame-timeline-entry">
                                    ${
                                      u.diagnosticLabel
                                        ? `<span class="postgame-diag-pill is-${esc(u.diagnosticTone || 'neutral')} mono" style="margin-bottom:3px">${esc(u.diagnosticLabel)}</span>`
                                        : ''
                                    }
                                    <div class="postgame-timeline-text">${escJargon(u.text, { maxTerms: 3, maxPlayers: 0 })}</div>
                                    ${uSrcHtml ? `<div class="postgame-timeline-meta">${uSrcHtml}</div>` : ''}
                                  </div>
                                `;
                              })
                              .join('')}
                          </div>
                        </details>`
                      : ''
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      `
          : `
        <div class="postgame-clean-note" data-postgame-clean-note>
          <span>No in-game injuries reported yet — monitoring post-game pressers &amp; next-day medical updates live for 48h.</span>
          ${syncBtnHtml}
        </div>
      `
      }
    </section>
  `;
}

export const SEASON_NAV_CLUSTERS = [
  {
    id: 'gameday_core',
    ariaLabel: 'Weekly Game and Live Views',
    tabs: [
      { key: 'matchup', icon: 'swords', label: 'Matchup', fullTitle: 'Upcoming Matchup' },
      { key: 'gamecast', icon: 'football', label: 'Gamecast', fullTitle: 'Live & Historical Gamecast' },
      { key: 'health', icon: 'heartPulse', label: 'Health', fullTitle: 'Team Health' },
      { key: 'schedule', icon: 'calendar', label: 'Schedule', fullTitle: 'Schedule' }
    ]
  },
  {
    id: 'seasonal_horizon',
    ariaLabel: 'Season Stats, Playoffs, Trade and Draft Views',
    tabs: [
      { key: 'stats', icon: 'season', label: 'Stats', fullTitle: 'Team Stats' },
      { key: 'playoffs', icon: 'trophy', label: 'Playoffs', fullTitle: 'Playoff Odds' },
      { key: 'trade', icon: 'trade', label: 'Trade', fullTitle: 'Trade Window' },
      { key: 'draft_prep', icon: 'compass', label: 'Draft', fullTitle: 'NFL Draft & Class Recap' }
    ]
  }
];

export function renderSeasonMatchupViewHtml({
  seasonSub = 'matchup',
  draftSub = 'prep',
  appData,
  mcSimResult,
  baselineMcSimResult = null,
  otherConfMcSimResult = null,
  otherConfBaselineSimResult = null,
  playoffStandingsView = 'picture',
  playoffStandingsConf = null,
  playoffSeedBarsExpanded = false,
  dynamicRootingLeverage = null,
  dynamicRootingPending = false,
  forcedWinners = {},
  combineSearch = '',
  bigBoardSearch = '',
  bigBoardPosFilter = 'ALL',
  bigBoardPositions = [],
  bigBoardLens = 'consensus',
  bigBoardSortField = 'consensus',
  bigBoardSortDir = 'asc',
  bigBoardRange = 'all',
  bigBoardAgreement = 'all',
  bigBoardRankedOnly = false,
  bigBoardFilterDrawerOpen = false,
  bigBoardExpanded = false,
  bigBoardShowAll = false,
  bigBoardExpandedIds = null,
  bigBoardShareCopied = false,
  expandedDraftSpiderIdx = -1,
  activeVideosSet,
  schedulePrevExpanded = false,
  expandedRootingWeeks = null,
  matchupStatsUnit = 'offense',
  teamStatsUnit = 'offense',
  statsSubMode = 'ranks', // 'ranks' | 'players' | 'snaps'
  statsQuadrantMode = 'epa', // 'epa' | 'ppg'
  statsQuadrantTeam = '',
  expandedHealthPlayerIds = null,
  scheduleFilter = 'upcoming', // 'upcoming' | 'all' | 'home' | 'away' | 'division'
  playoffStandingsCompact = true,
  playoffShareCopied = false,
  teamPlayersCat = 'rec',
  teamPlayersSortKey = '',
  teamPlayersSortDir = 'desc',
  snapMatrixUnit = 'offense',
  userPrefs = null,
  reportersById = null,
  // Gamecast state props
  gamecastGameId = null,
  gamecastTab = 'pbp',
  gamecastBoxTeam = 'team',
  gamecastBoxUnit = 'all',
  gamecastPbpFilter = 'all',
  gamecastPbpQuarter = 'ALL',
  gamecastPbpOrder = 'newest',
  gamecastExpandedDrives = null,
  gamecastFromSchedule = false,
  gamecastModel = null,
  gamecastIsLoading = false,
  gamecastIsSyncing = false,
  gamecastFieldAnimKey = 0,
  activeGamecastClipKey = ''
}) {
  registerRosterPlayersForInlineLinks(appData?.roster?.players);

  const normalizedSeasonSub = seasonSub === 'draft_class' ? 'draft_prep' : seasonSub;
  const effectiveDraftSub = seasonSub === 'draft_class' ? 'class' : draftSub === 'class' ? 'class' : 'prep';
  const hasLiveGame = Boolean(
    appData?.scheduleMatchup?.upcomingMatchup?.isGameInProgress ||
      (appData?.scheduleMatchup?.schedule || []).some(
        g => g && !g.completed && !g.isByeWeek && (g.statusState === 'in' || g.isLive)
      )
  );

  const switcherCard = `
    <div class="card subnav-card season-subnav-card" role="navigation" aria-label="Game and Season Views">
      ${SEASON_NAV_CLUSTERS.map(
        cluster => `
        <div class="segmented-control season-cluster-bar" data-season-cluster="${esc(cluster.id)}" role="tablist" aria-label="${esc(cluster.ariaLabel)}">
          ${cluster.tabs
            .map(t => {
              const isSelected = normalizedSeasonSub === t.key;
              const liveDotHtml =
                t.key === 'gamecast' && hasLiveGame
                  ? `<span class="gc-nav-live-dot" aria-label="Live game in progress"></span>`
                  : '';
              return `
            <button type="button" role="tab" aria-selected="${isSelected ? 'true' : 'false'}"
                    title="${esc(t.fullTitle)}"
                    class="pill-btn seg-btn season-tab-btn ${isSelected ? 'active' : ''}"
                    data-action="set-season-sub" data-season-sub="${t.key}">
              ${liveDotHtml || iconSvg(t.icon, 13)}
              <span>${esc(t.label)}</span>
            </button>
          `;
            })
            .join('')}
        </div>
      `
      ).join('')}
    </div>
  `;

  if (normalizedSeasonSub === 'gamecast') {
    return (
      switcherCard +
      renderGamecastViewHtml({
        appData,
        mcSimResult,
        selectedGameId: gamecastGameId,
        gamecastTab,
        boxTeam: gamecastBoxTeam,
        boxUnit: gamecastBoxUnit,
        pbpFilter: gamecastPbpFilter,
        pbpQuarter: gamecastPbpQuarter,
        pbpOrder: gamecastPbpOrder,
        expandedDrives: gamecastExpandedDrives || new Set(),
        fromSchedule: gamecastFromSchedule,
        gamecastModel,
        isLoading: gamecastIsLoading,
        isSyncing: gamecastIsSyncing,
        fieldAnimKey: gamecastFieldAnimKey,
        activeGamecastClipKey,
        userPrefs
      })
    );
  }
  if (normalizedSeasonSub === 'matchup') return switcherCard + renderUpcomingMatchup(appData, matchupStatsUnit, userPrefs);
  if (normalizedSeasonSub === 'health')
    return switcherCard + renderTeamHealthAndIr(appData, userPrefs, reportersById, { expandedHealthPlayerIds });
  if (normalizedSeasonSub === 'stats') {
    return (
      switcherCard +
      renderTeamStatsAndPower(appData, userPrefs, {
        statsSubMode,
        teamStatsUnit,
        statsQuadrantMode,
        statsQuadrantTeam,
        teamPlayersCat,
        teamPlayersSortKey,
        teamPlayersSortDir,
        snapMatrixUnit
      })
    );
  }
  if (normalizedSeasonSub === 'trade') return switcherCard + renderTradeWindow(appData);
  if (normalizedSeasonSub === 'playoffs')
    return (
      switcherCard +
      renderPlayoffSimulator(appData, mcSimResult, forcedWinners, expandedRootingWeeks, userPrefs, {
        otherConfMcSimResult,
        otherConfBaselineSimResult,
        baselineMcSimResult,
        playoffStandingsView,
        playoffStandingsConf,
        playoffSeedBarsExpanded,
        playoffStandingsCompact,
        playoffShareCopied,
        dynamicRootingLeverage,
        dynamicRootingPending
      })
    );
  if (normalizedSeasonSub === 'schedule')
    return switcherCard + renderFullSchedule(appData, schedulePrevExpanded, mcSimResult, { scheduleFilter });

  // Unified Draft view (2027 Prep & Board | 2026 Draft Class) — inline underline tabs (no stacked subnav-card)
  const seasonYr = Number(appData?.meta?.seasonYear) || 2026;
  const nextDraftYr = Number(appData?.seasonal?.draftPrep2027?.draftYear) || seasonYr + 1;
  const classDraftYr = Number(appData?.seasonal?.draftClass2026?.draftYear) || seasonYr;
  const draftInlineTabsHtml = `
    <div class="inline-underline-tabs draft-inline-tabs" data-draft-sub-switcher role="tablist" aria-label="Draft Views">
      <button type="button" role="tab" aria-selected="${effectiveDraftSub === 'prep' ? 'true' : 'false'}"
              class="inline-tab-btn ${effectiveDraftSub === 'prep' ? 'active' : ''}"
              data-action="set-draft-sub" data-draft-sub="prep">
        ${iconSvg('compass', 12)}
        <span>${nextDraftYr} Prep &amp; Board</span>
      </button>
      <button type="button" role="tab" aria-selected="${effectiveDraftSub === 'class' ? 'true' : 'false'}"
              class="inline-tab-btn ${effectiveDraftSub === 'class' ? 'active' : ''}"
              data-action="set-draft-sub" data-draft-sub="class">
        ${iconSvg('radar', 12)}
        <span>${classDraftYr} Draft Class</span>
      </button>
    </div>
  `;

  if (effectiveDraftSub === 'class') {
    return switcherCard + renderDraftClassAndUdfas(appData, expandedDraftSpiderIdx, activeVideosSet, { draftInlineTabsHtml });
  }
  return (
    switcherCard +
    renderDraftPrepAndCombine(appData, {
      draftInlineTabsHtml,
      combineSearch,
      bigBoardSearch,
      bigBoardPosFilter,
      bigBoardPositions,
      bigBoardLens,
      bigBoardSortField,
      bigBoardSortDir,
      bigBoardRange,
      bigBoardAgreement,
      bigBoardRankedOnly,
      bigBoardFilterDrawerOpen,
      bigBoardExpanded,
      bigBoardShowAll,
      bigBoardExpandedIds,
      bigBoardShareCopied,
      mcSimResult
    })
  );
}

function renderTeamRankTriggerHtml(
  rank,
  metricKey,
  { showMeter = true, large = false, focusTeamAbbr = null, teamLabel = null } = {}
) {
  const rNum = Number(rank || 16);
  const pct = ((33 - rNum) / 32) * 100;
  const meterColor = rNum <= 8 ? 'emerald' : rNum <= 18 ? 'gold' : 'scarlet';
  if (!metricKey) {
    return `<div class="team-rank-cell"><span class="badge ${rankBadgeClass(rNum)} mono">#${rNum}</span>${
      showMeter ? renderMiniMeterHtml(pct, meterColor) : ''
    }</div>`;
  }
  const cleanFocus = String(focusTeamAbbr || '').trim().toUpperCase();
  const focusAttr = cleanFocus ? ` data-focus-team="${esc(cleanFocus)}"` : '';
  const ariaPrefix = teamLabel ? `${teamLabel} ` : cleanFocus ? `${cleanFocus} ` : '';
  return `
    <button type="button" class="rank-badge-trigger ${large ? 'large' : ''}"
            data-action="open-stat-rank-modal"
            data-rank-scope="team"
            data-rank-key="${esc(metricKey)}"${focusAttr}
            aria-label="${esc(ariaPrefix)}Rank #${rNum} — tap to view all 32 NFL teams">
      <span class="badge ${rankBadgeClass(rNum)} mono ${large ? 'overall-rank-pill' : ''}">#${rNum}</span>
      ${showMeter ? renderMiniMeterHtml(pct, meterColor) : ''}
    </button>
  `;
}

function renderMatchupTeamStatsComparison(appData, matchupStatsUnit = 'offense') {
  const ts = appData?.scheduleMatchup?.teamStats;
  const units = ts?.units || [];
  if (units.length === 0) return '';

  const um = appData?.scheduleMatchup?.upcomingMatchup || {};
  const oppAbbr = String(um.oppAbbr || 'OPP').toUpperCase();
  if (!oppAbbr || oppAbbr === 'TBD' || oppAbbr === 'BYE' || oppAbbr === 'OPP' || um.isTbd) return '';
  const oppShortName = (um.oppName || oppAbbr).split(' ').slice(-1)[0] || oppAbbr;
  const activeUnit = units.find(u => u.id === matchupStatsUnit) || units[0];

  const getTeamRowEntry = (metricObj, abbr) => {
    const lb = metricObj?.leaderboard || [];
    return lb.find(x => x.team === abbr) || { rank: 16, disp: '—' };
  };

  const activeTeamH2h = getActiveTeamConfig();
  const { activeColor, oppColor } = resolveDistinctTeamBarColors(activeTeamH2h.abbr, oppAbbr);

  const renderH2hRows = rows =>
    (rows || [])
      .map(r => {
        const sfEntry = getTeamRowEntry(r, activeTeamH2h.abbr);
        const oppEntry = getTeamRowEntry(r, oppAbbr);
        return `
          <tr>
            <td><strong>${escJargon(r.label)}</strong></td>
            <td class="mono num-col"><strong>${esc(sfEntry.disp ?? r.displayValue)}</strong></td>
            <td class="rank-col">${renderTeamRankTriggerHtml(sfEntry.rank ?? r.rank, r.key, {
              showMeter: false,
              focusTeamAbbr: activeTeamH2h.abbr,
              teamLabel: activeTeamH2h.nickname
            })}</td>
            <td class="mono num-col">${esc(oppEntry.disp)}</td>
            <td class="rank-col">${renderTeamRankTriggerHtml(oppEntry.rank, r.key, {
              showMeter: false,
              focusTeamAbbr: oppAbbr,
              teamLabel: oppShortName
            })}</td>
          </tr>
        `;
      })
      .join('');

  const sfOverall = getTeamRowEntry(activeUnit.overall, activeTeamH2h.abbr);
  const oppOverall = getTeamRowEntry(activeUnit.overall, oppAbbr);
  const sfOverallDisp = String(sfOverall.disp || activeUnit.overall?.displayValue || '—').replace(/\s*idx\b/gi, '%');
  const oppOverallDisp = String(oppOverall.disp || '—').replace(/\s*idx\b/gi, '%');
  const expandedCount = (activeUnit.expandedGroups || []).reduce((s, g) => s + (g.rows?.length || 0), 0);

  const splitBarsHtml = [
    renderMatchupSplitBarRowHtml({
      label: activeUnit.overall?.label || `Overall ${activeUnit.shortLabel}`,
      sfDisp: sfOverallDisp,
      sfRank: sfOverall.rank,
      oppDisp: oppOverallDisp,
      oppRank: oppOverall.rank,
      metricKey: activeUnit.overall?.key || '',
      activeAbbr: activeTeamH2h.abbr,
      activeName: activeTeamH2h.nickname,
      oppAbbr,
      oppName: oppShortName,
      activeColor,
      oppColor,
      isOverall: true,
      jargonKey: activeUnit.jargonKey || ''
    }),
    ...(activeUnit.coreRows || []).map(r => {
      const sfEntry = getTeamRowEntry(r, activeTeamH2h.abbr);
      const oppEntry = getTeamRowEntry(r, oppAbbr);
      return renderMatchupSplitBarRowHtml({
        label: r.label,
        sfDisp: sfEntry.disp ?? r.displayValue,
        sfRank: sfEntry.rank ?? r.rank,
        oppDisp: oppEntry.disp,
        oppRank: oppEntry.rank,
        metricKey: r.key,
        activeAbbr: activeTeamH2h.abbr,
        activeName: activeTeamH2h.nickname,
        oppAbbr,
        oppName: oppShortName,
        activeColor,
        oppColor
      });
    })
  ].join('');

  return `
    <section class="card team-stats-card matchup-stats-card" id="matchupTeamStatsCard">
      <div class="card-header team-stats-header">
        <div class="card-header-left">
          <div class="card-icon-badge compact" aria-hidden="true">${iconSvg('season', 16)}</div>
          <div class="card-title-group">
            <h3 class="card-title">${esc(activeTeamH2h.nickname)} vs. ${esc(oppShortName)} Tale of the Tape</h3>
          </div>
        </div>
      </div>

      <div class="segmented-control compact-seg" role="tablist" aria-label="Matchup Stat Units">
        ${units
          .map(
            u => `
          <button type="button" role="tab" aria-selected="${u.id === activeUnit.id ? 'true' : 'false'}"
                  class="pill-btn seg-btn ${u.id === activeUnit.id ? 'active' : ''}"
                  data-action="set-matchup-stats-unit" data-unit-id="${esc(u.id)}">
            <span>${esc(u.shortLabel)}</span>
          </button>
        `
          )
          .join('')}
      </div>

      <div class="matchup-split-legend mono">
        <span class="matchup-split-team-lbl"><i class="cap-legend-dot" style="background:${esc(activeColor)}"></i>${esc(activeTeamH2h.nickname)}</span>
        <span class="matchup-split-team-lbl">${esc(oppShortName)}<i class="cap-legend-dot" style="background:${esc(oppColor)}"></i></span>
      </div>

      <div class="matchup-split-list" data-matchup-split-bars="true" data-overall-unit="${esc(activeUnit.id)}">
        ${splitBarsHtml}
      </div>

      ${
        expandedCount > 0
          ? `
        <details class="stats-expand-details" data-matchup-stats-expander="${esc(activeUnit.id)}">
          <summary class="stats-expand-summary">
            <span>Detailed ${esc(activeUnit.shortLabel)} (${expandedCount})</span>
            <span class="mono stats-expand-hint">Expand</span>
          </summary>
          <div class="stats-expand-body">
            ${(activeUnit.expandedGroups || [])
              .map(
                grp => `
              <div class="stats-subgroup-block">
                <div class="sub-label stats-subgroup-title">${esc(grp.groupTitle)}</div>
                <div class="table-scroll">
                  <table class="data-table team-stats-table matchup-stats-table">
                    <tbody>
                      ${renderH2hRows(grp.rows)}
                    </tbody>
                  </table>
                </div>
              </div>
            `
              )
              .join('')}
          </div>
        </details>
      `
          : ''
      }
    </section>
  `;
}

function renderUpcomingMatchup(appData, matchupStatsUnit = 'offense', userPrefs = null) {
  const um = appData?.scheduleMatchup?.upcomingMatchup || {};
  const bet = um.betting || {};
  const oppHealth = um.opponentHealth || {};
  const sharedWin = evaluateGameDayWindow(appData?.scheduleMatchup?.schedule || [], um, Date.now());
  const oppGameDay = resolveTeamGameDayModel(appData, { is49ers: false, windowState: sharedWin });
  const rawOppInjReport = oppGameDay?.isActive
    ? oppHealth._preGameInjuryReport || oppHealth.injuryReport || []
    : oppHealth.injuryReport || [];
  const oppActivePool = [
    ...(oppHealth.activeRoster || []),
    ...(oppHealth._preGameKeyStartersHealthy || oppHealth.keyStartersHealthy || []),
    ...rawOppInjReport
  ];
  const oppInjReport = oppGameDay?.isActive
    ? resolveGameDayInjuryRows(rawOppInjReport, oppGameDay, { activeRosterPlayers: oppActivePool })
    : rawOppInjReport;
  const oppLiveInGameRows =
    oppGameDay?.isActive && sharedWin.hasKickoffStarted
      ? oppInjReport.filter(r => Boolean(r?.isInGameInjury || r?.isInGameReturned) && Boolean(r?.inGameLatestItem || r?.beatComment))
      : [];
  const oppIrList = rankIrTrackerEntries(oppHealth.irReserve || [], {
    currentWeek: um.week || appData?.meta?.currentWeek || 1,
    seasonYear: appData?.meta?.seasonYear || 2026,
    rosterPlayers: Array.isArray(oppHealth.activeRoster) ? oppHealth.activeRoster : []
  });
  const oppInactiveNameSet = new Set(
    (oppGameDay?.inactives || []).map(p => String(p?.name || '').toLowerCase().replace(/\b(?:jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z0-9]/g, ''))
  );
  const unresolvedOppNames = new Set(
    oppInjReport
      .filter(r => {
        const st = String(r?.gameStatus || '').trim();
        const pr = Number(r?.playProbabilityPct ?? 50);
        return !(/^(?:active|in\b|no designation|cleared)/i.test(st) || pr >= 88);
      })
      .map(r => String(r?.name || '').toLowerCase().replace(/\b(?:jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z0-9]/g, ''))
      .filter(Boolean)
  );
  const oppHealthyStarters = (oppHealth._preGameKeyStartersHealthy || oppHealth.keyStartersHealthy || [])
    .filter(st => {
      const nk = String(st?.name || '').toLowerCase().replace(/\b(?:jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z0-9]/g, '');
      return !unresolvedOppNames.has(nk) && !oppInactiveNameSet.has(nk);
    })
    .map(st =>
      oppGameDay?.isActive && (oppGameDay.officialPosted || sharedWin.hasKickoffStarted)
        ? { ...st, playProbabilityPct: 99, playBadgeLabel: '99% • In (Active)' }
        : st
    );
  const sfGameDay = resolveTeamGameDayModel(appData, { is49ers: true, windowState: sharedWin });
  const rawSfPr = sfGameDay?.isActive
    ? appData?.health?._preGamePracticeReport || appData?.health?.practiceReport || []
    : appData?.health?.practiceReport || [];
  const sfActive53 = (appData?.roster?.players || []).filter(p => !p.rosterBucket || p.rosterBucket === 'active');
  const sfPr = (
    sfGameDay?.isActive
      ? resolveGameDayInjuryRows(rawSfPr, sfGameDay, { activeRosterPlayers: sfActive53 })
      : rawSfPr
  ).slice(0, 5);

  const resolvedOppSummary = computeTeamHealthSummary({
    injuryReport: oppInjReport,
    irReserve: oppIrList,
    totalStarters: oppHealth.summary?.totalStarters || 22
  });
  const oppImpactHealth = resolveTeamImpactWeightedHealth(appData, {
    teamAbbr: um.oppAbbr || '',
    isOwnTeam: false,
    fallbackScore: resolvedOppSummary.overallAvailabilityScore
  });
  const availScore = oppImpactHealth.pct;
  const oppToneMap = {
    emerald: { meter: 'emerald', color: 'var(--emerald)' },
    gold: { meter: 'gold', color: 'var(--gold-bright)' },
    amber: { meter: 'gold', color: 'var(--amber)' },
    crimson: { meter: 'scarlet', color: 'var(--crimson)' }
  };
  const oppToneStyle = oppToneMap[oppImpactHealth.statusTier?.tone] || (
    availScore >= 82
      ? { meter: 'emerald', color: 'var(--emerald)' }
      : availScore >= 68
        ? { meter: 'gold', color: 'var(--gold-bright)' }
        : { meter: 'scarlet', color: 'var(--crimson)' }
  );
  const availMeterTone = oppToneStyle.meter;
  const availValColor = oppToneStyle.color;
  const oppImpactTooltip = `Impact-Weighted Health: ${oppImpactHealth.exact.toFixed(1)}%${oppImpactHealth.leagueRank && oppImpactHealth.leagueSize >= 16 ? ` (#${oppImpactHealth.leagueRank} of ${oppImpactHealth.leagueSize} NFL)` : ''}`;
  const startersSubNote = (() => {
    const {
      startersUnresolvedCount,
      startersOutCount,
      startersDoubtfulOnlyCount,
      startersLongShotCount,
      startersQuestionableCount
    } = resolvedOppSummary;
    if (startersUnresolvedCount === 0) return 'All 22 full go';
    const parts = [
      startersOutCount > 0 ? `${startersOutCount} Out` : '',
      startersDoubtfulOnlyCount > 0 ? `${startersDoubtfulOnlyCount} Doubtful` : '',
      startersLongShotCount > 0 ? `${startersLongShotCount} Long Shot` : '',
      startersQuestionableCount > 0 ? `${startersQuestionableCount} GTD` : ''
    ].filter(Boolean);
    return parts.join(' · ');
  })();
  const qDoubtfulSubNote = (() => {
    const { questionableOrDoubtfulCount, doubtfulCount, longShotCount, gtdCount } = resolvedOppSummary;
    if (questionableOrDoubtfulCount === 0) return '0 designations';
    const parts = [
      doubtfulCount > 0 ? `${doubtfulCount} Doubtful` : '',
      longShotCount > 0 ? `${longShotCount} Long Shot` : '',
      gtdCount > 0 ? `${gtdCount} GTD` : ''
    ].filter(Boolean);
    return `(${parts.join(' · ')})`;
  })();
  const outIrSubNote = (() => {
    const { irCount, irOpenWindowCount, irSeasonEndingCount } = resolvedOppSummary;
    if (irOpenWindowCount > 0) {
      return `${irOpenWindowCount} IR window${irOpenWindowCount > 1 ? 's' : ''} open`;
    }
    if (irSeasonEndingCount > 0) {
      return `${irSeasonEndingCount} season-ending`;
    }
    if (irCount > 0) return '4-gm min reserve';
    return '0 on reserve';
  })();

  const activeTeamMatchup = getActiveTeamConfig();
  const sfIsAway = um.homeAway === 'away';
  const sfRecShort = um.sfRecord?.split(' ')[0] || appData?.meta?.teamRecord || '—';
  const oppMatchupCrossAttrs = buildCrossTeamLinkAttrs(um.oppAbbr || '', {
    tab: 'season',
    sub: 'matchup'
  });
  const renderMatchupTeamCol = ({ isOwn, isHome }) => {
    const cls = isHome ? 'sb-team-col home' : 'sb-team-col';
    const abbr = isOwn ? activeTeamMatchup.abbr : um.oppAbbr || 'NFL';
    const logoUrl = isOwn ? um.sfLogoUrl : um.oppLogoUrl;
    const name = isOwn ? activeTeamMatchup.nickname : um.oppName || 'Opponent';
    const rec = isOwn ? sfRecShort : um.oppRecord || '—';
    const inner = isHome
      ? `<div class="sb-team-meta">
           <div class="sb-team-abbr">${esc(name)}</div>
           <div class="sb-team-rec mono">${esc(rec)}</div>
         </div>
         ${renderTeamLogoHtml(abbr, logoUrl, 40)}`
      : `${renderTeamLogoHtml(abbr, logoUrl, 40)}
         <div class="sb-team-meta">
           <div class="sb-team-abbr">${esc(name)}</div>
           <div class="sb-team-rec mono">${esc(rec)}</div>
         </div>`;
    if (isOwn) {
      return `<div class="${cls}" role="button" tabindex="0" data-action="set-season-sub" data-season-sub="stats" style="cursor:pointer" aria-label="View ${esc(activeTeamMatchup.nickname)} Team Stats">${inner}</div>`;
    }
    if (oppMatchupCrossAttrs) {
      return `<a ${oppMatchupCrossAttrs} class="${cls}" style="text-decoration:none;color:inherit" aria-label="Open ${esc(name)} Matchup">${inner}</a>`;
    }
    return `<div class="${cls}">${inner}</div>`;
  };
  const awayColHtml = sfIsAway
    ? renderMatchupTeamCol({ isOwn: true, isHome: false })
    : renderMatchupTeamCol({ isOwn: false, isHome: false });
  const homeColHtml = sfIsAway
    ? renderMatchupTeamCol({ isOwn: false, isHome: true })
    : renderMatchupTeamCol({ isOwn: true, isHome: true });

  const hasLiveOrFinalScore = um.sfScore != null && um.oppScore != null;
  const sbAwayScore = sfIsAway ? um.sfScore : um.oppScore;
  const sbHomeScore = sfIsAway ? um.oppScore : um.sfScore;
  const sbCenterPill =
    um.isGameInProgress && hasLiveOrFinalScore
      ? `LIVE • ${sbAwayScore}–${sbHomeScore}`
      : um.isGameInProgress
        ? 'LIVE'
        : um.completed && hasLiveOrFinalScore
          ? `FINAL • ${sbAwayScore}–${sbHomeScore}`
          : um.completed
            ? 'FINAL'
            : '@';
  const matchupEyebrow = um.isGameInProgress
    ? `${um.statusDetail || 'LIVE'} • ${um.kickoffDisplay || ''}`.replace(/\s*•\s*$/, '')
    : um.completed
      ? `${um.statusDetail || 'Final'}${um.seasonConcluded ? ' • Season Complete' : ''}`
      : um.kickoffDisplay;
  const matchupHeading = um.completed ? `Week ${um.week} Final` : `Week ${um.week} Matchup`;

  const oppInlineRosterPool = [
    ...(oppHealth.activeRoster || []),
    ...(oppHealth._preGameKeyStartersHealthy || oppHealth.keyStartersHealthy || []),
    ...oppInjReport,
    ...oppIrList,
    ...(oppGameDay?.inactives || []),
    ...(oppGameDay?.activesByUnit?.Offense || []),
    ...(oppGameDay?.activesByUnit?.Defense || []),
    ...(oppGameDay?.activesByUnit?.['Special Teams'] || [])
  ];
  const resolvedOppMetaForInline = resolveNflTeamMeta(um.oppAbbr || '');
  if (resolvedOppMetaForInline && oppInlineRosterPool.length > 0) {
    registerOpponentPlayersForInlineLinks(oppInlineRosterPool, resolvedOppMetaForInline.abbr);
  }

  try {
  return `
    <section class="card temporal-highlight">
      <div class="card-header">
        <div class="card-header-left">
          <div class="card-icon-badge temporal" aria-hidden="true">${iconSvg('swords', 18)}</div>
          <div class="card-title-group">
            <div class="card-eyebrow">${esc(matchupEyebrow)}</div>
            <h2 class="card-title">${esc(matchupHeading)}</h2>
          </div>
        </div>
        <button type="button" class="btn-ghost" data-action="analyze-topic-jump"
                data-prompt="${esc(`Balanced All-22 breakdown for Week ${um.week} ${sfIsAway ? `${activeTeamMatchup.nickname} at ${um.oppName}` : `${um.oppName} at ${activeTeamMatchup.nickname}`} (${um.betting?.spread || 'spread TBD'}): where each team holds real unit edges, vulnerabilities & paths to win`)}">
          ${iconSvg('sparkles', 13)}
          <span>AI Film Prep</span>
        </button>
      </div>

      <div class="matchup-scoreboard">
        ${awayColHtml}
        <span class="sb-vs-pill mono">${esc(sbCenterPill)}</span>
        ${homeColHtml}
      </div>

      ${(() => {
        if (um.isGameInProgress && isNumericEspnGameId(um.gameId)) {
          return `
            <button type="button" class="gc-handoff-banner is-live" data-action="open-gamecast-game" data-game-id="${esc(um.gameId)}">
              <span class="gc-handoff-left mono"><span class="gc-live-dot" aria-hidden="true"></span>${esc(um.statusDetail || 'Game is LIVE')}</span>
              <span class="gc-handoff-cta">Live Play-by-Play &amp; Box Score ${iconSvg('arrowRight', 12)}</span>
            </button>
          `;
        }
        const gcInfo = resolveGamecastGamesList(appData);
        const lastComp = gcInfo.latestCompleted;
        if (lastComp && isNumericEspnGameId(lastComp.id) && !um.completed) {
          return `
            <button type="button" class="gc-handoff-banner" data-action="open-gamecast-game" data-game-id="${esc(lastComp.id)}">
              <span class="gc-handoff-left">Last Game: <strong class="mono">${esc(lastComp.pickerLabel)}</strong></span>
              <span class="gc-handoff-cta">Box Score &amp; Plays ${iconSvg('arrowRight', 12)}</span>
            </button>
          `;
        }
        return '';
      })()}

      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        <div class="inline-icon-meta matchup-venue-meta" data-matchup-venue-meta>
          ${iconSvg('stadium', 14)}
          ${(() => {
            const rawVenue =
              typeof um.venue === 'string'
                ? um.venue
                : [um.venue?.name, um.venue?.city, um.venue?.surface].filter(Boolean).join(' • ');
            const homeAbbr = um.homeAway === 'away' ? um.oppAbbr : activeTeamMatchup.abbr;
            const stMeta = resolveNflStadiumMeta({ venueName: rawVenue, homeTeamAbbr: homeAbbr });
            const altLbl = formatStadiumAltitudeLabel(stMeta);
            const wxLbl =
              !um.completed && !um.isTbd
                ? formatMatchupWeatherInline(um.weather, stMeta)
                : '';
            const tvLbl = String(um.broadcast || '').trim();
            const showTv = Boolean(tvLbl && !/^tbd$/i.test(tvLbl) && !rawVenue.toLowerCase().includes(tvLbl.toLowerCase()));
            return `
              <span>${esc(rawVenue || 'Venue TBD')}${altLbl ? ` <span class="mono matchup-meta-alt">(${esc(altLbl)})</span>` : ''}${
                wxLbl ? ` <span class="matchup-meta-sep" aria-hidden="true">•</span> <span class="matchup-meta-wx" data-matchup-weather>${esc(wxLbl)}</span>` : ''
              }${
                showTv ? ` <span class="matchup-meta-sep" aria-hidden="true">•</span> <span class="mono matchup-meta-tv" data-matchup-broadcast>${esc(tvLbl)}</span>` : ''
              }</span>
            `;
          })()}
        </div>
      </div>

      ${(() => {
        const resolvedBet = resolveUpcomingMatchupBetting(appData, activeTeamMatchup);
        return `
          <div class="kpi-grid" style="grid-template-columns:0.82fr 0.8fr 1.38fr">
            <div class="kpi-box"><div class="kpi-label">Spread</div><div class="kpi-val mono" style="color:var(--emerald)">${esc(resolvedBet.spread)}</div></div>
            <div class="kpi-box"><div class="kpi-label">Total (O/U)</div><div class="kpi-val mono">${esc(resolvedBet.overUnder)}</div></div>
            <div class="kpi-box"><div class="kpi-label">Implied Score</div><div class="kpi-val mono" style="font-size:12px;letter-spacing:-0.03em">${esc(String(resolvedBet.impliedScore || '').replace(/\s+[–—-]\s+/g, ' · '))}</div></div>
          </div>

          <div class="subcard-panel editorial-callout-strip" style="font-size:12px;color:var(--text-secondary)" data-matchup-line-rest>
            <strong>Line &amp; Rest:</strong> ${esc(resolvedBet.openingSpread)} • ML <span class="mono">${esc(resolvedBet.moneyline)}</span> • <strong style="color:var(--gold-bright)">${esc(resolvedBet.restAdvantage)}</strong>
          </div>
        `;
      })()}
    </section>

    <section class="card" id="opponentHealthSection">
      <div class="card-header">
        ${(() => {
          const oppHealthCrossAttrs = buildCrossTeamLinkAttrs(um.oppAbbr || '', {
            tab: 'season',
            sub: 'health'
          });
          const headerLeftInner = `${renderTeamLogoHtml(um.oppAbbr || 'OPP', um.oppLogoUrl, 28)}
            <div class="card-title-group">
              <h3 class="card-title">${esc(um.oppName)} Health</h3>
            </div>`;
          const headerLeft = oppHealthCrossAttrs
            ? `<a ${oppHealthCrossAttrs} class="card-header-left" style="text-decoration:none;color:inherit">${headerLeftInner}</a>`
            : `<div class="card-header-left">${headerLeftInner}</div>`;
          const headerChip = oppHealthCrossAttrs
            ? `<a ${oppHealthCrossAttrs} class="source-chip-link"><span>${esc(um.oppAbbr || 'OPP')} Health</span>${iconSvg('arrowRight', 10)}</a>`
            : `<a href="${esc(oppHealth.teamInjuriesUrl || um.injurySourceUrl || 'https://www.espn.com/nfl/injuries')}" target="_blank" rel="noopener noreferrer" class="source-chip-link">
                <span>${esc(um.oppAbbr || 'OPP')} Injuries</span>${iconSvg('externalLink', 11)}
              </a>`;
          return `${headerLeft}<div class="source-link-strip">${headerChip}</div>`;
        })()}
      </div>

      <div class="kpi-grid kpi-grid-2 health-scorecard-grid" style="margin-bottom:10px" data-opp-health-scorecard>
        <div class="kpi-box" data-opp-impact-health-box title="${esc(oppImpactTooltip)}">
          <div class="kpi-label">${jargonTerm('Impact-Weighted Health', 'impact_weighted_health')}</div>
          <div class="kpi-val mono" style="color:${availValColor}" data-opp-impact-health-pct="${availScore}">${availScore}%</div>
          ${renderMiniMeterHtml(availScore, availMeterTone)}
        </div>
        <div class="kpi-box">
          <div class="kpi-label">${jargonTerm('Starters Cleared', 'starters_cleared')}</div>
          <div class="kpi-val mono">${resolvedOppSummary.activeStartersHealthy}/${resolvedOppSummary.totalStarters}</div>
          <div class="kpi-sub-note mono">${esc(startersSubNote)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Injured</div>
          <div class="kpi-val mono" style="color:${resolvedOppSummary.questionableOrDoubtfulCount > 0 ? 'var(--gold-bright)' : 'var(--text-primary)'}">${resolvedOppSummary.questionableOrDoubtfulCount}</div>
          <div class="kpi-sub-note mono">${esc(qDoubtfulSubNote)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Ruled Out / ${jargonTerm('IR', 'ir')}</div>
          <div class="kpi-val mono" style="color:${resolvedOppSummary.ruledOutCount > 0 || resolvedOppSummary.irCount > 0 ? 'var(--crimson)' : 'var(--text-primary)'}">${resolvedOppSummary.ruledOutCount} Out • ${resolvedOppSummary.irCount} IR</div>
          <div class="kpi-sub-note mono">${esc(outIrSubNote)}</div>
        </div>
      </div>

      ${renderGameDayRosterCard(oppGameDay, {
        is49ers: false,
        asSubcard: true,
        teamName: um.oppName || 'Opponent',
        teamAbbr: um.oppAbbr || 'OPP',
        teamLogoUrl: um.oppLogoUrl
      })}

      ${
        oppInjReport.length > 0
          ? `
            <div class="sub-label" style="margin-bottom:6px">Practice Participation</div>
            <div class="table-scroll health-table-scroll" data-health-table="opp" style="margin-bottom:6px">
              <table class="data-table sticky-col-table narrow-health-table">
                <thead>
                  <tr>
                    <th class="sticky-first-col">${esc(um.oppAbbr || 'OPP')} Player</th>
                    <th>Injury</th>
                    ${(() => {
                      const oppDayCols = resolvePracticeDayColumnLabels(um.kickoffIso || um.dateIso || '');
                      return `<th class="mono" title="${esc(oppDayCols.full.join(' / '))} practice participation">${jargonTerm(oppDayCols.short[0], 'dnp')} / ${jargonTerm(oppDayCols.short[1], 'lp')} / ${jargonTerm(oppDayCols.short[2], 'fp')}</th>`;
                    })()}
                    <th>Play Likelihood</th>
                  </tr>
                </thead>
                <tbody>
                  ${oppInjReport
                    .map(op => {
                      const expectedOppKey =
                        um.week && um.oppAbbr ? `${um.week}:${String(um.oppAbbr).trim().toUpperCase()}` : null;
                      const oppSnapObj = userPrefs?.deltaSnapshots || {};
                      const oppSnapValid =
                        !expectedOppKey || !oppSnapObj.oppHealthKey || oppSnapObj.oppHealthKey === expectedOppKey;
                      const oppSnapMap = oppSnapValid ? oppSnapObj.oppHealthByPlayer || {} : {};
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
                      const oppDelta = isResolvedGameDayBadge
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
                      const oppDeltaHtml = oppDelta
                        ? ` <span class="delta-chip ${oppDelta.tone} mono" data-health-delta data-opp-health-delta title="${esc(oppDelta.tooltipLabel || oppDelta.displayLabel)}">${esc(oppDelta.compactLabel || oppDelta.displayLabel)}</span>`
                        : '';
                      const oppRowTrigger = buildOppSheetTriggerAttrs(op, um.oppAbbr || '');
                      const isOppIrRow =
                        op.rosterBucket === 'ir' ||
                        Boolean(op.isIrReturnWindow) ||
                        Boolean(op.isRecentIrPlacement);
                      const oppIrNameTagHtml = isOppIrRow
                        ? ' <span class="badge badge-danger mono ir-inline-tag" data-ir-name-tag>IR</span>'
                        : '';
                      const oppSubSuffix = op.isIrReturnWindow ? 'IR 21d' : formatOppImportanceTag(op);
                      return `
                    <tr ${oppRowTrigger ? `style="cursor:pointer" ${oppRowTrigger}` : ''}>
                      <td class="sticky-first-col">
                        <div class="sticky-player-cell">
                          ${renderPlayerAvatarHtml(op, 26)}
                          <div class="sticky-player-meta">
                            <div class="sticky-player-name">
                              <span class="sticky-player-name-text">${
                                oppRowTrigger
                                  ? `<button type="button" class="inline-player-link opp-inline-player-btn" ${oppRowTrigger}><strong>${esc(op.name)}</strong></button>`
                                  : op.espnUrl
                                    ? `<a href="${esc(op.espnUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link"><strong>${esc(op.name)}</strong></a>`
                                    : `<strong>${esc(op.name)}</strong>`
                              }</span>${oppIrNameTagHtml}
                            </div>
                            <div class="sticky-player-sub">${esc(op.position)}${op.jersey != null ? ` #${op.jersey}` : ''} • ${esc(oppSubSuffix)}</div>
                          </div>
                        </div>
                      </td>
                      <td>${esc(op.injuryType || op.gameStatus || 'Undisclosed')}</td>
                      <td class="mono">${renderPracticePipsHtml(op, { kickoffIso: um.kickoffIso || um.dateIso || '' })}</td>
                      <td><span class="badge ${playProbBadgeClass(op.playProbabilityPct, op)} mono">${esc(formatCompactPlayBadge(op.playBadgeLabel))}</span>${oppDeltaHtml}</td>
                    </tr>
                  `;
                    })
                    .join('')}
                </tbody>
              </table>
            </div>
            ${renderPracticePipsKeyHtml(oppInjReport, { hasEstimatedSlots: hasAnyEstimatedPracticeSlot(oppInjReport) })}

            ${
              oppLiveInGameRows.length > 0
                ? `<div class="subcard-panel temporal-highlight" data-opp-live-injury-news style="margin-bottom:10px">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px">
                      <strong style="font-size:12.5px;color:var(--text-primary)">${esc(um.oppAbbr || 'OPP')} Live In-Game Injury Updates (${oppLiveInGameRows.length})</strong>
                      <span class="badge badge-warning mono" style="font-size:10px">LIVE</span>
                    </div>
                    <div class="health-injury-news-list">
                      ${oppLiveInGameRows
                        .map(entry => {
                          const topIt = entry.inGameLatestItem || {
                            type: 'tweet',
                            title: entry.beatComment || `${entry.name} (${entry.injuryType}): ${entry.gameStatus}`,
                            fullText: entry.beatComment || `${entry.name} (${entry.injuryType}): ${entry.gameStatus}`,
                            author: `${um.oppAbbr || 'NFL'} Beat Wire`,
                            outletName: 'Live Injury Wire',
                            publishedAt: new Date().toISOString(),
                            url: entry.espnUrl || oppHealth.teamInjuriesUrl || 'https://www.espn.com/nfl/injuries'
                          };
                          const oppLiveTrigger = buildOppSheetTriggerAttrs(entry, um.oppAbbr || '');
                          const nameInner = oppLiveTrigger
                            ? `<span class="inline-player-link"><strong>${esc(entry.name)}</strong></span>`
                            : entry.espnUrl
                              ? `<a href="${esc(entry.espnUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link"><strong>${esc(entry.name)}</strong></a>`
                              : `<strong>${esc(entry.name)}</strong>`;
                          return `
                            <div class="health-injury-news-entry" data-opp-injury-news-player="${esc(entry.name)}" data-play-prob="${entry.playProbabilityPct}">
                              <div class="health-injury-player-head" ${oppLiveTrigger ? `role="button" tabindex="0" style="cursor:pointer" ${oppLiveTrigger}` : 'style="cursor:default"'}>
                                <span class="health-injury-player-ident">
                                  ${renderPlayerAvatarHtml(entry, 32, { showJerseyBadge: entry.jersey != null })}
                                  <span class="health-injury-player-label">
                                    ${nameInner} <strong style="color:var(--gold-bright)">(${esc(entry.position)}${entry.injuryType ? ` • ${esc(entry.injuryType)}` : ''})</strong>
                                  </span>
                                </span>
                                <span class="badge ${playProbBadgeClass(entry.playProbabilityPct)} mono">${esc(entry.playBadgeLabel)}</span>
                              </div>
                              ${renderInjuryNewsItemCardHtml(topIt, {
                                playerName: entry.name,
                                directPosts: [],
                                excludePlayerId: entry.playerId || entry.name || '__opp_player_scoped__',
                                rosterPlayers: [],
                                outerClassName: 'health-injury-news-card',
                                readKeysSet: new Set(Array.isArray(userPrefs?.readItemKeys) ? userPrefs.readItemKeys : []),
                                teamContext: { isRemoteTeam: true, abbr: um.oppAbbr || '', nickname: um.oppName || um.oppAbbr || 'NFL' }
                              })}
                            </div>
                          `;
                        })
                        .join('')}
                    </div>
                  </div>`
                : ''
            }

            <details class="compact-details" style="margin-bottom:10px">
              <summary class="compact-details-summary">
                <span>${esc(um.oppAbbr || 'OPP')} Beat Notes (${oppInjReport.length})</span>
              </summary>
              <div class="editorial-list editorial-details-list">
                ${oppInjReport
                  .map(op => {
                    const oppNoteTrigger = buildOppSheetTriggerAttrs(op, um.oppAbbr || '');
                    return `
                  <div class="subcard-panel" style="font-size:12px">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:2px">
                      <span>
                        ${
                          oppNoteTrigger
                            ? `<button type="button" class="inline-player-link opp-inline-player-btn" ${oppNoteTrigger}><strong>${esc(op.name)}</strong></button>`
                            : op.espnUrl
                              ? `<a href="${esc(op.espnUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link"><strong>${esc(op.name)}</strong></a>`
                              : `<strong>${esc(op.name)}</strong>`
                        } <strong style="color:var(--gold-bright)">(${esc(op.position)} • ${esc(op.injuryType)})</strong>
                      </span>
                      <span class="mono" style="font-size:11px;color:var(--text-muted)">${esc((op.factors || [])[0] || `${formatPracCell(op.wed, Boolean(op.estimatedSlots?.wed))}/${formatPracCell(op.thu, Boolean(op.estimatedSlots?.thu))}/${formatPracCell(op.fri, Boolean(op.estimatedSlots?.fri))}`)}</span>
                    </div>
                    <div style="color:var(--text-secondary)">${escJargon(op.longComment || op.shortComment || op.archetypeNote || '')}</div>
                  </div>
                `;
                  })
                  .join('')}
              </div>
            </details>
          `
          : oppHealth._needsHydrationForOpp
            ? `<div class="subcard-panel" style="font-size:12.5px;margin-bottom:10px;color:var(--text-muted)" data-opp-health-syncing>Syncing ${esc(um.oppName)} injury report…</div>`
            : `<div class="subcard-panel" style="font-size:12.5px;margin-bottom:10px">No active-roster ${esc(um.oppName)} players currently carry an injury designation for Week ${um.week || ''}.</div>`
      }

      ${
        oppHealthyStarters.length > 0
          ? `
            <details class="compact-details" style="margin-bottom:10px">
              <summary class="compact-details-summary">
                <span>Starters Cleared (${oppHealthyStarters.length})</span>
              </summary>
              <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">
                ${oppHealthyStarters
                  .map(st => {
                    const oppStarterTrigger = buildOppSheetTriggerAttrs(st, um.oppAbbr || '');
                    if (oppStarterTrigger) {
                      return `
                  <button type="button" class="source-chip-link opp-player-chip-btn" style="padding:5px 9px" ${oppStarterTrigger}>
                    <strong>${esc(st.name)}</strong>
                    <span style="color:var(--text-muted)">(${esc(st.position)}${st.snapPct ? ` • ${st.snapPct}% snaps` : ''})</span>
                    <span class="mono" style="color:var(--emerald);font-weight:700">${st.playProbabilityPct}%</span>
                  </button>
                `;
                    }
                    return `
                  <a href="${esc(st.espnUrl || oppHealth.sourceUrl || 'https://www.espn.com/nfl/injuries')}" target="_blank" rel="noopener noreferrer" class="source-chip-link" style="padding:5px 9px">
                    <strong>${esc(st.name)}</strong>
                    <span style="color:var(--text-muted)">(${esc(st.position)}${st.snapPct ? ` • ${st.snapPct}% snaps` : ''})</span>
                    <span class="mono" style="color:var(--emerald);font-weight:700">${st.playProbabilityPct}%</span>
                  </a>
                `;
                  })
                  .join('')}
              </div>
            </details>
          `
          : ''
      }

      ${
        oppIrList.length > 0
          ? `
            <details class="compact-details" style="margin-bottom:10px">
              <summary class="compact-details-summary">
                <span>Injured Reserve (${oppIrList.length})</span>
              </summary>
              <div class="editorial-list editorial-details-list">
                ${oppIrList
                  .map(ir => {
                    const meta = formatIrCardBadgeAndSubtitle(ir, appData?.meta?.seasonYear || 2026, { isOpponent: true });
                    const oppIrTrigger = buildOppSheetTriggerAttrs(ir, um.oppAbbr || '');
                    return `
                  <div class="subcard-panel" style="font-size:12px${oppIrTrigger ? ';cursor:pointer' : ''}" ${oppIrTrigger ? `role="button" tabindex="0" ${oppIrTrigger}` : ''}>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                      <div style="display:flex;align-items:center;gap:8px;min-width:0">
                        ${renderPlayerAvatarHtml(ir, 28)}
                        <div>
                          ${
                            oppIrTrigger
                              ? `<span class="inline-player-link"><strong>${esc(ir.name)}</strong></span>`
                              : ir.espnUrl
                                ? `<a href="${esc(ir.espnUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link"><strong>${esc(ir.name)}</strong> ${iconSvg('externalLink', 10)}</a>`
                                : `<strong>${esc(ir.name)}</strong>`
                          }
                          <span style="color:var(--gold-bright)"> (${esc(ir.position)}${ir.injuryType ? ` • ${esc(ir.injuryType)}` : ''})</span>
                        </div>
                      </div>
                      <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
                        <span class="badge ${meta.badgeClass} mono">${esc(meta.badgeText)}</span>
                        ${
                          !oppGameDay?.isActive && Number(ir.playProbabilityPct) > 0 && ir.playBadgeLabel
                            ? `<span class="badge ${playProbBadgeClass(ir.playProbabilityPct)} mono" data-ir-play-badge>${esc(formatCompactPlayBadge(ir.playBadgeLabel))}</span>`
                            : ''
                        }
                      </div>
                    </div>
                    <div style="font-size:11px;color:var(--text-muted);margin-top:3px">
                      ${meta.subtitleHtml}
                    </div>
                    ${ir.beatNote ? `<div style="color:var(--text-secondary);margin-top:3px">${escJargon(ir.beatNote)}</div>` : ''}
                  </div>
                `;
                  })
                  .join('')}
              </div>
            </details>
          `
          : ''
      }

      <div class="subcard-panel editorial-footer-strip" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div style="font-size:12px;color:var(--text-secondary)">
          <strong>${esc(activeTeamMatchup.nickname)} Side:</strong> ${sfPr
            .slice(0, 3)
            .map(p =>
              p.playerId
                ? `<span class="inline-player-link" role="button" tabindex="0" data-action="open-player-sheet" data-player-id="${esc(p.playerId)}" data-initial-tab="health">${esc(p.name)}</span> (${esc(p.playBadgeLabel)})`
                : `${esc(p.name)} (${esc(p.playBadgeLabel)})`
            )
            .join(' • ')}
        </div>
        <button type="button" class="btn-ghost" data-action="set-season-sub" data-season-sub="health">
          ${iconSvg('heartPulse', 13)}
          <span>Full ${esc(activeTeamMatchup.nickname)} Health</span>
        </button>
      </div>
    </section>

    ${renderMatchupTeamStatsComparison(appData, matchupStatsUnit)}

    ${(() => {
      const seenCoachJargon = new Set();
      const aiDatePt = um.aiMatchupMeta?.generatedDatePt || um.aiMatchupMeta?.datePt || '';
      const aiSlot = um.aiMatchupMeta?.slot ? ` · ${um.aiMatchupMeta.slot}` : '';
      const isBaselineCoaching = Boolean(!aiDatePt && um.coachingMatchup?.isDeterministicFallback);
      return `
        <section class="card" id="coachingMatchupSection" data-coaching-matchup-card>
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;margin-bottom:6px">
            <div style="min-width:0;flex:1">
              <div class="card-eyebrow">Coaching Matchup</div>
              <h3 class="card-title">${escJargon(um.coachingMatchup?.headline, { maxTerms: 12, maxPlayers: 0, seenKeys: seenCoachJargon })}</h3>
            </div>
            ${
              aiDatePt
                ? `<span class="badge badge-gold mono" data-daily-ai-matchup-badge title="Refreshed daily (${esc(aiDatePt)}${esc(aiSlot)})">Daily AI Brief</span>`
                : isBaselineCoaching
                  ? `<span class="badge mono" data-matchup-baseline-badge title="Verified unit-rank baseline — upgrades automatically when the Daily AI Brief syncs">Stats Preview</span>`
                  : ''
            }
          </div>
          <p class="coaching-thesis-copy">${escJargon(um.coachingMatchup?.summary, { maxTerms: 20, maxPlayers: 0, seenKeys: seenCoachJargon })}</p>
          <ul class="brief-bullets coaching-bullets">
            ${(um.coachingMatchup?.bullets || []).map(b => formatCoachingBulletHtml(b, seenCoachJargon)).join('')}
          </ul>
        </section>
      `;
    })()}

    <section class="card" id="keyMatchupsSection" data-key-matchups-card>
      <h3 class="card-title" style="margin-bottom:8px">Key Matchups</h3>
      <div class="editorial-list key-matchups-list">
        ${
          (um.keyMatchupsMatrix || []).length === 0
            ? `<div class="subcard-panel" style="font-size:12.5px;color:var(--text-secondary)">Syncing live Week ${esc(String(um.week || ''))} ${esc(activeTeamMatchup.nickname)} vs. ${esc(um.oppName || 'Opponent')} player-vs-player trench &amp; skill matchups…</div>`
            : (um.keyMatchupsMatrix || [])
          .map(m => {
            const cardJargonSeen = new Set();
            const cardPlayerSeen = new Set();
            const sfStars = resolveKeyMatchupSfPlayers(m, appData?.roster?.players || []);
            const rawTell = String(m.filmTell || '')
              .replace(/^(?:broadcast\s+tell|film\s+tell|tv\s+tell)\s*:\s*/i, '')
              .trim();
            return `
          <div class="subcard-panel key-matchup-card" data-key-matchup-item>
            ${m.phaseTag ? `<div class="key-matchup-phase mono">${esc(m.phaseTag)}</div>` : ''}
            <div class="key-matchup-head">
              <div class="key-matchup-title-row">
                ${sfStars.length > 0 ? renderAvatarStackHtml(sfStars, 24, 3) : ''}
                <strong class="key-matchup-title">${escJargon(m.unitMatchup, {
                  maxTerms: 10,
                  maxPlayers: 6,
                  seenKeys: cardJargonSeen,
                  seenPlayerIds: cardPlayerSeen
                })}</strong>
              </div>
              <span class="badge ${matchupAdvantageBadgeClass(m.advantage)} mono key-matchup-adv">${esc(m.advantage)}</span>
            </div>
            ${renderKeyMatchupStatStripHtml(m.statComparison)}
            <div class="key-matchup-detail">${escJargon(m.tacticalDetail || '', {
              maxTerms: 16,
              maxPlayers: 8,
              seenKeys: cardJargonSeen,
              seenPlayerIds: cardPlayerSeen
            })}</div>
            ${
              rawTell
                ? `<div class="matchup-film-tell" data-matchup-film-tell>
                    <span class="film-tell-label mono">Broadcast Tell</span>
                    <span>${escJargon(rawTell, {
                      maxTerms: 12,
                      maxPlayers: 6,
                      seenKeys: cardJargonSeen,
                      seenPlayerIds: cardPlayerSeen
                    })}</span>
                  </div>`
                : ''
            }
          </div>
        `;
          })
          .join('')
        }
      </div>
    </section>

    <section class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        <h3 class="card-title">Recent Meetings${um.franchiseHistory?.recentRecord ? ` (${esc(um.franchiseHistory.recentRecord)})` : ''}</h3>
        <a href="${esc(sanitizeExternalUrl(um.franchiseHistory?.pfrQueryUrl, buildPfrHeadToHeadUrl(activeTeamMatchup.abbr, um.oppAbbr)))}" target="_blank" rel="noopener noreferrer" class="source-chip-link">
          <span>PFR Head-to-Head</span>${iconSvg('externalLink', 11)}
        </a>
      </div>
      ${
        (um.franchiseHistory?.recentGames || []).length === 0
          ? `<div class="subcard-panel" style="font-size:12.5px;color:var(--text-secondary)">Full ${esc(activeTeamMatchup.nickname)} vs. ${esc(um.oppName || 'Opponent')} historical game log available via Pro-Football-Reference above.</div>`
          : `<div class="table-scroll">
        <table class="data-table mono">
          <thead><tr><th>Season</th><th>Date</th><th>Site</th><th>Result</th></tr></thead>
          <tbody>
            ${(um.franchiseHistory?.recentGames || [])
              .map(g => {
                const safeBoxUrl = sanitizeExternalUrl(g.boxscoreUrl, null);
                const isTie = Boolean(g.tied || g.result === 'T');
                const outcomeLetter = isTie ? 'T' : g.sfWon ? 'W' : 'L';
                const outcomeColor = isTie ? 'var(--text-secondary)' : g.sfWon ? 'var(--emerald)' : 'var(--crimson)';
                const resInner = `<strong>${outcomeLetter}</strong> ${esc(g.scoreDisplay)}${g.overtime ? ' (OT)' : ''}`;
                return `
              <tr>
                <td>${g.season}</td>
                <td>${esc(g.date)}</td>
                <td>${esc(g.venue)}</td>
                <td style="color:${outcomeColor}">
                  ${
                    safeBoxUrl
                      ? `<a href="${esc(safeBoxUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link" style="color:inherit">${resInner} ${iconSvg('externalLink', 10)}</a>`
                      : resInner
                  }
                </td>
              </tr>
            `;
              })
              .join('')}
          </tbody>
        </table>
      </div>`
      }
    </section>
  `;
  } finally {
    clearOpponentPlayersForInlineLinks();
  }
}

function formatIrCardBadgeAndSubtitle(ir, seasonYear = 2026, { isOpponent = false } = {}) {
  const projRaw =
    typeof ir.projectedReturnWeek === 'number'
      ? `Est. Week ${ir.projectedReturnWeek}`
      : String(ir.projectedReturnWeek || 'TBD').trim();
  const isSeasonEnd = Boolean(ir.isSeasonEnding) || /^out for (?:the )?(?:\d{4} )?season\b/i.test(projRaw);
  const cleanByeNote = isOpponent
    ? String(ir.byeWeekNote || '')
        .replace(/\b(?:[A-Z]{2,3}\s+)?Bye\s+Week\s+\d+\s*[•·-]\s*/gi, '')
        .replace(/Excludes\s+[A-Z]{2,3}\s+Week\s+\d+\s+Bye\s+under\s+/gi, '')
        .trim()
    : String(ir.byeWeekNote || '').trim();

  if (isSeasonEnd) {
    return {
      badgeClass: 'badge-danger',
      badgeText: `Out for ${seasonYear} Season`,
      subtitleHtml: `${esc(ir.status || 'Season-Ending IR')} • ${esc(cleanByeNote || `Ineligible to return in ${seasonYear}`)}`
    };
  }

  if (ir.isPracticeWindowOpen) {
    const badgeLabel = /^est\.|^week\s/i.test(projRaw) ? projRaw : `Est. Return: ${projRaw}`;
    return {
      badgeClass: 'badge-positive',
      badgeText: badgeLabel,
      subtitleHtml: `${esc(ir.status || 'IR — 21-Day Window Open')}${
        ir.earliestEligibleWeek ? ` • Earliest Eligible: Wk ${ir.earliestEligibleWeek}` : ''
      }${cleanByeNote ? ` (${esc(cleanByeNote)})` : ''}`
    };
  }

  if (!ir.earliestEligibleWeek) {
    return {
      badgeClass: 'badge-neutral',
      badgeText: projRaw,
      subtitleHtml: `${esc(ir.status || 'Reserve')}${cleanByeNote ? ` • ${esc(cleanByeNote)}` : ''}`
    };
  }

  const isTbd = /^tbd\b/i.test(projRaw);
  const badgeText = isTbd
    ? projRaw
    : /^est\.|^week\s/i.test(projRaw)
      ? projRaw
      : `Est. Return: ${projRaw}`;

  const ranking = ir.irRanking && typeof ir.irRanking === 'object' ? ir.irRanking : null;
  let returnOddsInlineHtml = '';
  if (ranking && Number.isFinite(Number(ranking.returnSlotProbabilityPct))) {
    const pct = Math.round(Number(ranking.returnSlotProbabilityPct));
    const isUncertain = ranking.tier >= 3 || pct < 42;
    const tagSuffix =
      pct === 0
        ? 'No Slots'
        : isUncertain
          ? 'Uncertain'
          : ranking.expectedReturnLabel && ranking.expectedReturnLabel !== 'TBD'
            ? ranking.expectedReturnLabel
            : '';
    const titleAttr = ranking.shortRationale ? ` title="${esc(ranking.shortRationale)}"` : '';
    returnOddsInlineHtml = ` • <span class="ir-return-odds-inline mono${isUncertain ? ' is-uncertain' : ''}" data-ir-return-odds="${pct}"${titleAttr}>Return Odds: ~${pct}%${tagSuffix ? ` (${esc(tagSuffix)})` : ''}</span>`;
  }

  return {
    badgeClass: isTbd ? 'badge-neutral' : 'badge-gold',
    badgeText,
    subtitleHtml: `${esc(ir.status || 'Injured Reserve')} • Earliest Eligible: Wk ${ir.earliestEligibleWeek}${
      cleanByeNote ? ` (${esc(cleanByeNote)})` : ''
    }${returnOddsInlineHtml}`
  };
}

function formatShortIrReturnDate(iso = '') {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(String(iso))) return '';
  const dt = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return String(iso).slice(0, 10);
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function renderTeamHealthAndIr(appData, userPrefs = null, reportersById = null, { expandedHealthPlayerIds = null } = {}) {
  const h = appData?.health || {};
  const scheduleModel = resolveCompleteScheduleModel(appData);
  const irAllotment = computeIrReturnAllotmentSummary(h, scheduleModel);
  const rankedIrTracker = rankIrTrackerEntries(h.irAndReserveTracker || [], {
    currentWeek: h.week || appData?.meta?.currentWeek || 1,
    seasonYear: appData?.meta?.seasonYear || 2026,
    remainingRegularSlots: irAllotment.remainingRegularSeason,
    remainingCombinedSlots: irAllotment.remainingCombined,
    isEliminated: Boolean(irAllotment.isEliminatedRegularSeason || irAllotment.isPostseasonEliminated),
    isInPostseason: Boolean(irAllotment.isInPostseason),
    rosterPlayers: Array.isArray(appData?.roster?.players) ? appData.roster.players : [],
    irReturnHistory: irAllotment.history,
    aiOutlook: h.irReturnOutlook || null
  });
  const sfGameDay = resolveTeamGameDayModel(appData, { is49ers: true });
  const postGameInjuryModel = !sfGameDay?.isActive ? resolveTeamPostGameInjuryModel(appData) : null;
  const rawSfReport = sfGameDay?.isActive
    ? h._preGamePracticeReport || h.practiceReport || []
    : h.practiceReport || [];
  const sfActive53 = (appData?.roster?.players || []).filter(p => !p.rosterBucket || p.rosterBucket === 'active');
  const sfReport = sfGameDay?.isActive
    ? resolveGameDayInjuryRows(rawSfReport, sfGameDay, { activeRosterPlayers: sfActive53 }).filter(
        r => !(r?.rosterBucket === 'ir' && !r?.isRecentIrPlacement && Number(r?.playProbabilityPct ?? 0) === 0)
      )
    : rawSfReport;

  const injuryNewsEntries = buildTeamInjuryNewsFeed(appData, {
    userPrefs,
    reportersById,
    injuryRowsOverride: sfReport
  });
  const injuryNewsByPlayerId = new Map();
  for (const entry of injuryNewsEntries) {
    if (entry?.playerId && entry?.topItem) {
      injuryNewsByPlayerId.set(String(entry.playerId), entry);
    }
  }
  const directPosts = Array.isArray(appData?.news?.rawStream) ? appData.news.rawStream : [];
  const expandedSet = expandedHealthPlayerIds instanceof Set ? expandedHealthPlayerIds : new Set();
  const healthTrendSvgHtml = renderHealthAvailabilityTrendSvg(appData);

  const activeTeamH = getActiveTeamConfig();
  const irReturnsDisclosureHtml = `
      <details class="ir-returns-disclosure" data-ir-returns-details>
        <summary class="ir-returns-summary">
          <span class="ir-returns-summary-title mono">IR Return Slots: ${esc(irAllotment.summaryLabel)}</span>
          <span class="ir-returns-summary-caret" aria-hidden="true">▾</span>
        </summary>
        <div class="ir-returns-body">
          <div class="ir-returns-rule-note">${esc(irAllotment.ruleCaption)} List ranked by projected return timeline, eligibility &amp; return-slot odds.</div>
          ${
            irAllotment.history.length > 0
              ? `<div class="ir-returns-list">
                  ${irAllotment.history
                    .map((ev, idx) => {
                      const matched =
                        ev.playerId
                          ? { id: ev.playerId, position: ev.pos }
                          : lookupRosterPlayerByName(ev.player, appData?.roster?.players || []);
                      const pid = matched?.id || '';
                      const pos = ev.pos || matched?.position || '';
                      const dtStr = formatShortIrReturnDate(ev.date);
                      const statusTag =
                        ev.status === 'activated'
                          ? 'Activated'
                          : ev.status === 'cutdown_dfr'
                            ? 'Cutdown DFR'
                            : '21d Window';
                      const listTag = ev.list === 'NFI' ? ' · NFI' : '';
                      const phaseTag = ev.phase === 'postseason' ? ' · Playoffs' : '';
                      const nameHtml = pid
                        ? `<button type="button" class="inline-player-link ir-return-player-btn" data-action="open-player-sheet" data-player-id="${esc(pid)}" data-initial-tab="health">${esc(ev.player)}</button>`
                        : `<strong>${esc(ev.player)}</strong>`;
                      return `
                        <div class="ir-return-row">
                          <span class="ir-return-idx mono">#${idx + 1}</span>
                          <span class="ir-return-name">${nameHtml}${pos ? ` <span class="ir-return-pos">${esc(pos)}</span>` : ''}</span>
                          <span class="ir-return-meta mono">${esc(statusTag)}${esc(listTag)}${esc(phaseTag)}${dtStr ? ` · ${esc(dtStr)}` : ''}</span>
                        </div>
                      `;
                    })
                    .join('')}
                </div>`
              : `<div class="ir-returns-empty">No regular-season or postseason IR/NFI return designations used yet.</div>`
          }
        </div>
      </details>
    `;

  return `
    ${renderGameDayRosterCard(sfGameDay, {
      is49ers: true,
      asSubcard: false,
      teamName: activeTeamH.nickname,
      teamAbbr: activeTeamH.abbr,
      teamLogoUrl: appData?.scheduleMatchup?.upcomingMatchup?.sfLogoUrl
    })}

    ${renderPostGameInjuryReportCard(postGameInjuryModel, {
      teamName: activeTeamH.nickname,
      teamAbbr: activeTeamH.abbr,
      teamLogoUrl: appData?.scheduleMatchup?.upcomingMatchup?.sfLogoUrl
    })}

    <section class="card" id="weeklyInjuryReportCard">
      <div class="card-header">
        <div class="card-header-left">
          <div class="card-icon-badge" aria-hidden="true">${iconSvg('heartPulse', 18)}</div>
          <div class="card-title-group">
            <h2 class="card-title">${h.week ? `Week ${esc(String(h.week))} ` : 'Weekly '}Injury Report</h2>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <a href="${esc(h.sourceUrl || activeTeamH.clubInjuryUrl)}" target="_blank" rel="noopener noreferrer" class="source-chip-link">
            <span>${esc(activeTeamH.clubDomain)}</span>${iconSvg('externalLink', 11)}
          </a>
        </div>
      </div>

      ${healthTrendSvgHtml}

      <div class="table-scroll health-table-scroll" data-health-table="sf">
        <table class="data-table sticky-col-table narrow-health-table">
          <thead>
            <tr>
              <th class="sticky-first-col">Player</th>
              <th>Injury</th>
              ${(() => {
                const sfDayCols = resolvePracticeDayColumnLabels(
                  appData?.scheduleMatchup?.upcomingMatchup?.kickoffIso ||
                    appData?.scheduleMatchup?.upcomingMatchup?.dateIso ||
                    ''
                );
                return `<th class="mono" data-practice-day-header title="${esc(sfDayCols.full.join(' / '))} practice participation">${esc(sfDayCols.headerText)}</th>`;
              })()}
              <th>Play Likelihood</th>
            </tr>
          </thead>
          <tbody>
            ${
              sfReport.length > 0
                ? sfReport
                    .map(p => {
                      const snapWeek = Number(userPrefs?.deltaSnapshots?.healthWeek || 0);
                      const curHealthWeek = Number(h.week || 0);
                      const snapMatchesWeek = !curHealthWeek || !snapWeek || snapWeek === curHealthWeek;
                      const healthSnapMap =
                        snapMatchesWeek && !h.gameDayRoster?.isActive
                          ? userPrefs?.deltaSnapshots?.healthByPlayer || {}
                          : {};
                      const delta = computePracticeTrajectoryDelta(p, healthSnapMap[String(p.playerId)] || null);
                      const trajArrowHtml = delta
                        ? ` <span class="delta-chip ${delta.tone} mono" data-health-delta title="${esc(delta.tooltipLabel || delta.displayLabel)}">${esc(delta.compactLabel || delta.displayLabel)}</span>`
                        : '';
                      const isIrRow =
                        p.rosterBucket === 'ir' ||
                        Boolean(p.isIrReturnWindow) ||
                        Boolean(p.isRecentIrPlacement);
                      const irNameTagHtml = isIrRow
                        ? ' <span class="badge badge-danger mono ir-inline-tag" data-ir-name-tag>IR</span>'
                        : '';
                      const pidStr = String(p.playerId || '');
                      const newsEntry = pidStr ? injuryNewsByPlayerId.get(pidStr) || null : null;
                      const isNewsOpen = Boolean(newsEntry && expandedSet.has(pidStr));
                      const expandBtnHtml = newsEntry
                        ? `<button type="button" class="health-row-news-btn ${isNewsOpen ? 'is-open' : ''}"
                                   data-action="toggle-health-row-news" data-player-id="${esc(pidStr)}"
                                   aria-expanded="${isNewsOpen ? 'true' : 'false'}"
                                   title="${isNewsOpen ? 'Hide latest beat injury update' : 'Show latest beat injury update'}">
                             ${iconSvg(isNewsOpen ? 'chevronUp' : 'chevronDown', 12)}
                           </button>`
                        : '';
                      const expandedSubRowHtml =
                        newsEntry && isNewsOpen
                          ? `
                            <tr class="health-inline-news-row" data-health-inline-news-for="${esc(pidStr)}">
                              <td colspan="4" class="health-inline-news-cell">
                                ${renderInjuryNewsItemCardHtml(newsEntry.topItem, {
                                  playerName: p.name,
                                  directPosts,
                                  excludePlayerId: p.playerId,
                                  rosterPlayers: appData?.roster?.players || [],
                                  outerClassName: 'health-injury-news-card is-inline-expanded',
                                  readKeysSet: new Set(Array.isArray(userPrefs?.readItemKeys) ? userPrefs.readItemKeys : [])
                                })}
                              </td>
                            </tr>
                          `
                          : '';
                      return `
              <tr class="health-report-row ${isNewsOpen ? 'has-news-open' : ''}" style="cursor:pointer" data-action="open-player-sheet" data-player-id="${esc(p.playerId)}" data-initial-tab="health">
                <td class="sticky-first-col">
                  <div class="sticky-player-cell">
                    ${renderPlayerAvatarHtml(p, 26)}
                    <div class="sticky-player-meta">
                      <div class="sticky-player-name"><strong class="sticky-player-name-text">${esc(p.name)}</strong>${irNameTagHtml}</div>
                      <div class="sticky-player-sub">${esc(p.position)}${p.jersey != null ? ` #${p.jersey}` : ''}${p.isIrReturnWindow ? ' • IR 21d' : ''}</div>
                    </div>
                  </div>
                </td>
                <td>${esc(p.injuryType)}</td>
                <td class="mono">${renderPracticePipsHtml(p, { kickoffIso: appData?.scheduleMatchup?.upcomingMatchup?.kickoffIso || appData?.scheduleMatchup?.upcomingMatchup?.dateIso || '' })}</td>
                <td>
                  <div class="health-play-cell">
                    <span><span class="badge ${playProbBadgeClass(p.playProbabilityPct, p)} mono">${esc(formatCompactPlayBadge(p.playBadgeLabel))}</span>${trajArrowHtml}</span>
                    ${expandBtnHtml}
                  </div>
                </td>
              </tr>
              ${expandedSubRowHtml}
            `;
                    })
                    .join('')
                : `<tr data-health-empty-row><td colspan="4" style="padding:14px 12px;color:var(--text-muted);font-size:12.5px">No active-roster injuries currently reported${h.week ? ` for Week ${esc(String(h.week))}` : ''} — updates automatically once the official practice report or beat injury news posts.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      ${renderPracticePipsKeyHtml(sfReport, { hasEstimatedSlots: hasAnyEstimatedPracticeSlot(sfReport) })}
    </section>

    <section class="card" id="injuredReserveCard">
      <div class="card-header" style="margin-bottom:6px">
        <div class="card-title-group">
          <h3 class="card-title">Injured Reserve (${rankedIrTracker.length})</h3>
        </div>
        <span class="badge badge-gold mono" data-ir-returns-badge title="${esc(irAllotment.summaryLabel)}">${jargonTerm('IR', 'ir')} Returns Left: ${esc(irAllotment.badgeLabel)}</span>
      </div>
      ${irReturnsDisclosureHtml}
      <div class="editorial-list ir-tracker-list">
        ${rankedIrTracker
          .map(ir => {
            const meta = formatIrCardBadgeAndSubtitle(ir, appData?.meta?.seasonYear || 2026);
            const showInj =
              ir.injuryType &&
              ir.injuryType.toLowerCase() !== String(ir.status || '').toLowerCase() &&
              ir.injuryType !== 'Undisclosed';
            const hasIrPrac =
              Boolean(ir.isPracticeWindowOpen) &&
              ((ir.wed && ir.wed !== '-') || (ir.thu && ir.thu !== '-') || (ir.fri && ir.fri !== '-'));
            const irProgressHtml = renderIrProgressTrackerHtml(
              ir,
              h.week || appData?.meta?.currentWeek || 1,
              appData?.scheduleMatchup?.schedule || [],
              h.byeWeek || null
            );
            return `
          <div class="subcard-panel" style="cursor:pointer"
               data-action="open-player-sheet" data-player-id="${esc(ir.playerId)}" data-initial-tab="health">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div style="display:flex;align-items:center;gap:8px;min-width:0">
                ${renderPlayerAvatarHtml(ir, 34, { showJerseyBadge: ir.jersey != null })}
                <strong>${esc(ir.name)} <span style="color:var(--gold-bright)">(${esc(ir.position)}${showInj ? ` • ${esc(ir.injuryType)}` : ''})</span></strong>
              </div>
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
                <span class="badge ${meta.badgeClass} mono">${esc(meta.badgeText)}</span>
                ${
                  !sfGameDay?.isActive && Number(ir.playProbabilityPct) > 0 && ir.playBadgeLabel
                    ? `<span class="badge ${playProbBadgeClass(ir.playProbabilityPct)} mono" data-ir-play-badge>${esc(formatCompactPlayBadge(ir.playBadgeLabel))}</span>`
                    : ''
                }
              </div>
            </div>
            ${irProgressHtml}
            <div style="font-size:11.5px;color:var(--text-muted);margin-top:3px">
              ${meta.subtitleHtml}${
                hasIrPrac
                  ? ` <span class="mono" style="color:var(--text-primary)">• ${renderPracticePipsHtml(ir, { kickoffIso: appData?.scheduleMatchup?.upcomingMatchup?.kickoffIso || appData?.scheduleMatchup?.upcomingMatchup?.dateIso || '' })}</span>`
                  : ''
              }
            </div>
            ${ir.beatNote ? `<div style="font-size:12px;color:var(--text-secondary);margin-top:4px">${escJargon(ir.beatNote, { excludePlayerId: ir.playerId })}</div>` : ''}
          </div>
        `;
          })
          .join('')}
      </div>
    </section>
  `;
}

const COMPACT_STAT_LABELS = {
  total_off_epa_game: 'Total Offensive EPA / Gm',
  passing_epa_game: 'Passing EPA / Game',
  passing_cpoe: 'Completion CPOE',
  rushing_epa_game: 'Rushing EPA / Game',
  yards_per_pass_att: 'Net Yards / Pass Att',
  sack_rate_allowed: 'Sacks Allowed Rate',
  explosive_plays_game: 'Explosive Plays / Game',
  rush_yds_game: 'Rushing Yards / Game',
  def_sacks_game: 'Defensive Sacks / Game',
  def_tfl_game: 'Tackles For Loss (TFL) / Gm',
  def_takeaways_game: 'Def. Takeaways / Game'
};

function renderTeamStatsRowsHtml(rows = []) {
  return rows
    .map(r => {
      const metricLabel = COMPACT_STAT_LABELS[r.key] || r.label;
      return `
        <tr>
          <td><strong>${escJargon(metricLabel)}</strong></td>
          <td class="mono num-col"><strong>${esc(r.displayValue)}</strong></td>
          <td class="rank-col">${renderTeamRankTriggerHtml(r.rank, r.key, { showMeter: true })}</td>
          <td class="mono num-col" style="color:var(--text-muted)">${esc(r.leagueAvgDisplay)}</td>
        </tr>
      `;
    })
    .join('');
}

function renderTeamPlayersStatsSubView(
  appData,
  { teamPlayersCat = 'rec', teamPlayersSortKey = '', teamPlayersSortDir = 'desc', statsInlineTabsHtml = '' } = {}
) {
  const players = appData?.roster?.players || [];
  const seasonYr = Number(appData?.meta?.seasonYear) || 2026;
  const activeTeam = getActiveTeamConfig();
  const model = buildTeamPlayerStatsModel(players, {
    category: teamPlayersCat,
    sortKey: teamPlayersSortKey,
    sortDir: teamPlayersSortDir
  });

  const catChipsHtml = TEAM_PLAYER_STATS_CATEGORIES.map(
    c => `
      <button type="button" role="tab" aria-selected="${model.category === c.key ? 'true' : 'false'}"
              class="pill-btn ${model.category === c.key ? 'active' : ''}"
              data-action="set-team-players-cat" data-players-cat="${c.key}">${esc(c.label)}</button>
    `
  ).join('');

  return `
    <section class="card team-stats-card" id="teamPlayerStatsCard" data-team-players-view="${esc(model.category)}">
      ${statsInlineTabsHtml}
      <div class="card-header team-stats-header">
        <div class="card-header-left">
          <div class="card-icon-badge compact" aria-hidden="true">${iconSvg('football', 15)}</div>
          <div class="card-title-group">
            <h2 class="card-title">${esc(String(seasonYr))} ${esc(activeTeam.nickname)} Player Stats</h2>
          </div>
        </div>
      </div>

      <div class="pill-bar compact-chip-row" role="tablist" aria-label="Player Stat Category" style="margin-bottom:8px">
        ${catChipsHtml}
      </div>

      ${
        model.rows.length === 0
          ? `<div class="subcard-panel" style="font-size:12.5px;color:var(--text-muted)">No ${esc(String(seasonYr))} regular-season stats recorded in this category yet.</div>`
          : `
        <div class="table-scroll">
          <table class="data-table sticky-col-table team-players-table mono">
            <thead>
              <tr>
                <th class="sticky-col" style="font-family:var(--font-sans)">Player</th>
                ${model.cols
                  .map(c => {
                    const isSorted = c.numeric && model.sortKey === c.key;
                    const arrow = isSorted ? (model.sortDir === 'desc' ? ' ↓' : ' ↑') : '';
                    return c.numeric
                      ? `<th class="num-col sortable-th ${isSorted ? 'is-sorted' : ''}" role="button" tabindex="0" data-action="set-team-players-sort" data-sort-key="${esc(c.key)}">${esc(c.label)}${arrow}</th>`
                      : `<th class="num-col">${esc(c.label)}</th>`;
                  })
                  .join('')}
              </tr>
            </thead>
            <tbody>
              ${model.rows
                .map(
                  r => `
                <tr>
                  <td class="sticky-col" style="font-family:var(--font-sans)">
                    <span class="inline-player-link" role="button" tabindex="0"
                          data-action="open-player-sheet" data-player-id="${esc(r.id)}" data-initial-tab="stats">${esc(r.name)}</span>
                    <span class="team-players-pos">${esc(r.position)}</span>
                  </td>
                  ${model.cols
                    .map(c => {
                      const disp = r[`${c.key}Disp`] ?? r[c.key] ?? '—';
                      const isSorted = model.sortKey === c.key;
                      let toneCls = '';
                      if (c.key === 'epa') {
                        toneCls =
                          r.epaTone === 'pos'
                            ? 'val-pos team-players-tone'
                            : r.epaTone === 'neg'
                              ? 'val-neg team-players-tone'
                              : '';
                      } else if (c.key === 'sacks') {
                        toneCls = r.sacksTone === 'pos' ? 'val-pos team-players-tone' : '';
                      }
                      return `<td class="num-col ${isSorted ? 'is-sorted-cell' : ''} ${toneCls}">${esc(String(disp))}</td>`;
                    })
                    .join('')}
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
      }
    </section>
  `;
}

function renderWeeklySnapMatrixSubView(appData, { snapMatrixUnit = 'offense', statsInlineTabsHtml = '' } = {}) {
  const players = appData?.roster?.players || [];
  const activeTeam = getActiveTeamConfig();
  const model = buildWeeklySnapMatrixModel(players, {
    unit: snapMatrixUnit,
    maxWeeks: 22,
    teamAbbr: activeTeam.abbr,
    schedule: appData?.scheduleMatchup?.schedule || [],
    playedPlayerIds: appData?._livePlayedPlayerIds || null,
    dnpPlayerIds: appData?._liveDnpPlayerIds || null
  });

  const heatClass = pct => {
    if (pct === null || pct === undefined) return 'snap-heat-empty';
    if (pct >= 85) return 'snap-heat-high';
    if (pct >= 60) return 'snap-heat-med';
    if (pct >= 30) return 'snap-heat-rot';
    return 'snap-heat-low';
  };

  return `
    <section class="card team-stats-card" id="weeklySnapMatrixCard" data-snap-matrix-unit="${esc(model.unit)}">
      ${statsInlineTabsHtml}
      <div class="card-header team-stats-header">
        <div class="card-header-left">
          <div class="card-icon-badge compact" aria-hidden="true">${iconSvg('layers', 15)}</div>
          <div class="card-title-group">
            <h2 class="card-title">${esc(activeTeam.nickname)} Weekly Snap Matrix</h2>
          </div>
        </div>
      </div>

      <div class="pill-bar compact-chip-row" role="tablist" aria-label="Snap Matrix Unit" style="margin-bottom:8px">
        <button type="button" role="tab" aria-selected="${model.unit === 'offense'}" class="pill-btn ${model.unit === 'offense' ? 'active' : ''}" data-action="set-snap-matrix-unit" data-snap-unit="offense">Offense</button>
        <button type="button" role="tab" aria-selected="${model.unit === 'defense'}" class="pill-btn ${model.unit === 'defense' ? 'active' : ''}" data-action="set-snap-matrix-unit" data-snap-unit="defense">Defense</button>
      </div>

      ${
        model.rows.length === 0 || model.weeks.length === 0
          ? `<div class="subcard-panel" style="font-size:12.5px;color:var(--text-muted)">Weekly snap counts populate automatically once regular-season games are logged.</div>`
          : `
        <div class="table-scroll" data-scroll-anchor="right">
          <table class="data-table sticky-col-table snap-matrix-table mono">
            <thead>
              <tr>
                <th class="sticky-col" style="font-family:var(--font-sans)">Player • Avg</th>
                ${model.weeks.map(wk => `<th class="num-col snap-wk-th">W${wk}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${model.rows
                .map(r => {
                  const deltaCls =
                    r.deltaTone === 'up'
                      ? 'badge-positive'
                      : r.deltaTone === 'down'
                        ? 'badge-danger'
                        : 'badge-neutral';
                  return `
                    <tr>
                      <td class="sticky-col" style="font-family:var(--font-sans)">
                        <div class="snap-player-cell">
                          <div class="snap-player-name-wrap">
                            <span class="inline-player-link" role="button" tabindex="0"
                                  data-action="open-player-sheet" data-player-id="${esc(r.id)}" data-initial-tab="stats">${esc(r.name)}</span>
                            <span class="snap-player-meta mono">${esc(r.position)} · ${r.seasonAvg}%</span>
                          </div>
                          ${r.deltaLabel ? `<span class="badge ${deltaCls} mono snap-delta-pill">${esc(r.deltaLabel)}</span>` : ''}
                        </div>
                      </td>
                      ${r.weekCells
                        .map(wc => {
                          if (wc.isPending) {
                            return `
                        <td class="num-col snap-cell-td">
                          <span class="snap-heat-pill snap-heat-pending" data-snap-pending="true" title="Week ${wc.wk} snap counts pending post-game sync">TBD</span>
                        </td>
                      `;
                          }
                          return `
                        <td class="num-col snap-cell-td">
                          <span class="snap-heat-pill ${heatClass(wc.pct)}">${wc.pct !== null ? `${wc.pct}%` : '—'}</span>
                        </td>
                      `;
                        })
                        .join('')}
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
        <div class="snap-matrix-legend">
          <span>← Swipe for W1 • Col 1 frozen</span>
          <span>${
            Array.isArray(model.pendingWeeks) && model.pendingWeeks.length > 0
              ? `${model.pendingWeeks.map(w => `W${w}`).join('/')} TBD (snaps pending) · `
              : ''
          }Green ≥85% · Gold ≥60%</span>
        </div>
      `
      }
    </section>
  `;
}

function renderTeamStatsAndPower(
  appData,
  userPrefs = null,
  {
    statsSubMode = 'ranks',
    teamStatsUnit = 'offense',
    statsQuadrantMode = 'epa',
    statsQuadrantTeam = '',
    teamPlayersCat = 'rec',
    teamPlayersSortKey = '',
    teamPlayersSortDir = 'desc',
    snapMatrixUnit = 'offense'
  } = {}
) {
  const effectiveStatsSub = ['ranks', 'players', 'snaps'].includes(statsSubMode) ? statsSubMode : 'ranks';
  const statsInlineTabsHtml = `
    <div class="inline-underline-tabs stats-inline-tabs" data-stats-sub-switcher role="tablist" aria-label="Team Stats Views">
      <button type="button" role="tab" aria-selected="${effectiveStatsSub === 'ranks' ? 'true' : 'false'}"
              class="inline-tab-btn ${effectiveStatsSub === 'ranks' ? 'active' : ''}"
              data-action="set-stats-sub" data-stats-sub="ranks">
        <span>Team Ranks</span>
      </button>
      <button type="button" role="tab" aria-selected="${effectiveStatsSub === 'players' ? 'true' : 'false'}"
              class="inline-tab-btn ${effectiveStatsSub === 'players' ? 'active' : ''}"
              data-action="set-stats-sub" data-stats-sub="players">
        <span>Players</span>
      </button>
      <button type="button" role="tab" aria-selected="${effectiveStatsSub === 'snaps' ? 'true' : 'false'}"
              class="inline-tab-btn ${effectiveStatsSub === 'snaps' ? 'active' : ''}"
              data-action="set-stats-sub" data-stats-sub="snaps">
        <span>Snap Trends</span>
      </button>
    </div>
  `;

  if (effectiveStatsSub === 'players') {
    return renderTeamPlayersStatsSubView(appData, {
      teamPlayersCat,
      teamPlayersSortKey,
      teamPlayersSortDir,
      statsInlineTabsHtml
    });
  }
  if (effectiveStatsSub === 'snaps') {
    return renderWeeklySnapMatrixSubView(appData, { snapMatrixUnit, statsInlineTabsHtml });
  }

  const ts = appData?.scheduleMatchup?.teamStats;
  const units = ts?.units || [];
  const ranks = appData?.scheduleMatchup?.teamStatRankings || [];
  const statSnaps = userPrefs?.deltaSnapshots?.statsByKey || {};
  const oppFullName = appData?.scheduleMatchup?.upcomingMatchup?.oppName || '';
  const oppShort = oppFullName ? oppFullName.trim().split(/\s+/).pop() : null;
  const pwr = resolveConsistentPowerRankings(
    appData?.scheduleMatchup?.powerRankings || {},
    appData?.scheduleMatchup?.schedule || [],
    {
      currentWeek: appData?.meta?.currentWeek || null,
      sfRecord: appData?.meta?.teamRecord || null,
      oppShortName: oppShort
    }
  );
  const activeTeamStats = getActiveTeamConfig();
  const seasonYear = Number(appData?.meta?.seasonYear) || 2026;
  const activeUnit = units.find(u => u.id === teamStatsUnit) || units[0] || null;

  const unitSummaryStripHtml =
    units.length > 0
      ? `
        <div class="stats-unit-summary-strip" role="tablist" aria-label="Team Stat Units" data-team-stats-unit-bar>
          ${units
            .map(u => {
              const isSel = u.id === activeUnit?.id;
              const rNum = Number(u.overall?.rank || 16);
              return `
                <button type="button" role="tab" aria-selected="${isSel ? 'true' : 'false'}"
                        class="stats-unit-pill ${isSel ? 'active' : ''}"
                        data-action="set-team-stats-unit" data-unit-id="${esc(u.id)}">
                  <span class="stats-unit-pill-lbl">${esc(u.shortLabel)}</span>
                  <span class="badge ${rankBadgeClass(rNum)} mono stats-unit-pill-rank">#${rNum}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      `
      : '';

  const singleUnitCardHtml = activeUnit
    ? (() => {
        const u = activeUnit;
        const expandedCount = (u.expandedGroups || []).reduce((acc, g) => acc + (g.rows?.length || 0), 0);
        const overallDisp = String(u.overall?.displayValue || '—').replace(/\s*idx\b/gi, '%');
        const overallAvgDisp = String(u.overall?.leagueAvgDisplay || '50.0%').replace(/\s*idx\b/gi, '%');
        return `
        <section class="card team-stats-card" id="teamStatsRankingsCard" data-team-stats-unit="${esc(u.id)}">
          ${statsInlineTabsHtml}
          ${unitSummaryStripHtml}

          <div class="table-scroll">
            <table class="data-table team-stats-table">
              <thead>
                <tr>
                  <th>Metric</th>
                  <th class="mono num-col">${esc(activeTeamStats.nickname)}</th>
                  <th class="mono rank-col">Rank</th>
                  <th class="mono num-col">NFL Avg</th>
                </tr>
                <tr class="unit-overall-banner overall-stat-row" data-overall-unit="${esc(u.id)}">
                  <td>
                    <div class="unit-overall-inline">
                      <span class="unit-overall-heading">${esc(u.shortLabel)} Overall</span>
                      <span class="unit-overall-sub mono overall-how-wrap">${jargonTerm('Composite Score', u.jargonKey)}</span>
                    </div>
                  </td>
                  <td class="mono num-col overall-val-cell" data-overall-col="sf-val"><strong>${esc(overallDisp)}</strong></td>
                  <td class="rank-col overall-rank-cell" data-overall-col="sf-rank">
                    <div class="unit-overall-right">
                      ${renderTeamRankTriggerHtml(u.overall?.rank || 16, u.overall?.key, { showMeter: true, large: true })}
                      ${(() => {
                        const unitDelta = formatRankDeltaCue(u.overall?.rank, statSnaps[u.overall?.key]?.rank);
                        return unitDelta
                          ? `<span class="delta-chip ${unitDelta.tone} mono" data-stat-delta>${esc(unitDelta.text)}</span>`
                          : '';
                      })()}
                    </div>
                  </td>
                  <td class="mono num-col overall-val-cell overall-avg-cell" data-overall-col="nfl-avg">${esc(overallAvgDisp)}</td>
                </tr>
              </thead>
              <tbody>
                ${renderTeamStatsRowsHtml(u.coreRows || [])}
              </tbody>
            </table>
          </div>

          ${
            expandedCount > 0
              ? `
            <details class="stats-expand-details" data-stats-expander="${esc(u.id)}">
              <summary class="stats-expand-summary">
                <span>More ${esc(u.shortLabel)} Metrics (${expandedCount})</span>
                <span class="mono stats-expand-hint">▾</span>
              </summary>
              <div class="stats-expand-body">
                ${(u.expandedGroups || [])
                  .map(
                    grp => `
                  <div class="stats-subgroup-block">
                    <div class="sub-label stats-subgroup-title">${esc(grp.groupTitle)}</div>
                    <div class="table-scroll">
                      <table class="data-table team-stats-table">
                        <tbody>
                          ${renderTeamStatsRowsHtml(grp.rows || [])}
                        </tbody>
                      </table>
                    </div>
                  </div>
                `
                  )
                  .join('')}
              </div>
            </details>
          `
              : ''
          }

          <div class="quiet-source-footer mono">Data: nflverse ${seasonYear} · Official NFL Benchmarks</div>
        </section>
      `;
      })()
    : `
    <section class="card team-stats-card" id="teamStatsRankingsCard">
      ${statsInlineTabsHtml}
      <div class="table-scroll">
        <table class="data-table team-stats-table">
          <thead>
            <tr>
              <th>Metric</th>
              <th class="mono num-col">${esc(activeTeamStats.nickname)}</th>
              <th class="mono rank-col">Rank</th>
              <th class="mono num-col">NFL Avg</th>
            </tr>
          </thead>
          <tbody>
            ${renderTeamStatsRowsHtml(ranks)}
          </tbody>
        </table>
      </div>
      <div class="quiet-source-footer mono">Data: nflverse ${seasonYear} · Official NFL Benchmarks</div>
    </section>
  `;

  const quadrantSvgHtml = renderLeagueEpaQuadrantSvg(appData, {
    mode: statsQuadrantMode,
    selectedTeamAbbr: statsQuadrantTeam
  });
  const quadrantCardHtml = quadrantSvgHtml
    ? `<section class="card" id="leagueEpaQuadrantCard">${quadrantSvgHtml}</section>`
    : '';
  const powerTrackHtml = renderPowerRankingsTrackHtml(pwr);

  return `
    ${singleUnitCardHtml}

    ${quadrantCardHtml}

    <section class="card" id="powerRankingsCard">
      <div class="card-header">
        <div class="card-title-group">
          <h2 class="card-title">Power Rankings</h2>
        </div>
        ${
          pwr.consensusRank != null
            ? (() => {
                const cDelta = formatRankDeltaCue(pwr.consensusRank, pwr.previousRank);
                return `<span class="badge badge-positive mono" style="font-size:13px">#${pwr.consensusRank} Consensus${cDelta ? ` <span class="delta-chip ${cDelta.tone}">${esc(cDelta.text)}</span>` : ''}</span>`;
              })()
            : `<span class="badge badge-gold mono" style="font-size:12px">Updating</span>`
        }
      </div>

      ${powerTrackHtml}

      <p style="margin:0 0 10px;font-size:13px;color:var(--text-secondary)">${escJargon(pwr.synthesizedTakeaway)}</p>

      <div class="editorial-list power-sources-list">
        ${
          (pwr.sources || []).length > 0
            ? (pwr.sources || [])
                .map(s => {
                  const sDelta = formatRankDeltaCue(s.rank, s.previousRank, s.delta);
                  return `
          <div class="subcard-panel" data-power-source="${esc(s.id || '')}" data-power-rank="${s.rank}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:3px">
              ${
                sanitizeExternalUrl(s.url, null)
                  ? `<a href="${esc(sanitizeExternalUrl(s.url))}" target="_blank" rel="noopener noreferrer" class="ext-link"><strong>${esc(s.outlet)}</strong> ${iconSvg('externalLink', 11)}</a>`
                  : `<strong>${esc(s.outlet)}</strong>`
              }
              <span style="display:inline-flex;align-items:center;gap:5px;flex-shrink:0">
                ${sDelta ? `<span class="delta-chip ${sDelta.tone} mono">${esc(sDelta.text)}</span>` : ''}
                <span class="badge badge-gold mono">#${s.rank}</span>
              </span>
            </div>
            <div style="font-size:12.5px;color:var(--text-secondary)">${escJargon(s.blurb)}</div>
          </div>
        `;
                })
                .join('')
            : `<div class="subcard-panel" style="font-size:12.5px;color:var(--text-secondary)">Awaiting verified post-game ranking updates. Older-week ratings are excluded until updated.</div>`
        }
      </div>

      ${
        (pwr.excludedStaleSources || []).length > 0
          ? `
        <details class="stats-expand-details" data-power-excluded="true" style="margin-top:8px">
          <summary class="stats-expand-summary">
            <span>Awaiting Week ${esc(String(pwr.latestCompletedWeek || ''))} Update (${pwr.excludedStaleSources.length})</span>
            <span class="mono stats-expand-hint">Excluded</span>
          </summary>
          <div class="stats-expand-body" style="display:flex;flex-direction:column;gap:6px;padding-top:6px">
            <div style="font-size:12px;color:var(--text-muted)">Prior-week rankings are disregarded for week consistency until each outlet incorporates the ${esc(activeTeamStats.nickname)}' latest game.</div>
            ${pwr.excludedStaleSources
              .map(
                s => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px">
                ${
                  sanitizeExternalUrl(s.url, null)
                    ? `<a href="${esc(sanitizeExternalUrl(s.url))}" target="_blank" rel="noopener noreferrer" class="ext-link">${esc(s.outlet)} ${iconSvg('externalLink', 10)}</a>`
                    : `<span>${esc(s.outlet)}</span>`
                }
                <span class="mono" style="font-size:11.5px;color:var(--text-muted)">${s.throughWeek != null ? `Still thru Wk ${s.throughWeek}` : s.reportedRecord ? `Still ${esc(s.reportedRecord)}` : 'Prior week'}</span>
              </div>
            `
              )
              .join('')}
          </div>
        </details>
      `
          : ''
      }
    </section>
  `;
}

function renderCompletedTradeCardHtml(m, { isOlder = false } = {}) {
  const isOutgoing = m.direction === 'outgoing';
  const dirArrow = isOutgoing ? '→' : '←';
  const costLabel = isOutgoing ? 'Return' : 'Cost';
  return `
    <div class="subcard-panel trade-move-item${isOlder ? ' is-older' : ' is-recent'}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:9px;min-width:0">
          <span style="cursor:${m.playerId ? 'pointer' : 'default'};display:inline-flex" ${m.playerId ? `data-action="open-player-sheet" data-player-id="${esc(m.playerId)}"` : ''}>
            ${renderPlayerAvatarHtml({ name: m.player, jersey: m.jersey, headshotUrl: m.headshotUrl }, 36, { showJerseyBadge: m.jersey != null })}
          </span>
          <div style="min-width:0">
            <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
              ${
                m.playerId
                  ? `<span class="inline-player-link" role="button" tabindex="0" data-action="open-player-sheet" data-player-id="${esc(m.playerId)}">${esc(m.player)} (${esc(m.position)})</span>`
                  : (() => {
                      const outCross = m.acquiredFrom
                        ? buildCrossTeamLinkAttrs(m.acquiredFrom, {
                            tab: 'roster',
                            sub: 'roster',
                            player: m.player,
                            ppos: m.position,
                            ptab: 'overview'
                          })
                        : '';
                      return outCross
                        ? `<a ${outCross} class="ext-link"><strong>${esc(m.player)} (${esc(m.position)})</strong></a>`
                        : `<strong>${esc(m.player)} (${esc(m.position)})</strong>`;
                    })()
              }
              <span style="color:var(--text-muted)">${dirArrow}</span>
              ${
                m.acquiredFrom
                  ? (() => {
                      const partnerCross = buildCrossTeamLinkAttrs(m.acquiredFrom, {
                        tab: 'season',
                        sub: 'trade'
                      });
                      return partnerCross
                        ? `<a ${partnerCross} class="ext-link" style="display:inline-flex;align-items:center;gap:4px;color:inherit">${renderTeamLogoHtml(m.acquiredFrom, m.acquiredFromLogoUrl, 18)}<strong>${esc(m.acquiredFrom)}</strong></a>`
                        : `<span style="display:inline-flex;align-items:center;gap:4px;color:inherit">${renderTeamLogoHtml(m.acquiredFrom, m.acquiredFromLogoUrl, 18)}<strong>${esc(m.acquiredFrom)}</strong></span>`;
                    })()
                  : ''
              }
              ${
                m.sourceUrl
                  ? `<a href="${esc(m.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link" style="font-size:11.5px;margin-left:4px">Source ${iconSvg('externalLink', 10)}</a>`
                  : ''
              }
            </div>
            <div style="font-size:11.5px;color:var(--gold-bright)">${esc(m.timing)} • ${costLabel}: ${esc(m.costSummary)}</div>
          </div>
        </div>
        <span class="badge ${isOlder ? 'badge-neutral' : 'badge-positive'} mono">Grade ${esc(m.schemeGrade)}</span>
      </div>
      <div style="font-size:12.5px;color:var(--text-secondary);margin-top:5px">${escJargon(m.analysis, { excludePlayerId: m.playerId })}</div>
    </div>
  `;
}

function renderTradeWindow(appData) {
  const tw = appData?.seasonal?.tradeWarRoom || {};
  const tradeStatus = evaluateTradeDeadlineStatus({
    now: appData?.meta?.now,
    calendar: appData?.meta?.calendar,
    seasonYear: appData?.meta?.seasonYear
  });
  const tradeEyebrow = tradeStatus.isPostDeadlinePause
    ? `In-Season Deadline Passed • Offseason Trade Horizon`
    : tradeStatus.countdownText
      ? `${tw.deadlineDisplay || 'NFL Trade Deadline'} • ${tradeStatus.countdownText}`
      : tw.deadlineDisplay || 'NFL Trade Market';

  const { recentTrades, archivedTrades } = partitionCompletedTradesByWindow(
    tw.completed2026Moves || [],
    appData?.meta?.now || Date.now(),
    30
  );

  return `
    <section class="card temporal-highlight">
      <div class="card-header">
        <div class="card-header-left">
          <div class="card-icon-badge temporal" aria-hidden="true">${iconSvg('trade', 18)}</div>
          <div class="card-title-group">
            <div class="card-eyebrow">${esc(tradeEyebrow)}</div>
            <h2 class="card-title">Trade Window</h2>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <a href="${esc(getActiveTeamConfig().clubTransactionsUrl || `https://www.${getActiveTeamConfig().clubDomain}/team/transactions/`)}" target="_blank" rel="noopener noreferrer" class="source-chip-link"><span>${esc(getActiveTeamConfig().clubDomain)}</span>${iconSvg('externalLink', 10)}</a>
          <span class="badge badge-positive mono">${formatCompactDollars(tw.availableGrossCap)} Gross Cap</span>
        </div>
      </div>

      ${
        Array.isArray(tw.purchasingPower) && tw.purchasingPower.length > 0
          ? `
        <div class="editorial-sub-section" data-trade-section="constraints">
          <div class="sub-label" style="margin-bottom:4px">Cap &amp; Draft Constraints</div>
          <div class="editorial-list">
            ${tw.purchasingPower
              .map(
                pp => `
              <div class="subcard-panel" style="font-size:12px">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:2px">
                  <strong>${esc(pp.metric)}</strong>
                  <span class="badge ${String(pp.figure || '').startsWith('-') ? 'badge-warning' : 'badge-gold'} mono">${esc(pp.figure)}</span>
                </div>
                <div style="color:var(--text-secondary)">${escJargon(pp.strategicImpact || '')}</div>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `
          : ''
      }

      <div class="editorial-sub-section has-top-divider" data-trade-section="completed">
        <div class="sub-label" style="margin-bottom:4px">Completed Trades</div>
        <div class="editorial-list" id="recentCompletedTradesList">
          ${
            recentTrades.length === 0 && archivedTrades.length === 0
              ? `<div class="subcard-panel" style="font-size:12.5px;color:var(--text-muted)">No completed ${esc(getActiveTeamConfig().nickname)} trades recorded yet this cycle.</div>`
              : recentTrades.map(m => renderCompletedTradeCardHtml(m, { isOlder: false })).join('')
          }
          ${
            archivedTrades.length > 0
              ? `
            <details class="editorial-details-divider" data-older-trades-collapsible${recentTrades.length === 0 ? ' open' : ''}>
              <summary class="editorial-details-summary">
                <span>Earlier Completed Trades (${archivedTrades.length})</span>
              </summary>
              <div class="editorial-list editorial-details-list">
                ${archivedTrades.map(m => renderCompletedTradeCardHtml(m, { isOlder: true })).join('')}
              </div>
            </details>
          `
              : ''
          }
        </div>
      </div>

      <div class="editorial-sub-section has-top-divider" data-trade-section="needs">
        <div class="sub-label" style="margin-bottom:4px">Team Needs</div>
        <div class="editorial-list">
          ${
            (tw.topNeeds || []).length > 0
              ? (tw.topNeeds || [])
                  .map(
                    n => `
            <div class="subcard-panel">
              <strong>#${n.rank} ${esc(n.positionGroup)}</strong> <span class="badge badge-warning">${esc(n.urgency)}</span>
              <div style="font-size:12px;color:var(--text-secondary);margin-top:3px">${escJargon(n.epaContext)}</div>
            </div>
          `
                  )
                  .join('')
              : `<div class="subcard-panel" style="font-size:12.5px;color:var(--text-muted)">Positional need rankings will update on the next live data refresh.</div>`
          }
        </div>
      </div>
    </section>

    <section class="card">
      <h3 class="card-title" style="margin-bottom:8px">Trade Targets</h3>
      <div class="editorial-list">
        ${
          (tw.realisticTargets || []).length > 0
            ? (tw.realisticTargets || [])
                .map(
                  t => `
          <div class="subcard-panel">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div style="display:flex;align-items:center;gap:9px;min-width:0">
                ${renderPlayerAvatarHtml({ name: t.name, jersey: t.jersey, headshotUrl: t.headshotUrl }, 36)}
                <div style="min-width:0">
                  <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
                    ${(() => {
                      const targetPlayerCross = t.teamAbbr
                        ? buildCrossTeamLinkAttrs(t.teamAbbr, {
                            tab: 'roster',
                            sub: 'roster',
                            player: t.name,
                            ppos: t.position,
                            ptab: 'contract'
                          })
                        : '';
                      if (targetPlayerCross) {
                        return `<a ${targetPlayerCross} class="ext-link" title="Open ${esc(t.name)} Contract &amp; Dossier"><strong>${esc(t.name)} (${esc(t.position)})</strong></a>`;
                      }
                      return t.sourceUrl
                        ? `<a href="${esc(t.sourceUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link" title="Open OverTheCap Contract"><strong>${esc(t.name)} (${esc(t.position)})</strong> ${iconSvg('externalLink', 10)}</a>`
                        : `<strong>${esc(t.name)} (${esc(t.position)})</strong>`;
                    })()}
                    ${(() => {
                      const targetTeamCross = t.teamAbbr
                        ? buildCrossTeamLinkAttrs(t.teamAbbr, { tab: 'season', sub: 'trade' })
                        : '';
                      if (targetTeamCross && t.currentTeam) {
                        return `<a ${targetTeamCross} class="ext-link" style="display:inline-flex;align-items:center;gap:4px;font-size:11.5px;color:var(--gold-bright);font-weight:700">${renderTeamLogoHtml(t.teamAbbr, t.teamLogoUrl, 17)}<span>${esc(t.currentTeam)}</span></a>`;
                      }
                      return `${t.teamAbbr ? renderTeamLogoHtml(t.teamAbbr, t.teamLogoUrl, 17) : ''}${
                        t.currentTeam
                          ? `<span style="font-size:11.5px;color:var(--gold-bright);font-weight:700">${esc(t.currentTeam)}</span>`
                          : ''
                      }`;
                    })()}
                  </div>
                  <div style="font-size:11.5px;color:var(--emerald)">Est. Cost: ${esc(t.projectedPickCost)}${t.cap2027Impact ? ` • <span style="color:${String(t.cap2027Impact).includes('⚠️') ? 'var(--amber)' : 'var(--text-secondary)'}">2027 Cap: ${esc(t.cap2027Impact)}</span>` : ''}</div>
                </div>
              </div>
              <div style="min-width:128px;text-align:right">
                <span class="badge badge-gold mono">Fit ${t.fitScore}/100 • ${
                  tradeStatus.isPostDeadlinePause && t.offseason2027CapCharge != null
                    ? `2027 Cap ${formatCompactDollars(t.offseason2027CapCharge)}`
                    : `Cap ${formatCompactDollars(t.prorated2026CapCharge)}`
                }</span>
                ${renderMiniMeterHtml(t.fitScore, 'gold')}
              </div>
            </div>
            ${t.sellerIncentive ? `<div style="font-size:11.5px;color:var(--text-muted);margin-top:4px"><strong>Seller Context:</strong> ${escJargon(t.sellerIncentive)}</div>` : ''}
            <div style="font-size:12.5px;color:var(--text-secondary);margin-top:4px">${escJargon(t.fitBreakdown)}</div>
          </div>
        `
                )
                .join('')
            : `<div class="subcard-panel" style="font-size:12.5px;color:var(--text-muted)">No external trade targets loaded yet for this cycle.</div>`
        }
      </div>
    </section>

    ${
      Array.isArray(tw.pitfallsToAvoid) && tw.pitfallsToAvoid.length > 0
        ? `
      <section class="card">
        <h3 class="card-title" style="margin-bottom:8px">Targets to Avoid</h3>
        <div class="editorial-list">
          ${tw.pitfallsToAvoid
            .map(
              p => `
            <div class="subcard-panel trade-avoid-item">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px">
                <strong>${esc(p.trap)}</strong>
                <span class="badge badge-danger">Avoid</span>
              </div>
              ${
                Array.isArray(p.exampleLinks) && p.exampleLinks.length > 0
                  ? `<div style="font-size:11.5px;color:var(--gold-bright);margin-bottom:3px"><strong>Examples:</strong> ${p.exampleLinks
                      .map(el => {
                        const parsedEx = parseTeamPlayerExampleLabel(el.label);
                        const peerEx = !parsedEx
                          ? lookupPeerDirectoryPlayer(String(el.label || '').split('(')[0].trim(), appData?.roster?.peerDirectory, {
                              excludeTeamAbbr: getActiveTeamConfig().abbr
                            })
                          : null;
                        const crossExTeam = parsedEx?.teamAbbr || peerEx?.teamAbbr || '';
                        const crossExPlayer = parsedEx?.name || peerEx?.espnId || peerEx?.name || '';
                        const crossExPos = parsedEx?.position || peerEx?.pos || '';
                        const crossExAttrs =
                          crossExTeam && crossExPlayer
                            ? buildCrossTeamLinkAttrs(crossExTeam, {
                                tab: 'roster',
                                sub: 'roster',
                                player: crossExPlayer,
                                ppos: crossExPos,
                                ptab: 'contract'
                              })
                            : '';
                        if (crossExAttrs) {
                          return `<a ${crossExAttrs} class="ext-link" style="color:var(--gold-bright)">${esc(el.label)}</a>`;
                        }
                        const safeEx = sanitizeExternalUrl(el.url, null);
                        return safeEx
                          ? `<a href="${esc(safeEx)}" target="_blank" rel="noopener noreferrer" class="ext-link" style="color:var(--gold-bright)">${esc(el.label)} ${iconSvg('externalLink', 9)}</a>`
                          : esc(el.label);
                      })
                      .join(', ')}</div>`
                  : p.examples
                    ? `<div style="font-size:11.5px;color:var(--gold-bright);margin-bottom:3px"><strong>Examples:</strong> ${esc(p.examples)}</div>`
                    : ''
              }
              <div style="font-size:12.5px;color:var(--text-secondary)">${escJargon(p.whyAvoid)}</div>
            </div>
          `
            )
            .join('')}
        </div>
      </section>
    `
        : ''
    }

    <section class="card">
      <h3 class="card-title" style="margin-bottom:8px">Trade Intel &amp; Rumors</h3>
      <div class="editorial-list">
        ${
          (tw.tieredRumors || []).length > 0
            ? (tw.tieredRumors || [])
                .map(
                  r => `
          <div class="subcard-panel">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px">
              <span class="badge ${r.tier.includes('Tier 1') ? 'badge-positive' : 'badge-gold'}">${esc(r.tier)}</span>
              <span style="font-size:11px;color:var(--text-muted)">${renderReporterSourceLinksHtml(r.sources, r.sourceUrl)}</span>
            </div>
            <div style="font-size:12.5px">${escJargon(r.summary)}</div>
          </div>
        `
                )
                .join('')
            : `<div class="subcard-panel" style="font-size:12.5px;color:var(--text-muted)">No verified trade wire notes recorded yet this cycle.</div>`
        }
      </div>
    </section>
  `;
}

export function renderRootingGameImpactLineHtml(g, forcedWinners) {
  const picked = forcedWinners?.[g.gameId] || null;
  const tagHtml = g.leverageTag ? ` <span style="color:var(--text-muted)">(${esc(g.leverageTag)})</span>` : '';

  if (picked === 'HOME' || picked === 'AWAY') {
    const pickedTeam = g.pickedTeam || (picked === 'HOME' ? g.home : g.away);
    if (typeof g.pickedDeltaPct === 'number' && Number.isFinite(g.pickedDeltaPct) && !g._isUpdating) {
      const metric = g.pickedMetric || g.primaryMetric || '#1 Seed Bye';
      const sign = g.pickedDeltaPct > 0 ? '+' : '';
      const toneColor =
        g.pickedDeltaPct > 0
          ? 'var(--emerald)'
          : g.pickedDeltaPct < 0
            ? 'var(--scarlet-bright)'
            : 'var(--text-secondary)';
      return `Picked <strong style="color:${toneColor}">${esc(pickedTeam)}</strong> • <span class="mono" style="color:${toneColor}" data-rooting-delta-text>${sign}${g.pickedDeltaPct}% ${esc(metric)}</span>${tagHtml}`;
    }
    return `Picked <strong>${esc(pickedTeam)}</strong> • <span class="mono" style="color:var(--text-muted)" data-rooting-delta-text>Simulating…</span>${tagHtml}`;
  }

  const deltaVal = Number(g.primaryDeltaPct || 0);
  const lossVal =
    typeof g.primaryLossDeltaPct === 'number' && Number.isFinite(g.primaryLossDeltaPct)
      ? g.primaryLossDeltaPct
      : null;
  const metric = g.primaryMetric || '#1 Seed Bye';
  if (isNeutralRivalClashRow(g)) {
    if (deltaVal > 0) {
      return `Lean <strong style="color:var(--emerald)">${esc(g.rootForTeam)}</strong> • <span class="mono" data-rooting-delta-text>+${deltaVal}% ${esc(metric)}</span>${tagHtml}`;
    }
    if (lossVal !== null && lossVal < 0) {
      return `Lean <strong style="color:var(--emerald)">${esc(g.rootForTeam)}</strong> • <span class="mono" data-rooting-delta-text>avoids ${lossVal}% ${esc(metric)}</span>${tagHtml}`;
    }
    return `Toss-up • <span class="mono" data-rooting-delta-text>0% ${esc(metric)}</span>${tagHtml}`;
  }

  const impactSpan =
    deltaVal > 0
      ? `<span class="mono" data-rooting-delta-text>+${deltaVal}% ${esc(metric)}</span>`
      : lossVal !== null && lossVal <= -0.5
        ? `<span class="mono" data-rooting-delta-text>avoids ${lossVal}% ${esc(metric)} drop</span>`
        : `<span class="mono" data-rooting-delta-text>+0% ${esc(metric)}</span>`;

  return `Root for <strong style="color:var(--emerald)">${esc(g.rootForTeam)}</strong> • ${impactSpan}${tagHtml}`;
}

function renderRootingGameRowHtml(g, forcedWinners, liveScoresMap = null) {
  const picked = forcedWinners?.[g.gameId] || null;
  const liveScore = lookupRootingGameLiveScore(g, liveScoresMap);
  const isLiveNow = liveScore?.state === 'in';
  const isFinalNow = liveScore?.state === 'post';
  const liveScoreInlineHtml = liveScore
    ? `<span class="rooting-live-score mono ${isLiveNow ? 'is-live' : 'is-final'}" data-rooting-live-score>${
        isLiveNow ? '<span class="gc-live-dot" aria-hidden="true"></span>' : ''
      }${esc(liveScore.away)} ${liveScore.awayScore}–${liveScore.homeScore} ${esc(liveScore.home)}${
        liveScore.shortDetail ? ` · ${esc(isFinalNow ? 'Final' : liveScore.shortDetail)}` : ''
      }</span>`
    : '';
  const activeRootingAbbr = getActiveTeamConfig().abbr;
  const renderRootingMatchupTeam = abbr => {
    const clean = String(abbr || '').toUpperCase().trim();
    if (!clean) return '';
    if (clean === activeRootingAbbr) return esc(clean);
    const crossAttrs = buildCrossTeamLinkAttrs(clean, { tab: 'season', sub: 'playoffs' });
    return crossAttrs
      ? `<a ${crossAttrs} class="ext-link" style="color:inherit;text-decoration:none">${esc(clean)}</a>`
      : esc(clean);
  };
  const matchupTitleHtml =
    g.away && g.home
      ? `${renderRootingMatchupTeam(g.away)} @ ${renderRootingMatchupTeam(g.home)}`
      : esc(g.matchupLabel);
  const leverageSwing =
    picked && typeof g.pickedDeltaPct === 'number' && Number.isFinite(g.pickedDeltaPct)
      ? Math.abs(g.pickedDeltaPct)
      : Math.max(
          Math.abs(Number(g.primaryDeltaPct || 0)),
          Math.abs(Number(g.primaryLossDeltaPct || 0))
        );
  const leverageBarPct = Math.max(6, Math.min(100, Math.round((leverageSwing / 18) * 100)));
  const leverageTone = leverageSwing >= 8 ? 'var(--emerald)' : leverageSwing >= 3 ? 'var(--gold)' : 'var(--text-muted)';
  const highlightRec = !isNeutralRivalClashRow(g);
  return `
    <div class="scenario-game-row" data-rooting-game-id="${esc(g.gameId)}">
      <div style="min-width:0;flex:1">
        <div style="font-weight:700;font-size:13px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span>${matchupTitleHtml}</span>
          ${g.is49ersGame ? `<span class="badge badge-scarlet">${esc(getActiveTeamConfig().nickname)}</span>` : ''}
          ${liveScoreInlineHtml}
        </div>
        <div style="font-size:11.5px;color:var(--text-secondary)${g._isUpdating ? ';opacity:0.6' : ''}" data-rooting-impact-line>
          ${renderRootingGameImpactLineHtml(g, forcedWinners)}
        </div>
        <div class="rooting-leverage-bar" data-rooting-leverage-bar aria-hidden="true"${leverageSwing < 0.5 || (!picked && !highlightRec) ? ' style="display:none"' : ''}><span style="width:${leverageBarPct}%;background:${leverageTone}"></span></div>
      </div>
      <div class="scenario-toggle-pair">
        <button type="button"
                class="team-pick-btn mono ${picked === 'AWAY' ? 'selected' : ''} ${highlightRec && g.recommendedWinner === 'AWAY' ? 'recommended' : ''}"
                style="display:inline-flex;align-items:center;gap:5px"
                data-action="toggle-playoff-winner" data-game-id="${esc(g.gameId)}" data-side="AWAY">
          ${renderTeamLogoHtml(g.away, g.awayLogoUrl, 16)}
          <span>${esc(g.away)}</span>
        </button>
        <button type="button"
                class="team-pick-btn mono ${picked === 'HOME' ? 'selected' : ''} ${highlightRec && g.recommendedWinner === 'HOME' ? 'recommended' : ''}"
                style="display:inline-flex;align-items:center;gap:5px"
                data-action="toggle-playoff-winner" data-game-id="${esc(g.gameId)}" data-side="HOME">
          ${renderTeamLogoHtml(g.home, g.homeLogoUrl, 16)}
          <span>${esc(g.home)}</span>
        </button>
      </div>
    </div>
  `;
}

function renderPlayoffStandingsTableHeadHtml() {
  return `
    <tr>
      <th class="sticky-first-col">Team</th>
      <th>W-L</th>
      <th>PCT</th>
      <th>DIFF</th>
      <th>PO %</th>
      <th>STRK</th>
      <th>DIV</th>
      <th>CONF</th>
      <th>HOME</th>
      <th>AWAY</th>
      <th>PF</th>
      <th>PA</th>
      <th>Div %</th>
      <th>#1 Bye</th>
    </tr>
  `;
}

function renderPlayoffStandingsRowHtml(
  t,
  {
    rankNum = '',
    activeTeamAbbr = 'SF',
    showDivTag = false,
    showConfTag = false,
    showSimDeltas = false,
    useSeedRankTone = true
  } = {}
) {
  const isActive = t.abbr === activeTeamAbbr;
  const poDelta = showSimDeltas ? Number(t.makePlayoffsDelta || 0) : 0;
  const hasImpact = !isActive && Math.abs(poDelta) >= 0.3;
  const rowCls = isActive ? 'playoff-row-active' : hasImpact ? 'playoff-row-impacted' : '';
  const rankCls = !useSeedRankTone
    ? 'rank-seed-in'
    : t.seed === 1
      ? 'rank-seed-1'
      : t.seed && t.seed <= 7
        ? 'rank-seed-in'
        : 'rank-seed-out';
  const diffCls = t.pointDiff > 0 ? 'val-pos' : t.pointDiff < 0 ? 'val-neg' : 'val-muted';
  const diffDisp = t.pointDiff > 0 ? `+${t.pointDiff}` : String(t.pointDiff ?? 0);
  const strkStr = String(t.streak || '—');
  const strkCls = strkStr.startsWith('W') ? 'val-pos' : strkStr.startsWith('L') ? 'val-neg' : 'val-muted';
  const poDisp = t.makePlayoffsPct != null ? `${t.makePlayoffsPct}%` : '—';
  const poCls =
    t.makePlayoffsPct == null
      ? 'val-muted'
      : t.makePlayoffsPct >= 75
        ? 'val-pos'
        : t.makePlayoffsPct >= 35
          ? 'val-gold'
          : 'val-muted';
  const divPctDisp = t.winDivisionPct != null ? `${t.winDivisionPct}%` : '—';
  const byeDisp = t.seed1ByePct != null ? `${t.seed1ByePct}%` : '—';
  const divTag = showDivTag
    ? `<span class="playoff-team-div-tag">${esc(showConfTag ? `${t.conference} ${t.divShort[0]}` : t.divShort[0])}</span>`
    : '';
  const clincherTag = t.clincher
    ? `<span class="playoff-clincher-tag">${esc(t.clincher)}</span>`
    : '';
  const poDeltaHtml =
    Math.abs(poDelta) >= 0.3
      ? `<span class="playoff-cell-delta ${poDelta > 0 ? 'val-pos' : 'val-neg'}">${poDelta > 0 ? '+' : ''}${poDelta}</span>`
      : '';

  const playoffTeamCrossAttrs = !isActive
    ? buildCrossTeamLinkAttrs(t.abbr, { tab: 'season', sub: 'playoffs' })
    : '';
  const playoffTeamLinkHtml = playoffTeamCrossAttrs
    ? `<a ${playoffTeamCrossAttrs} class="ext-link playoff-team-link">
         ${renderTeamLogoHtml(t.abbr, t.logoUrl, 18)}
         <strong>${esc(t.abbr)}</strong>
       </a>`
    : `<span class="playoff-team-link">
         ${renderTeamLogoHtml(t.abbr, t.logoUrl, 18)}
         <strong>${esc(t.abbr)}</strong>
       </span>`;

  return `
    <tr class="${rowCls}" data-standings-team="${esc(t.abbr)}">
      <td class="sticky-first-col">
        <div class="playoff-team-cell">
          ${rankNum !== '' ? `<span class="playoff-rank-num ${rankCls}">${rankNum}</span>` : ''}
          ${playoffTeamLinkHtml}
          ${clincherTag}
          ${divTag}
        </div>
      </td>
      <td class="playoff-rec-cell">${esc(t.record)}</td>
      <td class="val-muted">${esc(t.winPctDisplay)}</td>
      <td class="${diffCls}">${esc(diffDisp)}</td>
      <td class="${poCls} playoff-po-cell"><span>${esc(poDisp)}</span>${poDeltaHtml}</td>
      <td class="${strkCls}">${esc(strkStr)}</td>
      <td class="val-muted">${esc(t.divRec)}</td>
      <td class="val-muted">${esc(t.confRec)}</td>
      <td class="val-muted">${esc(t.homeRec)}</td>
      <td class="val-muted">${esc(t.awayRec)}</td>
      <td class="val-muted">${t.pointsFor ?? 0}</td>
      <td class="val-muted">${t.pointsAgainst ?? 0}</td>
      <td class="val-muted">${esc(divPctDisp)}</td>
      <td class="val-muted">${esc(byeDisp)}</td>
    </tr>
  `;
}

function renderPlayoffStandingsBodyHtml(
  snapshot,
  { view = 'picture', conf = 'NFC', activeTeam = null, showSimDeltas = false, compactCols = true } = {}
) {
  const activeAbbr = activeTeam?.abbr || 'SF';
  const activeConf = activeTeam?.conference || 'NFC';
  const activeDiv = activeTeam?.division || 'NFC West';
  const colSpan = 14;
  const compactCls = compactCols ? ' is-compact-cols' : '';

  if (view === 'picture') {
    const seeded = conf === 'AFC' ? snapshot.afcSeeded : snapshot.nfcSeeded;
    const matchups = snapshot.wildCardMatchups?.[conf] || [];
    const divLeaders = seeded.slice(0, 4);
    const wildCards = seeded.slice(4, 7);
    const inTheHunt = seeded.slice(7, 12);
    const outside = seeded.slice(12);

    return `
      ${renderConferenceBracketHtml(matchups, { conf, activeAbbr })}

      <div class="table-scroll playoff-table-scroll">
        <table class="data-table mono sticky-col-table playoff-standings-table${compactCls}">
          <thead>${renderPlayoffStandingsTableHeadHtml()}</thead>
          <tbody>
            <tr class="playoff-group-row"><td colspan="${colSpan}">Division Leaders (#1–#4)</td></tr>
            ${divLeaders
              .map(t =>
                renderPlayoffStandingsRowHtml(t, {
                  rankNum: t.seed,
                  activeTeamAbbr: activeAbbr,
                  showDivTag: true,
                  showSimDeltas
                })
              )
              .join('')}
            <tr class="playoff-group-row"><td colspan="${colSpan}">Wild Card (#5–#7)</td></tr>
            ${wildCards
              .map(t =>
                renderPlayoffStandingsRowHtml(t, {
                  rankNum: t.seed,
                  activeTeamAbbr: activeAbbr,
                  showDivTag: true,
                  showSimDeltas
                })
              )
              .join('')}
            <tr class="playoff-cutline-row"><td colspan="${colSpan}">Playoff Cutline</td></tr>
            <tr class="playoff-group-row"><td colspan="${colSpan}">In The Hunt (#8–#12)</td></tr>
            ${inTheHunt
              .map(t =>
                renderPlayoffStandingsRowHtml(t, {
                  rankNum: t.seed,
                  activeTeamAbbr: activeAbbr,
                  showDivTag: true,
                  showSimDeltas
                })
              )
              .join('')}
          </tbody>
        </table>
      </div>

      ${
        outside.length
          ? `
        <details class="playoff-outside-details" data-playoff-outside-hunt>
          <summary class="playoff-outside-summary">
            <span>Outside Looking In (#13–#16)</span>
            <span class="mono">${esc(outside.map(t => t.abbr).join(' • '))} ▾</span>
          </summary>
          <div class="table-scroll playoff-table-scroll">
            <table class="data-table mono sticky-col-table playoff-standings-table${compactCls}">
              <tbody>
                ${outside
                  .map(t =>
                    renderPlayoffStandingsRowHtml(t, {
                      rankNum: t.seed,
                      activeTeamAbbr: activeAbbr,
                      showDivTag: true,
                      showSimDeltas
                    })
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </details>
      `
          : ''
      }
    `;
  }

  if (view === 'division') {
    const baseDivs =
      conf === 'AFC'
        ? ['AFC East', 'AFC North', 'AFC South', 'AFC West']
        : ['NFC West', 'NFC North', 'NFC East', 'NFC South'];
    const orderedDivs =
      conf === activeConf && baseDivs.includes(activeDiv)
        ? [activeDiv, ...baseDivs.filter(d => d !== activeDiv)]
        : baseDivs;

    return `
      <div class="playoff-divisions-stack" data-playoff-divisions-view>
        ${orderedDivs
          .map(divName => {
            const members = snapshot.divisions?.[divName] || [];
            const isPinned = divName === activeDiv;
            return `
              <div class="playoff-div-group ${isPinned ? 'is-active-div' : ''}">
                <div class="playoff-div-header">
                  <strong>${esc(divName)}</strong>
                  ${isPinned ? `<span class="badge badge-gold">${esc(activeTeam?.nickname || '49ers')} Division</span>` : ''}
                </div>
                <div class="table-scroll playoff-table-scroll">
                  <table class="data-table mono sticky-col-table playoff-standings-table${compactCls}">
                    <thead>${renderPlayoffStandingsTableHeadHtml()}</thead>
                    <tbody>
                      ${members
                        .map(t =>
                          renderPlayoffStandingsRowHtml(t, {
                            rankNum: t.divRank,
                            activeTeamAbbr: activeAbbr,
                            showDivTag: false,
                            showSimDeltas
                          })
                        )
                        .join('')}
                    </tbody>
                  </table>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  if (view === 'conference') {
    const ranked =
      conf === 'AFC'
        ? snapshot.afcConferenceRanked || snapshot.afcSeeded
        : snapshot.nfcConferenceRanked || snapshot.nfcSeeded;
    return `
      <div class="table-scroll playoff-table-scroll" data-playoff-conference-view>
        <table class="data-table mono sticky-col-table playoff-standings-table${compactCls}">
          <thead>${renderPlayoffStandingsTableHeadHtml()}</thead>
          <tbody>
            ${ranked
              .map((t, idx) =>
                renderPlayoffStandingsRowHtml(t, {
                  rankNum: t.confRank ?? idx + 1,
                  activeTeamAbbr: activeAbbr,
                  showDivTag: true,
                  showSimDeltas,
                  useSeedRankTone: false
                })
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // League (All 32 Teams)
  return `
    <div class="table-scroll playoff-table-scroll" data-playoff-league-view>
      <table class="data-table mono sticky-col-table playoff-standings-table${compactCls}">
        <thead>${renderPlayoffStandingsTableHeadHtml()}</thead>
        <tbody>
          ${(snapshot.leagueRanked || [])
            .map(t =>
              renderPlayoffStandingsRowHtml(t, {
                rankNum: t.leagueRank,
                activeTeamAbbr: activeAbbr,
                showDivTag: true,
                showConfTag: true,
                showSimDeltas,
                useSeedRankTone: false
              })
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function getScenarioShortLabel(targetText, divisionName) {
  const s = String(targetText || '');
  if (/bye|first[-\s]?round\s+bye|#1\s+(?:nfc|afc)\s+seed/i.test(s)) {
    return { text: '#1 Bye', tone: 'is-emerald' };
  }
  if (/division|title|west|north|east|south/i.test(s)) {
    return { text: divisionName || 'Division', tone: 'is-gold' };
  }
  return { text: 'Berth', tone: 'is-primary' };
}

function renderPlayoffSimulator(
  appData,
  mcSimResult,
  forcedWinners,
  expandedRootingWeeks = null,
  userPrefs = null,
  {
    otherConfMcSimResult = null,
    otherConfBaselineSimResult = null,
    baselineMcSimResult = null,
    playoffStandingsView = 'picture',
    playoffStandingsConf = null,
    playoffSeedBarsExpanded = false,
    playoffStandingsCompact = true,
    playoffShareCopied = false,
    dynamicRootingLeverage = null,
    dynamicRootingPending = false
  } = {}
) {
  const activeTeam = getActiveTeamConfig();
  const activeConf = activeTeam.conference || 'NFC';
  const selectedConf =
    playoffStandingsConf === 'AFC' || playoffStandingsConf === 'NFC' ? playoffStandingsConf : activeConf;
  const selectedView = ['picture', 'division', 'conference', 'league'].includes(playoffStandingsView)
    ? playoffStandingsView
    : 'picture';

  const pp = appData?.seasonal?.playoffPicture || {};
  const baselineSim = baselineMcSimResult || pp.baselineSimulation || {};
  const sim = mcSimResult || baselineSim || {};
  const sf = sim.teamOdds || sim.sfOdds || {};
  const seeds = sf.seedDistribution || {};
  const overrideCount = Object.keys(forcedWinners || {}).length;
  const baseSf = baselineSim?.teamOdds || baselineSim?.sfOdds || {};
  // Only render +/- simulation delta chips when the user has actively picked >=1 simulated win
  const makeDelta = overrideCount > 0 ? formatPlayoffOddsDeltaCue(sf.makePlayoffsPct, baseSf.makePlayoffsPct) : null;
  const divDelta = overrideCount > 0 ? formatPlayoffOddsDeltaCue(sf.winDivisionPct, baseSf.winDivisionPct) : null;
  const byeDelta = overrideCount > 0 ? formatPlayoffOddsDeltaCue(sf.seed1ByePct, baseSf.seed1ByePct) : null;

  const seed1Pct = Math.round((Number(seeds[1] ?? sf.seed1ByePct ?? 0)) * 10) / 10;
  const divSeeds24Pct =
    Math.round(((Number(seeds[2]) || 0) + (Number(seeds[3]) || 0) + (Number(seeds[4]) || 0)) * 10) / 10;
  const wcSeeds57Pct =
    Math.round(((Number(seeds[5]) || 0) + (Number(seeds[6]) || 0) + (Number(seeds[7]) || 0)) * 10) / 10;

  const standingsSnapshot = buildLeagueStandingsSnapshot(pp.simulatorInputs || {}, {
    primarySimResult: sim,
    otherConfSimResult: otherConfMcSimResult,
    baselinePrimarySimResult: baselineSim || sim,
    baselineOtherConfSimResult: otherConfBaselineSimResult || otherConfMcSimResult
  });
  const activeStanding = standingsSnapshot.byAbbr.get(activeTeam.abbr);
  const activeSeedBadge = activeStanding?.seed
    ? `#${activeStanding.seed} ${activeConf} • ${activeStanding.record}`
    : sf.currentRecord || '';

  const rivalImpacts =
    overrideCount > 0
      ? computeSimulationRivalImpacts({
          baselineSim,
          activeSim: sim,
          otherBaselineSim: otherConfBaselineSimResult,
          otherActiveSim: otherConfMcSimResult,
          targetAbbr: activeTeam.abbr,
          maxCount: 3
        })
      : [];

  const byWeek = new Map();
  const seenRootingKeys = new Set();
  const liveScoresMap = pp.liveScoresByMatchup || null;
  const completedSimKeys = new Set(
    (pp.simulatorInputs?.completedGames || []).map(cg => canonicalPlayoffGameKey(cg)).filter(Boolean)
  );
  const remainingSimWeeks = (pp.simulatorInputs?.remainingGames || [])
    .map(rg => Number(rg?.week || 0))
    .filter(w => w >= 1 && w <= 18);
  const minRemainingSimWeek = remainingSimWeeks.length > 0 ? Math.min(...remainingSimWeeks) : 0;
  const completedActiveWeeks = new Set(
    (appData?.scheduleMatchup?.schedule || [])
      .filter(s => s && s.completed && (s.seasonType || 'REG') === 'REG' && Number(s.week) >= 1 && Number(s.week) <= 18)
      .map(s => Number(s.week))
  );
  const activeRootingList = (
    Array.isArray(dynamicRootingLeverage) && dynamicRootingLeverage.length > 0
      ? dynamicRootingLeverage
      : pp.rootingLeverage || []
  ).filter(g => {
    if (!g) return false;
    if (g.completed || String(g.statusState || g.state || '').toLowerCase() === 'post') return false;
    const ck = canonicalPlayoffGameKey(g);
    if (ck && completedSimKeys.has(ck)) return false;
    const wk = Number(g.week || 0);
    if (minRemainingSimWeek > 0 && wk > 0 && wk < minRemainingSimWeek) return false;
    if (
      completedActiveWeeks.has(wk) &&
      (String(g.home || '').toUpperCase() === activeTeam.abbr ||
        String(g.away || '').toUpperCase() === activeTeam.abbr ||
        g.isTeamGame)
    ) {
      return false;
    }
    const liveEntry = lookupRootingGameLiveScore(g, liveScoresMap);
    if (liveEntry && (liveEntry.completed || String(liveEntry.state || '').toLowerCase() === 'post')) {
      return false;
    }
    return true;
  });
  for (const g of activeRootingList) {
    const dedupeKey = canonicalPlayoffGameKey(g);
    if (dedupeKey && seenRootingKeys.has(dedupeKey)) continue;
    if (dedupeKey) seenRootingKeys.add(dedupeKey);
    const wk = Number(g.week || 0);
    if (!byWeek.has(wk)) byWeek.set(wk, []);
    byWeek.get(wk).push(g);
  }
  const sortedRootingWeeks = [...byWeek.keys()].sort((a, b) => a - b);
  const rootingWeekCardsHtml = sortedRootingWeeks
    .map((wk, idx) => {
      const games = byWeek.get(wk) || [];
      const rowsHtml = games.map(g => renderRootingGameRowHtml(g, forcedWinners, liveScoresMap)).join('');
      if (idx === 0) {
        return `
          <div class="subcard-panel rooting-week-card" data-rooting-week="${wk}">
            <div class="rooting-week-header">
              <strong style="font-size:13px;color:var(--gold-bright)">Week ${wk}</strong>
              <span class="mono" style="font-size:11px;color:var(--text-muted)">${games.length} ${games.length === 1 ? 'game' : 'games'}</span>
            </div>
            <div class="rooting-week-rows">
              ${rowsHtml}
            </div>
          </div>
        `;
      }
      const isOpen = expandedRootingWeeks instanceof Set && expandedRootingWeeks.has(wk);
      return `
        <details class="subcard-panel rooting-week-card rooting-week-collapsible" data-rooting-week="${wk}" data-rooting-next-week${isOpen ? ' open' : ''}>
          <summary class="rooting-week-summary">
            <strong style="font-size:13px">Week ${wk}</strong>
            <span class="mono" style="font-size:11px;color:var(--gold-bright)">${games.length} ${games.length === 1 ? 'game' : 'games'} ▾</span>
          </summary>
          <div class="rooting-week-rows">
            ${rowsHtml}
          </div>
        </details>
      `;
    })
    .join('');

  const stickySimBarHtml =
    overrideCount > 0
      ? `
    <div class="playoff-sim-sticky-bar" data-playoff-sim-bar="active" role="region" aria-label="Live Playoff Simulation Impact">
      <div class="playoff-sim-bar-top">
        <span class="playoff-sim-bar-title">
          <span class="badge badge-gold mono">Sim • ${overrideCount} ${overrideCount === 1 ? 'Pick' : 'Picks'}</span>
        </span>
        <div class="playoff-sim-bar-actions">
          <button type="button" class="btn-ghost playoff-sim-mini-btn" data-action="jump-to-playoff-standings">↑ Standings</button>
          <button type="button" class="btn-ghost playoff-sim-mini-btn" data-action="reset-playoff-overrides">${iconSvg('reset', 12)}<span>Clear</span></button>
        </div>
      </div>
      <div class="playoff-sim-bar-kpis mono">
        <div class="playoff-sim-kpi-pill">
          <span class="sim-kpi-lbl">${esc(activeTeam.abbr)} PO</span>
          <strong style="color:var(--emerald)">${sf.makePlayoffsPct ?? 0}%</strong>
          ${makeDelta ? `<span class="delta-chip ${makeDelta.tone}">${esc(makeDelta.text)}</span>` : ''}
        </div>
        <div class="playoff-sim-kpi-pill">
          <span class="sim-kpi-lbl">Div</span>
          <strong style="color:var(--gold-bright)">${sf.winDivisionPct ?? 0}%</strong>
          ${divDelta ? `<span class="delta-chip ${divDelta.tone}">${esc(divDelta.text)}</span>` : ''}
        </div>
        <div class="playoff-sim-kpi-pill">
          <span class="sim-kpi-lbl">#1 Bye</span>
          <strong>${sf.seed1ByePct ?? 0}%</strong>
          ${byeDelta ? `<span class="delta-chip ${byeDelta.tone}">${esc(byeDelta.text)}</span>` : ''}
        </div>
      </div>
      ${
        rivalImpacts.length > 0
          ? `
        <div class="playoff-sim-rivals" data-playoff-sim-rivals>
          <span class="sim-rivals-lbl">Rivals:</span>
          ${rivalImpacts
            .map(
              r => `
            <span class="playoff-rival-chip mono ${r.deltaPct > 0 ? 'is-up' : 'is-down'}">
              ${esc(r.abbr)} ${r.deltaPct > 0 ? '+' : ''}${r.deltaPct}% ${esc(r.metricLabel)}
            </span>
          `
            )
            .join('')}
        </div>
      `
          : ''
      }
    </div>
  `
      : '';

  const seedPathCards = projectSeedPathCardsForOdds(pp.seedPathCards || [], sf);

  return `
    ${stickySimBarHtml}

    <section class="card temporal-highlight">
      <div class="card-header">
        <div class="card-header-left">
          <div class="card-icon-badge temporal" aria-hidden="true">${iconSvg('trophy', 18)}</div>
          <div class="card-title-group">
            <div class="card-eyebrow">Proj. ${sf.projectedWins ?? 10.0} Wins</div>
            <h2 class="card-title">Playoff Odds</h2>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          ${activeSeedBadge ? `<span class="badge badge-positive mono">${esc(activeSeedBadge)}</span>` : ''}
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-box">
          <div class="kpi-label">Make Playoffs</div>
          <div class="kpi-val mono" style="color:var(--emerald)">${sf.makePlayoffsPct ?? 0}%${makeDelta ? ` <span class="delta-chip ${makeDelta.tone}" data-playoff-delta>${esc(makeDelta.text)}</span>` : ''}</div>
          ${renderMiniMeterHtml(sf.makePlayoffsPct ?? 0, 'emerald')}
        </div>
        <div class="kpi-box">
          <div class="kpi-label">Win ${esc(activeTeam.division)}</div>
          <div class="kpi-val mono" style="color:var(--gold-bright)">${sf.winDivisionPct ?? 0}%${divDelta ? ` <span class="delta-chip ${divDelta.tone}" data-playoff-delta>${esc(divDelta.text)}</span>` : ''}</div>
          ${renderMiniMeterHtml(sf.winDivisionPct ?? 0, 'gold')}
        </div>
        <div class="kpi-box">
          <div class="kpi-label">#1 Seed Bye</div>
          <div class="kpi-val mono">${sf.seed1ByePct ?? 0}%${byeDelta ? ` <span class="delta-chip ${byeDelta.tone}" data-playoff-delta>${esc(byeDelta.text)}</span>` : ''}</div>
          ${renderMiniMeterHtml(sf.seed1ByePct ?? 0, 'scarlet')}
        </div>
      </div>

      <div class="playoff-seed-stack-box">
        <button type="button" class="playoff-seed-toggle-btn" data-action="toggle-playoff-seed-bars" aria-expanded="${playoffSeedBarsExpanded ? 'true' : 'false'}">
          <div class="playoff-seed-toggle-top">
            <span class="sub-label" style="margin:0">${esc(activeConf)} Seed Distribution</span>
            <span class="mono playoff-seed-toggle-cue">${playoffSeedBarsExpanded ? 'Hide #1–#7 ▴' : 'See #1–#7 ▾'}</span>
          </div>
          <div class="playoff-seed-stacked-bar" aria-hidden="true">
            <div style="width:${Math.min(100, seed1Pct)}%;background:var(--emerald)"></div>
            <div style="width:${Math.min(100, divSeeds24Pct)}%;background:var(--gold)"></div>
            <div style="width:${Math.min(100, wcSeeds57Pct)}%;background:var(--scarlet-bright)"></div>
          </div>
          <div class="playoff-seed-legend mono">
            <span><i class="legend-dot" style="background:var(--emerald)"></i>#1 ${seed1Pct}%</span>
            <span><i class="legend-dot" style="background:var(--gold)"></i>#2–#4 ${divSeeds24Pct}%</span>
            <span><i class="legend-dot" style="background:var(--scarlet-bright)"></i>WC ${wcSeeds57Pct}%</span>
          </div>
        </button>
        ${
          playoffSeedBarsExpanded
            ? `
          <div class="playoff-seed-bars-expanded" data-playoff-seed-bars="open">
            ${[1, 2, 3, 4, 5, 6, 7]
              .map(s => {
                const pct = seeds[s] ?? 0;
                return `
                  <div class="spider-drill-row" style="grid-template-columns:94px 1fr 44px">
                    <span class="mono" style="font-size:11.5px;font-weight:700;white-space:nowrap">Seed #${s}${s === 1 ? ' (Bye)' : ''}</span>
                    <div class="spider-bar-track"><div class="spider-bar-fill" style="width:${Math.min(100, pct)}%;background:${s === 1 ? 'var(--emerald)' : s <= 4 ? 'var(--gold)' : 'var(--scarlet-bright)'}"></div></div>
                    <span class="mono" style="font-size:12px;text-align:right">${pct}%</span>
                  </div>
                `;
              })
              .join('')}
          </div>
        `
            : ''
        }
      </div>

      ${(() => {
        const simIn = pp.simulatorInputs || {};
        const activeConfList =
          Array.isArray(simIn.conferenceTeams) && simIn.conferenceTeams.length > 0
            ? simIn.conferenceTeams
            : simIn.nfcTeams || [];
        const teamMeta =
          activeConfList.find(t => String(t?.abbr || '').toUpperCase() === activeTeam.abbr) || null;
        const pwrElo = Math.round(Number(sf.powerRating ?? teamMeta?.powerRating ?? 1500));
        const priorElo =
          sf.preseasonPriorElo ?? teamMeta?.preseasonPriorElo ?? null;
        const sosPlayed =
          sf.sosSpreadAdj ?? teamMeta?.sosSpreadAdj ?? null;
        const remSos =
          sf.remainingSosSpread ?? teamMeta?.remainingSosSpread ?? null;
        const remSosRank =
          sf.remainingSosRank ?? teamMeta?.remainingSosRank ?? null;
        const qbAdjElo = Math.round(Number(sf.qbInjuryEloAdj ?? teamMeta?.qbInjuryEloAdj ?? 0));
        const nonQbAdjElo = Math.round(Number(sf.nonQbInjuryEloAdj ?? teamMeta?.nonQbInjuryEloAdj ?? 0));
        const totalInjElo = qbAdjElo + nonQbAdjElo;
        const qbNote = sf.qbStatusNote || teamMeta?.qbStatusNote || '';
        const fmtSigned = (v, unit = '') => {
          const n = Number(v || 0);
          return `${n > 0 ? '+' : ''}${unit === 'pts' ? n.toFixed(1) : Math.round(n)}${unit ? ` ${unit}` : ''}`;
        };
        const injTone = totalInjElo <= -35 ? 'is-danger' : totalInjElo < 0 ? 'is-warn' : 'is-positive';
        const injLabel = qbNote
          ? `${qbNote} (${fmtSigned(totalInjElo, 'Elo')})`
          : totalInjElo > 0
            ? `${fmtSigned(totalInjElo, 'Elo')} (Returning Stars)`
            : totalInjElo < 0
              ? `${fmtSigned(totalInjElo, 'Elo')} (Key Injuries)`
              : 'Healthy Core (±0 Elo)';
        const simTs = pp.lastSimulatedAt || simIn.lastSimulatedAt || appData?.meta?.updatedAt || '';
        const simRel = simTs ? formatRelativeAge(simTs) : 'Live';
        return `
        <details class="playoff-model-factors-disclosure" data-playoff-model-factors>
          <summary class="playoff-model-factors-summary">
            <span class="playoff-model-factors-title">Model Factors • ${pwrElo} Elo${totalInjElo !== 0 ? ` (${fmtSigned(totalInjElo)} Inj)` : ''}</span>
            <span class="mono playoff-model-factors-cue">${esc(simRel)} ▾</span>
          </summary>
          <div class="playoff-model-factors-grid mono">
            <div class="pmf-cell">
              <span class="pmf-lbl">Preseason Prior</span>
              <strong>${priorElo != null ? `${Math.round(priorElo)} Elo` : '1500 Elo'}</strong>
            </div>
            <div class="pmf-cell">
              <span class="pmf-lbl">SOS Played</span>
              <strong>${sosPlayed != null ? fmtSigned(sosPlayed, 'pts') : '0.0 pts'}</strong>
            </div>
            <div class="pmf-cell">
              <span class="pmf-lbl">Remaining SOS</span>
              <strong>${remSos != null ? `${fmtSigned(remSos, 'pts')}${remSosRank ? ` (#${remSosRank})` : ''}` : '—'}</strong>
            </div>
            <div class="pmf-cell">
              <span class="pmf-lbl">QB &amp; Key Injuries</span>
              <strong class="${injTone}">${esc(injLabel)}</strong>
            </div>
          </div>
          <p class="playoff-model-factors-note">
            Hierarchical Bayesian ratings blend fading preseason priors, opponent- &amp; venue-adjusted Margin + Pass/Rush EPA, starting QB &amp; IR status, rest/bye edges, and divisional HFA. Refreshes every 30s on NFL game days and on breaking injury updates.
          </p>
        </details>
        `;
      })()}

      ${
        seedPathCards.length > 0
          ? `
        <div class="playoff-scenarios-block" data-playoff-scenarios>
          <div class="sub-label" style="margin:10px 0 6px">Seeding Scenarios</div>
          <div class="playoff-scenarios-list">
            ${seedPathCards
              .map(c => {
                const tag = getScenarioShortLabel(c.target, activeTeam.division);
                return `
                  <div class="playoff-scenario-row">
                    <span class="playoff-scenario-tag mono ${tag.tone}">${esc(tag.text)}</span>
                    <div class="playoff-scenario-copy">${escJargon(c.pathSummary)}</div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `
          : ''
      }
    </section>

    <section class="card" id="playoffStandingsCard" data-playoff-standings-card>
      <div class="card-header playoff-standings-header">
        <div class="card-title-group">
          <h3 class="card-title">Standings &amp; Playoff Picture</h3>
        </div>
        <div class="playoff-standings-header-controls">
          ${
            selectedView === 'league'
              ? `<span class="badge badge-neutral mono">32 Teams</span>`
              : `
            <div class="playoff-conf-toggle" data-playoff-conf-toggle role="group" aria-label="Conference">
              <button type="button" class="playoff-conf-btn ${selectedConf === 'NFC' ? 'active' : ''}" data-action="set-playoff-standings-conf" data-standings-conf="NFC">NFC</button>
              <button type="button" class="playoff-conf-btn ${selectedConf === 'AFC' ? 'active' : ''}" data-action="set-playoff-standings-conf" data-standings-conf="AFC">AFC</button>
            </div>
          `
          }
          <button type="button" class="btn-ghost btn-compact mono" data-action="toggle-playoff-standings-cols" aria-pressed="${!playoffStandingsCompact ? 'true' : 'false'}" title="Toggle compact essential columns vs full 14 columns">
            ${playoffStandingsCompact ? 'All Cols' : 'Compact'}
          </button>
        </div>
      </div>

      <div class="segmented-control playoff-view-seg" data-playoff-standings-tabs role="tablist" aria-label="NFL Standings Views">
        ${[
          { key: 'picture', label: 'Picture' },
          { key: 'division', label: 'Division' },
          { key: 'conference', label: 'Conference' },
          { key: 'league', label: 'League' }
        ]
          .map(
            tab => `
          <button type="button" role="tab" aria-selected="${selectedView === tab.key ? 'true' : 'false'}"
                  class="pill-btn seg-btn ${selectedView === tab.key ? 'active' : ''}"
                  data-action="set-playoff-standings-view" data-standings-view="${tab.key}">
            ${tab.label}
          </button>
        `
          )
          .join('')}
      </div>

      ${renderPlayoffStandingsBodyHtml(standingsSnapshot, {
        view: selectedView,
        conf: selectedConf,
        activeTeam,
        showSimDeltas: overrideCount > 0,
        compactCols: playoffStandingsCompact
      })}

      <div class="playoff-standings-footnote">
        <span class="mono">z=Bye · y=Div · x=In · e=Elim</span>
      </div>
    </section>

    <section class="card" id="playoffRootingCard">
      <div class="card-header">
        <div class="card-title-group">
          <div class="card-eyebrow">Pick winners to simulate ${esc(activeTeam.abbr)} &amp; rival odds</div>
          <h3 class="card-title">Rooting Guide</h3>
        </div>
        ${
          overrideCount > 0
            ? `<button type="button" class="btn-ghost btn-compact" data-action="share-playoff-sim">
                 ${iconSvg(playoffShareCopied ? 'check' : 'share', 12)}
                 <span>${playoffShareCopied ? 'Copied' : 'Share Sim'}</span>
               </button>`
            : ''
        }
      </div>

      <div class="cap-presets-bar" data-playoff-presets="true" style="margin-bottom:8px">
        <button type="button" class="pill-btn" data-action="apply-playoff-preset" data-playoff-preset="wins_out">
          ${iconSvg('trophy', 11)}
          <span>${esc(activeTeam.abbr)} Wins Out</span>
        </button>
        <button type="button" class="pill-btn" data-action="apply-playoff-preset" data-playoff-preset="best_case">
          ${iconSvg('sparkles', 11)}
          <span>Best-Case</span>
        </button>
        <button type="button" class="pill-btn" data-action="apply-playoff-preset" data-playoff-preset="chalk">
          <span>Chalk</span>
        </button>
      </div>

      <div class="rooting-weeks-stack" data-rooting-guide-weeks data-rooting-sim-state="${dynamicRootingPending ? 'updating' : 'ready'}">
        ${rootingWeekCardsHtml}
      </div>
    </section>
  `;
}

function renderScheduleGameRowHtml(g, { isCurrentGame = false } = {}) {
  const seasonType = g.seasonType || 'REG';
  const isPre = seasonType === 'PRE';
  const isPost = seasonType === 'POST';
  const isBye = Boolean(g.isByeWeek);

  const restBadge =
    !isBye && g.restAdvantageDays > 0
      ? `<span class="badge badge-positive mono">+${g.restAdvantageDays}d Rest</span>`
      : !isBye && g.restAdvantageDays < 0
        ? `<span class="badge badge-danger mono">${g.restAdvantageDays}d Rest</span>`
        : '';
  const isLiveInGame =
    !g.completed &&
    !isBye &&
    (g.statusState === 'in' ||
      /\b(q1|q2|q3|q4|1st|2nd|3rd|4th|halftime|in progress|ot|overtime)\b/i.test(String(g.statusDetail || '')));
  const currentBadge =
    !g.completed && isCurrentGame && !isBye
      ? `<span class="badge ${isLiveInGame ? 'badge-danger' : 'badge-gold'} mono">${isLiveInGame ? 'LIVE' : 'Next Up'}</span>`
      : '';
  const isFeaturedRow = Boolean(isPost || g.venue?.isInternational || (isCurrentGame && !g.completed));

  const weekTagText =
    seasonType === 'REG'
      ? `WK ${g.week}`
      : g.weekLabel || (isPre ? `PRE ${g.preseasonWeek || Math.abs(g.week)}` : 'POST');

  const phasePillHtml = isPre
    ? `<span class="badge badge-neutral mono" style="font-size:9.5px;padding:1px 5px">Preseason</span>`
    : isPost
      ? `<span class="badge ${isBye ? 'badge-positive' : 'badge-gold'} mono" style="font-size:9.5px;padding:1px 5px">${esc(g.roundBadgeLabel || 'Playoffs')}</span>`
      : '';

  if (isBye && !isPost) {
    const activeTeam = getActiveTeamConfig();
    return `
      <div class="schedule-game-row is-bye"
           data-schedule-game-row="${g.completed ? 'previous' : 'upcoming'}"
           data-schedule-season-type="REG"
           data-schedule-week="${esc(g.week)}"
           data-regular-bye="true">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:8px;min-width:0">
            ${renderTeamLogoHtml(activeTeam.abbr, g.sfLogoUrl, 28)}
            <div style="min-width:0;display:flex;align-items:center;gap:5px;flex-wrap:wrap">
              <span class="mono" style="color:var(--gold-bright);font-weight:800">${esc(weekTagText)}</span>
              <span>•</span>
              <strong>Bye Week</strong>
            </div>
          </div>
          <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap">
            <span class="badge badge-neutral mono">BYE</span>
          </div>
        </div>
        <div class="inline-icon-meta" style="margin-top:4px">
          ${iconSvg('calendar', 13)}
          <span>Regular-Season Bye Week • No Game Scheduled</span>
        </div>
      </div>
    `;
  }

  if (isBye) {
    const activeTeam = getActiveTeamConfig();
    const teamConf = activeTeam.conference || 'NFC';
    return `
      <div class="schedule-game-row is-featured"
           data-schedule-game-row="${g.completed ? 'previous' : 'upcoming'}"
           data-schedule-season-type="POST"
           data-schedule-week="${esc(g.week)}"
           data-postseason-round="${esc(g.postseasonRound || 'WC_BYE')}"
           data-postseason-state="${esc(g.postseasonState || 'first_round_bye')}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <div style="display:flex;align-items:center;gap:8px;min-width:0">
            ${renderTeamLogoHtml(activeTeam.abbr, g.sfLogoUrl, 28)}
            <div style="min-width:0;display:flex;align-items:center;gap:5px;flex-wrap:wrap">
              <span class="mono" style="color:var(--gold-bright);font-weight:800">${esc(weekTagText)}</span>
              ${phasePillHtml}
              <span>•</span>
              <strong>${esc(g.opponent?.name || `First-Round Playoff Bye (#1 ${teamConf} Seed)`)}</strong>
            </div>
          </div>
          <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap">
            <span class="badge badge-positive mono">${esc(g.statusDetail || '1st-Round Bye (#1 Seed)')}</span>
          </div>
        </div>
        <div class="inline-icon-meta" style="margin-top:4px">
          ${iconSvg('stadium', 13)}
          <span>${esc(g.venue?.name || activeTeam.stadium)} (${esc(g.venue?.city || activeTeam.city)}) • Homefield Advantage Clinched</span>
        </div>
        ${
          g.qualificationNote
            ? `<div style="margin-top:4px;font-size:11.5px;color:var(--emerald);font-weight:600">${esc(g.qualificationNote)}</div>`
            : ''
        }
      </div>
    `;
  }

  const locPrefix =
    g.homeAway === 'home'
      ? 'vs.'
      : g.homeAway === 'away'
        ? '@'
        : g.homeAway === 'neutral'
          ? 'vs.'
          : 'vs./@';
  const oppRecordDisplay =
    g.opponent?.record && g.opponent.record !== '—'
      ? ` <span class="mono" style="font-size:11.5px;color:var(--text-muted)">(${esc(g.opponent.record)})</span>`
      : '';
  const venueCityPart = g.venue?.city ? ` (${esc(g.venue.city)})` : '';
  const venueSurfacePart = g.venue?.surface ? ` • ${esc(g.venue.surface)}` : '';

  const schedOppRoute =
    isLiveInGame && isNumericEspnGameId(g.id)
      ? { tab: 'season', sub: 'gamecast', gameId: g.id }
      : isCurrentGame
        ? { tab: 'season', sub: 'matchup' }
        : { tab: 'season', sub: 'schedule' };
  const schedOppCrossAttrs = g.opponent?.abbr
    ? buildCrossTeamLinkAttrs(g.opponent.abbr, schedOppRoute)
    : '';
  const schedOppLogoHtml = renderTeamLogoHtml(
    g.opponent?.abbr || 'NFL',
    g.oppLogoUrl || g.opponent?.logoUrl,
    28
  );

  return `
    <div class="schedule-game-row${isFeaturedRow ? ' is-featured' : ''}"
         data-schedule-game-row="${g.completed ? 'previous' : 'upcoming'}"
         data-schedule-season-type="${esc(seasonType)}"
         data-schedule-week="${esc(g.week)}"
         ${isPost ? `data-postseason-round="${esc(g.postseasonRound || '')}" data-postseason-state="${esc(g.postseasonState || '')}"` : ''}>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div style="display:flex;align-items:center;gap:8px;min-width:0">
          ${
            schedOppCrossAttrs
              ? `<a ${schedOppCrossAttrs} style="display:inline-flex;flex-shrink:0" aria-label="Open ${esc(g.opponent?.name || g.opponent?.abbr)}">${schedOppLogoHtml}</a>`
              : schedOppLogoHtml
          }
          <div style="min-width:0">
            <span class="mono" style="color:var(--gold-bright);font-weight:800">${esc(weekTagText)}</span>
            ${phasePillHtml ? ` ${phasePillHtml}` : ''} •
            ${
              schedOppCrossAttrs
                ? `<a ${schedOppCrossAttrs} class="ext-link" style="color:var(--text-primary)"><strong>${locPrefix} ${esc(g.opponent?.name)}</strong></a>`
                : g.gameUrl && (g.completed || isCurrentGame)
                  ? `<a href="${esc(g.gameUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link" style="color:var(--text-primary)"><strong>${locPrefix} ${esc(g.opponent?.name)}</strong></a>`
                  : `<strong>${locPrefix} ${esc(g.opponent?.name)}</strong>`
            }${oppRecordDisplay}
          </div>
        </div>
        <div style="display:flex;gap:5px;align-items:center;flex-wrap:wrap">
          ${currentBadge}
          ${restBadge}
          ${
            g.completed
              ? `<span class="badge ${g.result === 'W' ? 'badge-positive' : g.result === 'T' ? 'badge-warning' : 'badge-danger'} mono">${g.result} ${g.sfScore}-${g.oppScore}</span>`
              : `<span class="badge ${isPost ? 'badge-gold' : 'badge-neutral'} mono">${esc(g.statusDetail || 'TBD')}</span>`
          }
          ${
            isNumericEspnGameId(g.id) && (g.completed || isCurrentGame || isLiveInGame)
              ? `<button type="button" class="source-chip-link gc-sched-chip-btn ${isLiveInGame ? 'is-live' : ''}"
                         data-action="open-gamecast-game"
                         data-game-id="${esc(g.id)}"
                         data-from-schedule="true">
                   <span>${isLiveInGame ? 'Live Plays' : g.completed ? 'Box Score' : 'Gamecast'}</span>
                   ${iconSvg('arrowRight', 10)}
                 </button>`
              : g.gameUrl && (g.completed || isCurrentGame)
                ? `<a href="${esc(g.gameUrl)}" target="_blank" rel="noopener noreferrer" class="source-chip-link"><span>${g.completed ? 'Box Score' : 'Gamecast'}</span>${iconSvg('externalLink', 10)}</a>`
                : ''
          }
        </div>
      </div>
      <div class="inline-icon-meta" style="margin-top:4px">
        ${iconSvg('stadium', 13)}
        <span>${esc(g.venue?.name || 'Venue TBD')}${venueCityPart}${venueSurfacePart}
        ${g.spreadLineSf != null && !g.completed ? ` • Line: <strong class="mono">${esc(getActiveTeamConfig().abbr)} ${g.spreadLineSf > 0 ? '+' : ''}${g.spreadLineSf}</strong>` : ''}</span>
      </div>
      ${
        g.venue?.internationalNote
          ? `<div style="margin-top:4px;font-size:11.5px;color:var(--gold-bright);font-weight:700">${esc(g.venue.internationalNote)}</div>`
          : ''
      }
      ${
        g.qualificationNote
          ? `<div style="margin-top:4px;font-size:11.5px;color:var(--gold-bright);font-weight:600">${esc(g.qualificationNote)}</div>`
          : ''
      }
    </div>
  `;
}

function formatWltString(games = []) {
  const playable = games.filter(g => !g.isByeWeek && (g.result === 'W' || g.result === 'L' || g.result === 'T'));
  const w = playable.filter(g => g.result === 'W').length;
  const l = playable.filter(g => g.result === 'L').length;
  const t = playable.filter(g => g.result === 'T').length;
  return {
    w,
    l,
    t,
    str: t > 0 ? `${w}-${l}-${t}` : `${w}-${l}`
  };
}

function renderFullSchedule(appData, schedulePrevExpanded = false, mcSimResult = null, { scheduleFilter = 'upcoming' } = {}) {
  const schedModel = resolveCompleteScheduleModel(appData, mcSimResult);
  const seasonYr = schedModel.seasonYear;
  const previousGames = schedModel.previousGames;
  const currentAndFutureGames = schedModel.upcomingGames;
  const postStatus = schedModel.postseasonStatus;
  const activeTeamSched = getActiveTeamConfig();
  const divRivalsSet = new Set((activeTeamSched.divisionRivals || []).map(r => String(r).toUpperCase()));
  const effFilter = ['upcoming', 'all', 'home', 'away', 'division'].includes(scheduleFilter) ? scheduleFilter : 'upcoming';

  const simInputs = appData?.seasonal?.playoffPicture?.simulatorInputs || {};
  const simTeamsList = simInputs.allTeams || simInputs.conferenceTeams || simInputs.nfcTeams || [];
  const simTeamsByAbbr = new Map(simTeamsList.map(t => [String(t?.abbr || '').toUpperCase(), t]));
  const otherRatings = simInputs.otherConferencePowerRatings || simInputs.afcRatings || simInputs.afcPowerRatings || {};
  for (const [abbrKey, ratingVal] of Object.entries(otherRatings)) {
    const abbrU = String(abbrKey || '').toUpperCase();
    if (abbrU && !simTeamsByAbbr.has(abbrU) && Number.isFinite(Number(ratingVal))) {
      simTeamsByAbbr.set(abbrU, { abbr: abbrU, powerRating: Number(ratingVal) });
    }
  }
  const momentumStripHtml = renderScheduleMomentumSvg(schedModel.allGames, simTeamsByAbbr);

  const filterGameList = list => {
    if (effFilter === 'home') return list.filter(g => !g.isByeWeek && g.homeAway === 'home');
    if (effFilter === 'away') return list.filter(g => !g.isByeWeek && g.homeAway === 'away');
    if (effFilter === 'division') return list.filter(g => !g.isByeWeek && divRivalsSet.has(String(g.opponent?.abbr || '').toUpperCase()));
    return list;
  };

  const prevPre = previousGames.filter(g => g.seasonType === 'PRE');
  const prevReg = previousGames.filter(g => g.seasonType === 'REG');
  const prevPost = previousGames.filter(g => g.seasonType === 'POST');
  const prevPostPlayed = prevPost.filter(g => !g.isByeWeek);

  const regRec = formatWltString(prevReg);
  const preRec = formatWltString(prevPre);
  const postRec = formatWltString(prevPostPlayed);

  const primaryRecObj = prevReg.length > 0 ? regRec : prevPre.length > 0 ? preRec : postRec;
  const primaryRecLabel =
    prevReg.length > 0
      ? regRec.str
      : prevPre.length > 0
        ? `${preRec.str} Pre`
        : postRec.str;

  const extraRecordBadgesHtml = [
    prevReg.length > 0 && prevPre.length > 0
      ? `<span class="badge badge-neutral mono">${esc(preRec.str)} Pre</span>`
      : '',
    prevPostPlayed.length > 0
      ? `<span class="badge badge-gold mono">${esc(postRec.str)} Post</span>`
      : ''
  ]
    .filter(Boolean)
    .join('');

  const rangeParts = [];
  if (prevPre.length === 1) {
    rangeParts.push(`PRE ${prevPre[0].preseasonWeek || 1}`);
  } else if (prevPre.length > 1) {
    rangeParts.push(
      `PRE ${prevPre[0].preseasonWeek || 1}–${prevPre[prevPre.length - 1].preseasonWeek || prevPre.length}`
    );
  }
  if (prevReg.length === 1) {
    rangeParts.push(`Wk ${prevReg[0].week}`);
  } else if (prevReg.length > 1) {
    rangeParts.push(`Wk ${prevReg[0].week}–${prevReg[prevReg.length - 1].week}`);
  }
  if (prevPost.length > 0) {
    rangeParts.push(
      prevPost.length === 1 ? prevPost[0].weekLabel || 'Playoffs' : 'Playoffs'
    );
  }
  const prevRangeLabel = rangeParts.join(' • ');

  const previousGamesBoxHtml =
    previousGames.length > 0
      ? `
        <details class="schedule-prev-collapsible" data-schedule-previous-games${schedulePrevExpanded ? ' open' : ''}>
          <summary class="schedule-prev-summary" data-schedule-previous-summary>
            <span class="schedule-prev-summary-main">
              <span>Previous Games (${previousGames.length})</span>
              <span class="badge ${primaryRecObj.w >= primaryRecObj.l ? 'badge-positive' : 'badge-neutral'} mono">${esc(primaryRecLabel)}</span>
              ${extraRecordBadgesHtml}
            </span>
            <span class="schedule-prev-summary-sub mono">${esc(prevRangeLabel)}</span>
          </summary>
          <div class="schedule-prev-list" data-schedule-previous-list>
            ${previousGames.map(g => renderScheduleGameRowHtml(g, { isCurrentGame: false })).join('')}
          </div>
        </details>
      `
      : '';

  const firstPlayableUpcomingIdx = currentAndFutureGames.findIndex(g => !g.isByeWeek);
  const activeCurrentIdx = firstPlayableUpcomingIdx >= 0 ? firstPlayableUpcomingIdx : 0;

  const upcomingListHtml =
    currentAndFutureGames.length > 0
      ? `
        <div class="schedule-upcoming-list" data-schedule-upcoming-list>
          ${currentAndFutureGames
            .map((g, idx) => renderScheduleGameRowHtml(g, { isCurrentGame: idx === activeCurrentIdx }))
            .join('')}
        </div>
      `
      : `<div class="subcard-panel" data-schedule-upcoming-list style="font-size:12.5px;color:var(--text-secondary)">All ${seasonYr} games are complete.${
          postStatus.summary ? ` ${esc(postStatus.summary)}` : ''
        } Expand <strong>Previous Games</strong> above to review results and box scores.</div>`;

  const postseasonHorizonHtml =
    postStatus.state === 'UNCLINCHED_IN_HUNT'
      ? `
        <div class="subcard-panel editorial-callout-strip" data-schedule-postseason-tracker="unclinched" style="margin-top:10px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <div>
              <strong style="font-size:13px">${esc(postStatus.headline)}</strong>
            </div>
            <button type="button" class="btn-ghost" data-action="set-season-sub" data-season-sub="playoffs" style="font-size:11.5px;padding:4px 9px">
              ${iconSvg('trophy', 12)}
              <span>Playoff Simulator</span>
            </button>
          </div>
          <div style="font-size:12px;color:var(--text-secondary);margin-top:4px">${esc(postStatus.summary)}</div>
        </div>
      `
      : '';

  const schedFilterBarHtml = `
    <div class="pill-bar compact-chip-row" role="tablist" aria-label="Filter Schedule" style="margin-bottom:9px">
      ${[
        ['upcoming', 'Upcoming'],
        ['all', 'Full Slate'],
        ['home', 'Home'],
        ['away', 'Away'],
        ['division', activeTeamSched.division || 'Division']
      ]
        .map(
          ([k, lbl]) => `
        <button type="button" role="tab" aria-selected="${effFilter === k}"
                class="pill-btn ${effFilter === k ? 'active' : ''}"
                data-action="set-schedule-filter" data-schedule-filter="${k}">${esc(lbl)}</button>
      `
        )
        .join('')}
    </div>
  `;

  const isFilteredView = effFilter !== 'upcoming';
  const filteredAllList = isFilteredView
    ? filterGameList(effFilter === 'all' ? schedModel.allGames : schedModel.allGames.filter(g => g.seasonType === 'REG' || g.seasonType === 'POST'))
    : [];
  const filteredBodyHtml = isFilteredView
    ? filteredAllList.length > 0
      ? `<div class="schedule-upcoming-list" data-schedule-filtered-list>
           ${filteredAllList.map(g => renderScheduleGameRowHtml(g, { isCurrentGame: !g.completed && g.week === currentAndFutureGames[activeCurrentIdx]?.week })).join('')}
         </div>`
      : `<div class="subcard-panel" style="font-size:12.5px;color:var(--text-muted)">No games match this filter.</div>`
    : `${previousGamesBoxHtml}${upcomingListHtml}`;

  return `
    <section class="card">
      <div class="card-header">
        <div class="card-header-left">
          <div class="card-icon-badge" aria-hidden="true">${iconSvg('calendar', 18)}</div>
          <div class="card-title-group">
            <h2 class="card-title">${seasonYr} Season</h2>
          </div>
        </div>
        <span class="badge badge-gold mono">${esc(appData?.meta?.teamRecord || primaryRecLabel)}</span>
      </div>

      ${momentumStripHtml}
      ${schedFilterBarHtml}
      ${filteredBodyHtml}
      ${postseasonHorizonHtml}
    </section>
  `;
}

function formatBoardRankLabelForMock(p, activeLens = 'consensus') {
  if (activeLens === 'buzz' && p.buzzRank) {
    return p.bigBoardRank
      ? `(Likely #${p.buzzRank} • Cons #${p.bigBoardRank})`
      : `(Likely #${p.buzzRank})`;
  }
  if (activeLens === 'pff' && p.pffRank) {
    return p.bigBoardRank
      ? `(PFF #${p.pffRank} • Cons #${p.bigBoardRank})`
      : `(PFF #${p.pffRank})`;
  }
  return p.bigBoardRank ? `(Board #${p.bigBoardRank})` : '';
}

function renderMockDbPlayerCardHtml(p, activeLens = 'consensus') {
  const safeNflScouting = sanitizeExternalUrl(p.nflScoutingUrl, null);
  const safeScouting =
    safeNflScouting ||
    sanitizeExternalUrl(p.scoutingReportUrl || p.profileUrl, null) ||
    sanitizeExternalUrl(p.mockDbUrl, null);
  const safeMockDb = sanitizeExternalUrl(p.mockDbUrl, null);
  const safeNflTracker = sanitizeExternalUrl(
    p.nflDraftTrackerUrl || `https://www.nfl.com/draft/tracker/${p.draftYear || 2027}/prospects`,
    null
  );
  const scoutingChipLabel = safeNflScouting ? 'NFL Scouting Profile' : 'Scouting Report';
  const siteCountBadgeCls =
    p.siteCount >= 3 ? 'badge-positive' : p.siteCount === 2 ? 'badge-gold' : 'badge-neutral';
  const barWidth = Math.max(8, Math.min(100, Number(p.sharePct || 0)));
  const boardRankLbl = formatBoardRankLabelForMock(p, activeLens);

  const logoHtml = p.collegeLogoUrl
    ? `<img src="${esc(p.collegeLogoUrl)}" alt="" width="20" height="20" loading="lazy" class="ncaa-mini-logo" />`
    : '';

  return `
    <div class="mock-db-card" data-mock-db-player="${esc(p.playerKey)}" data-mock-site-count="${p.siteCount}">
      <div class="mock-db-top">
        <div class="mock-db-player-head">
          <span class="mock-db-rank mono">#${p.rank}</span>
          ${logoHtml}
          <div class="mock-db-name-wrap">
            <div class="mock-db-name-line">
              ${
                safeScouting
                  ? `<a href="${esc(safeScouting)}" target="_blank" rel="noopener noreferrer" class="ext-link mock-db-player-link" title="Open ${esc(p.playerName)} Scouting Analysis"><strong>${esc(p.playerName)}</strong> ${iconSvg('externalLink', 9)}</a>`
                  : `<strong>${esc(p.playerName)}</strong>`
              }
              <span class="mock-db-pos-school"><strong style="color:var(--gold-bright)">${esc(p.pos)}</strong> • ${esc(p.school)}${
                boardRankLbl ? ` <span class="mono" style="color:var(--text-muted)">${esc(boardRankLbl)}</span>` : ''
              }</span>
            </div>
          </div>
        </div>
        <span class="badge ${siteCountBadgeCls} mono mock-db-count-badge">
          ${p.siteCount} ${p.siteCount === 1 ? 'Site' : 'Sites'} • ${p.sharePct}%
        </span>
      </div>

      <div class="mock-db-share-track" aria-hidden="true">
        <div class="mock-db-share-fill" style="width:${barWidth}%"></div>
      </div>

      <div class="mock-db-sites-strip" data-mock-projecting-sites>
        <span class="mock-db-sites-label mono">Projecting:</span>
        ${p.sites
          .map(
            s => `
          <a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer"
             class="mock-site-chip" data-mock-site-link="${esc(s.siteId)}"
             title="${esc(`${s.siteName}${s.analyst ? ` (${s.analyst})` : ''} — Pick #${s.projectedPick} • ${s.shortDate}`)}">
            <span>${esc(s.siteName)}</span>
            <span class="mono mock-site-chip-meta">#${s.projectedPick}</span>
            ${iconSvg('externalLink', 9)}
          </a>
        `
          )
          .join('')}
      </div>

      <details class="compact-details mock-db-drilldown" data-mock-drilldown="${esc(p.playerKey)}">
        <summary class="compact-details-summary">
          <span>Drill Down: Scouting &amp; Site Notes (${p.siteCount})</span>
          <span class="mono" style="font-size:10.5px;color:var(--gold-bright)">${
            p.shanahanLynchFitScore ? `${esc(getActiveTeamConfig().abbr)} Fit ${p.shanahanLynchFitScore}/100 • ` : ''
          }Pick ${esc(p.pickRangeLabel)}</span>
        </summary>
        <div class="mock-db-drill-body">
          ${
            p.heightWeight || p.collegeStats
              ? `<div class="mock-db-meas-strip mono">${esc(
                  [p.heightWeight, p.collegeStats].filter(Boolean).join('  |  ')
                )}</div>`
              : ''
          }
          ${
            p.archetypeTraits
              ? `<div style="font-size:12px;color:var(--text-secondary)">${escJargon(p.archetypeTraits)}</div>`
              : ''
          }
          <div class="mock-db-site-detail-list">
            ${p.sites
              .map(
                s => `
              <div class="mock-db-site-detail-row">
                <div class="mock-db-site-detail-head">
                  <a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" class="ext-link">
                    <strong>${esc(s.siteName)}</strong>${s.analyst ? ` <span style="color:var(--text-muted)">(${esc(s.analyst)})</span>` : ''} ${iconSvg('externalLink', 9)}
                  </a>
                  <span class="mono" style="font-size:10.5px;color:var(--text-muted)">Rd ${s.round} #${s.projectedPick} • ${esc(s.shortDate)} (${esc(s.ageLabel)})</span>
                </div>
                ${s.note ? `<div style="font-size:11.5px;color:var(--text-secondary);margin-top:2px">${escJargon(s.note)}</div>` : ''}
              </div>
            `
              )
              .join('')}
          </div>
          <div class="source-link-strip" style="margin-top:4px">
            ${
              safeScouting
                ? `<a href="${esc(safeScouting)}" target="_blank" rel="noopener noreferrer" class="source-chip-link"><span>${esc(scoutingChipLabel)}</span>${iconSvg('externalLink', 9)}</a>`
                : ''
            }
            ${
              !safeNflScouting && safeNflTracker && safeNflTracker !== safeScouting
                ? `<a href="${esc(safeNflTracker)}" target="_blank" rel="noopener noreferrer" class="source-chip-link"><span>NFL Draft Tracker</span>${iconSvg('externalLink', 9)}</a>`
                : ''
            }
            ${
              safeMockDb && safeMockDb !== safeScouting
                ? `<a href="${esc(safeMockDb)}" target="_blank" rel="noopener noreferrer" class="source-chip-link"><span>Mock Draft DB</span>${iconSvg('externalLink', 9)}</a>`
                : ''
            }
          </div>
        </div>
      </details>
    </div>
  `;
}

function renderDeltaBadgeHtml(delta) {
  if (delta === null || delta === undefined || !Number.isFinite(delta) || delta === 0) return '';
  if (delta > 0) {
    return `<span class="bb-delta bb-delta-pos mono" title="Ranked ${delta} spots higher than Consensus">+${delta}</span>`;
  }
  return `<span class="bb-delta bb-delta-neg mono" title="Ranked ${Math.abs(delta)} spots lower than Consensus">${delta}</span>`;
}

function renderLensRankCellHtml(lensObj) {
  const r = lensObj?.rank ?? null;
  if (r === null) {
    return `<span class="bb-nr-pill mono" title="Unranked on this board (outside published Top 150/185)">NR</span>`;
  }
  return `<span class="bb-lens-cell-wrap mono"><span class="bb-lens-num">#${r}</span>${renderDeltaBadgeHtml(lensObj.delta)}</span>`;
}

function renderBigBoardProspectItemHtml(
  b,
  {
    sfPickOverall = null,
    activeLens = 'consensus',
    mockSitesByKey = null,
    isOpen = false
  } = {}
) {
  const consRank = Number(b.boards?.consensus?.rank ?? b.consensusRank ?? 1);
  const activeLensObj = b.boards?.[activeLens] || b.boards?.consensus || { rank: consRank, delta: 0 };
  const mobileRank = activeLensObj.rank;
  const rankBadgeCls =
    mobileRank === null
      ? 'badge-neutral bb-rank-nr'
      : mobileRank <= 12
        ? 'badge-positive'
        : mobileRank <= 32
          ? 'badge-gold'
          : 'badge-neutral';
  const consBadgeCls =
    consRank <= 12 ? 'badge-positive' : consRank <= 32 ? 'badge-gold' : 'badge-neutral';

  const hasPickWindow = Number.isFinite(Number(sfPickOverall)) && Number(sfPickOverall) > 0;
  const inSfRange = hasPickWindow && consRank >= Math.max(1, Number(sfPickOverall) - 11) && consRank <= Number(sfPickOverall) + 14;
  const spreadVal = b.spread;
  const spreadCls =
    spreadVal === null
      ? 'bb-spread-muted'
      : spreadVal >= 15
        ? 'bb-spread-polarizing'
        : spreadVal <= 5
          ? 'bb-spread-lock'
          : '';
  const mobileSpreadTxt =
    spreadVal === null ? '—' : spreadVal === 0 ? 'Δ0' : `Δ${spreadVal}`;

  const dy = Number(b.draftYear) || 2027;
  const br = b.boardRanks || {};
  const boardChips = [
    br.espn ? { lbl: `ESPN #${br.espn}`, url: 'https://www.espn.com/nfl/draft/bestavailable' } : null,
    br.cbs ? { lbl: `CBS #${br.cbs}`, url: 'https://www.cbssports.com/nfl/draft/prospect-rankings/' } : null,
    br.tankathon ? { lbl: `Tankathon #${br.tankathon}`, url: 'https://www.tankathon.com/nfl/big_board' } : null,
    br.drafttek
      ? {
          lbl: `DraftTek #${br.drafttek}`,
          url: `https://www.drafttek.com/${dy}-NFL-Draft-Big-Board/Top-NFL-Draft-Prospects-${dy}-Page-1.asp`
        }
      : null
  ].filter(Boolean);

  const safeNflScouting = sanitizeExternalUrl(b.nflScoutingUrl, null);
  const safeScouting =
    safeNflScouting || sanitizeExternalUrl(b.scoutingReportUrl || b.profileUrl, null);
  const scoutingChipLabel = safeNflScouting ? 'NFL Scouting Profile' : 'Scouting Report';
  const safeNflTracker = sanitizeExternalUrl(
    b.nflDraftTrackerUrl || `https://www.nfl.com/draft/tracker/${dy}/prospects`,
    null
  );
  const safeMockDb = sanitizeExternalUrl(b.mockDbUrl, null);
  const safeBuzzUrl = sanitizeExternalUrl(b.buzzUrl, 'https://grindingthemocks.com/');
  const safePffUrl = sanitizeExternalUrl(b.pffUrl, 'https://www.pff.com/draft/big-board');
  const safeBigBoardUrl = sanitizeExternalUrl(b.bigBoardUrl, safeMockDb);

  const logoHtml = b.collegeLogoUrl
    ? `<img src="${esc(b.collegeLogoUrl)}" alt="" width="19" height="19" loading="lazy" class="ncaa-mini-logo" />`
    : '';

  const mockHit = mockSitesByKey?.get(b.playerKey) || null;
  const consDate = formatShortBoardDate(b.boards?.consensus?.updated_at);
  const buzzDate = formatShortBoardDate(b.boards?.buzz?.updated_at);
  const pffDate = formatShortBoardDate(b.boards?.pff?.updated_at);

  const buzzRank = b.boards?.buzz?.rank ?? null;
  const pffRank = b.boards?.pff?.rank ?? null;
  const buzzDeltaTxt =
    buzzRank !== null && b.boards.buzz.delta
      ? ` (${b.boards.buzz.delta > 0 ? `+${b.boards.buzz.delta}` : b.boards.buzz.delta})`
      : '';
  const pffDeltaTxt =
    pffRank !== null && b.boards.pff.delta
      ? ` (${b.boards.pff.delta > 0 ? `+${b.boards.pff.delta}` : b.boards.pff.delta})`
      : '';

  return `
    <details class="big-board-item" data-big-board-rank="${consRank}" data-prospect-id="${esc(b.id)}" ${
      inSfRange ? 'data-in-sf-window="true"' : ''
    } ${isOpen ? 'open' : ''}>
      <summary class="big-board-summary">
        <!-- Mobile Compact View (< 768px or Landscape < 500px height) -->
        <div class="big-board-mobile-row">
          <div class="big-board-left">
            <span class="badge ${rankBadgeCls} mono big-board-rank-pill">${mobileRank !== null ? `#${mobileRank}` : 'NR'}</span>
            ${logoHtml}
            <div class="big-board-identity">
              <span class="big-board-name">${esc(b.name)}</span>
              <span class="big-board-sub"><strong style="color:var(--gold-bright)">${esc(b.pos)}</strong> • ${esc(b.school)} <span class="bb-tier-inline mono">T${b.tier}</span></span>
            </div>
          </div>
          <div class="big-board-right">
            ${
              activeLens !== 'consensus'
                ? mobileRank !== null
                  ? renderDeltaBadgeHtml(activeLensObj.delta)
                  : `<span class="bb-cons-fallback mono">Cons #${consRank}</span>`
                : ''
            }
            ${inSfRange ? `<span class="badge badge-scarlet mono big-board-sf-tag" title="Inside ${esc(getActiveTeamConfig().nickname)} 1st-Pick Range">${esc(getActiveTeamConfig().abbr)}</span>` : ''}
            <span class="mono big-board-spread ${spreadCls}">${esc(mobileSpreadTxt)}</span>
          </div>
        </div>

        <!-- Desktop 8-Column Comparison Row (>= 768px and height >= 500px) -->
        <div class="big-board-desktop-row">
          <div class="bb-col bb-col-cons">
            <span class="badge ${consBadgeCls} mono big-board-rank-pill">#${consRank}</span>
          </div>
          <div class="bb-col bb-col-player">
            ${logoHtml}
            <span class="big-board-name">${esc(b.name)}</span>
            ${inSfRange ? `<span class="badge badge-scarlet mono big-board-sf-tag" title="Inside ${esc(getActiveTeamConfig().nickname)} 1st-Pick Range">${esc(getActiveTeamConfig().abbr)}</span>` : ''}
          </div>
          <div class="bb-col bb-col-pos mono"><strong style="color:var(--gold-bright)">${esc(b.pos)}</strong></div>
          <div class="bb-col bb-col-school">${esc(b.school)}</div>
          <div class="bb-col bb-col-tier mono"><span class="bb-tier-pill">T${b.tier}</span></div>
          <div class="bb-col bb-col-lens ${activeLens === 'buzz' ? 'is-active-lens' : ''}">${renderLensRankCellHtml(b.boards?.buzz)}</div>
          <div class="bb-col bb-col-lens ${activeLens === 'pff' ? 'is-active-lens' : ''}">${renderLensRankCellHtml(b.boards?.pff)}</div>
          <div class="bb-col bb-col-spread mono ${spreadCls}">
            <span>${spreadVal !== null ? spreadVal : '—'}</span>
            <span class="bb-row-caret" aria-hidden="true">▾</span>
          </div>
        </div>
      </summary>

      <div class="big-board-detail-body">
        <div class="big-board-ranks-strip">
          <span class="badge badge-neutral mono">Cons #${consRank}</span>
          ${buzzRank !== null ? `<span class="badge badge-neutral mono">Likely #${buzzRank}${buzzDeltaTxt}</span>` : ''}
          ${pffRank !== null ? `<span class="badge badge-neutral mono">PFF #${pffRank}${pffDeltaTxt}</span>` : ''}
          ${boardChips
            .map(bc => `<span class="badge badge-neutral mono">${esc(bc.lbl)}</span>`)
            .join('')}
          ${
            b.shanahanLynchFitScore
              ? `<span class="badge badge-positive mono">${esc(getActiveTeamConfig().abbr)} Fit ${b.shanahanLynchFitScore}/100</span>`
              : ''
          }
          ${
            mockHit
              ? `<span class="badge badge-gold mono">Mocked to ${esc(getActiveTeamConfig().abbr)} (${mockHit.siteCount} ${mockHit.siteCount === 1 ? 'site' : 'sites'})</span>`
              : ''
          }
        </div>

        ${
          b.heightWeight || b.collegeStats
            ? `<div class="mock-db-meas-strip mono">${esc(
                [b.heightWeight, b.collegeStats].filter(Boolean).join('  |  ')
              )}</div>`
            : ''
        }
        ${b.archetypeNote ? `<div style="font-size:12px;color:var(--text-secondary)">${escJargon(b.archetypeNote)}</div>` : ''}
        <div class="source-link-strip">
          ${
            safeScouting
              ? `<a href="${esc(safeScouting)}" target="_blank" rel="noopener noreferrer" class="source-chip-link" title="Scouting Overview, Strengths, Weaknesses &amp; Pro Comps"><span>${esc(scoutingChipLabel)}</span>${iconSvg('externalLink', 9)}</a>`
              : ''
          }
          ${
            safeMockDb && safeMockDb !== safeScouting
              ? `<a href="${esc(safeMockDb)}" target="_blank" rel="noopener noreferrer" class="source-chip-link"><span>Mock Draft DB</span>${iconSvg('externalLink', 9)}</a>`
              : ''
          }
        </div>
      </div>
    </details>
  `;
}

function renderDesktopSortHeaderCell({
  colKey,
  title,
  sub = '',
  jargonKey = '',
  activeSortField = 'consensus',
  activeSortDir = 'asc',
  extraCls = ''
}) {
  const isSorted = activeSortField === colKey;
  const arrow = isSorted ? (activeSortDir === 'asc' ? '▴' : '▾') : '⇅';
  return `
    <div class="bb-th ${extraCls} ${isSorted ? 'is-sorted' : ''}"
         role="button" tabindex="0"
         data-action="sort-big-board-col" data-sort-col="${esc(colKey)}"
         aria-label="Sort by ${esc(title)}">
      <div class="bb-th-top">
        <span class="bb-th-title">${esc(title)}</span>
        <span class="bb-th-arrow mono" aria-hidden="true">${arrow}</span>
        ${jargonKey ? jargonInfoIcon(jargonKey) : ''}
      </div>
      ${sub ? `<div class="bb-th-sub">${esc(sub)}</div>` : ''}
    </div>
  `;
}

function renderDraftPrepAndCombine(appData, opts = {}) {
  const draftInlineTabsHtml = typeof opts === 'object' && opts?.draftInlineTabsHtml ? opts.draftInlineTabsHtml : '';
  const combineSearch = typeof opts === 'string' ? opts : opts.combineSearch || '';
  const bigBoardSearch = typeof opts === 'object' && opts ? opts.bigBoardSearch || '' : '';
  const bigBoardPosFilter = typeof opts === 'object' && opts ? opts.bigBoardPosFilter || 'ALL' : 'ALL';
  const bigBoardPositions = typeof opts === 'object' && Array.isArray(opts.bigBoardPositions) ? opts.bigBoardPositions : [];
  const bigBoardLens = typeof opts === 'object' && opts?.bigBoardLens ? opts.bigBoardLens : 'consensus';
  const bigBoardSortField = typeof opts === 'object' && opts?.bigBoardSortField ? opts.bigBoardSortField : 'consensus';
  const bigBoardSortDir = typeof opts === 'object' && opts?.bigBoardSortDir ? opts.bigBoardSortDir : 'asc';
  const bigBoardRange = typeof opts === 'object' && opts?.bigBoardRange ? opts.bigBoardRange : 'all';
  const bigBoardAgreement = typeof opts === 'object' && opts?.bigBoardAgreement ? opts.bigBoardAgreement : 'all';
  const bigBoardRankedOnly = Boolean(typeof opts === 'object' && opts?.bigBoardRankedOnly);
  const bigBoardFilterDrawerOpen = Boolean(typeof opts === 'object' && opts?.bigBoardFilterDrawerOpen);
  const bigBoardExpanded = Boolean(typeof opts === 'object' && opts?.bigBoardExpanded);
  const bigBoardShowAll = Boolean(typeof opts === 'object' && opts?.bigBoardShowAll);
  const bigBoardExpandedIds = opts?.bigBoardExpandedIds instanceof Set ? opts.bigBoardExpandedIds : new Set();
  const bigBoardShareCopied = Boolean(typeof opts === 'object' && opts?.bigBoardShareCopied);
  const mcSimResult = typeof opts === 'object' && opts ? opts.mcSimResult || null : null;

  const dp = appData?.seasonal?.draftPrep2027 || {};
  const seasonYr = Number(appData?.meta?.seasonYear) || 2026;
  const nextDraftYr = Number(dp.draftYear) || seasonYr + 1;
  const sfFirstPickOverall = Number(dp.pickInventory?.[0]?.projectedOverall) || null;

  // 1. Resolve 49ers First-Pick Mock Draft Database (1-month in-season vs 1-week post-elimination)
  const mockDb = resolveFirstPickMockDatabase(dp.firstPickMockDatabase || [], {
    appData,
    now: appData?.meta?.now,
    mcSimResult,
    draftYear: nextDraftYr,
    projectedPick: sfFirstPickOverall,
    activeLens: bigBoardLens,
    consensusBigBoard: dp.consensusBigBoard || []
  });
  const mockSitesByKey = new Map(mockDb.players.map(p => [p.playerKey, p]));
  const activeDraftTeam = getActiveTeamConfig();
  const mockDbSourceHit = (dp.sources || []).find(s => /nflmockdraftdatabase\.com/i.test(String(s?.url || '')));
  const mockDbTeamUrl =
    sanitizeExternalUrl(mockDbSourceHit?.url || '', null) ||
    buildMockDraftTeamUrl(nextDraftYr, activeDraftTeam.otcSlug || 'san-francisco-49ers');
  const primaryMockPlayers = mockDb.players.slice(0, 5);
  const overflowMockPlayers = mockDb.players.slice(5);

  // 2. Resolve 3-Lens NFL Draft Big Board (directly above Combine Leaderboard)
  const rawBigBoard = Array.isArray(dp.consensusBigBoard) ? dp.consensusBigBoard : [];
  const boardQuery = queryBigBoardProspects(rawBigBoard, {
    draftYear: nextDraftYr,
    lens: bigBoardLens,
    sortField: bigBoardSortField,
    sortDir: bigBoardSortDir,
    search: bigBoardSearch,
    posGroup: bigBoardPosFilter,
    positions: bigBoardPositions,
    range: bigBoardRange,
    agreement: bigBoardAgreement,
    rankedOnly: bigBoardRankedOnly,
    sfPickOverall: sfFirstPickOverall
  });

  const activeLensSpec = BIG_BOARD_LENSES[boardQuery.activeLens] || BIG_BOARD_LENSES.consensus;
  const lensMeta = dp.bigBoardMeta?.lenses?.[boardQuery.activeLens] || {};
  const activeLensUpdatedRaw =
    lensMeta.updated_at ||
    boardQuery.items[0]?.boards?.[boardQuery.activeLens]?.updated_at ||
    `${nextDraftYr - 1}-11-12`;
  const activeLensUpdatedDisplay = formatShortBoardDate(activeLensUpdatedRaw);

  const isNarrowedByFilter = boardQuery.activeFilterCount > 0;
  let displayLimit = 25;
  if (bigBoardShowAll) {
    displayLimit = boardQuery.filteredCount;
  } else if (bigBoardExpanded || isNarrowedByFilter) {
    displayLimit = 100;
  }
  const visibleBigBoard = boardQuery.items.slice(0, displayLimit);

  const drawerBadgeCount =
    (boardQuery.positions.length > 0 ? 1 : 0) +
    (boardQuery.posGroup === 'OFF' || boardQuery.posGroup === 'DEF' ? 1 : 0) +
    (boardQuery.range !== 'all' ? 1 : 0) +
    (boardQuery.agreement !== 'all' ? 1 : 0) +
    (boardQuery.rankedOnly ? 1 : 0);

  // 3. Evaluate Combine Leaderboard Blank Window (blank from preseason start until Combine start)
  const combineWindow = evaluateCombineLeaderboardWindow({
    now: appData?.meta?.now,
    seasonYear: seasonYr,
    draftYear: nextDraftYr,
    schedule: appData?.scheduleMatchup?.schedule || [],
    combineLeaderboard: dp.combineLeaderboard || []
  });
  const q = String(combineSearch || '').toLowerCase().trim();
  const filteredCombine = combineWindow.rows.filter(
    c => !q || c.name.toLowerCase().includes(q) || c.pos.toLowerCase().includes(q) || c.school.toLowerCase().includes(q)
  );

  return `
    <section class="card">
      ${draftInlineTabsHtml}
      <div class="card-header">
        <div class="card-header-left">
          <div class="card-icon-badge" aria-hidden="true">${iconSvg('compass', 18)}</div>
          <div class="card-title-group">
            <h2 class="card-title">${nextDraftYr} Draft Needs &amp; Picks</h2>
          </div>
        </div>
      </div>

      <div class="editorial-sub-section">
        <div class="editorial-list">
          ${(dp.topNeeds2027 || [])
            .map(
              n => `
            <div class="subcard-panel" style="font-size:12.5px">
              <strong style="color:var(--gold-bright)">#${n.rank} ${esc(n.pos)}:</strong> ${escJargon(n.horizon)}
            </div>
          `
            )
            .join('')}
        </div>
      </div>

      <div class="editorial-sub-section has-top-divider">
        <div class="sub-label" style="margin-bottom:6px">${nextDraftYr} Draft Picks (${(dp.pickInventory || []).length})</div>
        ${dp.tradedPicksNote ? `<div class="subcard-panel editorial-callout-strip" style="font-size:11.5px;color:var(--text-secondary);margin-bottom:8px">${escJargon(dp.tradedPicksNote)}</div>` : ''}
      <div class="table-scroll">
        <table class="data-table mono">
          <thead><tr><th>Rd</th><th>Est. Pick</th><th>Origin</th><th>${jargonTerm('Rich Hill', 'rich_hill')} Pts</th></tr></thead>
          <tbody>
            ${(dp.pickInventory || [])
              .map(
                p => `
              <tr>
                <td>Rd ${p.round}</td><td>#${p.projectedOverall}</td>
                <td style="font-family:var(--font-sans)">${esc(p.origin)}</td>
                <td>${Number.isFinite(Number(p.valueRichHill)) ? Number(p.valueRichHill) : '—'}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
      </div>
    </section>

    <section class="card" id="consensusMockDraftCard" data-consensus-mock-card>
      <div class="card-header" style="margin-bottom:6px">
        <div class="card-header-left">
          <div class="card-icon-badge" aria-hidden="true">${iconSvg('trophy', 17)}</div>
          <div class="card-title-group">
            <div class="card-eyebrow">1st Pick · Rd ${mockDb.projectedFirstPickRound} Est. #${mockDb.projectedFirstPickOverall}</div>
            <h3 class="card-title">Consensus Mock Draft</h3>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
          <span class="badge ${mockDb.isPostSuperBowl ? 'badge-scarlet' : 'badge-gold'} mono"
                data-mock-freshness-badge="${mockDb.freshnessDays}d"
                title="Showing trailing ${mockDb.freshnessDays} days (${mockDb.totalFreshSites} verified sites)">
            ${esc(mockDb.shortWindowBadge)} • ${mockDb.totalFreshSites} ${mockDb.totalFreshSites === 1 ? 'Site' : 'Sites'}
          </span>
        </div>
      </div>

      ${
        primaryMockPlayers.length > 0
          ? `
        <div class="mock-db-list" data-mock-db-list>
          ${primaryMockPlayers.map(p => renderMockDbPlayerCardHtml(p, boardQuery.activeLens)).join('')}
        </div>
        ${
          overflowMockPlayers.length > 0
            ? `
          <details class="compact-details" style="margin-top:8px" data-mock-db-more>
            <summary class="compact-details-summary">
              <span>More ${esc(getActiveTeamConfig().nickname)} 1st-Pick Projections (${overflowMockPlayers.length})</span>
            </summary>
            <div class="mock-db-list" style="margin-top:6px">
              ${overflowMockPlayers.map(p => renderMockDbPlayerCardHtml(p, boardQuery.activeLens)).join('')}
            </div>
          </details>
        `
            : ''
        }
      `
          : `<div class="subcard-panel" data-mock-db-empty style="font-size:12px;color:var(--text-secondary)">No verified ${esc(getActiveTeamConfig().nickname)} 1st-pick mock drafts published within the active ${mockDb.freshnessDays}-day freshness window yet.</div>`
      }

      ${
        (dp.consensusMockTargets || []).length > 0
          ? (() => {
              const draftTeam = getActiveTeamConfig();
              const draftCoaches = getTeamCoaches(draftTeam, appData?.meta?.coaches);
              const hcLast = String(draftCoaches.hc || '').trim().split(/\s+/).pop() || draftTeam.nickname;
              const gmLast = String(draftCoaches.gm || '').trim().split(/\s+/).pop() || 'Front Office';
              return `
        <details class="compact-details" style="margin-top:9px" data-mock-archetypes-details>
          <summary class="compact-details-summary">
            <span>${esc(hcLast)} / ${esc(gmLast)} Scheme Fit Clusters (${(dp.consensusMockTargets || []).length})</span>
          </summary>
          <div class="editorial-list editorial-details-list">
            ${(dp.consensusMockTargets || [])
              .map(m => {
                const pLinks = Array.isArray(m.prospectLinks) && m.prospectLinks.length > 0 ? m.prospectLinks : null;
                const headerLinksHtml = pLinks
                  ? `<span style="display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap">${pLinks
                      .map(pl => {
                        const safePl = sanitizeExternalUrl(pl.url, null);
                        const lbl = `${pl.name} (${pl.pos} • ${pl.school})`;
                        return safePl
                          ? `<a href="${esc(safePl)}" target="_blank" rel="noopener noreferrer" class="ext-link"><strong>${esc(lbl)}</strong> ${iconSvg('externalLink', 10)}</a>`
                          : `<strong>${esc(lbl)}</strong>`;
                      })
                      .join('<span style="color:var(--text-muted)">/</span>')}</span>`
                  : `<strong>${esc(m.name)} (${esc(m.pos)} • ${esc(m.school)})</strong>`;
                return `
              <div class="subcard-panel">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
                  ${headerLinksHtml}
                  <span class="badge badge-positive mono">${esc(draftTeam.abbr)} Fit ${m.shanahanLynchFitScore}/100</span>
                </div>
                <div style="font-size:11.5px;color:var(--gold-bright);margin:2px 0">${esc(m.heightWeight)} • ${renderReporterSourceLinksHtml(m.sourcesMocking || [], m.sourceUrl)}</div>
                <div style="font-size:12px;color:var(--text-secondary)">${escJargon(m.archetypeTraits)}</div>
              </div>
            `;
              })
              .join('')}
          </div>
        </details>
      `;
            })()
          : ''
      }
    </section>

    <section class="card" id="consensusBigBoardCard" data-consensus-big-board data-active-lens="${esc(boardQuery.activeLens)}">
      <div class="card-header" style="margin-bottom:7px">
        <div class="card-header-left">
          <div class="card-icon-badge" aria-hidden="true">${iconSvg('radar', 17)}</div>
          <div class="card-title-group">
            <h3 class="card-title">${nextDraftYr} NFL Draft Big Board</h3>
          </div>
        </div>
        <span class="source-chip-link big-board-sources-trigger" role="button" tabindex="0"
              data-jargon="big_board_sources"
              aria-label="View 3-Lens Big Board sources and predictive accuracy">
          <span>Sources &amp; Accuracy</span>
          <span class="jargon-info-dot-inline" aria-hidden="true">ⓘ</span>
        </span>
      </div>

      <!-- 3-Lens Pill Switcher (Consensus • Likely Draft Order • PFF NFL Accuracy) -->
      <div class="segmented-control big-board-lens-bar" role="tablist" aria-label="Select Big Board Lens">
        ${BIG_BOARD_LENS_ORDER.map(lk => {
          const spec = BIG_BOARD_LENSES[lk];
          const isSelected = boardQuery.activeLens === lk;
          return `
            <button type="button" role="tab" aria-selected="${isSelected ? 'true' : 'false'}"
                    class="pill-btn seg-btn big-board-lens-pill ${isSelected ? 'active' : ''}"
                    data-action="set-big-board-lens" data-lens="${lk}">
              <span>${esc(spec.pillLabel)}</span>
              ${jargonInfoIcon(spec.jargonKey, `${spec.label} — ${spec.badge}: tap for methodology & source links`)}
            </button>
          `;
        }).join('')}
      </div>

      <!-- Live Count, Per-Lens Freshness & 1-Tap Share / Reset Strip -->
      <div class="big-board-status-strip">
        <div class="big-board-status-left">
          <span class="big-board-count-txt" data-big-board-count>
            Showing <strong>${boardQuery.filteredCount}</strong> of <strong>${boardQuery.totalCount}</strong> prospects
          </span>
          ${
            activeLensUpdatedDisplay
              ? `<span class="big-board-updated-pill mono" data-board-updated="${esc(activeLensUpdatedRaw)}">Updated ${esc(activeLensUpdatedDisplay)}</span>`
              : ''
          }
        </div>
        <div class="big-board-status-actions">
          <button type="button" class="bb-micro-btn" data-action="share-big-board-url" title="Copy shareable link to current Big Board view">
            ${iconSvg('share', 11)}
            <span>${bigBoardShareCopied ? 'Copied!' : 'Share'}</span>
          </button>
          ${
            boardQuery.hasActiveControls
              ? `<button type="button" class="bb-micro-btn bb-reset-btn" data-action="reset-big-board-filters" title="Reset Big Board sort and filters">
                  ${iconSvg('reset', 11)}
                  <span>Reset</span>
                </button>`
              : ''
          }
        </div>
      </div>

      <!-- Search, Roster-Consistent Sort Dropdown + Asc/Desc Arrow & Filters Drawer Toggle -->
      <div class="big-board-toolbar">
        <div class="search-input-wrap big-board-search-wrap">
          ${iconSvg('search', 15, 'search-input-icon')}
          <input type="search" id="bigBoardSearchInput" class="text-input has-lead-icon"
                 placeholder="Search ${boardQuery.totalCount || 250} prospects by name, school, pos…"
                 value="${esc(bigBoardSearch)}" aria-label="Search NFL Draft Big Board" />
        </div>
        <div class="big-board-controls-row">
          <select id="bigBoardSortSelect" class="select-input big-board-sort-select" aria-label="Sort Big Board By">
            ${BIG_BOARD_SORT_FIELDS.map(
              f => `<option value="${f.key}" ${boardQuery.sortField === f.key ? 'selected' : ''}>Sort: ${esc(f.shortLabel)}</option>`
            ).join('')}
          </select>
          <button type="button" id="bigBoardSortDirBtn" class="btn-secondary sort-dir-btn mono"
                  data-action="toggle-big-board-sort-dir"
                  data-sort-dir="${boardQuery.sortDir}"
                  title="Toggle Sort Order (${boardQuery.sortDir === 'asc' ? 'Ascending' : 'Descending'})"
                  aria-label="Toggle Big Board Sort Direction">
            ${boardQuery.sortDir === 'asc' ? '↑' : '↓'}
          </button>
          <button type="button" id="bigBoardFilterDrawerBtn"
                  class="btn-secondary big-board-filter-btn ${bigBoardFilterDrawerOpen || drawerBadgeCount > 0 ? 'has-active' : ''}"
                  data-action="toggle-big-board-filter-drawer"
                  aria-expanded="${bigBoardFilterDrawerOpen ? 'true' : 'false'}">
            <span>Filters${drawerBadgeCount > 0 ? ` (${drawerBadgeCount})` : ''}</span>
            ${iconSvg(bigBoardFilterDrawerOpen ? 'chevronUp' : 'chevronDown', 12)}
          </button>
        </div>
      </div>

      <!-- Quick Position Filter Pills (Offense -> Defense: All | QB, RB, WR, TE, OL | DL/EDGE, LB, DB) -->
      <div class="big-board-pos-bar" role="tablist" aria-label="Filter Big Board by Position">
        ${BIG_BOARD_QUICK_POS_PILLS.map(pill => {
          const active = boardQuery.posGroup === pill.key && boardQuery.positions.length === 0;
          return `
            <button type="button" role="tab" aria-selected="${active ? 'true' : 'false'}"
                    class="pill-btn big-board-pos-pill ${active ? 'active' : ''}"
                    data-action="set-big-board-pos" data-pos-group="${pill.key}" data-unit="${pill.unit}">
              <span>${esc(pill.label)}</span>
            </button>
          `;
        }).join('')}
      </div>

      <!-- Progressive-Disclosure Advanced Filter Drawer -->
      ${
        bigBoardFilterDrawerOpen
          ? `
        <div class="big-board-filter-drawer" id="bigBoardFilterDrawer" data-big-board-drawer>
          <div class="bb-drawer-group">
            <div class="bb-drawer-label">Unit Scope</div>
            <div class="bb-drawer-chips">
              <button type="button" class="pill-btn big-board-pos-pill ${boardQuery.posGroup === 'ALL' && boardQuery.positions.length === 0 ? 'active' : ''}"
                      data-action="set-big-board-pos" data-pos-group="ALL">All</button>
              <button type="button" class="pill-btn big-board-pos-pill ${boardQuery.posGroup === 'OFF' ? 'active' : ''}"
                      data-action="set-big-board-pos" data-pos-group="OFF">Offense</button>
              <button type="button" class="pill-btn big-board-pos-pill ${boardQuery.posGroup === 'DEF' ? 'active' : ''}"
                      data-action="set-big-board-pos" data-pos-group="DEF">Defense</button>
            </div>
          </div>

          <div class="bb-drawer-group">
            <div class="bb-drawer-label">Offense Positions (Multi-Select)</div>
            <div class="bb-drawer-chips">
              ${BIG_BOARD_OFFENSE_POSITIONS.map(posKey => {
                const active = boardQuery.positions.includes(posKey);
                return `
                  <button type="button" class="pill-btn big-board-pos-pill ${active ? 'active' : ''}"
                          data-action="toggle-big-board-pos-chip" data-pos="${posKey}">
                    ${esc(posKey)}
                  </button>
                `;
              }).join('')}
            </div>
          </div>

          <div class="bb-drawer-group">
            <div class="bb-drawer-label">Defense Positions (Multi-Select)</div>
            <div class="bb-drawer-chips">
              ${BIG_BOARD_DEFENSE_POSITIONS.map(posKey => {
                const active = boardQuery.positions.includes(posKey);
                return `
                  <button type="button" class="pill-btn big-board-pos-pill ${active ? 'active' : ''}"
                          data-action="toggle-big-board-pos-chip" data-pos="${posKey}">
                    ${esc(posKey)}
                  </button>
                `;
              }).join('')}
            </div>
          </div>

          <div class="bb-drawer-group">
            <div class="bb-drawer-label">Draft Range &amp; Capital Tier</div>
            <div class="bb-drawer-chips">
              ${getBigBoardRangeOptions().map(ro => `
                <button type="button" class="pill-btn big-board-pos-pill ${boardQuery.range === ro.key ? 'active' : ''}"
                        data-action="set-big-board-range" data-range="${ro.key}">
                  ${esc(ro.label)}
                </button>
              `).join('')}
            </div>
          </div>

          <div class="bb-drawer-group">
            <div class="bb-drawer-label">Board Agreement &amp; Coverage</div>
            <div class="bb-drawer-chips">
              ${BIG_BOARD_AGREEMENT_OPTIONS.map(ao => `
                <button type="button" class="pill-btn big-board-pos-pill ${boardQuery.agreement === ao.key ? 'active' : ''}"
                        data-action="set-big-board-agreement" data-agree="${ao.key}">
                  ${esc(ao.label)}
                </button>
              `).join('')}
              <button type="button" class="pill-btn big-board-pos-pill ${boardQuery.rankedOnly ? 'active' : ''}"
                      data-action="toggle-big-board-ranked-only"
                      aria-pressed="${boardQuery.rankedOnly ? 'true' : 'false'}">
                ${boardQuery.rankedOnly ? '✓ ' : ''}Ranked on Selected Board (Hide NR)
              </button>
            </div>
          </div>
        </div>
      `
          : ''
      }

      ${
        visibleBigBoard.length > 0
          ? `
        <!-- Desktop 8-Column Sortable Table Header (Hidden on Mobile via CSS) -->
        <div class="big-board-desktop-thead" role="row" aria-label="Sortable Big Board Columns">
          ${renderDesktopSortHeaderCell({
            colKey: 'consensus',
            title: 'Cons.',
            sub: 'Baseline',
            jargonKey: 'consensus_big_board',
            activeSortField: boardQuery.sortField,
            activeSortDir: boardQuery.sortDir,
            extraCls: 'bb-col-cons'
          })}
          ${renderDesktopSortHeaderCell({
            colKey: 'name',
            title: 'Player',
            sub: 'Click row for dossier',
            activeSortField: boardQuery.sortField,
            activeSortDir: boardQuery.sortDir,
            extraCls: 'bb-col-player'
          })}
          ${renderDesktopSortHeaderCell({
            colKey: 'pos',
            title: 'Pos',
            activeSortField: boardQuery.sortField,
            activeSortDir: boardQuery.sortDir,
            extraCls: 'bb-col-pos'
          })}
          <div class="bb-th bb-th-static bb-col-school"><div class="bb-th-top"><span class="bb-th-title">School</span></div></div>
          ${renderDesktopSortHeaderCell({
            colKey: 'tier',
            title: 'Tier',
            jargonKey: 'draft_tier_system',
            activeSortField: boardQuery.sortField,
            activeSortDir: boardQuery.sortDir,
            extraCls: 'bb-col-tier'
          })}
          ${renderDesktopSortHeaderCell({
            colKey: 'buzz',
            title: 'Likely',
            sub: 'Draft Order',
            jargonKey: 'draft_buzz_edp',
            activeSortField: boardQuery.sortField,
            activeSortDir: boardQuery.sortDir,
            extraCls: 'bb-col-lens'
          })}
          ${renderDesktopSortHeaderCell({
            colKey: 'pff',
            title: 'PFF',
            sub: 'NFL Perf.',
            jargonKey: 'pff_big_board',
            activeSortField: boardQuery.sortField,
            activeSortDir: boardQuery.sortDir,
            extraCls: 'bb-col-lens'
          })}
          ${renderDesktopSortHeaderCell({
            colKey: 'spread',
            title: 'Spread',
            sub: 'Max Δ',
            jargonKey: 'board_spread_delta',
            activeSortField: boardQuery.sortField,
            activeSortDir: boardQuery.sortDir,
            extraCls: 'bb-col-spread'
          })}
        </div>

        <div class="big-board-list" data-big-board-list>
          ${visibleBigBoard
            .map(b =>
              renderBigBoardProspectItemHtml(b, {
                sfPickOverall: sfFirstPickOverall,
                activeLens: boardQuery.activeLens,
                mockSitesByKey,
                isOpen: bigBoardExpandedIds.has(b.id)
              })
            )
            .join('')}
        </div>

        <div class="big-board-pagination-row">
          ${
            !isNarrowedByFilter && boardQuery.filteredCount > 25
              ? `<button type="button" class="btn-ghost" style="flex:1" data-action="toggle-big-board-expand">
                  ${iconSvg(bigBoardExpanded || bigBoardShowAll ? 'chevronUp' : 'chevronDown', 13)}
                  <span>${
                    bigBoardExpanded || bigBoardShowAll
                      ? 'Show Top 25 Only'
                      : `View Top 100 Prospects (${Math.min(100, boardQuery.filteredCount) - 25} more)`
                  }</span>
                </button>`
              : ''
          }
          ${
            (bigBoardExpanded || isNarrowedByFilter) && !bigBoardShowAll && boardQuery.filteredCount > visibleBigBoard.length
              ? `<button type="button" class="btn-ghost" style="flex:1" data-action="show-all-big-board">
                  ${iconSvg('chevronDown', 13)}
                  <span>Show All ${boardQuery.filteredCount} Prospects</span>
                </button>`
              : ''
          }
        </div>
      `
          : `<div class="subcard-panel" style="font-size:12px;color:var(--text-secondary)">No prospects match current filters. <button type="button" class="bb-inline-reset" data-action="reset-big-board-filters">Reset filters</button></div>`
      }
    </section>

    <section class="card" id="combineLeaderboardCard" data-combine-card data-combine-blank="${combineWindow.isBlankWindow ? 'true' : 'false'}">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        <h3 class="card-title">${
          combineWindow.isBlankWindow
            ? `${combineWindow.targetCombineYear} Combine Leaderboard`
            : `Combine Leaderboard (${filteredCombine.length})`
        }</h3>
      </div>
      ${
        combineWindow.isBlankWindow
          ? `
        <div class="subcard-panel combine-blank-panel" data-combine-blank-note>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:3px">
            <strong style="font-size:12.5px;color:var(--gold-bright)">Awaiting ${combineWindow.targetCombineYear} NFL Scouting Combine Results</strong>
            <span class="badge badge-neutral mono">Est. ${esc(combineWindow.combineStartDisplay)}</span>
          </div>
          <div style="font-size:12px;color:var(--text-secondary)">
            Prior-year Combine results are excluded so only ${combineWindow.targetCombineYear} draft prospects appear here. Live 40-yard dash, 10-yard split, jumps, 3-cone, and ${jargonTerm('RAS', 'ras')} percentiles populate automatically once ${combineWindow.targetCombineYear} drills are recorded in Indianapolis.
          </div>
        </div>
      `
          : `
        <div class="search-input-wrap" style="margin-bottom:8px">
          ${iconSvg('search', 15, 'search-input-icon')}
          <input type="search" id="combineSearchInput" class="text-input has-lead-icon"
                 placeholder="Filter Combine athletes by name, position, college…" value="${esc(combineSearch)}" aria-label="Search Combine Results" />
        </div>
        <div class="table-scroll">
          <table class="data-table mono">
            <thead><tr><th>Athlete</th><th>Pos</th><th>School</th><th>Ht / Wt</th><th>40-Yd</th><th>Vert</th><th>3-Cone</th><th>${jargonTerm('RAS', 'ras')}</th></tr></thead>
            <tbody>
              ${filteredCombine
                .slice(0, 35)
                .map(c => {
                  const sfMatch = c.playerId ? { id: c.playerId } : lookupRosterPlayerByName(c.name);
                  const fallbackPfr = `https://www.pro-football-reference.com/search/search.fcgi?search=${encodeURIComponent(c.name || '')}`;
                  const safeProfUrl = sanitizeExternalUrl(c.profileUrl, fallbackPfr);
                  const athleteCellHtml = sfMatch?.id
                    ? `<span class="inline-player-link" role="button" tabindex="0" data-action="open-player-sheet" data-player-id="${esc(sfMatch.id)}" data-initial-tab="spider">${esc(c.name)}</span>`
                    : `<a href="${esc(safeProfUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link"><strong>${esc(c.name)}</strong> ${iconSvg('externalLink', 9)}</a>`;
                  return `
                <tr>
                  <td style="font-family:var(--font-sans)">${athleteCellHtml}</td>
                  <td>${esc(c.pos)}</td>
                  <td style="font-family:var(--font-sans)">${esc(c.school)}</td>
                  <td>${esc(c.ht)} / ${c.wt ?? '—'}</td>
                  <td>${c.forty ?? '—'}</td>
                  <td>${c.vertical ?? '—'}</td>
                  <td>${c.threeCone ?? '—'}</td>
                  <td><span class="badge badge-positive">${Number(c.ras).toFixed(2)}</span></td>
                </tr>
              `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `
      }
    </section>
  `;
}

function renderDraftClassAndUdfas(appData, expandedDraftSpiderIdx, activeVideosSet = new Set(), { draftInlineTabsHtml = '' } = {}) {
  const dc = appData?.seasonal?.draftClass2026 || {};
  const draftYear = Number(dc.draftYear) || Number(appData?.meta?.seasonYear) || 2026;
  const picks = dc.picks || [];
  const udfas = dc.priorityUdfas || [];

  return `
    <section class="card">
      ${draftInlineTabsHtml}
      <div class="card-header">
        <div class="card-header-left">
          <div class="card-icon-badge" aria-hidden="true">${iconSvg('radar', 18)}</div>
          <div class="card-title-group">
            <h2 class="card-title">${draftYear} Draft Class (${picks.length} Picks)</h2>
          </div>
        </div>
      </div>

      <div class="editorial-list draft-recap-list">
        ${picks
          .map((pk, idx) => {
            const vidKey = `draft26_${pk.pick}_${pk.highlightVideo?.videoId || idx}`;
            const isVidPlaying = activeVideosSet.has(vidKey);
            const isSpiderOpen = expandedDraftSpiderIdx === idx;
            const stealBadge =
              pk.stealDelta > 0
                ? `<span class="badge badge-positive mono">+${pk.stealDelta} Value Steal (Board #${pk.consensusBigBoardRank})</span>`
                : `<span class="badge badge-gold mono">Board #${pk.consensusBigBoardRank}</span>`;

            return `
              <div class="brief-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                  <div style="display:flex;align-items:center;gap:9px;min-width:0">
                    <span style="cursor:${pk.playerId ? 'pointer' : 'default'};display:inline-flex" ${pk.playerId ? `data-action="open-player-sheet" data-player-id="${esc(pk.playerId)}"` : ''}>
                      ${renderPlayerAvatarHtml({ name: pk.name, jersey: pk.jersey, headshotUrl: pk.headshotUrl }, 40, { showJerseyBadge: pk.jersey != null })}
                    </span>
                    <div style="min-width:0">
                      <span class="badge badge-scarlet mono">Rd ${pk.round} • Pick #${pk.pick}</span>
                      ${
                        pk.playerId
                          ? `<span class="inline-player-link" role="button" tabindex="0" style="font-size:14.5px;margin-left:5px" data-action="open-player-sheet" data-player-id="${esc(pk.playerId)}">${esc(pk.name)}</span>`
                          : `<strong style="font-size:14.5px;margin-left:5px">${esc(pk.name)}</strong>`
                      }
                      <span style="color:var(--gold-bright);font-weight:700"> ${esc(pk.position)} • ${esc(pk.college)}</span>
                      ${
                        sanitizeExternalUrl(pk.nflScoutingUrl, null)
                          ? `<a href="${esc(sanitizeExternalUrl(pk.nflScoutingUrl))}" target="_blank" rel="noopener noreferrer" class="ext-link" style="font-size:11px;margin-left:6px" title="Lance Zierlein NFL.com Scouting Profile">NFL Scouting ${iconSvg('externalLink', 10)}</a>`
                          : ''
                      }
                      ${
                        pk.pfrUrl
                          ? `<a href="${esc(pk.pfrUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link" style="font-size:11px;margin-left:6px">PFR ${iconSvg('externalLink', 10)}</a>`
                          : ''
                      }
                    </div>
                  </div>
                  ${stealBadge}
                </div>

                <div style="font-size:12.5px;color:var(--text-secondary)">${escJargon(pk.roleSummary, { excludePlayerId: pk.playerId })}</div>

                <ul class="brief-bullets">
                  ${(pk.strengths || []).map(s => `<li>${escJargon(s, { excludePlayerId: pk.playerId })}</li>`).join('')}
                </ul>

                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                  <span class="mono" style="font-size:11.5px;color:var(--text-muted)">Est. 4-Yr Deal: ${formatCompactDollars(pk.estimated4YrRookieTotal)}</span>
                  <button type="button" class="btn-ghost" data-action="toggle-draft-spider" data-draft-idx="${idx}">
                    ${iconSvg(isSpiderOpen ? 'chevronUp' : 'radar', 13)}
                    <span>${isSpiderOpen ? 'Hide Spider Chart' : 'Athletic Spider Chart'}</span>
                  </button>
                </div>

                ${isSpiderOpen ? renderSpiderChartHtml(pk.spiderProfile, pk.name) : ''}

                ${
                  pk.highlightVideo?.videoId
                    ? renderVideoEmbedOrFacade(
                        vidKey,
                        pk.highlightVideo.videoId,
                        0,
                        pk.highlightVideo.title || `${pk.name} College Highlights`,
                        pk.highlightVideo.channel,
                        isVidPlaying,
                        pk.highlightVideo.embeddable !== false
                      )
                    : ''
                }
              </div>
            `;
          })
          .join('')}
      </div>
    </section>

    <section class="card">
      <h3 class="card-title" style="margin-bottom:8px">Priority ${jargonTerm('UDFAs', 'udfa')} (${udfas.length})</h3>
      <div class="editorial-list draft-recap-list">
        ${udfas
          .map((u, idx) => {
            const vidKey = `udfa26_${idx}_${u.highlightVideo?.videoId || idx}`;
            return `
              <div class="brief-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                  <div style="display:flex;align-items:center;gap:9px;min-width:0">
                    <span style="cursor:${u.playerId ? 'pointer' : 'default'};display:inline-flex" ${u.playerId ? `data-action="open-player-sheet" data-player-id="${esc(u.playerId)}"` : ''}>
                      ${renderPlayerAvatarHtml({ name: u.displayName || u.name, jersey: u.jersey, headshotUrl: u.headshotUrl }, 38, { showJerseyBadge: u.jersey != null })}
                    </span>
                    <div>
                      ${
                        u.playerId
                          ? `<span class="inline-player-link" role="button" tabindex="0" data-action="open-player-sheet" data-player-id="${esc(u.playerId)}">${esc(u.displayName || u.name)} (${esc(u.position)})</span>`
                          : `<strong>${esc(u.displayName || u.name)} (${esc(u.position)})</strong>`
                      }
                      ${
                        u.otcUrl
                          ? `<a href="${esc(u.otcUrl)}" target="_blank" rel="noopener noreferrer" class="ext-link" style="font-size:11px;margin-left:6px">OTC ${iconSvg('externalLink', 10)}</a>`
                          : ''
                      }
                    </div>
                  </div>
                  ${
                    Number(u.guaranteedTotal) > 0
                      ? `<span class="badge badge-gold mono">${formatCompactDollars(u.guaranteedTotal)} Guaranteed</span>`
                      : u.status
                        ? `<span class="badge badge-gold mono">${esc(u.status)}</span>`
                        : ''
                  }
                </div>
                ${u.rosterOddsNote ? `<div style="font-size:12px;color:var(--emerald)">${esc(u.rosterOddsNote)}</div>` : ''}
                <div style="font-size:12.5px;color:var(--text-secondary)">${escJargon(u.roleSummary, { excludePlayerId: u.playerId })}</div>
                ${
                  u.highlightVideo?.videoId
                    ? renderVideoEmbedOrFacade(
                        vidKey,
                        u.highlightVideo.videoId,
                        0,
                        u.highlightVideo.title,
                        u.highlightVideo.channel,
                        activeVideosSet.has(vidKey),
                        u.highlightVideo.embeddable !== false
                      )
                    : ''
                }
              </div>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}
