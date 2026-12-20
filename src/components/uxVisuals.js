/**
 * Elevated High-Signal Visual Analytics & Interactive Micro-Components
 * Shared across all 32 NFL team sites (light & dark themes, dynamic CSS custom properties).
 * Zero external charting libraries — pure deterministic inline SVG + semantic HTML.
 */

import {
  esc,
  escJargon,
  espnTeamLogoUrl,
  renderPlayerAvatarHtml,
  renderTeamLogoHtml,
  playProbBadgeClass,
  rankBadgeClass
} from '../views/uiHelpers.js';
import { optimizeImageUrlForSlot } from '../engine/salientMediaEngine.js';
import { iconSvg } from '../views/icons.js';
import { getActiveTeamConfig, getTeamByAbbr } from '../config/teamRegistry.js';
import { formatCompactDollars, simulateCapScenario } from '../engine/capSimulator.js';
import { resolvePracticeDayColumnLabels } from '../engine/injuryProbabilityModel.js';
import { buildCrossTeamLinkAttrs } from '../services/crossTeamLinkService.js';
import { jargonTerm } from '../engine/jargonGlossary.js';
import { buildWeeklyImpactHealthModel } from '../engine/rosterHealthTrendEngine.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function parseHexRgb(rawHex) {
  const clean = String(rawHex || '').trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

export function resolveDistinctTeamBarColors(activeAbbr = 'SF', oppAbbr = 'OPP') {
  const aCfg = getTeamByAbbr(activeAbbr) || getActiveTeamConfig();
  const oCfg = getTeamByAbbr(oppAbbr);
  const aHex = aCfg?.themes?.dark?.primaryBright || aCfg?.themes?.dark?.primary || '#D41919';
  let oHex = oCfg?.themes?.dark?.primaryBright || oCfg?.themes?.dark?.primary || '#38BDF8';
  const aRgb = parseHexRgb(aHex);
  const oRgb = parseHexRgb(oHex);
  if (aRgb && oRgb) {
    const dist = Math.hypot(aRgb[0] - oRgb[0], aRgb[1] - oRgb[1], aRgb[2] - oRgb[2]);
    if (dist < 78) {
      oHex = oCfg?.themes?.dark?.secondaryBright || '#38BDF8';
      const oRgb2 = parseHexRgb(oHex);
      if (oRgb2 && Math.hypot(aRgb[0] - oRgb2[0], aRgb[1] - oRgb2[1], aRgb[2] - oRgb2[2]) < 70) {
        oHex = '#38BDF8';
      }
    }
  }
  return { activeColor: aHex, oppColor: oHex };
}

/* ==========================================================================
   1. VISUAL 3-PIP PRACTICE PROGRESSION (Wed / Thu / Fri)
   ========================================================================== */

function classifyPracticePip(rawVal, isEst = false) {
  const rawStr = String(rawVal ?? '').trim();
  const hasInlineEst = /\(est\)|est\./i.test(rawStr);
  const effEst = Boolean(isEst || hasInlineEst);
  const s = rawStr.replace(/\(est\.?\)|^est\.?\s*/gi, '').trim();
  if (!s || s === '-' || s === '—') {
    return { code: '—', tone: 'empty', fullLabel: 'Not listed', isEst: false };
  }
  if (/^dnp$/i.test(s)) return { code: 'D', tone: 'dnp', fullLabel: effEst ? 'Est DNP' : 'DNP', isEst: effEst };
  if (/^lp$/i.test(s) || /^limited/i.test(s)) return { code: 'L', tone: 'lp', fullLabel: effEst ? 'Est LP' : 'Limited (LP)', isEst: effEst };
  if (/^fp$/i.test(s) || /^full/i.test(s)) return { code: 'F', tone: 'fp', fullLabel: effEst ? 'Est FP' : 'Full (FP)', isEst: effEst };
  if (/rest|vet/i.test(s)) return { code: 'R', tone: 'rest', fullLabel: effEst ? 'Est Vet Rest' : 'Vet Rest', isEst: effEst };
  if (/^out$/i.test(s)) return { code: 'O', tone: 'dnp', fullLabel: 'Out', isEst: effEst };
  return { code: s.slice(0, 1).toUpperCase(), tone: 'lp', fullLabel: effEst ? `Est ${s}` : s, isEst: effEst };
}

export function renderPracticePipsHtml(row = {}, { showDayLabels = false, dayLabels = null, kickoffIso = '' } = {}) {
  const est = row?.estimatedSlots || row?._estimatedSlots || {};
  const cols =
    dayLabels && Array.isArray(dayLabels.short) && Array.isArray(dayLabels.full)
      ? dayLabels
      : resolvePracticeDayColumnLabels(kickoffIso || '');
  const days = [
    { day: cols.short[0] || 'W', ...classifyPracticePip(row?.wed, Boolean(est.wed)) },
    { day: cols.short[1] || 'T', ...classifyPracticePip(row?.thu, Boolean(est.thu)) },
    { day: cols.short[2] || 'F', ...classifyPracticePip(row?.fri, Boolean(est.fri)) }
  ];
  const tip = `${cols.full[0] || 'Wed'}: ${days[0].fullLabel} · ${cols.full[1] || 'Thu'}: ${days[1].fullLabel} · ${cols.full[2] || 'Fri'}: ${days[2].fullLabel}`;
  return `
    <span class="prac-pips-group" data-practice-pips="true" title="${esc(tip)}" aria-label="${esc(tip)}">
      ${days
        .map(
          d => `
        <span class="prac-pip-slot">
          ${showDayLabels ? `<span class="prac-pip-day mono">${d.day}</span>` : ''}
          <span class="prac-pip is-${d.tone}${d.isEst ? ' is-est' : ''} mono"${d.isEst ? ' data-practice-est' : ''}>${esc(d.code)}</span>
        </span>
      `
        )
        .join('')}
    </span>
  `;
}

export function renderPracticePipsKeyHtml(rows = [], { hasEstimatedSlots = null } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  let hasRest = false;
  let hasOut = false;
  let detectedEst = false;
  for (const row of list) {
    const est = row?.estimatedSlots || row?._estimatedSlots || {};
    const slots = [
      classifyPracticePip(row?.wed, Boolean(est.wed)),
      classifyPracticePip(row?.thu, Boolean(est.thu)),
      classifyPracticePip(row?.fri, Boolean(est.fri))
    ];
    for (const sl of slots) {
      if (sl.tone === 'rest') hasRest = true;
      if (sl.code === 'O') hasOut = true;
      if (sl.isEst) detectedEst = true;
    }
  }
  const showEst = typeof hasEstimatedSlots === 'boolean' ? hasEstimatedSlots : detectedEst;

  return `
    <div class="prac-key-bar" data-practice-pips-key="true" role="note" aria-label="Practice participation key">
      <span class="prac-key-item">
        <span class="prac-pip is-dnp is-key mono" aria-hidden="true">D</span>
        <span>${jargonTerm('Did Not Practice', 'dnp')}</span>
      </span>
      <span class="prac-key-item">
        <span class="prac-pip is-lp is-key mono" aria-hidden="true">L</span>
        <span>${jargonTerm('Limited', 'lp')}</span>
      </span>
      <span class="prac-key-item">
        <span class="prac-pip is-fp is-key mono" aria-hidden="true">F</span>
        <span>${jargonTerm('Full', 'fp')}</span>
      </span>
      ${
        hasRest
          ? `<span class="prac-key-item">
              <span class="prac-pip is-rest is-key mono" aria-hidden="true">R</span>
              <span>${jargonTerm('Vet Rest', 'nir')}</span>
            </span>`
          : ''
      }
      ${
        hasOut
          ? `<span class="prac-key-item">
              <span class="prac-pip is-dnp is-key mono" aria-hidden="true">O</span>
              <span>Out</span>
            </span>`
          : ''
      }
      <span class="prac-key-item">
        <span class="prac-pip is-empty is-key mono" aria-hidden="true">—</span>
        <span>Not Listed</span>
      </span>
      ${
        showEst
          ? `<span class="prac-key-item prac-est-legend" data-practice-est-legend title="Dashed ring indicates provisional early beat observations — replaced automatically once the official club injury report posts">
              <span class="prac-pip is-lp is-est is-key mono" aria-hidden="true">L</span>
              <span>Dashed = Beat Est. (Official Pending)</span>
            </span>`
          : ''
      }
    </div>
  `;
}

/* ==========================================================================
   2. IMPACT-WEIGHTED ROSTER HEALTH TREND (League-Correlated Sparkline)
   ========================================================================== */

export function buildWeeklyTeamHealthSeries(appData = null) {
  const activeTeam = getActiveTeamConfig();
  return buildWeeklyImpactHealthModel(appData, { teamAbbr: activeTeam?.abbr || appData?.meta?.teamAbbr || null }).series;
}

export function renderHealthAvailabilityTrendSvg(appData = null) {
  const activeTeam = getActiveTeamConfig();
  const teamAbbr = activeTeam?.abbr || appData?.meta?.teamAbbr || 'TEAM';
  const teamLabel = activeTeam?.nickname || teamAbbr;
  const model = buildWeeklyImpactHealthModel(appData, { teamAbbr });
  const { series, latest, prev, deltaVsPrev, nflAvgCurrent, vsNflAvg, leagueRank, leagueSize, statusTier, currentDrags, yMin, yMid, yMax } = model;
  if (!series || series.length < 2 || !latest || !prev) return '';

  const toneColorMap = {
    emerald: 'var(--emerald)',
    gold: 'var(--gold-bright)',
    amber: 'var(--amber)',
    crimson: 'var(--crimson)'
  };
  const scoreColor = toneColorMap[statusTier.tone] || 'var(--emerald)';
  const vsAvgChipTone = vsNflAvg >= 1.5 ? 'is-up' : vsNflAvg <= -1.5 ? 'is-down' : 'is-flat';
  const vsAvgText =
    Math.abs(vsNflAvg) < 0.5
      ? 'At NFL avg'
      : `${vsNflAvg > 0 ? '+' : ''}${vsNflAvg.toFixed(1)}% vs NFL`;

  const wowTone = deltaVsPrev >= 0.5 ? 'is-up' : deltaVsPrev <= -0.5 ? 'is-down' : 'is-flat';
  const wowText =
    Math.abs(deltaVsPrev) < 0.5
      ? `Steady vs ${prev.label}`
      : `${deltaVsPrev > 0 ? '↑ +' : '↓ '}${deltaVsPrev.toFixed(1)}% vs ${prev.label}`;

  const w = 340;
  const h = 84;
  const padL = 34;
  const padR = 12;
  const padT = 10;
  const padB = 18;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const span = Math.max(12, yMax - yMin);

  const toY = val => padT + plotH - ((clamp(val, yMin, yMax) - yMin) / span) * plotH;

  const pts = series.map((s, idx) => ({
    ...s,
    x: padL + (idx / Math.max(1, series.length - 1)) * plotW,
    y: toY(s.score),
    avgY: toY(s.nflAvg)
  }));

  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const avgLineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.avgY.toFixed(1)}`).join(' ');
  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const midY = toY(yMid);
  const midIdx = pts.length >= 5 ? Math.floor((pts.length - 1) / 2) : -1;
  const rankBadgeHtml =
    leagueRank && leagueSize >= 16
      ? `<button type="button" class="health-rank-pill is-${statusTier.tone} is-clickable mono" data-health-league-rank data-action="open-stat-rank-modal" data-rank-scope="health" data-rank-key="impact_weighted_health" aria-label="${esc(`View all ${leagueSize} NFL teams ranked by Impact-Weighted Health (currently #${leagueRank})`)}" title="Tap to view all ${leagueSize} NFL teams ranked by Impact-Weighted Health (#1 = healthiest)">#${leagueRank} of ${leagueSize} NFL ${iconSvg('chevronRight', 10)}</button>`
      : `<span class="health-rank-pill is-${statusTier.tone} mono" data-health-league-rank>${esc(statusTier.shortLabel)}</span>`;

  const topDrags = currentDrags.slice(0, 3);
  const driversHtml =
    topDrags.length > 0
      ? `<div class="health-trend-drivers" data-health-trend-drivers>
          <span class="health-drivers-lbl">Biggest ${esc(latest.label)} impact:</span>
          ${topDrags
            .map(
              d =>
                `<button type="button" class="inline-player-link health-driver-link" data-action="open-player-sheet" data-player-id="${esc(d.playerId)}" data-initial-tab="health">${esc(d.shortName)}</button><span class="health-driver-tag mono">(${esc(d.statusTag)})</span>`
            )
            .join('<span class="health-driver-sep">·</span>')}
        </div>`
      : `<div class="health-trend-drivers" data-health-trend-drivers>
          <span class="health-drivers-lbl">Core starters intact — minimal weighted impact lost in ${esc(latest.label)}</span>
        </div>`;

  const ariaLabel = `Impact-weighted roster health trend for ${teamLabel}, currently ${Math.round(latest.score)}% compared to NFL average ${Math.round(nflAvgCurrent)}%${leagueRank ? `, ranked #${leagueRank} of ${leagueSize} NFL teams` : ''}`;

  return `
    <div class="health-trend-box" data-health-availability-trend="true">
      <div class="health-trend-head">
        <div class="health-trend-title-wrap">
          <span class="sub-label" style="margin:0">${jargonTerm('Impact-Weighted Health', 'impact_weighted_health')}</span>
          ${rankBadgeHtml}
        </div>
        <div class="health-trend-readout">
          <span class="mono health-trend-score" style="color:${scoreColor}" data-health-trend-score>${Math.round(latest.score)}%</span>
          <span class="delta-chip ${vsAvgChipTone} mono" data-health-vs-nfl title="${esc(statusTier.label)} (NFL avg ${nflAvgCurrent.toFixed(1)}%)">${esc(vsAvgText)}</span>
        </div>
      </div>
      <div class="health-trend-legend-row">
        <div class="health-trend-legend">
          <span class="health-legend-item">
            <span class="health-legend-swatch is-team" style="background:${scoreColor}"></span>
            <span>${esc(teamLabel)}</span>
          </span>
          <span class="health-legend-item">
            <span class="health-legend-swatch is-nfl"></span>
            <span>NFL Avg (${Math.round(nflAvgCurrent)}%)</span>
          </span>
        </div>
        <span class="delta-chip ${wowTone} mono" data-health-wow-delta title="${esc(`Change from ${prev.label} (${prev.score.toFixed(1)}%) to ${latest.label} (${latest.score.toFixed(1)}%)`)}">${esc(wowText)}</span>
      </div>
      <svg viewBox="0 0 ${w} ${h}" class="health-trend-svg" role="img" aria-label="${esc(ariaLabel)}" data-health-y-min="${yMin}" data-health-y-max="${yMax}">
        <defs>
          <linearGradient id="healthTrendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${scoreColor}" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="${scoreColor}" stop-opacity="0.01"/>
          </linearGradient>
        </defs>
        <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" class="ux-chart-grid"/>
        <line x1="${padL}" y1="${midY.toFixed(1)}" x2="${w - padR}" y2="${midY.toFixed(1)}" class="ux-chart-grid"/>
        <line x1="${padL}" y1="${(padT + plotH).toFixed(1)}" x2="${w - padR}" y2="${(padT + plotH).toFixed(1)}" class="ux-chart-grid"/>
        <path d="${areaD}" fill="url(#healthTrendGrad)"/>
        <path d="${avgLineD}" fill="none" class="health-nfl-avg-line" data-health-nfl-avg-line="true"/>
        <path d="${lineD}" fill="none" stroke="${scoreColor}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        ${pts
          .map((p, idx) => {
            const missedStr =
              Array.isArray(p.missedTop) && p.missedTop.length > 0
                ? ` · Key impact: ${p.missedTop.map(m => `${m.shortName}${m.statusTag ? ` (${m.statusTag})` : ''}`).join(', ')}`
                : '';
            const vsStr = `${p.vsNflAvg >= 0 ? '+' : ''}${p.vsNflAvg.toFixed(1)}% vs NFL avg ${p.nflAvg.toFixed(1)}%`;
            const tip = `${p.label}${p.opp ? ` (${p.opp})` : ''}: ${p.score.toFixed(1)}% (${vsStr})${missedStr}`;
            return `
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${idx === pts.length - 1 ? 3.8 : 2.3}"
                  fill="${scoreColor}"
                  stroke="var(--bg-elevated)" stroke-width="1.3">
            <title>${esc(tip)}</title>
          </circle>
        `;
          })
          .join('')}
        <text x="${padL - 5}" y="${padT + 3}" text-anchor="end" class="ux-chart-axis">${yMax}%</text>
        <text x="${padL - 5}" y="${(midY + 3).toFixed(1)}" text-anchor="end" class="ux-chart-axis">${yMid}%</text>
        <text x="${padL - 5}" y="${(padT + plotH + 3).toFixed(1)}" text-anchor="end" class="ux-chart-axis">${yMin}%</text>
        <text x="${padL}" y="${h - 3}" text-anchor="start" class="ux-chart-axis">${esc(pts[0].label)}</text>
        ${
          midIdx > 0
            ? `<text x="${pts[midIdx].x.toFixed(1)}" y="${h - 3}" text-anchor="middle" class="ux-chart-axis">${esc(pts[midIdx].label)}</text>`
            : ''
        }
        <text x="${(w - padR).toFixed(1)}" y="${h - 3}" text-anchor="end" class="ux-chart-axis">${esc(latest.label)}</text>
      </svg>
      ${driversHtml}
    </div>
  `;
}

/* ==========================================================================
   3. 4-GAME IR RETURN PROGRESS TRACKER
   ========================================================================== */

export function renderIrProgressTrackerHtml(ir = {}, currentWeek = 1, schedule = [], byeWeek = null) {
  if (!ir || ir.isSeasonEnding || /^out for (?:the )?(?:\d{4} )?season\b/i.test(String(ir.projectedReturnWeek || ''))) {
    return '';
  }
  const eligWk = Number(ir.earliestEligibleWeek || 0);
  if (!eligWk) return '';
  const curWk = Math.max(1, Number(currentWeek || 1));
  const isEligible = curWk >= eligWk;
  let completed = 4;
  if (!isEligible) {
    const byeWeeks = new Set();
    const explicitBye = Number(byeWeek || 0);
    if (explicitBye >= 1 && explicitBye <= 18) {
      byeWeeks.add(explicitBye);
    }
    const regPlayedWeeks = new Set();
    for (const g of Array.isArray(schedule) ? schedule : []) {
      if (!g) continue;
      const wk = Number(g.week || 0);
      const isReg = !g.seasonType || String(g.seasonType).toUpperCase() === 'REG' || Number(g.seasonType) === 2;
      if (!isReg || wk < 1 || wk > 18) continue;
      if (g.isByeWeek || String(g.opponent?.abbr || g.oppAbbr || '').toUpperCase() === 'BYE') {
        byeWeeks.add(wk);
      } else {
        regPlayedWeeks.add(wk);
      }
    }
    // `schedule-matchup.json` omits the Bye week row (17 REG games across weeks 1..18): infer missing Bye week!
    if (byeWeeks.size === 0 && regPlayedWeeks.size >= 14 && regPlayedWeeks.size < 18) {
      for (let w = 1; w <= 18; w++) {
        if (!regPlayedWeeks.has(w)) byeWeeks.add(w);
      }
    }
    if (Number.isFinite(Number(ir.placedBeforeWeek)) && Number(ir.placedBeforeWeek) > 0) {
      let served = 0;
      for (let w = Number(ir.placedBeforeWeek); w < curWk; w++) {
        if (!byeWeeks.has(w)) served += 1;
      }
      completed = clamp(served, 0, 4);
    } else {
      let remGames = 0;
      for (let w = curWk; w < eligWk; w++) {
        if (!byeWeeks.has(w)) remGames += 1;
      }
      completed = clamp(4 - remGames, 0, 4);
    }
  }
  const statusLabel = ir.isPracticeWindowOpen
    ? '21-Day Window Open'
    : isEligible
      ? 'Eligible to Return'
      : `${completed}/4 Gms Served · Elig. Wk ${eligWk}`;

  return `
    <div class="ir-progress-wrap" data-ir-progress-bar="true">
      <div class="ir-progress-segs" aria-hidden="true">
        ${[1, 2, 3, 4]
          .map(
            step => `<span class="ir-progress-seg ${step <= completed ? (ir.isPracticeWindowOpen ? 'is-open-window' : 'is-served') : ''}"></span>`
          )
          .join('')}
      </div>
      <span class="ir-progress-lbl mono ${ir.isPracticeWindowOpen ? 'is-open-window' : ''}">${esc(statusLabel)}</span>
    </div>
  `;
}

/* ==========================================================================
   4. MATCHUP MIRRORED SPLIT-BARS (FotMob / Gamecast Tug-of-War Style)
   ========================================================================== */

export function renderMatchupSplitBarRowHtml({
  label = '',
  sfDisp = '—',
  sfRank = 16,
  oppDisp = '—',
  oppRank = 16,
  metricKey = '',
  activeAbbr = 'SF',
  activeName = '49ers',
  oppAbbr = 'OPP',
  oppName = 'Opponent',
  activeColor = 'var(--scarlet-bright)',
  oppColor = '#38BDF8',
  isOverall = false,
  jargonKey = ''
}) {
  const sfR = clamp(Number(sfRank || 16), 1, 32);
  const oppR = clamp(Number(oppRank || 16), 1, 32);
  const sfPct = clamp(((33 - sfR) / 32) * 100, 8, 100);
  const oppPct = clamp(((33 - oppR) / 32) * 100, 8, 100);
  const sfWins = sfR < oppR;
  const oppWins = oppR < sfR;

  const renderRankBtn = (rankNum, focusAbbr, focusLbl) => {
    if (!metricKey) {
      return `<span class="badge ${rankBadgeClass(rankNum)} mono">#${rankNum}</span>`;
    }
    return `
      <button type="button" class="rank-badge-trigger matchup-split-rank-btn"
              data-action="open-stat-rank-modal"
              data-rank-scope="team"
              data-rank-key="${esc(metricKey)}"
              data-focus-team="${esc(focusAbbr)}"
              aria-label="${esc(focusLbl)} Rank #${rankNum} — view 32-team leaderboard">
        <span class="badge ${rankBadgeClass(rankNum)} mono">#${rankNum}</span>
      </button>
    `;
  };

  const labelHtml = jargonKey
    ? jargonTerm(label, jargonKey)
    : escJargon(label, { maxTerms: 2, maxPlayers: 0 });

  return `
    <div class="matchup-split-row ${isOverall ? 'is-overall' : ''}" data-matchup-split-row="${esc(metricKey)}">
      <div class="matchup-split-top">
        <div class="matchup-split-side is-left ${sfWins ? 'is-winner' : ''}"${isOverall ? ' data-overall-col="sf-rank"' : ''}>
          <span class="mono matchup-split-val">${esc(sfDisp)}</span>
          ${renderRankBtn(sfR, activeAbbr, activeName)}
        </div>
        <div class="matchup-split-label">${labelHtml}</div>
        <div class="matchup-split-side is-right ${oppWins ? 'is-winner' : ''}"${isOverall ? ' data-overall-col="opp-rank"' : ''}>
          ${renderRankBtn(oppR, oppAbbr, oppName)}
          <span class="mono matchup-split-val">${esc(oppDisp)}</span>
        </div>
      </div>
      <div class="matchup-split-tracks" aria-hidden="true">
        <div class="matchup-split-track is-left">
          <span class="matchup-split-fill" style="width:${sfPct.toFixed(1)}%;background:${esc(activeColor)};opacity:${sfWins ? '1' : '0.45'}"></span>
        </div>
        <div class="matchup-split-divider"></div>
        <div class="matchup-split-track is-right">
          <span class="matchup-split-fill" style="width:${oppPct.toFixed(1)}%;background:${esc(oppColor)};opacity:${oppWins ? '1' : '0.45'}"></span>
        </div>
      </div>
    </div>
  `;
}

/* ==========================================================================
   5. INTERACTIVE 32-TEAM OFFENSE VS DEFENSE EPA QUADRANT SCATTER PLOT
   ========================================================================== */

export function renderLeagueEpaQuadrantSvg(
  appData = null,
  { mode = 'epa', selectedTeamAbbr = '' } = {}
) {
  const flat = appData?.scheduleMatchup?.teamStats?.flatByKey || {};
  const usePpg = mode === 'ppg';
  const offMetric = usePpg ? flat.off_pts_game : flat.total_off_epa_game || flat.off_pts_game;
  const defMetric = usePpg ? flat.def_pts_allowed_game : flat.def_epa_allowed_game || flat.def_pts_allowed_game;
  const offLb = Array.isArray(offMetric?.leaderboard) ? offMetric.leaderboard : [];
  const defLb = Array.isArray(defMetric?.leaderboard) ? defMetric.leaderboard : [];
  if (offLb.length < 16 || defLb.length < 16) return '';

  const defByTeam = new Map(defLb.map(r => [String(r.team || '').toUpperCase(), r]));
  let points = [];
  for (const o of offLb) {
    const abbr = String(o.team || '').toUpperCase();
    const d = defByTeam.get(abbr);
    if (!abbr || !d || !Number.isFinite(Number(o.val)) || !Number.isFinite(Number(d.val))) continue;
    points.push({
      abbr,
      offVal: Number(o.val),
      offRank: Number(o.rank || 16),
      offDisp: String(o.disp || o.val),
      defVal: Number(d.val),
      defRank: Number(d.rank || 16),
      defDisp: String(d.disp || d.val)
    });
  }
  if (points.length < 16) return '';

  // View-layer rescue: if PPG leaderboards are degenerate (all 0.0) despite populated 32-team
  // standings in simulatorInputs, derive exact PPG/PAPG ranks from standings so the chart never collapses.
  const hasDegenerateSpread = pts => {
    const oVals = pts.map(p => p.offVal);
    const dVals = pts.map(p => p.defVal);
    return Math.max(...oVals) - Math.min(...oVals) < 1e-4 && Math.max(...dVals) - Math.min(...dVals) < 1e-4;
  };
  if (usePpg && hasDegenerateSpread(points)) {
    const sim = appData?.seasonal?.playoffPicture?.simulatorInputs || {};
    const byAbbr = new Map();
    const ingestSim = (rawAbbr, st) => {
      const ab = String(rawAbbr || '').toUpperCase().replace(/^WSH$/, 'WAS').replace(/^LA$/, 'LAR');
      if (!ab || !st || byAbbr.has(ab)) return;
      const gp = Number(st.wins || 0) + Number(st.losses || 0) + Number(st.ties || 0);
      const pf = Number(st.pointsFor ?? st.pf);
      const pa = Number(st.pointsAgainst ?? st.pa);
      if (gp > 0 && Number.isFinite(pf) && Number.isFinite(pa) && (pf > 0 || pa > 0)) {
        byAbbr.set(ab, { abbr: ab, offVal: pf / gp, defVal: pa / gp });
      }
    };
    for (const list of [sim.conferenceTeams, sim.nfcTeams]) {
      if (Array.isArray(list)) list.forEach(t => ingestSim(t?.abbr, t));
    }
    for (const obj of [sim.otherConferenceStandings, sim.afcStandings]) {
      if (obj && typeof obj === 'object') Object.entries(obj).forEach(([ab, st]) => ingestSim(ab, st));
    }
    if (byAbbr.size >= 16) {
      const rescued = [...byAbbr.values()];
      const offSorted = [...rescued].sort((a, b) => b.offVal - a.offVal || a.abbr.localeCompare(b.abbr));
      const defSorted = [...rescued].sort((a, b) => a.defVal - b.defVal || a.abbr.localeCompare(b.abbr));
      const offRankMap = new Map(offSorted.map((r, i) => [r.abbr, i + 1]));
      const defRankMap = new Map(defSorted.map((r, i) => [r.abbr, i + 1]));
      points = rescued.map(r => ({
        abbr: r.abbr,
        offVal: Number(r.offVal.toFixed(4)),
        offRank: offRankMap.get(r.abbr) || 16,
        offDisp: r.offVal.toFixed(1),
        defVal: Number(r.defVal.toFixed(4)),
        defRank: defRankMap.get(r.abbr) || 16,
        defDisp: r.defVal.toFixed(1)
      }));
    }
  }

  const isDegenerateZero = hasDegenerateSpread(points);
  const activeTeam = getActiveTeamConfig();
  const oppAbbr = String(appData?.scheduleMatchup?.upcomingMatchup?.oppAbbr || '').toUpperCase();
  const selected = String(selectedTeamAbbr || '').toUpperCase();

  const offVals = points.map(p => p.offVal);
  const defVals = points.map(p => p.defVal);
  const offAvg = offVals.reduce((s, v) => s + v, 0) / offVals.length;
  const defAvg = defVals.reduce((s, v) => s + v, 0) / defVals.length;
  const offMin = Math.min(...offVals);
  const offMax = Math.max(...offVals);
  const defMin = Math.min(...defVals);
  const defMax = Math.max(...defVals);
  const offPad = Math.max(0.5, (offMax - offMin) * 0.11);
  const defPad = Math.max(0.5, (defMax - defMin) * 0.14);

  const svgW = 360;
  const svgH = 232;
  const padL = 28;
  const padR = 14;
  const padT = 18;
  const padB = 24;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const mapX = v => padL + ((v - (offMin - offPad)) / Math.max(1e-4, offMax - offMin + offPad * 2)) * plotW;
  // Invert Y so LOWER defensive EPA/PPG allowed = BETTER defense = HIGHER on chart (top-right = Contenders)
  const mapY = v => padT + ((v - (defMin - defPad)) / Math.max(1e-4, defMax - defMin + defPad * 2)) * plotH;

  const avgX = mapX(offAvg);
  const avgY = mapY(defAvg);

  // Order team logos so active, opponent, and selected render last (on top)
  const sortedPts = [...points].sort((a, b) => {
    const rankPrio = abbr => (abbr === selected ? 4 : abbr === activeTeam.abbr ? 3 : abbr === oppAbbr ? 2 : 1);
    return rankPrio(a.abbr) - rankPrio(b.abbr);
  });

  const selPoint = points.find(p => p.abbr === (selected || activeTeam.abbr)) || points.find(p => p.abbr === activeTeam.abbr) || points[0];
  const selCross =
    selPoint && selPoint.abbr !== activeTeam.abbr
      ? buildCrossTeamLinkAttrs(selPoint.abbr, { tab: 'season', sub: 'stats' })
      : '';
  const selCfg = selPoint ? getTeamByAbbr(selPoint.abbr) : null;

  return `
    <div class="epa-quadrant-card" data-epa-quadrant="true" data-quadrant-mode="${usePpg ? 'ppg' : 'epa'}">
      <div class="epa-quadrant-head">
        <div>
          <span class="sub-label" style="margin:0">32-Team ${usePpg ? 'Scoring vs. Defense' : 'EPA Efficiency'} Tiers</span>
        </div>
        <div class="segmented-control compact-seg epa-quad-toggle" role="group" aria-label="Quadrant Metric">
          <button type="button" class="pill-btn seg-btn ${!usePpg ? 'active' : ''}" data-action="set-stats-quadrant-mode" data-quad-mode="epa">EPA/Gm</button>
          <button type="button" class="pill-btn seg-btn ${usePpg ? 'active' : ''}" data-action="set-stats-quadrant-mode" data-quad-mode="ppg">PPG</button>
        </div>
      </div>

      <svg viewBox="0 0 ${svgW} ${svgH}" class="epa-quadrant-svg" role="img" aria-label="32-team NFL Offense vs Defense team logo scatter plot">
        <!-- Quadrant shading for elite top-right zone -->
        <rect x="${avgX.toFixed(1)}" y="${padT}" width="${Math.max(0, svgW - padR - avgX).toFixed(1)}" height="${Math.max(0, avgY - padT).toFixed(1)}" fill="var(--emerald)" fill-opacity="0.06"/>
        <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="none" stroke="var(--border-subtle)" stroke-width="1" rx="6"/>
        <line x1="${avgX.toFixed(1)}" y1="${padT}" x2="${avgX.toFixed(1)}" y2="${(padT + plotH).toFixed(1)}" class="epa-quad-avg-line"/>
        <line x1="${padL}" y1="${avgY.toFixed(1)}" x2="${(padL + plotW).toFixed(1)}" y2="${avgY.toFixed(1)}" class="epa-quad-avg-line"/>

        <text x="${(svgW - padR - 5).toFixed(1)}" y="${padT + 11}" text-anchor="end" class="epa-quad-corner is-elite">Contenders</text>
        <text x="${padL + 5}" y="${padT + 11}" text-anchor="start" class="epa-quad-corner">Defense-First</text>
        <text x="${(svgW - padR - 5).toFixed(1)}" y="${(padT + plotH - 5).toFixed(1)}" text-anchor="end" class="epa-quad-corner">Shootout</text>
        <text x="${padL + 5}" y="${(padT + plotH - 5).toFixed(1)}" text-anchor="start" class="epa-quad-corner">Rebuilding</text>

        ${
          isDegenerateZero
            ? `<text x="${(padL + plotW / 2).toFixed(1)}" y="${(padT + plotH / 2 + 3).toFixed(1)}" text-anchor="middle" class="ux-chart-axis">Scoring tiers populate after Week 1 kickoff</text>`
            : sortedPts
                .map(p => {
                  const cx = mapX(p.offVal);
                  const cy = mapY(p.defVal);
                  const isAct = p.abbr === activeTeam.abbr;
                  const isOpp = Boolean(oppAbbr && p.abbr === oppAbbr && !isAct);
                  const isSel = p.abbr === selPoint?.abbr;
                  const dotCls = isAct
                    ? 'is-active'
                    : isOpp
                      ? 'is-opp'
                      : isSel
                        ? 'is-selected'
                        : 'is-other';
                  const ringR = isAct ? 11.5 : isOpp || isSel ? 10.2 : 8.5;
                  const logoSz = isAct ? 19.5 : isOpp || isSel ? 17.2 : 14.8;
                  const halfSz = logoSz / 2;
                  const showLbl = isAct || isOpp || isSel;
                  const placeLblBelow = cy - ringR - 10 < padT;
                  const lblY = placeLblBelow ? cy + ringR + 8.5 : cy - ringR - 3.2;
                  const resolvedLogo = espnTeamLogoUrl(p.abbr);
                  const optLogo = optimizeImageUrlForSlot(resolvedLogo, 'logo');
                  const logoSrc = optLogo.src || resolvedLogo;
                  const tmCfg = getTeamByAbbr(p.abbr);
                  const tmName = tmCfg?.nickname || p.abbr;
                  const tooltip = `${tmName} (${p.abbr}): Off #${p.offRank} (${p.offDisp}), Def #${p.defRank} (${p.defDisp})`;
                  return `
              <g class="epa-quad-node ${dotCls}${isSel ? ' is-inspected' : ''}" role="button" tabindex="0"
                 data-action="select-quadrant-team" data-quad-team="${esc(p.abbr)}"
                 aria-label="${esc(`${p.abbr}: Off #${p.offRank} (${p.offDisp}), Def #${p.defRank} (${p.defDisp})`)}">
                <title>${esc(tooltip)}</title>
                ${isAct ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="15" class="epa-quad-pulse"/>` : ''}
                ${isSel && !isAct ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="13.2" class="epa-quad-sel-ring"/>` : ''}
                <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${ringR.toFixed(1)}" class="epa-quad-logo-bg"/>
                <text x="${cx.toFixed(1)}" y="${(cy + 2.4).toFixed(1)}" text-anchor="middle" class="epa-quad-fallback-abbr" aria-hidden="true">${esc(p.abbr)}</text>
                <image class="epa-quad-logo" href="${esc(logoSrc)}" ${optLogo.fallbackSrc ? `data-fallback-src="${esc(optLogo.fallbackSrc)}"` : ''}
                       x="${(cx - halfSz).toFixed(1)}" y="${(cy - halfSz).toFixed(1)}"
                       width="${logoSz.toFixed(1)}" height="${logoSz.toFixed(1)}"
                       preserveAspectRatio="xMidYMid meet"/>
                ${
                  showLbl
                    ? `<text x="${cx.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" class="epa-quad-lbl ${isAct ? 'is-active' : ''}">${esc(p.abbr)}</text>`
                    : ''
                }
              </g>
            `;
                })
                .join('')
        }

        <text x="${(padL + plotW / 2).toFixed(1)}" y="${svgH - 4}" text-anchor="middle" class="ux-chart-axis" data-quad-axis="offense">Better Offense (${usePpg || !flat.total_off_epa_game ? 'Pts/Gm' : 'Off EPA/Gm'}) →</text>
        <text x="9" y="${(padT + plotH / 2).toFixed(1)}" text-anchor="middle" transform="rotate(-90 9 ${(padT + plotH / 2).toFixed(1)})" class="ux-chart-axis" data-quad-axis="defense">Better Defense (${usePpg || !flat.def_epa_allowed_game ? 'Pts Allowed/Gm' : 'Def EPA/Gm'}) →</text>
      </svg>

      ${
        selPoint && !isDegenerateZero
          ? `
        <div class="epa-quad-readout mono" data-quad-readout="${esc(selPoint.abbr)}">
          <div class="epa-quad-readout-left">
            ${renderTeamLogoHtml(selPoint.abbr, '', 18)}
            <strong>${esc(selCfg?.nickname || selPoint.abbr)}</strong>
            <span>Off <strong>#${selPoint.offRank}</strong> (${esc(selPoint.offDisp)})</span>
            <span>·</span>
            <span>Def <strong>#${selPoint.defRank}</strong> (${esc(selPoint.defDisp)})</span>
          </div>
          ${
            selCross
              ? `<a ${selCross} class="epa-quad-jump-link">Open ${esc(selPoint.abbr)} ${iconSvg('chevronRight', 11)}</a>`
              : `<span class="badge badge-gold">${esc(activeTeam.abbr)}</span>`
          }
        </div>
      `
          : ''
      }
    </div>
  `;
}

/* ==========================================================================
   6. POWER RANKINGS 1–32 CONSENSUS RANGE TRACK
   ========================================================================== */

export function renderPowerRankingsTrackHtml(pwr = {}) {
  const sources = Array.isArray(pwr.sources) ? pwr.sources.filter(s => Number.isFinite(Number(s?.rank))) : [];
  if (sources.length === 0 || pwr.consensusRank == null) return '';
  const ranks = sources.map(s => clamp(Number(s.rank), 1, 32));
  const best = Math.min(...ranks);
  const worst = Math.max(...ranks);
  const cons = clamp(Number(pwr.consensusRank), 1, 32);
  // Left = #1 (0%), Right = #32 (100%)
  const pctFor = r => ((r - 1) / 31) * 100;
  const leftPct = pctFor(best);
  const widthPct = Math.max(2, pctFor(worst) - leftPct);
  const consPct = pctFor(cons);

  return `
    <div class="pwr-range-track-wrap" data-power-range-track="true">
      <div class="pwr-range-scale mono">
        <span>#1</span>
        <span>#32</span>
      </div>
      <div class="pwr-range-bar">
        <div class="pwr-range-span" style="left:${leftPct.toFixed(1)}%;width:${widthPct.toFixed(1)}%"></div>
        ${sources
          .map(
            s => `<span class="pwr-outlet-dot" style="left:${pctFor(clamp(Number(s.rank), 1, 32)).toFixed(1)}%" title="${esc(`${s.outlet}: #${s.rank}`)}"></span>`
          )
          .join('')}
        <span class="pwr-consensus-pin" style="left:${consPct.toFixed(1)}%" title="Consensus #${cons}"></span>
      </div>
    </div>
  `;
}

/* ==========================================================================
   7. BASEBALL-SAVANT STYLE POSITIONAL PERCENTILE SLIDERS (Player Stats)
   ========================================================================== */

export function renderSavantPercentileSlidersHtml(profile = null, playerId = '') {
  if (!profile) return '';
  const allRows = [
    ...(Array.isArray(profile.standardRows) ? profile.standardRows : []),
    ...(Array.isArray(profile.advancedRows) ? profile.advancedRows : [])
  ].filter(r => r && Number.isFinite(Number(r.rank)) && Number.isFinite(Number(r.totalPeers)) && Number(r.totalPeers) > 1);

  // Pick up to 5 highest-signal metrics (prefer EPA/efficiency/rate rows + headline volume)
  const scored = allRows.map(r => {
    const lbl = String(r.label || '').toLowerCase();
    let prio = 1;
    if (/epa|cpoe|ryoe|success|yards\/route|pressure|passer rating|qbr|yards\/att|yards\/carry|catch|target/i.test(lbl)) prio = 3;
    else if (/yards|tds|sacks|interceptions|tackles|tfl|passes def/i.test(lbl)) prio = 2;
    return { r, prio };
  });
  const top5 = scored
    .sort((a, b) => b.prio - a.prio)
    .slice(0, 5)
    .map(x => x.r);

  if (top5.length === 0) return '';

  return `
    <div class="savant-sliders-card" data-savant-percentiles="true">
      <div class="savant-sliders-head">
        <span class="sub-label" style="margin:0">Positional Percentiles</span>
        <span class="mono savant-legend">0 <span class="savant-legend-bar"></span> 99th</span>
      </div>
      <div class="savant-sliders-list">
        ${top5
          .map(r => {
            const rank = clamp(Number(r.rank), 1, Number(r.totalPeers));
            const total = Math.max(2, Number(r.totalPeers));
            const pct = clamp(Math.round(((total - rank + 1) / total) * 100), 1, 99);
            const tone = pct >= 80 ? 'is-elite' : pct >= 55 ? 'is-above' : pct >= 35 ? 'is-mid' : 'is-low';
            const clickable = Boolean(r.leaderboardKey);
            const tag = clickable ? 'button' : 'div';
            const attrs = clickable
              ? `type="button" data-action="open-stat-rank-modal" data-rank-scope="${esc(r.scope || 'player')}" data-rank-key="${esc(r.leaderboardKey)}" data-player-id="${esc(playerId || '')}"`
              : '';
            return `
              <${tag} class="savant-slider-row ${clickable ? 'is-clickable' : ''}" ${attrs}>
                <span class="savant-metric-lbl">${esc(r.label)}</span>
                <div class="savant-track-wrap">
                  <div class="savant-track">
                    <div class="savant-fill ${tone}" style="width:${pct}%"></div>
                    <span class="savant-node ${tone} mono" style="left:${pct}%">${pct}</span>
                  </div>
                </div>
                <span class="savant-val mono">${esc(r.displayValue)}</span>
              </${tag}>
            `;
          })
          .join('')}
      </div>
    </div>
  `;
}

/* ==========================================================================
   8. CAREER TRAJECTORY SPARKLINE SVG (Player Dossier -> Career)
   ========================================================================== */

export function renderCareerTrajectorySparklineSvg(seasons = [], position = '') {
  if (!Array.isArray(seasons) || seasons.length < 2) return '';
  const ordered = [...seasons].sort((a, b) => Number(a.season || 0) - Number(b.season || 0));
  const pos = String(position || '').toUpperCase();

  const readPassYds = s => Number(s?.passing?.yards ?? s?.passYds ?? s?.passingYards ?? 0);
  const readRushYds = s => Number(s?.rushing?.yards ?? s?.rushYds ?? s?.rushingYards ?? 0);
  const readRecYds = s => Number(s?.receiving?.yards ?? s?.recYds ?? s?.receivingYards ?? 0);
  const readSacks = s => Number(s?.defense?.sacks ?? s?.sacks ?? 0);
  const readTackles = s => Number(s?.defense?.totalTackles ?? s?.tackles ?? s?.combTackles ?? 0);
  const readFgMade = s => Number(s?.kicking?.fgMade ?? s?.fgMade ?? 0);

  let metricKey = 'games';
  let metricLabel = 'Games Played';
  if (pos === 'QB') {
    metricKey = ordered.some(s => readPassYds(s) > 0) ? 'passYds' : 'games';
    metricLabel = metricKey === 'passYds' ? 'Passing Yards' : 'Games Played';
  } else if (['RB', 'FB'].includes(pos)) {
    metricKey = ordered.some(s => readRushYds(s) > 0) ? 'rushYds' : 'games';
    metricLabel = metricKey === 'rushYds' ? 'Rushing Yards' : 'Games Played';
  } else if (['WR', 'TE'].includes(pos)) {
    metricKey = ordered.some(s => readRecYds(s) > 0) ? 'recYds' : 'games';
    metricLabel = metricKey === 'recYds' ? 'Receiving Yards' : 'Games Played';
  } else if (['K', 'PK'].includes(pos)) {
    metricKey = ordered.some(s => readFgMade(s) > 0) ? 'fgMade' : 'games';
    metricLabel = metricKey === 'fgMade' ? 'Field Goals Made' : 'Games Played';
  } else if (['DE', 'DT', 'EDGE', 'DL', 'NT', 'LB', 'ILB', 'OLB', 'CB', 'S', 'FS', 'SS', 'DB'].includes(pos)) {
    if (ordered.some(s => readSacks(s) >= 2)) {
      metricKey = 'sacks';
      metricLabel = 'Sacks';
    } else if (ordered.some(s => readTackles(s) > 0)) {
      metricKey = 'tackles';
      metricLabel = 'Tackles';
    }
  }

  const getVal = s => {
    if (metricKey === 'passYds') return readPassYds(s);
    if (metricKey === 'rushYds') return readRushYds(s);
    if (metricKey === 'recYds') return readRecYds(s);
    if (metricKey === 'sacks') return readSacks(s);
    if (metricKey === 'tackles') return readTackles(s);
    if (metricKey === 'fgMade') return readFgMade(s);
    return Number(s?.games ?? s?.gp ?? 0);
  };

  const vals = ordered.map(getVal);
  const maxVal = Math.max(1, ...vals);
  const w = 300;
  const h = 64;
  const padL = 32;
  const padR = 14;
  const padT = 10;
  const padB = 16;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const pts = ordered.map((s, idx) => {
    const v = vals[idx];
    return {
      yr: String(s.season || ''),
      v,
      x: padL + (idx / Math.max(1, ordered.length - 1)) * plotW,
      y: padT + plotH - (v / maxVal) * plotH
    };
  });
  const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaD = `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  return `
    <div class="career-spark-card" data-career-trajectory="true">
      <div class="career-spark-head">
        <span class="sub-label" style="margin:0">Career ${esc(metricLabel)} Arc</span>
        <span class="mono career-spark-peak">Peak: ${metricKey === 'sacks' ? maxVal.toFixed(1) : Math.round(maxVal).toLocaleString()}</span>
      </div>
      <svg viewBox="0 0 ${w} ${h}" class="career-spark-svg" role="img" aria-label="Career ${esc(metricLabel)} trajectory">
        <defs>
          <linearGradient id="careerArcGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--gold)" stop-opacity="0.26"/>
            <stop offset="100%" stop-color="var(--gold)" stop-opacity="0.01"/>
          </linearGradient>
        </defs>
        <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" class="ux-chart-grid"/>
        <line x1="${padL}" y1="${(padT + plotH).toFixed(1)}" x2="${w - padR}" y2="${(padT + plotH).toFixed(1)}" class="ux-chart-grid"/>
        <path d="${areaD}" fill="url(#careerArcGrad)"/>
        <path d="${lineD}" fill="none" stroke="var(--gold-bright)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        ${pts
          .map(
            (p, idx) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${idx === pts.length - 1 ? 3.5 : 2.3}" fill="${idx === pts.length - 1 ? 'var(--scarlet-bright)' : 'var(--gold-bright)'}" stroke="var(--bg-elevated)" stroke-width="1.2"><title>${esc(`${p.yr}: ${p.v}`)}</title></circle>`
          )
          .join('')}
        <text x="${padL - 4}" y="${padT + 3}" text-anchor="end" class="ux-chart-axis">${metricKey === 'sacks' ? maxVal.toFixed(0) : Math.round(maxVal)}</text>
        <text x="${padL - 4}" y="${(padT + plotH + 3).toFixed(1)}" text-anchor="end" class="ux-chart-axis">0</text>
        <text x="${padL}" y="${h - 2}" text-anchor="start" class="ux-chart-axis">${esc(pts[0].yr)}</text>
        <text x="${(w - padR).toFixed(1)}" y="${h - 2}" text-anchor="end" class="ux-chart-axis">${esc(pts[pts.length - 1].yr)}</text>
      </svg>
    </div>
  `;
}

/* ==========================================================================
   9. DUAL-OVERLAY SPIDER CHART & 1v1 PLAYER "VS MODE" COMPARISON
   ========================================================================== */

export function renderDualSpiderChartSvg(profileA = null, profileB = null, nameA = 'Player A', nameB = 'Player B') {
  const axesA = Array.isArray(profileA?.axes) ? profileA.axes : [];
  const axesB = Array.isArray(profileB?.axes) ? profileB.axes : [];
  if (axesA.length < 3 || axesB.length < 3) return '';

  const bByLabel = new Map(axesB.map(ax => [String(ax.label || '').toLowerCase(), ax]));
  const shared = axesA
    .map(a => {
      const b = bByLabel.get(String(a.label || '').toLowerCase());
      return b ? { label: a.label, pA: Number(a.percentile || 50), pB: Number(b.percentile || 50) } : null;
    })
    .filter(Boolean);
  if (shared.length < 3) return '';

  const n = shared.length;
  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 82;
  const angleFor = idx => -Math.PI / 2 + (idx * 2 * Math.PI) / n;
  const pt = (idx, pct) => {
    const r = (clamp(pct, 4, 100) / 100) * maxR;
    const a = angleFor(idx);
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };

  const rings = [25, 50, 75, 100].map(lvl => {
    const pts = shared.map((_, i) => pt(i, lvl).map(v => v.toFixed(1)).join(',')).join(' ');
    return `<polygon points="${pts}" fill="none" stroke="${lvl === 50 ? 'var(--gold)' : 'rgba(var(--secondary-rgb,179,153,93),0.22)'}" stroke-width="${lvl === 50 ? 1.3 : 0.9}" ${lvl === 50 ? 'stroke-dasharray="3 3"' : ''}/>`;
  });
  const polyA = shared.map((ax, i) => pt(i, ax.pA).map(v => v.toFixed(1)).join(',')).join(' ');
  const polyB = shared.map((ax, i) => pt(i, ax.pB).map(v => v.toFixed(1)).join(',')).join(' ');

  const labels = shared.map((ax, i) => {
    const a = angleFor(i);
    const lx = cx + (maxR + 22) * Math.cos(a);
    const ly = cy + (maxR + 18) * Math.sin(a);
    const anchor = Math.abs(Math.cos(a)) < 0.22 ? 'middle' : Math.cos(a) > 0 ? 'start' : 'end';
    const short = ax.label.replace('40-Yd Dash', '40-Yd').replace('10-Yd Split', '10-Sp').replace('20-Yd Shuttle', 'Shuttle').replace('Broad Jump', 'Broad').replace('Bench Press', 'Bench').replace('Arm Length', 'Arm');
    return `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" class="spider-axis-name">${esc(short)}</text>`;
  });

  return `
    <div class="vs-spider-wrap" data-vs-dual-spider="true">
      <div class="vs-spider-legend">
        <span><i class="vs-dot is-a"></i>${esc(nameA)}</span>
        <span><i class="vs-dot is-b"></i>${esc(nameB)}</span>
      </div>
      <svg viewBox="0 0 ${size} ${size}" class="spider-svg" style="max-width:260px" role="img" aria-label="Dual athletic radar comparing ${esc(nameA)} and ${esc(nameB)}">
        ${rings.join('')}
        <polygon points="${polyB}" fill="var(--gold)" fill-opacity="0.22" stroke="var(--gold-bright)" stroke-width="2" stroke-dasharray="4 2"/>
        <polygon points="${polyA}" fill="var(--scarlet-bright)" fill-opacity="0.30" stroke="var(--scarlet-bright)" stroke-width="2.2"/>
        ${labels.join('')}
      </svg>
    </div>
  `;
}

export function renderPlayerCompareSheetHtml({
  playerA,
  playerATeamAbbr = '',
  playerB = null,
  playerBTeamAbbr = '',
  playerBLoading = false,
  compareSearch = '',
  suggestions = [],
  searchMatches = [],
  shareCopied = false
}) {
  const activeTeam = getActiveTeamConfig();
  const teamA = String(playerATeamAbbr || activeTeam.abbr).toUpperCase();
  const teamB = String(playerBTeamAbbr || activeTeam.abbr).toUpperCase();

  const pickerHtml = `
    <div class="vs-picker-panel" data-vs-picker="true">
      <div class="search-input-wrap" style="margin-bottom:8px">
        ${iconSvg('search', 14, 'search-input-icon')}
        <input type="search" id="vsCompareSearchInput" class="text-input has-lead-icon"
               placeholder="Compare vs. any NFL player (32 teams)…"
               value="${esc(compareSearch)}" aria-label="Search player to compare" />
      </div>
      ${
        compareSearch.trim()
          ? searchMatches.length > 0
            ? `<div class="vs-suggestions-list">
                 ${searchMatches
                   .slice(0, 8)
                   .map(
                     m => `
                   <button type="button" class="vs-pick-row"
                           data-action="select-compare-player"
                           data-compare-id="${esc(m.id || '')}"
                           data-compare-team="${esc(m.teamAbbr || teamA)}"
                           data-compare-name="${esc(m.name)}"
                           data-compare-pos="${esc(m.pos || m.position || '')}">
                     <span><strong>${esc(m.name)}</strong> <span class="mono" style="color:var(--text-muted)">${esc(m.pos || m.position || '')} · ${esc(m.teamAbbr || teamA)}</span></span>
                     ${iconSvg('compare', 13)}
                   </button>
                 `
                   )
                   .join('')}
               </div>`
            : `<div style="font-size:12px;color:var(--text-muted);padding:4px 2px">No matching NFL players found for "${esc(compareSearch)}".</div>`
          : suggestions.length > 0
            ? `
              <div class="sub-label" style="margin-bottom:5px">Quick Matchups (${esc(playerA.position || 'Roster')})</div>
              <div class="vs-quick-chips">
                ${suggestions
                  .slice(0, 6)
                  .map(
                    s => `
                  <button type="button" class="pill-btn"
                          data-action="select-compare-player"
                          data-compare-id="${esc(s.id || '')}"
                          data-compare-team="${esc(s.teamAbbr || teamA)}"
                          data-compare-name="${esc(s.name)}"
                          data-compare-pos="${esc(s.pos || s.position || '')}">
                    <span>${esc(s.name)} <span class="mono" style="opacity:0.75">(${esc(s.teamAbbr || teamA)})</span></span>
                  </button>
                `
                  )
                  .join('')}
              </div>
            `
            : ''
      }
    </div>
  `;

  if (playerBLoading) {
    return `
      ${pickerHtml}
      <div class="subcard-panel vs-loading-box">
        <div class="skeleton-bar" style="width:65%;height:14px;margin-bottom:8px"></div>
        <div class="skeleton-bar" style="width:100%;height:42px;margin-bottom:8px"></div>
        <div class="skeleton-bar" style="width:88%;height:42px"></div>
      </div>
    `;
  }

  if (!playerB) {
    return `
      <div class="subcard-panel" style="margin-bottom:10px;display:flex;align-items:center;gap:10px">
        ${renderPlayerAvatarHtml(playerA, 42)}
        <div style="min-width:0">
          <div style="font-weight:800;font-size:14px">${esc(playerA.name)}</div>
          <div style="font-size:11.5px;color:var(--text-secondary)">${esc(playerA.position)} · ${esc(teamA)} — pick any NFL player below to compare.</div>
        </div>
      </div>
      ${pickerHtml}
    `;
  }

  // Build head-to-head comparison metrics with automatic winner highlighting
  const extractCoreMetrics = p => {
    const prof = p?.statProfile2026 || {};
    const sectionRows = Array.isArray(prof.sections)
      ? prof.sections.flatMap(sec => [...(sec?.coreRows || []), ...(sec?.expandedRows || [])])
      : [];
    const rows = [
      ...sectionRows,
      ...(Array.isArray(prof.standardRows) ? prof.standardRows : []),
      ...(Array.isArray(prof.advancedRows) ? prof.advancedRows : [])
    ];
    const map = new Map();
    for (const r of rows) {
      const k = r?.key ? String(r.key).toLowerCase() : r?.label ? String(r.label).toLowerCase() : '';
      if (k && !map.has(k)) map.set(k, r);
    }
    return map;
  };
  const mapA = extractCoreMetrics(playerA);
  const mapB = extractCoreMetrics(playerB);
  const compRows = [];

  // Shared core metrics first
  compRows.push({
    label: '2026 Snap Share',
    aDisp: `${playerA.primarySnapPct || 0}%`,
    bDisp: `${playerB.primarySnapPct || 0}%`,
    aNum: Number(playerA.primarySnapPct || 0),
    bNum: Number(playerB.primarySnapPct || 0),
    higherBetter: true
  });
  compRows.push({
    label: 'Play Likelihood',
    aDisp: `${playerA.health?.playProbabilityPct ?? 99}%`,
    bDisp: `${playerB.health?.playProbabilityPct ?? 99}%`,
    aNum: Number(playerA.health?.playProbabilityPct ?? 99),
    bNum: Number(playerB.health?.playProbabilityPct ?? 99),
    higherBetter: true
  });
  compRows.push({
    label: '2026 Cap Hit',
    aDisp: playerA.capHit2026 > 0 ? formatCompactDollars(playerA.capHit2026) : '—',
    bDisp: playerB.capHit2026 > 0 ? formatCompactDollars(playerB.capHit2026) : '—',
    aNum: playerA.capHit2026 > 0 ? Number(playerA.capHit2026) : null,
    bNum: playerB.capHit2026 > 0 ? Number(playerB.capHit2026) : null,
    higherBetter: false // lower cap hit = better value
  });
  if (playerA.spiderProfile?.compositeRas && playerB.spiderProfile?.compositeRas) {
    compRows.push({
      label: 'Athletic RAS',
      aDisp: Number(playerA.spiderProfile.compositeRas).toFixed(2),
      bDisp: Number(playerB.spiderProfile.compositeRas).toFixed(2),
      aNum: Number(playerA.spiderProfile.compositeRas),
      bNum: Number(playerB.spiderProfile.compositeRas),
      higherBetter: true
    });
  }
  if (playerA.age && playerB.age) {
    compRows.push({
      label: 'Age',
      aDisp: `${playerA.age}`,
      bDisp: `${playerB.age}`,
      aNum: Number(playerA.age),
      bNum: Number(playerB.age),
      higherBetter: false
    });
  }

  // Add up to 6 overlapping 2026 statistical rows (prioritize EPA/efficiency & headline volume; compare raw value + higherIsBetter, or rank)
  const overlapCandidates = [];
  for (const [key, rA] of mapA.entries()) {
    const rB = mapB.get(key);
    if (!rB) continue;
    const lbl = String(rA.label || '').toLowerCase();
    let prio = 1;
    if (/epa|cpoe|ryoe|qbr|passer rating|yards \/ game|yards\/route|pressure|success/i.test(lbl)) prio = 3;
    else if (/yards|touchdowns|tds|sacks|interceptions|tackles|tfl|receptions|completion/i.test(lbl)) prio = 2;
    overlapCandidates.push({ rA, rB, prio });
  }
  overlapCandidates.sort((a, b) => b.prio - a.prio);
  for (const { rA, rB } of overlapCandidates.slice(0, 6)) {
    const hasValues = Number.isFinite(Number(rA.value)) && Number.isFinite(Number(rB.value));
    const hasRanks = Number.isFinite(Number(rA.rank)) && Number.isFinite(Number(rB.rank));
    compRows.push({
      label: rA.label,
      aDisp: rA.displayValue,
      bDisp: rB.displayValue,
      aNum: hasValues ? Number(rA.value) : hasRanks ? Number(rA.rank) : null,
      bNum: hasValues ? Number(rB.value) : hasRanks ? Number(rB.rank) : null,
      higherBetter: hasValues ? rA.higherIsBetter !== false : false
    });
  }

  const dualSpiderHtml = renderDualSpiderChartSvg(playerA.spiderProfile, playerB.spiderProfile, playerA.name, playerB.name);

  return `
    <div class="vs-hero-card" data-vs-comparison="active">
      <div class="vs-hero-side">
        ${renderPlayerAvatarHtml(playerA, 48)}
        <strong class="vs-hero-name">${esc(playerA.name)}</strong>
        <span class="mono vs-hero-sub">${esc(playerA.position)} · ${esc(teamA)}</span>
      </div>
      <div class="vs-center-badge mono">VS</div>
      <div class="vs-hero-side">
        ${renderPlayerAvatarHtml(playerB, 48)}
        <strong class="vs-hero-name">${esc(playerB.name)}</strong>
        <span class="mono vs-hero-sub">${esc(playerB.position)} · ${esc(teamB)}</span>
      </div>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px">
      <button type="button" class="btn-ghost btn-compact" data-action="clear-compare-player">
        ${iconSvg('compare', 12)}
        <span>Swap Opponent</span>
      </button>
      <button type="button" class="btn-ghost btn-compact" data-action="share-player-compare">
        ${iconSvg(shareCopied ? 'check' : 'share', 12)}
        <span>${shareCopied ? 'Copied VS Summary' : 'Share VS'}</span>
      </button>
    </div>

    <div class="vs-metrics-card">
      ${compRows
        .map(row => {
          const hasNums = row.aNum != null && row.bNum != null && row.aNum !== row.bNum;
          const aWins = hasNums && (row.higherBetter ? row.aNum > row.bNum : row.aNum < row.bNum);
          const bWins = hasNums && !aWins;
          return `
            <div class="vs-metric-row">
              <span class="vs-metric-val mono is-left ${aWins ? 'is-winner' : ''}">${esc(row.aDisp)}</span>
              <span class="vs-metric-lbl">${esc(row.label)}</span>
              <span class="vs-metric-val mono is-right ${bWins ? 'is-winner' : ''}">${esc(row.bDisp)}</span>
            </div>
          `;
        })
        .join('')}
    </div>

    ${dualSpiderHtml}
  `;
}

/* ==========================================================================
   10. 5-YEAR CAP SPACE WATERFALL BAR CHART & 1-TAP ARMCHAIR GM PRESETS
   ========================================================================== */

export function renderCapHorizonBarChartSvg({
  yearsMap = {},
  sortedYrKeys = [],
  selectedYrKey = '2026',
  simCapResult = null
}) {
  if (!Array.isArray(sortedYrKeys) || sortedYrKeys.length === 0) return '';
  const baseSimYr = String(simCapResult?.baseYear || sortedYrKeys[0]);
  const hasMoves = Number(simCapResult?.moveCount || 0) > 0;
  const deltaNext = hasMoves
    ? Number(simCapResult?.summary?.updatedNextYearCapSpace ?? 0) - Number(yearsMap[String(Number(baseSimYr) + 1)]?.teamCapSpace ?? 0)
    : 0;

  const bars = sortedYrKeys.map(y => {
    const baseSpace = Number(yearsMap[y]?.teamCapSpace || 0);
    let simSpace = baseSpace;
    if (hasMoves && y === baseSimYr && simCapResult?.summary?.updatedCapSpace != null) {
      simSpace = Number(simCapResult.summary.updatedCapSpace);
    } else if (hasMoves && y === String(Number(baseSimYr) + 1) && simCapResult?.summary?.updatedNextYearCapSpace != null) {
      simSpace = Number(simCapResult.summary.updatedNextYearCapSpace);
    }
    return { year: y, baseSpace, simSpace, isSelected: y === selectedYrKey };
  });

  const maxAbs = Math.max(25_000_000, ...bars.flatMap(b => [Math.abs(b.baseSpace), Math.abs(b.simSpace)]));
  const w = 340;
  const h = 112;
  const padT = 18;
  const padB = 22;
  const plotH = h - padT - padB;
  const hasNeg = bars.some(b => b.baseSpace < 0 || b.simSpace < 0);
  const zeroY = hasNeg ? padT + plotH * 0.62 : padT + plotH;
  const posScale = (zeroY - padT) / maxAbs;
  const negScale = hasNeg ? (padT + plotH - zeroY) / maxAbs : 0;

  const slotW = w / bars.length;

  return `
    <div class="cap-waterfall-wrap" data-cap-waterfall-chart="true">
      <svg viewBox="0 0 ${w} ${h}" class="cap-waterfall-svg" role="img" aria-label="5-year salary cap space bar chart">
        <line x1="6" y1="${zeroY.toFixed(1)}" x2="${w - 6}" y2="${zeroY.toFixed(1)}" class="ux-chart-zero"/>
        ${bars
          .map((b, idx) => {
            const cx = idx * slotW + slotW / 2;
            const barW = Math.min(38, slotW * 0.56);
            const x = cx - barW / 2;
            const calcRect = val => {
              if (val >= 0) {
                const bh = Math.max(3, val * posScale);
                return { y: zeroY - bh, h: bh };
              }
              const bh = Math.max(3, Math.abs(val) * negScale);
              return { y: zeroY, h: bh };
            };
            const simR = calcRect(b.simSpace);
            const baseR = calcRect(b.baseSpace);
            const fill = b.simSpace >= 0 ? 'var(--emerald)' : 'var(--crimson)';
            const lblY = b.simSpace >= 0 ? Math.max(11, simR.y - 4) : Math.min(h - 16, simR.y + simR.h + 11);
            return `
              <g class="cap-wf-col ${b.isSelected ? 'is-selected' : ''}" role="button" tabindex="0"
                 data-action="set-cap-year" data-cap-year="${esc(b.year)}"
                 aria-label="${esc(b.year)} Cap Space ${formatCompactDollars(b.simSpace, true)}">
                ${
                  b.isSelected
                    ? `<rect x="${(cx - slotW * 0.44).toFixed(1)}" y="2" width="${(slotW * 0.88).toFixed(1)}" height="${h - 4}" rx="8" fill="var(--gold-soft)" stroke="var(--gold-border)" stroke-width="1"/>`
                    : ''
                }
                ${
                  hasMoves && Math.abs(b.simSpace - b.baseSpace) >= 500_000
                    ? `<rect x="${x.toFixed(1)}" y="${baseR.y.toFixed(1)}" width="${barW.toFixed(1)}" height="${baseR.h.toFixed(1)}" rx="4" fill="none" stroke="var(--text-muted)" stroke-width="1.2" stroke-dasharray="3 2" opacity="0.65"/>`
                    : ''
                }
                <rect x="${x.toFixed(1)}" y="${simR.y.toFixed(1)}" width="${barW.toFixed(1)}" height="${simR.h.toFixed(1)}" rx="4" fill="${fill}" fill-opacity="${b.isSelected ? '0.95' : '0.68'}"/>
                <text x="${cx.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle" class="cap-wf-val mono">${esc(formatCompactDollars(b.simSpace, true))}</text>
                <text x="${cx.toFixed(1)}" y="${h - 5}" text-anchor="middle" class="cap-wf-yr mono ${b.isSelected ? 'is-selected' : ''}">${esc(b.year)}</text>
              </g>
            `;
          })
          .join('')}
      </svg>
    </div>
  `;
}

export function computeGmCapPresetMoves(capData = null, baseYear = '2026', presetId = 'max_space') {
  const yr = String(baseYear || '2026');
  const players = Array.isArray(capData?.players) ? capData.players : [];
  const candidates = [];

  for (const p of players) {
    const c = p?.contractsByYear?.[yr];
    if (!c || !c.transactions) continue;
    const tx = c.transactions;
    const restrSave = Number(tx.restructure?.capSavings || 0);
    const cutSave = Number(tx.cut?.capSavings || 0);
    const j1CutSave = Number(tx.june_1_cut?.capSavings || 0);
    const capNum = Number(c.capNumber || 0);
    candidates.push({ id: p.id, name: p.name, capNum, restrSave, cutSave, j1CutSave });
  }

  const moves = {};
  if (presetId === 'win_now') {
    const topRestr = candidates
      .filter(c => c.restrSave >= 4_000_000)
      .sort((a, b) => b.restrSave - a.restrSave)
      .slice(0, 4);
    for (const c of topRestr) moves[c.id] = 'restructure';
    return { label: 'Win-Now Restructures', moves };
  }
  if (presetId === 'next_yr_reset') {
    const topCuts = candidates
      .filter(c => c.cutSave >= 3_000_000)
      .sort((a, b) => b.cutSave - a.cutSave)
      .slice(0, 4);
    for (const c of topCuts) moves[c.id] = 'cut';
    return { label: 'Clean Cap Reset', moves };
  }
  // max_space: combine up to 2 Post-June 1 cuts (CBA max!) + top 3 restructures
  const topJ1 = candidates
    .filter(c => c.j1CutSave >= 5_000_000 && c.j1CutSave > c.restrSave)
    .sort((a, b) => b.j1CutSave - a.j1CutSave)
    .slice(0, 2);
  const used = new Set();
  for (const c of topJ1) {
    moves[c.id] = 'june_1_cut';
    used.add(c.id);
  }
  const topR = candidates
    .filter(c => !used.has(c.id) && c.restrSave >= 4_000_000)
    .sort((a, b) => b.restrSave - a.restrSave)
    .slice(0, 3);
  for (const c of topR) moves[c.id] = 'restructure';
  return { label: 'Max Cap Space', moves };
}

export function renderPlayerContractBarSvg(contractYears = []) {
  const rows = (Array.isArray(contractYears) ? contractYears : []).slice(0, 5);
  if (rows.length < 2) return '';
  const maxHit = Math.max(1_000_000, ...rows.map(r => Number(r.capNumber || 0)));

  return `
    <div class="player-cap-bars-card" data-player-cap-bars="true">
      <div class="player-cap-bars-head">
        <span class="sub-label" style="margin:0">Annual Cap Structure</span>
        <div class="player-cap-bars-legend mono">
          <span><i class="cap-legend-dot" style="background:var(--scarlet-bright)"></i>Base</span>
          <span><i class="cap-legend-dot" style="background:var(--gold)"></i>Bonus</span>
          <span><i class="cap-legend-dot" style="background:var(--amber)"></i>Void</span>
        </div>
      </div>
      <div class="player-cap-bars-list">
        ${rows
          .map(r => {
            const capNum = Math.max(0, Number(r.capNumber || 0));
            const base = Math.max(0, Number(r.baseSalary || 0));
            const prorated = Math.max(0, Number(r.proratedSigning || 0) + Number(r.proratedOption || 0));
            const isVoid = Boolean(r.isVoidYear);
            const totalW = clamp((capNum / maxHit) * 100, 4, 100);
            const baseFrac = capNum > 0 ? clamp((base / capNum) * totalW, 0, totalW) : 0;
            const bonusFrac = isVoid ? 0 : Math.max(0, totalW - baseFrac);
            const voidFrac = isVoid ? totalW : 0;
            return `
              <div class="player-cap-bar-row">
                <span class="mono player-cap-bar-yr">${esc(String(r.year))}${isVoid ? '*' : ''}</span>
                <div class="player-cap-bar-track">
                  ${baseFrac > 0 ? `<span style="width:${baseFrac.toFixed(1)}%;background:var(--scarlet-bright)"></span>` : ''}
                  ${bonusFrac > 0 ? `<span style="width:${bonusFrac.toFixed(1)}%;background:var(--gold)"></span>` : ''}
                  ${voidFrac > 0 ? `<span style="width:${voidFrac.toFixed(1)}%;background:var(--amber)"></span>` : ''}
                </div>
                <span class="mono player-cap-bar-val">${formatCompactDollars(capNum)}</span>
              </div>
            `;
          })
          .join('')}
      </div>
    </div>
  `;
}

/* ==========================================================================
   11. SCHEDULE MOMENTUM BAR STRIP & 7-TEAM VISUAL CONFERENCE BRACKET
   ========================================================================== */

export function renderScheduleMomentumSvg(allGames = [], _simTeamsByAbbr = null) {
  const regGames = (Array.isArray(allGames) ? allGames : [])
    .filter(g => g && g.seasonType === 'REG' && !g.isByeWeek)
    .sort((a, b) => Number(a.week || 0) - Number(b.week || 0));
  if (regGames.length < 4) return '';

  const maxMargin = Math.max(
    17,
    ...regGames.filter(g => g.completed && g.sfScore != null && g.oppScore != null).map(g => Math.abs(Number(g.sfScore) - Number(g.oppScore)))
  );

  const w = 340;
  const h = 68;
  const midY = 36;
  const maxBar = 24;
  const slotW = (w - 8) / regGames.length;
  const upcomingBarH = 4.5;

  return `
    <div class="sched-momentum-wrap" data-schedule-momentum="true">
      <div class="sched-momentum-head">
        <span class="sub-label" style="margin:0">Season Margin &amp; Remaining Slate</span>
        <span class="mono sched-momentum-legend">
          <span style="color:var(--emerald)">▲ Win</span> · <span style="color:var(--crimson)">▼ Loss</span> · <span style="color:var(--gold-bright)">■ Upcoming</span>
        </span>
      </div>
      <svg viewBox="0 0 ${w} ${h}" class="sched-momentum-svg" role="img" aria-label="Season scoring margin and remaining schedule strip">
        <line x1="4" y1="${midY}" x2="${w - 4}" y2="${midY}" class="ux-chart-zero"/>
        ${regGames
          .map((g, idx) => {
            const x = 4 + idx * slotW + 1.5;
            const bw = Math.max(5, slotW - 3);
            const cx = x + bw / 2;
            const wk = Number(g.week || idx + 1);
            const showTick = (idx % 3 === 0 && idx < regGames.length - 2) || idx === regGames.length - 1;
            const tickHtml = showTick
              ? `<text x="${cx.toFixed(1)}" y="${h - 2}" text-anchor="middle" class="ux-chart-axis">W${wk}</text>`
              : '';
            if (g.completed && g.sfScore != null && g.oppScore != null) {
              const diff = Number(g.sfScore) - Number(g.oppScore);
              const bh = clamp((Math.abs(diff) / maxMargin) * maxBar, 4, maxBar);
              const y = diff >= 0 ? midY - bh : midY;
              const fill = diff > 0 ? 'var(--emerald)' : diff < 0 ? 'var(--crimson)' : 'var(--gold)';
              const tip = `Wk ${wk} ${g.homeAway === 'away' ? '@' : 'vs'} ${g.opponent?.abbr || ''}: ${g.result} ${g.sfScore}-${g.oppScore}`;
              return `
                <g class="sched-mom-bar" role="button" tabindex="0"
                   data-action="${g.id && /^\d+$/.test(String(g.id)) ? 'open-gamecast-game' : 'scroll-schedule-week'}"
                   data-game-id="${esc(g.id || '')}" data-schedule-week="${wk}"
                   aria-label="${esc(tip)}">
                  <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${fill}">
                    <title>${esc(tip)}</title>
                  </rect>
                  ${tickHtml}
                </g>
              `;
            }
            const oppAbbr = String(g.opponent?.abbr || '').toUpperCase();
            const tip = `Wk ${wk} ${g.homeAway === 'away' ? '@' : 'vs'} ${oppAbbr || 'TBD'} (Upcoming)`;
            return `
              <g class="sched-mom-bar is-upcoming" role="button" tabindex="0"
                 data-action="scroll-schedule-week" data-schedule-week="${wk}"
                 aria-label="${esc(tip)}">
                <rect x="${x.toFixed(1)}" y="${(midY - upcomingBarH / 2).toFixed(1)}" width="${bw.toFixed(1)}" height="${upcomingBarH.toFixed(1)}" rx="2" fill="var(--gold)" fill-opacity="0.45">
                  <title>${esc(tip)}</title>
                </rect>
                ${tickHtml}
              </g>
            `;
          })
          .join('')}
      </svg>
    </div>
  `;
}

export function renderConferenceBracketHtml(matchups = [], { conf = 'NFC', activeAbbr = 'SF' } = {}) {
  if (!Array.isArray(matchups) || matchups.length === 0) return '';
  const byeSlot = matchups.find(m => !m.low && m.high) || matchups[0];
  const wcGames = matchups.filter(m => m.low && m.high);

  const renderTeamChip = (tm, seedNum) => {
    if (!tm?.abbr) return '';
    const isAct = tm.abbr === activeAbbr;
    const cross = !isAct ? buildCrossTeamLinkAttrs(tm.abbr, { tab: 'season', sub: 'playoffs' }) : '';
    const inner = `
      <span class="bracket-seed-num mono">#${seedNum}</span>
      ${renderTeamLogoHtml(tm.abbr, tm.logoUrl, 16)}
      <strong class="bracket-team-abbr">${esc(tm.abbr)}</strong>
      <span class="bracket-team-rec mono">${esc(tm.record || '')}</span>
    `;
    if (cross) {
      return `<a ${cross} class="bracket-team-row ${isAct ? 'is-active' : ''}">${inner}</a>`;
    }
    return `<div class="bracket-team-row ${isAct ? 'is-active' : ''}">${inner}</div>`;
  };

  return `
    <div class="playoff-bracket-visual" data-playoff-bracket="true" data-playoff-matchup-strip>
      ${
        byeSlot?.high
          ? `
        <div class="bracket-bye-card ${byeSlot.high.abbr === activeAbbr ? 'is-active' : ''}">
          <span class="bracket-bye-eyebrow mono">${esc(conf)} #1 Seed · First-Round Bye</span>
          <div class="bracket-bye-team">
            ${renderTeamChip(byeSlot.high, 1)}
          </div>
        </div>
      `
          : ''
      }
      <div class="bracket-wc-grid">
        ${wcGames
          .map(m => {
            const labelNums = (String(m.label || '').match(/\d+/g) || []).map(Number).filter(Number.isFinite);
            const fallbackHigh = labelNums.length >= 2 ? Math.min(...labelNums) : 2;
            const fallbackLow = labelNums.length >= 2 ? Math.max(...labelNums) : 7;
            // Always source authoritative seeds from the team objects first (m.low is the visiting lower seed #5/#6/#7; m.high is the hosting higher seed #2/#3/#4).
            let lowTeam = m.low;
            let highTeam = m.high;
            let lowSeed = Number.isFinite(Number(lowTeam?.seed)) ? Number(lowTeam.seed) : fallbackLow;
            let highSeed = Number.isFinite(Number(highTeam?.seed)) ? Number(highTeam.seed) : fallbackHigh;
            if (lowSeed < highSeed) {
              // Defensive self-heal: ensure visiting lower seed (larger seed number) is always top & hosting higher seed (smaller seed number) is bottom
              [lowTeam, highTeam] = [highTeam, lowTeam];
              [lowSeed, highSeed] = [highSeed, lowSeed];
            }
            const hasAct = lowTeam?.abbr === activeAbbr || highTeam?.abbr === activeAbbr;
            return `
              <div class="bracket-wc-card ${hasAct ? 'is-active' : ''}" data-wc-matchup="${lowSeed}-at-${highSeed}">
                <div class="bracket-wc-label mono">Wild Card · #${lowSeed} @ #${highSeed}</div>
                ${renderTeamChip(lowTeam, lowSeed)}
                ${renderTeamChip(highTeam, highSeed)}
              </div>
            `;
          })
          .join('')}
      </div>
    </div>
  `;
}

export function computePlayoffScenarioPreset(
  rootingGames = [],
  activeAbbr = 'SF',
  preset = 'wins_out',
  powerRatingsByAbbr = null
) {
  const overrides = {};
  const list = Array.isArray(rootingGames) ? rootingGames : [];
  const normActive = String(activeAbbr || 'SF').toUpperCase();
  for (const g of list) {
    const gid = g?.gameId || g?.id;
    if (!gid) continue;
    const home = String(g.home || '').toUpperCase();
    const away = String(g.away || '').toUpperCase();
    const isTeamGame = home === normActive || away === normActive;
    if (preset === 'wins_out') {
      if (isTeamGame) {
        overrides[gid] = home === normActive ? 'HOME' : 'AWAY';
      }
    } else if (preset === 'best_case') {
      if (g.recommendedWinner === 'HOME' || g.recommendedWinner === 'AWAY') {
        overrides[gid] = g.recommendedWinner;
      } else if (isTeamGame) {
        overrides[gid] = home === normActive ? 'HOME' : 'AWAY';
      }
    } else if (preset === 'chalk') {
      let fav = g.favoriteSide || null;
      if (!fav && Number.isFinite(Number(g.homeWinProbPct))) {
        fav = Number(g.homeWinProbPct) >= 50 ? 'HOME' : 'AWAY';
      } else if (!fav && Number.isFinite(Number(g.homeWinProb))) {
        const p = Number(g.homeWinProb);
        fav = (p > 1 ? p : p * 100) >= 50 ? 'HOME' : 'AWAY';
      } else if (!fav && powerRatingsByAbbr) {
        const rH = Number(powerRatingsByAbbr.get?.(home) ?? powerRatingsByAbbr[home] ?? 1500);
        const rA = Number(powerRatingsByAbbr.get?.(away) ?? powerRatingsByAbbr[away] ?? 1500);
        const hfa = g.neutral ? 0 : 48;
        fav = rH + hfa >= rA ? 'HOME' : 'AWAY';
      }
      overrides[gid] = fav || 'HOME';
    }
  }
  return overrides;
}

/* ==========================================================================
   12. 2D TACTICAL FORMATION FIELD DEPTH CHART (Offense + Defense 4-3 / 3-4)
   ========================================================================== */

function getFieldSlotCoords(slotLabel = '', isDefense = false, hasNt = false) {
  const s = String(slotLabel || '').toUpperCase();
  if (!isDefense) {
    if (s.startsWith('WR (X)')) return { x: 10, y: 20, short: 'X' };
    if (s.startsWith('SLWR')) return { x: 21, y: 42, short: 'SLWR' };
    if (s === 'LT') return { x: 27, y: 23, short: 'LT', isLineman: true };
    if (s === 'LG') return { x: 38.5, y: 23, short: 'LG', isLineman: true };
    if (s === 'C') return { x: 50, y: 19, short: 'C', isLineman: true };
    if (s === 'RG') return { x: 61.5, y: 23, short: 'RG', isLineman: true };
    if (s === 'RT') return { x: 73, y: 23, short: 'RT', isLineman: true };
    if (s.startsWith('TE')) return { x: 83, y: 37, short: 'TE' };
    if (s.startsWith('WR (Z)')) return { x: 91, y: 20, short: 'Z' };
    if (s === 'QB') return { x: 50, y: 54, short: 'QB' };
    if (s.startsWith('FB')) return { x: 39, y: 78, short: 'FB' };
    if (s === 'RB') return { x: 60, y: 78, short: 'RB' };
    return null;
  }
  // Defense (line of scrimmage at top, safeties deep at bottom)
  if (s.startsWith('LDE')) return { x: hasNt ? 32 : 24, y: 20, short: 'LDE' };
  if (s.startsWith('LDT')) return { x: 41.5, y: 20, short: 'LDT' };
  if (s.startsWith('NT')) return { x: 50, y: 20, short: 'NT' };
  if (s.startsWith('RDT')) return { x: 58.5, y: 20, short: 'RDT' };
  if (s.startsWith('RDE')) return { x: hasNt ? 68 : 76, y: 20, short: 'RDE' };
  if (s.startsWith('WILL')) return { x: hasNt ? 23 : 31, y: 43, short: 'WILL' };
  if (s.startsWith('LILB')) return { x: 41.5, y: 45, short: 'LILB' };
  if (s.startsWith('MIKE')) return { x: 50, y: 45, short: 'MIKE' };
  if (s.startsWith('RILB')) return { x: 58.5, y: 45, short: 'RILB' };
  if (s.startsWith('SAM')) return { x: hasNt ? 77 : 69, y: 43, short: 'SAM' };
  if (s.startsWith('NICKEL')) return { x: 26, y: 67, short: 'NCB' };
  if (s === 'LCB') return { x: 10, y: 55, short: 'LCB' };
  if (s === 'RCB') return { x: 90, y: 55, short: 'RCB' };
  if (s === 'FS') return { x: 38, y: 84, short: 'FS' };
  if (s === 'SS') return { x: 62, y: 84, short: 'SS' };
  return null;
}

export function renderTacticalDepthFieldHtml(unit = {}, { depthMode = 'projected', selectedSlot = '' } = {}) {
  const rows = Array.isArray(unit?.rows) ? unit.rows : [];
  const isDefense = /defense/i.test(String(unit?.unitName || ''));
  const isSpecial = /special/i.test(String(unit?.unitName || ''));
  if (isSpecial || rows.length === 0) return '';

  const hasNt = rows.some(r => /^NT\b/i.test(String(r?.slotLabel || '')));
  const placed = rows
    .map(row => {
      const coords = getFieldSlotCoords(row.slotLabel, isDefense, hasNt);
      if (!coords) return null;
      const chain = depthMode === 'projected' ? row.projectedActiveChain || [] : row.baselineChain || [];
      const starter = chain[0] || null;
      if (!starter) return null;
      return { row, coords, chain, starter };
    })
    .filter(Boolean);

  if (placed.length < 6) return '';

  const activeSelection = placed.find(p => p.row.slotLabel === selectedSlot) || null;

  return `
    <div class="tactical-field-wrap" data-tactical-field="${isDefense ? 'defense' : 'offense'}">
      <div class="tactical-field-pitch">
        <div class="tactical-los-line" aria-hidden="true"><span>LOS</span></div>
        ${placed
          .map(p => {
            const pct = Number(p.starter.playProbabilityPct ?? 99);
            const ringCls = pct >= 85 ? 'is-healthy' : pct >= 50 ? 'is-gtd' : 'is-out';
            const isSel = activeSelection?.row?.slotLabel === p.row.slotLabel;
            const cleanedName = String(p.starter.name || '').replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '').trim();
            const lastName = cleanedName.split(/\s+/).slice(-1)[0] || '';
            const backupCnt = Math.max(0, p.chain.length - 1);
            const avatarPx = p.coords.isLineman ? 22 : 26;
            return `
              <button type="button"
                      class="tactical-node ${ringCls} ${p.coords.isLineman ? 'is-lineman' : ''} ${isSel ? 'is-selected' : ''} ${p.row.starterPromoted && depthMode === 'projected' ? 'is-promoted' : ''}"
                      style="left:${p.coords.x}%;top:${p.coords.y}%"
                      data-action="select-depth-field-slot"
                      data-slot-label="${esc(p.row.slotLabel)}"
                      data-player-id="${esc(p.starter.playerId || '')}"
                      title="${esc(`${p.row.slotLabel}: ${p.starter.name} (${pct}%)`)}">
                <span class="tactical-avatar-ring">
                  ${renderPlayerAvatarHtml({ name: p.starter.name, jersey: p.starter.jersey, headshotUrl: p.starter.headshotUrl }, avatarPx)}
                  ${backupCnt > 0 ? `<span class="tactical-backup-pip mono">+${backupCnt}</span>` : ''}
                </span>
                <span class="tactical-node-name">${esc(lastName.slice(0, p.coords.isLineman ? 7 : 10))}</span>
                <span class="tactical-node-pos mono">${esc(p.coords.short)}</span>
              </button>
            `;
          })
          .join('')}
      </div>
      ${
        activeSelection
          ? `
        <div class="tactical-drawer" data-tactical-drawer="true">
          <div class="tactical-drawer-head">
            <span class="mono" style="font-weight:800;color:var(--gold-bright);font-size:11.5px">${esc(activeSelection.row.slotLabel)} Depth Chain</span>
            <button type="button" class="btn-ghost btn-compact" data-action="clear-depth-field-slot">Close</button>
          </div>
          <div class="depth-chain-chips">
            ${activeSelection.chain
              .map(
                (c, idx) => `
              <button type="button" class="depth-player-chip ${idx === 0 && !c.demotedDueToInjury ? 'starter' : ''} ${c.demotedDueToInjury ? 'demoted' : ''}"
                      data-action="open-player-sheet" data-player-id="${esc(c.playerId)}">
                ${idx === 0 ? `${renderPlayerAvatarHtml({ name: c.name, jersey: c.jersey, headshotUrl: c.headshotUrl }, 20)} ` : ''}
                ${c.jersey != null ? `<span class="mono" style="color:var(--text-muted)">#${c.jersey}</span> ` : ''}
                ${esc(c.name)}
                <span class="mono" style="font-size:10.5px;color:${c.playProbabilityPct >= 85 ? 'var(--emerald)' : c.playProbabilityPct >= 50 ? 'var(--yellow-gtd)' : 'var(--crimson)'}">(${c.playProbabilityPct}%)</span>
              </button>
            `
              )
              .join('')}
          </div>
        </div>
      `
          : `<div class="tactical-field-hint mono">Tap any starter to view backups</div>`
      }
    </div>
  `;
}
