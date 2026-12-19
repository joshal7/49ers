/**
 * Team Deep-Dive Deterministic Engine (< 5 ms synchronous execution)
 *
 * Powers Wave 1 & Wave 2 single-team analytical modules across all 32 NFL teams:
 * 1. Player Weekly Game Logs + 5 Core Situational Splits (`Game Log | 2026 | Career`)
 * 2. Sortable Team Player Stats (`Pass | Rush | Rec | Def`) with EPA/Efficiency
 * 3. Weekly Snap Count Heatmap Matrix (`Offense | Defense`) with 3-week role delta
 * 4. Chronological 1-Line Roster Moves Ledger + Practice Squad Elevation Counter (`X/3`)
 * 5. Upcoming Free Agent Horizon (`UFA / RFA / ERFA` + Void-Year flags) & Positional Cap Spend vs. NFL Avg
 * 6. Live NFL Scoreboard Indexing for `Playoffs → Rooting Guide`
 */

import { getTeamByAbbr, normalizeAnyTeamAbbr } from '../config/teamRegistry.js';
import { computeNflPasserRating } from './statsLeaderboardEngine.js';

const CANONICAL_ABBR_OVERRIDES = {
  LA: 'LAR',
  STL: 'LAR',
  WSH: 'WAS',
  JAC: 'JAX',
  OAK: 'LV',
  SD: 'LAC'
};

function normalizeTeamCode(abbr = '') {
  const raw = String(abbr || '').trim().toUpperCase();
  if (!raw) return '';
  const mapped = CANONICAL_ABBR_OVERRIDES[raw] || normalizeAnyTeamAbbr(raw) || raw;
  return CANONICAL_ABBR_OVERRIDES[mapped] || mapped;
}

const PLAYER_CANONICAL_NAME_ALIASES = {
  ogbonniaokoronkwo: 'ogbookoronkwo',
  joshuapalmer: 'joshpalmer',
  kennethwalker: 'kenwalker',
  gabriel: 'gabe'
};

function normNameKey(name = '') {
  const raw = String(name || '')
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
  return PLAYER_CANONICAL_NAME_ALIASES[raw] || raw;
}

function round1(n) {
  const v = Number(n);
  return Number.isFinite(v) ? Math.round(v * 10) / 10 : 0;
}

function round2(n) {
  const v = Number(n);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

function fmtSigned(n, decimals = 2) {
  const raw = Number(n);
  if (!Number.isFinite(raw)) return '—';
  const eps = 0.5 * Math.pow(10, -decimals);
  const v = Math.abs(raw) < eps ? 0 : raw;
  const fixed = v.toFixed(decimals);
  return v > 0 ? `+${fixed}` : fixed;
}

export function classifySeasonEpaTone(epaVal, category = 'rec') {
  const v = Number(epaVal);
  if (!Number.isFinite(v)) return 'neutral';
  if (category === 'pass') {
    if (v >= 15) return 'pos';
    if (v <= -10) return 'neg';
    return 'neutral';
  }
  if (v >= 5) return 'pos';
  if (v <= -3) return 'neg';
  return 'neutral';
}

export function computeDefensiveImpactScore(w = {}) {
  const tkl = Number(w.tkl || 0);
  const sck = Number(w.sck || 0);
  const tfl = Number(w.tfl || 0);
  const qbh = Number(w.qbh || 0);
  const ints = Number(w.dInt || 0);
  const pd = Number(w.pd || 0);
  return round1(tkl + sck * 2 + tfl * 1.5 + qbh + ints * 3 + pd);
}

// =============================================================================
// 1. PLAYER WEEKLY GAME LOGS & 5 CORE SITUATIONAL SPLITS (Wave 1A)
// =============================================================================

export function resolvePlayerGameLogRole(position = '', weeklyLog = []) {
  const p = String(position || '').toUpperCase().trim();
  if (p === 'QB') return 'qb';
  if (p === 'RB' || p === 'FB') return 'rb';
  if (p === 'WR' || p === 'TE') return 'rec';
  if (['OT', 'OG', 'G', 'C', 'OL', 'T', 'IOL'].includes(p)) return 'ol';
  if (p === 'K' || p === 'P' || p === 'LS') return 'st';
  if (['CB', 'S', 'SS', 'FS', 'DB', 'SAF'].includes(p)) return 'db';
  if (['DE', 'DT', 'NT', 'DL', 'EDGE', 'IDL'].includes(p)) return 'front';
  if (['LB', 'ILB', 'OLB', 'MLB'].includes(p)) return 'lb';
  // Check if a player with an unmapped position has defensive stats/snaps
  const hasDef = (weeklyLog || []).some(w => (w.dPct || 0) > 0 || (w.tkl || 0) > 0 || (w.sck || 0) > 0);
  if (hasDef) return 'lb';
  return 'rec';
}

function getTrendMetricCatalogForRole(role, isPunter = false, playedRows = []) {
  const hasPfrDef = (playedRows || []).some(w => Boolean(w?.pfrD));
  const hasCpoe = (playedRows || []).some(w => w?.cpoe != null && Number.isFinite(Number(w.cpoe)));
  const hasTgtShare = (playedRows || []).some(w => Number(w?.tShr || 0) > 0);

  if (role === 'qb') {
    const list = [
      { key: 'epa_play', label: 'EPA/Play', jargonKey: 'epa', signed: true, isRate: true, fmt: v => fmtSigned(v, 2), extract: w => {
        const plays = Number(w.pAtt || 0) + Number(w.pSck || 0) + Number(w.rAtt || 0);
        return plays > 0 ? round2((Number(w.pEpa || 0) + Number(w.rEpa || 0)) / plays) : null;
      } },
      { key: 'pass_yds', label: 'Pass Yds', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.pYds || 0) },
      { key: 'comp_pct', label: 'Comp %', jargonKey: null, signed: false, isRate: true, fmt: v => `${round1(v)}%`, extract: w => Number(w.pAtt || 0) > 0 ? round1((Number(w.pCmp || 0) / Number(w.pAtt || 0)) * 100) : null },
      ...(hasCpoe
        ? [{ key: 'cpoe', label: 'CPOE', jargonKey: 'cpoe', signed: true, isRate: true, fmt: v => `${fmtSigned(v, 1)}%`, extract: w => (w.cpoe != null && Number.isFinite(Number(w.cpoe)) ? round1(w.cpoe) : null) }]
        : []),
      { key: 'passer_rating', label: 'Passer Rtg', jargonKey: null, signed: false, isRate: true, fmt: v => round1(v).toFixed(1), extract: w => (Number(w.pAtt || 0) > 0 ? computeNflPasserRating(Number(w.pCmp || 0), Number(w.pAtt || 0), Number(w.pYds || 0), Number(w.pTd || 0), Number(w.pInt || 0)) : null) },
      { key: 'pass_td', label: 'Pass TDs', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.pTd || 0) },
      { key: 'snap_pct', label: 'Snap %', jargonKey: null, signed: false, isSnapMetric: true, fmt: v => `${Math.round(v)}%`, extract: w => Math.round(Number(w.oPct || 0)) }
    ];
    return list;
  }
  if (role === 'rb') {
    return [
      { key: 'rush_yds', label: 'Rush Yds', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.rYds || 0) },
      { key: 'ypc', label: 'Yds/Carry', jargonKey: null, signed: false, isRate: true, fmt: v => round1(v).toFixed(1), extract: w => (Number(w.rAtt || 0) > 0 ? round2(Number(w.rYds || 0) / Number(w.rAtt || 0)) : null) },
      { key: 'epa_touch', label: 'EPA/Touch', jargonKey: 'epa', signed: true, isRate: true, fmt: v => fmtSigned(v, 2), extract: w => {
        const touches = Number(w.rAtt || 0) + Number(w.rec || 0);
        return touches > 0 ? round2((Number(w.rEpa || 0) + Number(w.recEpa || 0)) / touches) : null;
      } },
      { key: 'rec_yds', label: 'Rec Yds', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.recYds || 0) },
      { key: 'td', label: 'TDs', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.rTd || 0) + Number(w.recTd || 0) },
      { key: 'snap_pct', label: 'Snap %', jargonKey: null, signed: false, isSnapMetric: true, fmt: v => `${Math.round(v)}%`, extract: w => Math.round(Number(w.oPct || 0)) }
    ];
  }
  if (role === 'rec') {
    return [
      { key: 'rec_yds', label: 'Rec Yds', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.recYds || 0) },
      { key: 'receptions', label: 'Receptions', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.rec || 0) },
      { key: 'yds_tgt', label: 'Yds/Tgt', jargonKey: null, signed: false, isRate: true, noSampleLabel: '0 tgt', fmt: v => round1(v).toFixed(1), extract: w => (Number(w.tgt || 0) > 0 ? round2(Number(w.recYds || 0) / Number(w.tgt || 0)) : null) },
      ...(hasTgtShare
        ? [{ key: 'tgt_share', label: 'Tgt Share %', jargonKey: null, signed: false, isRate: true, fmt: v => `${round1(v)}%`, extract: w => (Number(w.tShr || 0) > 0 ? round1(w.tShr) : null) }]
        : [{ key: 'targets', label: 'Targets', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.tgt || 0) }]),
      { key: 'epa_tgt', label: 'EPA/Tgt', jargonKey: 'epa', signed: true, isRate: true, noSampleLabel: '0 tgt', fmt: v => fmtSigned(v, 2), extract: w => Number(w.tgt || 0) > 0 ? round2(Number(w.recEpa || 0) / Number(w.tgt || 0)) : null },
      { key: 'td', label: 'TDs', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.recTd || 0) + Number(w.rTd || 0) },
      { key: 'snap_pct', label: 'Snap %', jargonKey: null, signed: false, isSnapMetric: true, fmt: v => `${Math.round(v)}%`, extract: w => Math.round(Number(w.oPct || 0)) }
    ];
  }
  if (role === 'ol') {
    return [
      { key: 'off_pct', label: 'Off Snap %', jargonKey: null, signed: false, isSnapMetric: true, fmt: v => `${Math.round(v)}%`, extract: w => Math.round(Number(w.oPct || 0)) },
      { key: 'off_snaps', label: 'Off Snaps', jargonKey: null, signed: false, isSnapMetric: true, fmt: v => String(Math.round(v)), extract: w => Number(w.oSn || 0) },
      { key: 'st_snaps', label: 'ST Snaps', jargonKey: null, signed: false, isSnapMetric: true, fmt: v => String(Math.round(v)), extract: w => Number(w.sSn || 0) }
    ];
  }
  if (role === 'st') {
    if (isPunter) {
      return [
        { key: 'punt_avg', label: 'Punt Avg', jargonKey: null, signed: false, isRate: true, fmt: v => round1(v).toFixed(1), extract: w => Number(w.ptA || 0) > 0 ? round1(Number(w.ptY || 0) / Number(w.ptA || 0)) : null },
        { key: 'punts', label: 'Punts', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.ptA || 0) },
        { key: 'in20', label: 'In-20', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.pt20 || 0) },
        { key: 'snap_pct', label: 'ST Snap %', jargonKey: null, signed: false, isSnapMetric: true, fmt: v => `${Math.round(v)}%`, extract: w => Math.round(Number(w.sPct || 0)) }
      ];
    }
    return [
      { key: 'fg_made', label: 'FG Made', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.fgM || 0) },
      { key: 'fg_long', label: 'Long FG', jargonKey: null, signed: false, fmt: v => `${Math.round(v)}y`, extract: w => Number(w.fgL || 0) },
      { key: 'xp_made', label: 'XP Made', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.patM || 0) },
      { key: 'snap_pct', label: 'ST Snap %', jargonKey: null, signed: false, isSnapMetric: true, fmt: v => `${Math.round(v)}%`, extract: w => Math.round(Number(w.sPct || 0)) }
    ];
  }
  if (role === 'db') {
    return [
      ...(hasPfrDef
        ? [
            {
              key: 'yds_tgt',
              label: 'Yds/Tgt',
              jargonKey: null,
              signed: false,
              isRate: true,
              isPfrMetric: true,
              lowerIsBetter: true,
              noSampleLabel: '0 tgt',
              fmt: v => `${round1(v).toFixed(1)}y`,
              extract: w => (w.pfrD && Number(w.cTgt || 0) > 0 ? round2(Number(w.cYds || 0) / Number(w.cTgt)) : null)
            },
            {
              key: 'rat_allowed',
              label: 'Passer Rtg',
              jargonKey: null,
              signed: false,
              isRate: true,
              isPfrMetric: true,
              lowerIsBetter: true,
              noSampleLabel: '0 tgt',
              fmt: v => round1(v).toFixed(1),
              extract: w => (w.pfrD && Number(w.cTgt || 0) > 0 && w.cRat != null ? round1(w.cRat) : null)
            },
            {
              key: 'cov_yds',
              label: 'Yds Allowed',
              jargonKey: null,
              signed: false,
              isPfrMetric: true,
              lowerIsBetter: true,
              fmt: v => `${Math.round(v)}y`,
              extract: w => (w.pfrD ? Number(w.cYds || 0) : null)
            }
          ]
        : []),
      { key: 'pd_int', label: 'PD + INT', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.pd || 0) + Number(w.dInt || 0) },
      { key: 'tackles', label: 'Tackles', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.tkl || 0) },
      { key: 'snap_pct', label: 'Snap %', jargonKey: null, signed: false, isSnapMetric: true, fmt: v => `${Math.round(v)}%`, extract: w => Math.round(Number(w.dPct || 0)) }
    ];
  }
  if (role === 'front') {
    return [
      ...(hasPfrDef
        ? [{ key: 'pressures', label: 'Pressures', jargonKey: null, signed: false, isPfrMetric: true, fmt: v => String(Math.round(v)), extract: w => (w.pfrD ? Number(w.prss || 0) : null) }]
        : []),
      { key: 'sacks', label: 'Sacks', jargonKey: null, signed: false, fmt: v => round1(v).toFixed(1).replace(/\.0$/, ''), extract: w => round1(w.sck || 0) },
      { key: 'qbh', label: 'QB Hits', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.qbh || 0) },
      { key: 'tfl', label: 'TFL', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.tfl || 0) },
      { key: 'tackles', label: 'Tackles', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.tkl || 0) },
      { key: 'snap_pct', label: 'Snap %', jargonKey: null, signed: false, isSnapMetric: true, fmt: v => `${Math.round(v)}%`, extract: w => Math.round(Number(w.dPct || 0)) }
    ];
  }
  // Linebackers (`lb`)
  return [
    { key: 'tackles', label: 'Tackles', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.tkl || 0) },
    { key: 'tfl', label: 'TFL', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.tfl || 0) },
    ...(hasPfrDef
      ? [{ key: 'pressures', label: 'Pressures', jargonKey: null, signed: false, isPfrMetric: true, fmt: v => String(Math.round(v)), extract: w => (w.pfrD ? Number(w.prss || 0) : null) }]
      : []),
    { key: 'sacks', label: 'Sacks', jargonKey: null, signed: false, fmt: v => round1(v).toFixed(1).replace(/\.0$/, ''), extract: w => round1(w.sck || 0) },
    { key: 'pd_int', label: 'PD + INT', jargonKey: null, signed: false, fmt: v => String(Math.round(v)), extract: w => Number(w.pd || 0) + Number(w.dInt || 0) },
    { key: 'snap_pct', label: 'Snap %', jargonKey: null, signed: false, isSnapMetric: true, fmt: v => `${Math.round(v)}%`, extract: w => Math.round(Number(w.dPct || 0)) }
  ];
}

function formatGameLogRowByRole(w, role) {
  const isDefRole = role === 'db' || role === 'front' || role === 'lb';
  const snapPct =
    isDefRole
      ? Number(w.dPct || 0)
      : role === 'st'
        ? Number(w.sPct || 0)
        : Number(w.oPct || w.sPct || 0);
  const snapStr = w.snapsPending ? 'Pending' : snapPct > 0 ? `${Math.round(snapPct)}%` : '—';

  if (role === 'qb') {
    const att = Number(w.pAtt || 0);
    const cmp = Number(w.pCmp || 0);
    const yds = Number(w.pYds || 0);
    const td = Number(w.pTd || 0);
    const ints = Number(w.pInt || 0);
    const plays = att + Number(w.pSck || 0) + Number(w.rAtt || 0);
    const totEpa = Number(w.pEpa || 0) + Number(w.rEpa || 0);
    const epaPlay = plays > 0 ? totEpa / plays : null;
    const rtg = att > 0 ? computeNflPasserRating(cmp, att, yds, td, ints).toFixed(1) : '—';
    return {
      cells: [
        snapStr,
        att > 0 ? `${cmp}/${att}` : '0/0',
        String(yds),
        `${td}/${ints}`,
        rtg,
        epaPlay !== null ? fmtSigned(epaPlay, 2) : '—'
      ],
      highlightTone: epaPlay === null ? 'neutral' : epaPlay >= 0.15 ? 'pos' : epaPlay <= -0.15 ? 'neg' : 'neutral'
    };
  }

  if (role === 'rb') {
    const rAtt = Number(w.rAtt || 0);
    const rYds = Number(w.rYds || 0);
    const rec = Number(w.rec || 0);
    const recYds = Number(w.recYds || 0);
    const td = Number(w.rTd || 0) + Number(w.recTd || 0);
    const totEpa = Number(w.rEpa || 0) + Number(w.recEpa || 0);
    const touches = rAtt + rec;
    const epaTouch = touches > 0 ? totEpa / touches : null;
    return {
      cells: [
        snapStr,
        rAtt > 0 ? `${rAtt}-${rYds}` : '—',
        rec > 0 ? `${rec}-${recYds}` : '—',
        String(td),
        epaTouch !== null ? fmtSigned(epaTouch, 2) : '—'
      ],
      highlightTone: epaTouch === null ? 'neutral' : epaTouch >= 0.12 ? 'pos' : epaTouch <= -0.12 ? 'neg' : 'neutral'
    };
  }

  if (role === 'rec') {
    const rec = Number(w.rec || 0);
    const tgt = Number(w.tgt || 0);
    const yds = Number(w.recYds || 0);
    const td = Number(w.recTd || 0) + Number(w.rTd || 0);
    const epa = tgt > 0 ? Number(w.recEpa || 0) / tgt : null;
    return {
      cells: [
        snapStr,
        tgt > 0 ? `${rec}/${tgt}` : '0/0',
        String(yds),
        String(td),
        epa !== null ? fmtSigned(epa, 2) : '—'
      ],
      highlightTone: epa === null ? 'neutral' : epa >= 0.25 ? 'pos' : epa <= -0.2 ? 'neg' : 'neutral'
    };
  }

  if (role === 'ol') {
    if (w.snapsPending) {
      return {
        cells: ['Pending', 'Pending', 'Pending'],
        highlightTone: 'neutral'
      };
    }
    const offSnaps = Number(w.oSn || 0);
    const offPct = Number(w.oPct || 0);
    const stSnaps = Number(w.sSn || 0);
    const stPct = Number(w.sPct || 0);
    return {
      cells: [
        String(offSnaps),
        offPct > 0 ? `${Math.round(offPct)}%` : '—',
        stSnaps > 0 ? `${stSnaps} (${Math.round(stPct)}%)` : '0'
      ],
      highlightTone: offPct >= 90 ? 'pos' : 'neutral'
    };
  }

  if (role === 'st') {
    const fgM = Number(w.fgM || 0);
    const fgA = Number(w.fgA || 0);
    const patM = Number(w.patM || 0);
    const patA = Number(w.patA || 0);
    const punts = Number(w.ptA || 0);
    const pYds = Number(w.ptY || 0);
    const pIn20 = Number(w.pt20 || 0);
    const isPunter = punts > 0 && fgA === 0;
    return {
      cells: isPunter
        ? [snapStr, String(punts), punts > 0 ? (pYds / punts).toFixed(1) : '—', String(pIn20)]
        : [snapStr, fgA > 0 ? `${fgM}/${fgA}` : '—', patA > 0 ? `${patM}/${patA}` : '—', Number(w.fgL || 0) > 0 ? `${w.fgL}y` : '—'],
      highlightTone: isPunter ? (pIn20 >= 2 ? 'pos' : 'neutral') : fgA > 0 && fgM === fgA ? 'pos' : fgA > fgM ? 'neg' : 'neutral'
    };
  }

  // Defensive roles aligned 1:1 with 2026 positional stats (`db`, `front`, `lb`)
  const tkl = Number(w.tkl || 0);
  const sck = Number(w.sck || 0);
  const tfl = Number(w.tfl || 0);
  const qbh = Number(w.qbh || 0);
  const pd = Number(w.pd || 0);
  const ints = Number(w.dInt || 0);
  const prssStr = w.pfrD ? String(Number(w.prss || 0)) : '—';

  if (role === 'db') {
    const hasPfr = Boolean(w.pfrD);
    const cTgt = Number(w.cTgt || 0);
    const cCmp = Number(w.cCmp || 0);
    const cYds = Number(w.cYds || 0);
    const cRat = hasPfr && cTgt > 0 && w.cRat != null ? round1(w.cRat) : null;
    return {
      cells: [
        snapStr,
        hasPfr ? `${cCmp}/${cTgt}` : '—',
        hasPfr ? String(cYds) : '—',
        ints > 0 ? `${ints}I/${pd}` : String(pd),
        String(tkl),
        cRat !== null ? cRat.toFixed(1) : '—'
      ],
      highlightTone: cRat === null ? 'neutral' : cRat <= 70 ? 'pos' : cRat >= 115 ? 'neg' : 'neutral'
    };
  }

  if (role === 'front') {
    const prssNum = w.pfrD ? Number(w.prss || 0) : null;
    return {
      cells: [
        snapStr,
        String(tkl),
        String(tfl),
        String(qbh),
        sck > 0 ? String(round1(sck)) : '0',
        prssStr
      ],
      highlightTone: (prssNum !== null && prssNum >= 4) || sck >= 1 ? 'pos' : 'neutral'
    };
  }

  // Linebacker (`lb`)
  return {
    cells: [
      snapStr,
      String(tkl),
      String(tfl),
      sck > 0 ? String(round1(sck)) : '0',
      prssStr,
      ints > 0 ? `${ints}I/${pd}` : String(pd)
    ],
    highlightTone: ints > 0 || pd >= 2 ? 'pos' : 'neutral'
  };
}

function summarizeSplitBucket(rows, role) {
  if (!rows.length) return null;
  const gCount = rows.length;
  const wins = rows.filter(r => r.res === 'W').length;
  const losses = rows.filter(r => r.res === 'L').length;
  const ties = rows.filter(r => r.res === 'T').length;
  const recStr = ties > 0 ? `${wins}-${losses}-${ties}` : `${wins}-${losses}`;
  const sample = wins + losses + ties > 0 ? `${gCount}G (${recStr})` : `${gCount}G`;

  if (role === 'qb') {
    const cmp = rows.reduce((s, r) => s + Number(r.pCmp || 0), 0);
    const att = rows.reduce((s, r) => s + Number(r.pAtt || 0), 0);
    const yds = rows.reduce((s, r) => s + Number(r.pYds || 0), 0);
    const td = rows.reduce((s, r) => s + Number(r.pTd || 0), 0);
    const ints = rows.reduce((s, r) => s + Number(r.pInt || 0), 0);
    const plays = att + rows.reduce((s, r) => s + Number(r.pSck || 0) + Number(r.rAtt || 0), 0);
    const totEpa = rows.reduce((s, r) => s + Number(r.pEpa || 0) + Number(r.rEpa || 0), 0);
    const cmpPct = att > 0 ? ((cmp / att) * 100).toFixed(1) : '0.0';
    const epaP = plays > 0 ? totEpa / plays : 0;
    return {
      sample,
      primary: `${cmpPct}% · ${Math.round(yds / gCount)} Y/G · ${td} TD/${ints} I`,
      badge: `${fmtSigned(epaP, 2)} EPA/p`,
      tone: epaP >= 0.1 ? 'emerald' : epaP <= -0.05 ? 'crimson' : 'gold'
    };
  }

  if (role === 'rb') {
    const rAtt = rows.reduce((s, r) => s + Number(r.rAtt || 0), 0);
    const rYds = rows.reduce((s, r) => s + Number(r.rYds || 0), 0);
    const rec = rows.reduce((s, r) => s + Number(r.rec || 0), 0);
    const recYds = rows.reduce((s, r) => s + Number(r.recYds || 0), 0);
    const td = rows.reduce((s, r) => s + Number(r.rTd || 0) + Number(r.recTd || 0), 0);
    const ypc = rAtt > 0 ? (rYds / rAtt).toFixed(1) : '—';
    const scrimPg = round1((rYds + recYds) / gCount);
    const touches = rAtt + rec;
    const epaT = touches > 0 ? rows.reduce((s, r) => s + Number(r.rEpa || 0) + Number(r.recEpa || 0), 0) / touches : 0;
    return {
      sample,
      primary: `${scrimPg} Y/G · ${ypc} YPC · ${td} TD`,
      badge: `${fmtSigned(epaT, 2)} EPA/t`,
      tone: epaT >= 0.05 ? 'emerald' : epaT <= -0.08 ? 'crimson' : 'gold'
    };
  }

  if (role === 'rec') {
    const rec = rows.reduce((s, r) => s + Number(r.rec || 0), 0);
    const tgt = rows.reduce((s, r) => s + Number(r.tgt || 0), 0);
    const yds = rows.reduce((s, r) => s + Number(r.recYds || 0), 0);
    const td = rows.reduce((s, r) => s + Number(r.recTd || 0) + Number(r.rTd || 0), 0);
    const epaT = tgt > 0 ? rows.reduce((s, r) => s + Number(r.recEpa || 0), 0) / tgt : 0;
    return {
      sample,
      primary: `${round1(rec / gCount)} Rec/G · ${round1(yds / gCount)} Y/G · ${td} TD`,
      badge: tgt > 0 ? `${fmtSigned(epaT, 2)} EPA/tgt` : `${Math.round(rows.reduce((s, r) => s + Number(r.oPct || 0), 0) / gCount)}% snaps`,
      tone: epaT >= 0.12 ? 'emerald' : epaT <= -0.05 ? 'crimson' : 'gold'
    };
  }

  if (role === 'ol') {
    const snapRows = rows.filter(r => !r.snapsPending);
    const snapCount = snapRows.length;
    if (snapCount === 0) {
      return {
        sample,
        primary: 'Snaps pending',
        badge: 'Pending',
        tone: 'gold'
      };
    }
    const avgPct = Math.round(snapRows.reduce((s, r) => s + Number(r.oPct || 0), 0) / snapCount);
    const totSnaps = snapRows.reduce((s, r) => s + Number(r.oSn || 0), 0);
    return {
      sample,
      primary: `${totSnaps} Off Snaps (${Math.round(totSnaps / snapCount)}/gm)`,
      badge: `${avgPct}% snaps`,
      tone: avgPct >= 85 ? 'emerald' : 'gold'
    };
  }

  if (role === 'st') {
    const fgM = rows.reduce((s, r) => s + Number(r.fgM || 0), 0);
    const fgA = rows.reduce((s, r) => s + Number(r.fgA || 0), 0);
    const punts = rows.reduce((s, r) => s + Number(r.ptA || 0), 0);
    const pYds = rows.reduce((s, r) => s + Number(r.ptY || 0), 0);
    const p20 = rows.reduce((s, r) => s + Number(r.pt20 || 0), 0);
    if (punts > 0 && fgA === 0) {
      return {
        sample,
        primary: `${punts} Punts · ${p20} In-20`,
        badge: `${(pYds / punts).toFixed(1)} avg`,
        tone: 'gold'
      };
    }
    const pct = fgA > 0 ? Math.round((fgM / fgA) * 100) : null;
    const stSnapRows = rows.filter(r => !r.snapsPending);
    const avgStSnap = stSnapRows.length > 0
      ? Math.round(stSnapRows.reduce((s, r) => s + Number(r.sPct || 0), 0) / stSnapRows.length)
      : null;
    return {
      sample,
      primary: fgA > 0 ? `${fgM}/${fgA} FG` : avgStSnap !== null ? `${avgStSnap}% ST snaps` : 'Snaps pending',
      badge: pct !== null ? `${pct}% FG` : `${gCount}G`,
      tone: pct !== null && pct >= 85 ? 'emerald' : 'gold'
    };
  }

  // Defensive splits (`db`, `front`, `lb`)
  const tkl = rows.reduce((s, r) => s + Number(r.tkl || 0), 0);
  const sck = round1(rows.reduce((s, r) => s + Number(r.sck || 0), 0));
  const tfl = rows.reduce((s, r) => s + Number(r.tfl || 0), 0);
  const qbh = rows.reduce((s, r) => s + Number(r.qbh || 0), 0);
  const ints = rows.reduce((s, r) => s + Number(r.dInt || 0), 0);
  const pd = rows.reduce((s, r) => s + Number(r.pd || 0), 0);
  const pfrRows = rows.filter(r => Boolean(r.pfrD));
  const defSnapRows = rows.filter(r => !r.snapsPending);
  const avgSnap = defSnapRows.length > 0
    ? Math.round(defSnapRows.reduce((s, r) => s + Number(r.dPct || 0), 0) / defSnapRows.length)
    : null;

  if (role === 'db') {
    const cTgt = pfrRows.reduce((s, r) => s + Number(r.cTgt || 0), 0);
    const cCmp = pfrRows.reduce((s, r) => s + Number(r.cCmp || 0), 0);
    const cYds = pfrRows.reduce((s, r) => s + Number(r.cYds || 0), 0);
    const cTd = pfrRows.reduce((s, r) => s + Number(r.cTd || 0), 0);
    const cInt = pfrRows.reduce((s, r) => s + Number(r.cInt || 0), 0);
    if (cTgt > 0) {
      const ypt = (cYds / cTgt).toFixed(1);
      const rat = computeNflPasserRating(cCmp, cTgt, cYds, cTd, cInt);
      return {
        sample,
        primary: `${cCmp}/${cTgt} · ${ypt} Y/T · ${pd} PD${ints ? ` · ${ints} INT` : ''}`,
        badge: `${rat.toFixed(1)} Rtg`,
        tone: rat <= 78 ? 'emerald' : rat >= 105 ? 'crimson' : 'gold'
      };
    }
    return {
      sample,
      primary: `${tkl} Tkl · ${pd} PD${ints ? ` · ${ints} INT` : ''}`,
      badge: avgSnap !== null ? `${avgSnap}% snaps` : 'Pending',
      tone: ints >= 1 || pd >= 3 ? 'emerald' : 'gold'
    };
  }

  if (role === 'front') {
    const prss = pfrRows.reduce((s, r) => s + Number(r.prss || 0), 0);
    return {
      sample,
      primary: `${pfrRows.length > 0 ? `${prss} Prss · ` : ''}${sck} Sck · ${qbh} QBH · ${tfl} TFL`,
      badge: avgSnap !== null ? `${avgSnap}% snaps` : 'Pending',
      tone: sck >= 2 || prss >= 10 ? 'emerald' : 'gold'
    };
  }

  // Linebacker (`lb`)
  return {
    sample,
    primary: `${round1(tkl / gCount)} Tkl/G · ${tfl} TFL · ${sck} Sck${ints || pd ? ` · ${pd} PD${ints ? `/${ints} I` : ''}` : ''}`,
    badge: avgSnap !== null ? `${avgSnap}% snaps` : 'Pending',
    tone: sck >= 2 || ints >= 1 ? 'emerald' : 'gold'
  };
}

function resolveInactiveWeekMetadata(player = {}, wk = 0) {
  const hist = Array.isArray(player?.health?.weeklyHistory2026) ? player.health.weeklyHistory2026 : [];
  const hEntry = hist.find(h => Number(h?.week || 0) === Number(wk)) || null;
  const rawInj = String(hEntry?.injury || '').trim();
  const isCleanInj =
    Boolean(rawInj) &&
    !/^(?:not\s+injury\s+related|nir\b|rest|personal|coach['’]?s?\s+decision|undisclosed)/i.test(rawInj);
  const placedBeforeWk = Number(player?.health?.placedBeforeWeek || 0);
  const isIrPlayer = player?.rosterBucket === 'ir';
  const isOnIrThatWeek = Boolean(isIrPlayer && placedBeforeWk > 0 && Number(wk) >= placedBeforeWk);

  if (isOnIrThatWeek) {
    const irInj = isCleanInj
      ? rawInj
      : String(player?.health?.injuryType || '')
          .replace(/\s*\(surgery\)/i, '')
          .trim();
    const cleanIrInj =
      irInj && !/^(?:not\s+injury\s+related|nir\b|rest|personal|undisclosed)/i.test(irInj) ? irInj : '';
    return {
      inactiveShort: 'IR',
      inactiveLabel: cleanIrInj ? `IR · ${cleanIrInj}` : 'IR'
    };
  }
  if (isCleanInj) {
    return {
      inactiveShort: 'DNP',
      inactiveLabel: `Inactive · ${rawInj}`
    };
  }
  return {
    inactiveShort: 'DNP',
    inactiveLabel: 'Inactive'
  };
}

function hasNoSnapFieldsPopulated(w = {}) {
  return (
    w.oSn == null &&
    w.oPct == null &&
    w.dSn == null &&
    w.dPct == null &&
    w.sSn == null &&
    w.sPct == null
  );
}

export function buildPlayerWeeklyGameLogModel(
  player = {},
  {
    schedule = [],
    rosterPlayers = [],
    playedPlayerIds = null,
    dnpPlayerIds = null,
    teamAbbr = 'SF',
    seasonYear = 2026,
    trendMetric = ''
  } = {}
) {
  const rawLog = Array.isArray(player?.weeklyLog2026)
    ? player.weeklyLog2026
    : Array.isArray(player?.weeklyLog)
      ? player.weeklyLog
      : [];

  const role = resolvePlayerGameLogRole(player?.position, rawLog);
  const normTeam = normalizeTeamCode(teamAbbr) || String(teamAbbr || 'SF').toUpperCase();
  const teamCfg = getTeamByAbbr(normTeam);
  const teamDiv = teamCfg?.division || '';

  // Index team schedule by week so we can attach ESPN gameId, home/away, score & result
  // AND identify every completed team game where this player was Inactive / DNP.
  const schedByWeek = new Map();
  const completedTeamGamesByWk = new Map();
  for (const g of schedule || []) {
    if (!g || g.isByeWeek || String(g.seasonType || 'REG').toUpperCase() === 'PRE') continue;
    const wk = Number(g.week || 0);
    if (wk <= 0) continue;
    if (!schedByWeek.has(wk)) schedByWeek.set(wk, g);
    const isCompletedGame = Boolean(
      g.completed ||
        String(g.statusState || '').toLowerCase() === 'post' ||
        /\bfinal\b/i.test(String(g.statusDetail || '')) ||
        (g.result && /^(?:W|L|T)$/i.test(String(g.result).trim()))
    );
    if (isCompletedGame && !completedTeamGamesByWk.has(wk)) {
      completedTeamGamesByWk.set(wk, {
        wk,
        opp: normalizeTeamCode(g.opponent?.abbr || '') || String(g.opponent?.abbr || 'OPP'),
        ha: g.homeAway === 'away' ? 'away' : g.homeAway === 'neutral' || g.neutralSite ? 'neutral' : 'home',
        res: g.result || '',
        pf: g.sfScore != null ? Number(g.sfScore) : null,
        pa: g.oppScore != null ? Number(g.oppScore) : null,
        gid: g.id && /^\d{6,}$/.test(String(g.id)) ? String(g.id) : ''
      });
    }
  }

  // Fallback for remote opponent player sheets (where scheduleMatchup isn't fetched):
  // infer the team's completed regular/postseason games directly from its 53-man roster logs (0 extra network calls!).
  if (completedTeamGamesByWk.size === 0 && Array.isArray(rosterPlayers) && rosterPlayers.length > 0) {
    for (const rp of rosterPlayers) {
      for (const rw of rp?.weeklyLog2026 || rp?.weeklyLog || []) {
        const wk = Number(rw?.wk || rw?.week || 0);
        if (wk <= 0 || completedTeamGamesByWk.has(wk)) continue;
        const rwTm = rw.tm ? normalizeTeamCode(rw.tm) : normTeam;
        if (rwTm && rwTm !== normTeam) continue;
        const opp = normalizeTeamCode(rw.opp || '') || String(rw.opp || 'OPP');
        completedTeamGamesByWk.set(wk, {
          wk,
          opp,
          ha: rw.ha || 'home',
          res: rw.res || '',
          pf: rw.pf != null ? Number(rw.pf) : null,
          pa: rw.pa != null ? Number(rw.pa) : null,
          gid: rw.gid && /^\d{6,}$/.test(String(rw.gid)) ? String(rw.gid) : ''
        });
      }
    }
  }

  const playedEnriched = rawLog
    .filter(w => w && Number(w.wk || w.week) > 0)
    .map(w => {
      const wk = Number(w.wk || w.week);
      const wTm = w.tm ? normalizeTeamCode(w.tm) : normTeam;
      const isSameTeam = !wTm || wTm === normTeam;
      const sg = isSameTeam ? schedByWeek.get(wk) || null : null;
      const oppAbbr = normalizeTeamCode(w.opp || sg?.opponent?.abbr || '') || String(w.opp || 'OPP');
      const oppCfg = getTeamByAbbr(oppAbbr);
      const ha = w.ha || (sg?.homeAway === 'away' ? 'away' : sg?.homeAway === 'neutral' ? 'neutral' : 'home');
      const res = w.res || sg?.result || '';
      const pf = w.pf != null ? Number(w.pf) : sg?.sfScore != null ? Number(sg.sfScore) : null;
      const pa = w.pa != null ? Number(w.pa) : sg?.oppScore != null ? Number(sg.oppScore) : null;
      const isDiv = w.div != null ? Boolean(w.div) : Boolean(teamDiv && oppCfg?.division && oppCfg.division === teamDiv);
      const espnGameId =
        (w.gid && /^\d{6,}$/.test(String(w.gid)) ? String(w.gid) : '') ||
        (sg?.id && /^\d{6,}$/.test(String(sg.id)) ? String(sg.id) : '');
      const snapsPending = hasNoSnapFieldsPopulated(w);
      return {
        ...w,
        wk,
        opp: oppAbbr,
        ha,
        res,
        pf,
        pa,
        div: isDiv,
        gid: espnGameId,
        isInactive: false,
        snapsPending
      };
    });

  // Synthesize Inactive / DNP entries for completed team games the player missed so neither the
  // table nor the spark plot silently skips weeks like Puni's Week 13 absence!
  // For freshly completed weeks whose team snap counts have NOT published yet (`wk > maxTeamSnapWeek`),
  // avoid falsely labeling active starters (e.g. OL Trent Williams/Colby/Brendel/Lowe) as Inactive —
  // mark them `isPending: true` ("Pending") unless confirmed IR or in `dnpPlayerIds`!
  const playedWeekSet = new Set(playedEnriched.map(w => w.wk));
  let maxPriorTeamWk = 0;
  let maxTeamSnapWeek = 0;
  for (const w of playedEnriched) {
    const wTm = w.tm ? normalizeTeamCode(w.tm) : normTeam;
    if (wTm && wTm !== normTeam) {
      if (w.wk > maxPriorTeamWk) maxPriorTeamWk = w.wk;
    } else if (!w.snapsPending && w.wk > maxTeamSnapWeek) {
      maxTeamSnapWeek = w.wk;
    }
  }
  for (const rp of Array.isArray(rosterPlayers) ? rosterPlayers : []) {
    for (const rw of rp?.weeklyLog2026 || rp?.weeklyLog || []) {
      const rwk = Number(rw?.wk || rw?.week || 0);
      if (rwk <= maxTeamSnapWeek) continue;
      const rwTm = rw.tm ? normalizeTeamCode(rw.tm) : normTeam;
      if (rwTm && rwTm !== normTeam) continue;
      if (
        Number(rw.oPct || 0) > 0 ||
        Number(rw.dPct || 0) > 0 ||
        Number(rw.oSn || 0) > 0 ||
        Number(rw.dSn || 0) > 0
      ) {
        maxTeamSnapWeek = rwk;
      }
    }
  }
  const minSynthesizeWk = maxPriorTeamWk > 0 ? maxPriorTeamWk + 1 : 1;
  const maxCompletedWk = completedTeamGamesByWk.size > 0 ? Math.max(...completedTeamGamesByWk.keys()) : 0;
  const maxPlayerPlayedWk = playedEnriched.length > 0 ? Math.max(...playedEnriched.map(w => w.wk)) : 0;
  const hasRosterContext = Array.isArray(rosterPlayers) && rosterPlayers.length > 0;
  const dnpIdSet = new Set(Array.isArray(dnpPlayerIds) ? dnpPlayerIds.map(String) : []);
  const playedIdSet = new Set(Array.isArray(playedPlayerIds) ? playedPlayerIds.map(String) : []);
  const pidStr = String(player?.id || '').trim();

  const inactiveSynthesized = [];
  const pendingSynthesized = [];
  if (playedEnriched.length > 0 && completedTeamGamesByWk.size > 0) {
    for (const [wk, cg] of completedTeamGamesByWk.entries()) {
      if (wk < minSynthesizeWk || playedWeekSet.has(wk)) continue;
      const oppAbbr = cg.opp || 'OPP';
      const oppCfg = getTeamByAbbr(oppAbbr);
      const isDiv = Boolean(teamDiv && oppCfg?.division && oppCfg.division === teamDiv);
      // A past week strictly before a game the player already played (`wk < maxPlayerPlayedWk`) is NEVER pending —
      // it's a confirmed missed/inactive week! Only the latest completed week(s) beyond `maxTeamSnapWeek` can be pending.
      const isUnpublishedSnapWeek =
        wk > maxPlayerPlayedWk &&
        (hasRosterContext ? maxTeamSnapWeek > 0 && wk > maxTeamSnapWeek : wk === maxCompletedWk && maxTeamSnapWeek > 0 && wk > maxTeamSnapWeek);
      const placedBeforeWk = Number(player?.health?.placedBeforeWeek || 0);
      const isConfirmedIrWeek = Boolean(player?.rosterBucket === 'ir' && placedBeforeWk > 0 && wk >= placedBeforeWk);
      const isConfirmedDnpLatest = Boolean(wk === maxCompletedWk && pidStr && dnpIdSet.has(pidStr));
      const isConfirmedPlayedLatest = Boolean(wk === maxCompletedWk && pidStr && playedIdSet.has(pidStr));

      if (isUnpublishedSnapWeek && !isConfirmedIrWeek && !isConfirmedDnpLatest) {
        pendingSynthesized.push({
          wk,
          opp: oppAbbr,
          ha: cg.ha || 'home',
          res: cg.res || '',
          pf: cg.pf,
          pa: cg.pa,
          div: isDiv,
          gid: cg.gid || '',
          isInactive: false,
          isPendingRow: true,
          confirmedPlayed: isConfirmedPlayedLatest,
          snapsPending: true,
          pendingLabel: isConfirmedPlayedLatest ? 'Snaps Pending' : 'Pending'
        });
        continue;
      }

      const meta = resolveInactiveWeekMetadata(player, wk);
      inactiveSynthesized.push({
        wk,
        opp: oppAbbr,
        ha: cg.ha || 'home',
        res: cg.res || '',
        pf: cg.pf,
        pa: cg.pa,
        div: isDiv,
        gid: cg.gid || '',
        isInactive: true,
        isPendingRow: false,
        snapsPending: false,
        inactiveShort: meta.inactiveShort,
        inactiveLabel: meta.inactiveLabel
      });
    }
  }

  const enriched = [...playedEnriched, ...pendingSynthesized, ...inactiveSynthesized].sort((a, b) => b.wk - a.wk); // Newest week first for mobile scanning
  const playedSortedDesc = [...playedEnriched].sort((a, b) => b.wk - a.wk);

  const isPunter = role === 'st' && playedEnriched.some(w => Number(w.ptA || 0) > 0) && !playedEnriched.some(w => Number(w.fgA || 0) > 0);
  const headerDefsByRole = {
    qb: [
      { label: 'Game' }, { label: 'Res' }, { label: 'Snap' }, { label: 'C/A' },
      { label: 'Yds' }, { label: 'TD/I' }, { label: 'Rtg' }, { label: 'EPA/p', jargonKey: 'epa' }
    ],
    rb: [
      { label: 'Game' }, { label: 'Res' }, { label: 'Snap' }, { label: 'Rush' },
      { label: 'Rec' }, { label: 'TD' }, { label: 'EPA/t', jargonKey: 'epa' }
    ],
    rec: [
      { label: 'Game' }, { label: 'Res' }, { label: 'Snap' }, { label: 'Rec/T' },
      { label: 'Yds' }, { label: 'TD' }, { label: 'EPA/t', jargonKey: 'epa' }
    ],
    ol: [{ label: 'Game' }, { label: 'Res' }, { label: 'Off Sn' }, { label: 'Off %' }, { label: 'ST' }],
    st: isPunter
      ? [{ label: 'Game' }, { label: 'Res' }, { label: 'Snap' }, { label: 'Punts' }, { label: 'Avg' }, { label: 'In20' }]
      : [{ label: 'Game' }, { label: 'Res' }, { label: 'Snap' }, { label: 'FG' }, { label: 'XP' }, { label: 'Lng' }],
    db: [
      { label: 'Game' }, { label: 'Res' }, { label: 'Snap' }, { label: 'C/T' },
      { label: 'Yds' }, { label: 'PD/I' }, { label: 'Tkl' }, { label: 'Rtg' }
    ],
    front: [
      { label: 'Game' }, { label: 'Res' }, { label: 'Snap' }, { label: 'Tkl' },
      { label: 'TFL' }, { label: 'QBH' }, { label: 'Sck' }, { label: 'Prss' }
    ],
    lb: [
      { label: 'Game' }, { label: 'Res' }, { label: 'Snap' }, { label: 'Tkl' },
      { label: 'TFL' }, { label: 'Sck' }, { label: 'Prss' }, { label: 'PD/I' }
    ]
  };
  const headerDefs = headerDefsByRole[role] || headerDefsByRole.rec;
  const statColCount = Math.max(1, headerDefs.length - 2);
  const trendCatalog = getTrendMetricCatalogForRole(role, isPunter, playedEnriched);
  // Default to the first metric in catalog that actually has >=1 numeric played point (prevents blank sparklines on 0-target backups!)
  const defaultMetric =
    trendCatalog.find(m =>
      playedEnriched.some(w => {
        if (m.isSnapMetric && w.snapsPending) return false;
        if (m.isPfrMetric && !w.pfrD) return false;
        const v = m.extract(w);
        return v !== null && v !== undefined && Number.isFinite(Number(v));
      })
    ) || trendCatalog[0];
  const activeMetric =
    trendCatalog.find(m => m.key === trendMetric) || defaultMetric;

  const rows = enriched.map(w => {
    const locPrefix = w.ha === 'away' ? '@' : 'vs';
    const scoreStr = w.res && w.pf != null && w.pa != null ? `${w.res} ${w.pf}-${w.pa}` : w.res || '—';
    if (w.isInactive) {
      const inactiveVal = activeMetric && (activeMetric.signed || activeMetric.isRate || activeMetric.lowerIsBetter) ? null : 0;
      const fillerCells = Array.from({ length: statColCount }, (_, idx) => (idx === 0 ? w.inactiveShort || 'DNP' : '—'));
      return {
        wk: w.wk,
        opp: w.opp,
        gameLabel: `W${w.wk} ${locPrefix} ${w.opp}`,
        res: w.res,
        scoreStr,
        espnGameId: w.gid,
        isInactive: true,
        snapsPending: false,
        inactiveShort: w.inactiveShort || 'DNP',
        inactiveLabel: w.inactiveLabel || 'Inactive',
        cells: fillerCells,
        highlightTone: 'neutral',
        trendValue: inactiveVal,
        trendPending: false
      };
    }

    if (w.isPendingRow) {
      const pendingCells = Array.from({ length: statColCount }, (_, idx) => (idx === 0 ? 'Pending' : '—'));
      return {
        wk: w.wk,
        opp: w.opp,
        gameLabel: `W${w.wk} ${locPrefix} ${w.opp}`,
        res: w.res,
        scoreStr,
        espnGameId: w.gid,
        isInactive: false,
        isPendingRow: true,
        snapsPending: true,
        pendingLabel: w.pendingLabel || 'Pending',
        inactiveShort: '',
        inactiveLabel: '',
        cells: pendingCells,
        highlightTone: 'neutral',
        trendValue: null,
        trendPending: true
      };
    }

    const formatted = formatGameLogRowByRole(w, role);
    const isSnapMetricPending = Boolean(w.snapsPending && activeMetric?.isSnapMetric);
    const isPfrMetricPending = Boolean(activeMetric?.isPfrMetric && !w.pfrD);
    const isMetricPending = isSnapMetricPending || isPfrMetricPending;
    const isAllSnapsOlPending = Boolean(role === 'ol' && w.snapsPending);
    const extractedVal = isMetricPending ? null : activeMetric ? activeMetric.extract(w) : 0;
    const isNoSample = !isMetricPending && extractedVal === null;
    return {
      wk: w.wk,
      opp: w.opp,
      gameLabel: `W${w.wk} ${locPrefix} ${w.opp}`,
      res: w.res,
      scoreStr,
      espnGameId: w.gid,
      isInactive: false,
      isPendingRow: isAllSnapsOlPending,
      snapsPending: Boolean(w.snapsPending),
      pendingLabel: isAllSnapsOlPending ? 'Snaps Pending' : isPfrMetricPending ? 'PFR charting pending' : '',
      inactiveShort: '',
      inactiveLabel: '',
      cells: formatted.cells,
      highlightTone: formatted.highlightTone,
      trendValue: extractedVal,
      trendPending: isMetricPending,
      trendNoSample: isNoSample
    };
  });

  // Full chronological trend series (all completed regular/postseason weeks W1 -> latest, incl. Inactive/DNP!)
  const chronoRows = [...rows].reverse();
  const trendSeries = chronoRows.map(r => {
    if (r.isInactive) {
      return {
        wk: r.wk,
        val: r.trendValue,
        disp: r.inactiveShort || 'DNP',
        isInactive: true,
        isPending: false,
        isNoSample: false,
        tooltip: `W${r.wk} ${r.opp}: ${r.inactiveLabel || 'Inactive'}`
      };
    }
    if (r.trendPending) {
      return {
        wk: r.wk,
        val: null,
        disp: 'Pend',
        isInactive: false,
        isPending: true,
        isNoSample: false,
        tooltip: `W${r.wk} ${r.opp}: ${r.pendingLabel || 'Pending'}`
      };
    }
    if (r.trendNoSample || r.trendValue === null) {
      const nsDisp = activeMetric?.noSampleLabel || '—';
      const nsDesc = nsDisp === '0 tgt' ? '0 targets faced' : 'No attempts';
      return {
        wk: r.wk,
        val: null,
        disp: nsDisp,
        isInactive: false,
        isPending: false,
        isNoSample: true,
        tooltip: `W${r.wk} ${r.opp}: ${nsDesc}`
      };
    }
    const dispVal = activeMetric ? activeMetric.fmt(r.trendValue) : String(r.trendValue);
    return {
      wk: r.wk,
      val: r.trendValue,
      disp: dispVal,
      isInactive: false,
      isPending: false,
      isNoSample: false,
      tooltip: `W${r.wk} ${r.opp}: ${dispVal}`
    };
  });

  // 5 Core Situational Splits (strictly over PLAYED games so Inactive/DNP weeks never dilute averages!)
  const splitDefs = [
    { id: 'last4', label: 'Last 4 Games', subset: playedSortedDesc.slice(0, 4) },
    { id: 'home', label: 'Home', subset: playedSortedDesc.filter(w => w.ha === 'home') },
    { id: 'away', label: 'Away / Neutral', subset: playedSortedDesc.filter(w => w.ha !== 'home') },
    { id: 'wins', label: 'In Wins', subset: playedSortedDesc.filter(w => w.res === 'W') },
    { id: 'div', label: `vs. ${teamDiv || 'Division'}`, subset: playedSortedDesc.filter(w => w.div) }
  ];
  const splits = splitDefs
    .map(def => {
      const sum = summarizeSplitBucket(def.subset, role);
      return sum ? { id: def.id, label: def.label, ...sum } : null;
    })
    .filter(Boolean);

  return {
    seasonYear,
    role,
    headers: headerDefs.map(h => h.label),
    headerDefs,
    trendLabel: activeMetric ? activeMetric.label : 'Weekly Trend',
    activeTrendMetric: activeMetric
      ? {
          key: activeMetric.key,
          label: activeMetric.label,
          jargonKey: activeMetric.jargonKey || null,
          signed: Boolean(activeMetric.signed),
          isRate: Boolean(activeMetric.isRate),
          lowerIsBetter: Boolean(activeMetric.lowerIsBetter),
          isSnapMetric: Boolean(activeMetric.isSnapMetric),
          fmt: activeMetric.fmt
        }
      : null,
    trendMetrics: trendCatalog.map(m => ({
      key: m.key,
      label: m.label,
      jargonKey: m.jargonKey || null
    })),
    trendSeries,
    rows,
    splits,
    playedGamesCount: playedEnriched.length + pendingSynthesized.filter(p => p.confirmedPlayed).length,
    inactiveGamesCount: inactiveSynthesized.length,
    pendingGamesCount: pendingSynthesized.length,
    totalTeamGamesCount: enriched.length,
    hasGames: playedEnriched.length > 0
  };
}

// =============================================================================
// 2. SORTABLE TEAM PLAYER STATS (Wave 1B — Players Sub-View)
// =============================================================================

export const TEAM_PLAYER_STATS_CATEGORIES = [
  {
    key: 'pass',
    label: 'Pass',
    defaultSort: 'yards',
    cols: [
      { key: 'ca', label: 'C/A', numeric: false },
      { key: 'yards', label: 'Yds', numeric: true },
      { key: 'tds', label: 'TD/I', numeric: true },
      { key: 'epa', label: 'EPA', numeric: true, accent: true }
    ]
  },
  {
    key: 'rush',
    label: 'Rush',
    defaultSort: 'yards',
    cols: [
      { key: 'carries', label: 'Att', numeric: true },
      { key: 'yards', label: 'Yds', numeric: true },
      { key: 'ypc', label: 'YPC', numeric: true },
      { key: 'tds', label: 'TD', numeric: true },
      { key: 'epa', label: 'EPA', numeric: true, accent: true }
    ]
  },
  {
    key: 'rec',
    label: 'Rec',
    defaultSort: 'yards',
    cols: [
      { key: 'receptions', label: 'Rec', numeric: true },
      { key: 'targets', label: 'Tgt', numeric: true },
      { key: 'yards', label: 'Yds', numeric: true },
      { key: 'tds', label: 'TD', numeric: true },
      { key: 'epa', label: 'EPA', numeric: true, accent: true }
    ]
  },
  {
    key: 'def',
    label: 'Def',
    defaultSort: 'tackles',
    cols: [
      { key: 'tackles', label: 'Tkl', numeric: true },
      { key: 'tfl', label: 'TFL', numeric: true },
      { key: 'sacks', label: 'Sck', numeric: true, accent: true },
      { key: 'qbHits', label: 'QBH', numeric: true },
      { key: 'intsPd', label: 'I/PD', numeric: true }
    ]
  }
];

export function buildTeamPlayerStatsModel(
  players = [],
  { category = 'rec', sortKey = '', sortDir = 'desc' } = {}
) {
  const catDef = TEAM_PLAYER_STATS_CATEGORIES.find(c => c.key === category) || TEAM_PLAYER_STATS_CATEGORIES[2];
  const numericKeys = catDef.cols.filter(c => c.numeric).map(c => c.key);
  const activeSortKey = numericKeys.includes(sortKey) ? sortKey : catDef.defaultSort;
  const dirMult = sortDir === 'asc' ? -1 : 1;

  const rows = [];
  for (const p of players || []) {
    if (!p || !p.stats2026) continue;
    const st = p.stats2026;
    if (catDef.key === 'pass') {
      const ps = st.passing || {};
      if ((ps.attempts || 0) <= 0) continue;
      rows.push({
        id: p.id,
        name: p.shortName || p.name,
        fullName: p.name,
        position: p.position || 'QB',
        ca: `${ps.completions || 0}/${ps.attempts || 0}`,
        yards: Number(ps.yards || 0),
        yardsDisp: Number(ps.yards || 0).toLocaleString('en-US'),
        tds: Number(ps.tds || 0),
        tdsDisp: `${ps.tds || 0}/${ps.ints || 0}`,
        epa: round1(ps.epa || 0),
        epaDisp: fmtSigned(ps.epa || 0, 1),
        epaTone: classifySeasonEpaTone(ps.epa || 0, 'pass')
      });
    } else if (catDef.key === 'rush') {
      const ru = st.rushing || {};
      if ((ru.carries || 0) <= 0) continue;
      const ypc = ru.carries > 0 ? round1(ru.yards / ru.carries) : 0;
      rows.push({
        id: p.id,
        name: p.shortName || p.name,
        fullName: p.name,
        position: p.position || 'RB',
        carries: Number(ru.carries || 0),
        carriesDisp: String(ru.carries || 0),
        yards: Number(ru.yards || 0),
        yardsDisp: Number(ru.yards || 0).toLocaleString('en-US'),
        ypc,
        ypcDisp: ypc.toFixed(1),
        tds: Number(ru.tds || 0),
        tdsDisp: String(ru.tds || 0),
        epa: round1(ru.epa || 0),
        epaDisp: fmtSigned(ru.epa || 0, 1),
        epaTone: classifySeasonEpaTone(ru.epa || 0, 'rush')
      });
    } else if (catDef.key === 'rec') {
      const rc = st.receiving || {};
      if ((rc.targets || 0) <= 0 && (rc.receptions || 0) <= 0) continue;
      rows.push({
        id: p.id,
        name: p.shortName || p.name,
        fullName: p.name,
        position: p.position || 'WR',
        receptions: Number(rc.receptions || 0),
        receptionsDisp: String(rc.receptions || 0),
        targets: Number(rc.targets || 0),
        targetsDisp: String(rc.targets || 0),
        yards: Number(rc.yards || 0),
        yardsDisp: Number(rc.yards || 0).toLocaleString('en-US'),
        tds: Number(rc.tds || 0),
        tdsDisp: String(rc.tds || 0),
        epa: round1(rc.epa || 0),
        epaDisp: fmtSigned(rc.epa || 0, 1),
        epaTone: classifySeasonEpaTone(rc.epa || 0, 'rec')
      });
    } else if (catDef.key === 'def') {
      const df = st.defense || {};
      const tkl = Number(df.totalTackles || 0);
      const sck = round1(df.sacks || 0);
      const tfl = Number(df.tfl || 0);
      const qbh = Number(df.qbHits || 0);
      const ints = Number(df.ints || 0);
      const pd = Number(df.passDefended || 0);
      if (tkl <= 0 && sck <= 0 && qbh <= 0 && ints <= 0 && pd <= 0) continue;
      rows.push({
        id: p.id,
        name: p.shortName || p.name,
        fullName: p.name,
        position: p.position || 'DEF',
        tackles: tkl,
        tacklesDisp: String(tkl),
        tfl,
        tflDisp: String(tfl),
        sacks: sck,
        sacksDisp: sck > 0 ? sck.toFixed(1) : '0',
        sacksTone: sck >= 3 ? 'pos' : 'neutral',
        qbHits: qbh,
        qbHitsDisp: String(qbh),
        intsPd: ints * 10 + pd,
        intsPdDisp: ints > 0 ? `${ints}/${pd}` : `0/${pd}`
      });
    }
  }

  rows.sort((a, b) => {
    const diff = (Number(b[activeSortKey]) || 0) - (Number(a[activeSortKey]) || 0);
    if (diff !== 0) return diff * dirMult;
    return String(a.fullName || '').localeCompare(String(b.fullName || ''));
  });

  return {
    category: catDef.key,
    cols: catDef.cols,
    sortKey: activeSortKey,
    sortDir: sortDir === 'asc' ? 'asc' : 'desc',
    rows: rows.slice(0, 20)
  };
}

// =============================================================================
// 3. WEEKLY SNAP COUNT HEATMAP MATRIX (Wave 1B — Snap Trends Sub-View)
// =============================================================================

export function buildWeeklySnapMatrixModel(
  players = [],
  { unit = 'offense', maxWeeks = 22, teamAbbr = '', schedule = [], playedPlayerIds = null, dnpPlayerIds = null } = {}
) {
  const isDef = String(unit || 'offense').toLowerCase() === 'defense';
  const pctField = isDef ? 'dPct' : 'oPct';
  const seasonAvgField = isDef ? 'defenseSnapPct' : 'offenseSnapPct';
  const normTeam = teamAbbr ? normalizeTeamCode(teamAbbr) : '';

  // Exclude Bye weeks and collect completed team schedule weeks so newly finished games (e.g. Week 14)
  // appear immediately in the Weekly Snap Matrix with `TBD` cells while snap counts propagate!
  const byeWeeksSet = new Set();
  const completedSchedWeeksSet = new Set();
  for (const g of schedule || []) {
    if (!g) continue;
    const wk = Number(g.week || 0);
    if (wk <= 0) continue;
    if (g.isByeWeek) {
      byeWeeksSet.add(wk);
      continue;
    }
    if (String(g.seasonType || 'REG').toUpperCase() === 'PRE') continue;
    const isComp = Boolean(
      g.completed ||
        String(g.statusState || '').toLowerCase() === 'post' ||
        /\bfinal\b/i.test(String(g.statusDetail || '')) ||
        (g.result && /^(?:W|L|T)$/i.test(String(g.result).trim()))
    );
    if (isComp) completedSchedWeeksSet.add(wk);
  }

  const snapWeeksSet = new Set();
  const allWeeksSet = new Set();
  for (const p of players || []) {
    for (const w of p?.weeklyLog2026 || p?.weeklyLog || []) {
      const wk = Number(w?.wk || 0);
      if (wk <= 0 || byeWeeksSet.has(wk)) continue;
      if (normTeam && w?.tm && normalizeTeamCode(w.tm) !== normTeam) continue;
      if (Number(w?.[pctField] || 0) > 0) {
        snapWeeksSet.add(wk);
        allWeeksSet.add(wk);
      }
    }
  }

  const pendingWeeksSet = new Set();
  const maxSnapWk = snapWeeksSet.size > 0 ? Math.max(...snapWeeksSet) : 0;
  for (const cwk of completedSchedWeeksSet) {
    if (byeWeeksSet.has(cwk)) continue;
    allWeeksSet.add(cwk);
    if (!snapWeeksSet.has(cwk) && cwk > maxSnapWk) {
      pendingWeeksSet.add(cwk);
    }
  }
  const latestCompletedSchedWk = completedSchedWeeksSet.size > 0 ? Math.max(...completedSchedWeeksSet) : 0;
  const dnpIdSet = new Set(Array.isArray(dnpPlayerIds) ? dnpPlayerIds.map(String) : []);
  const playedIdSet = new Set(Array.isArray(playedPlayerIds) ? playedPlayerIds.map(String) : []);

  const allWeeks = [...allWeeksSet].sort((a, b) => a - b);
  const displayWeeks = allWeeks.slice(-Math.max(1, maxWeeks));

  const rows = [];
  for (const p of players || []) {
    if (!p) continue;
    const log = p.weeklyLog2026 || p.weeklyLog || [];
    const byWk = new Map();
    const playedPcts = [];
    for (const w of log) {
      const wk = Number(w?.wk || 0);
      if (wk <= 0 || byeWeeksSet.has(wk)) continue;
      if (normTeam && w?.tm && normalizeTeamCode(w.tm) !== normTeam) continue;
      const pct = Math.round(Number(w?.[pctField] || 0));
      if (pct > 0) {
        byWk.set(wk, pct);
        playedPcts.push({ wk, pct });
      }
    }
    playedPcts.sort((a, b) => a.wk - b.wk);
    const seasonAvg = Math.round(
      Number(p.snapSummary?.[seasonAvgField] || 0) ||
        (playedPcts.length ? playedPcts.reduce((s, x) => s + x.pct, 0) / playedPcts.length : 0)
    );
    if (playedPcts.length === 0 && seasonAvg <= 0) continue;

    // 3-week delta vs prior weeks (only when >= 4 played games for real signal)
    let deltaNum = null;
    if (playedPcts.length >= 4) {
      const recent3 = playedPcts.slice(-3);
      const earlier = playedPcts.slice(0, -3);
      const recAvg = recent3.reduce((s, x) => s + x.pct, 0) / recent3.length;
      const earAvg = earlier.reduce((s, x) => s + x.pct, 0) / earlier.length;
      deltaNum = Math.round(recAvg - earAvg);
    }
    const latest3Avg = playedPcts.length
      ? playedPcts.slice(-3).reduce((s, x) => s + x.pct, 0) / Math.min(3, playedPcts.length)
      : seasonAvg;

    const pidStr = String(p.id || '').trim();
    const placedBeforeWk = Number(p.health?.placedBeforeWeek || 0);
    rows.push({
      id: p.id,
      name: p.shortName || p.name,
      fullName: p.name,
      position: p.position || '',
      rosterBucket: p.rosterBucket || 'active',
      seasonAvg,
      latest3Avg,
      deltaNum,
      deltaLabel:
        deltaNum === null
          ? ''
          : Math.abs(deltaNum) <= 2
            ? '0%'
            : deltaNum > 0
              ? `↑+${deltaNum}%`
              : `↓${deltaNum}%`,
      deltaTone:
        deltaNum === null || Math.abs(deltaNum) <= 2 ? 'flat' : deltaNum > 0 ? 'up' : 'down',
      weekCells: displayWeeks.map(wk => {
        if (byWk.has(wk)) {
          return { wk, pct: byWk.get(wk), isPending: false, isInactive: false };
        }
        if (pendingWeeksSet.has(wk)) {
          const isConfirmedIr = Boolean(p.rosterBucket === 'ir' && placedBeforeWk > 0 && wk >= placedBeforeWk);
          const isConfirmedDnp = Boolean(wk === latestCompletedSchedWk && pidStr && dnpIdSet.has(pidStr));
          const isPsNotPlayed =
            p.rosterBucket === 'practice_squad' && !(wk === latestCompletedSchedWk && pidStr && playedIdSet.has(pidStr));
          if (isConfirmedIr || isConfirmedDnp || isPsNotPlayed) {
            return { wk, pct: null, isPending: false, isInactive: true };
          }
          return { wk, pct: null, isPending: true, isInactive: false };
        }
        return { wk, pct: null, isPending: false, isInactive: true };
      })
    });
  }

  rows.sort((a, b) => b.latest3Avg - a.latest3Avg || b.seasonAvg - a.seasonAvg || a.fullName.localeCompare(b.fullName));

  return {
    unit: isDef ? 'defense' : 'offense',
    weeks: displayWeeks,
    pendingWeeks: [...pendingWeeksSet].sort((a, b) => a - b),
    rows: rows.slice(0, 26)
  };
}

// =============================================================================
// 4. CHRONOLOGICAL 1-LINE TRANSACTIONS LEDGER & PS ELEVATION COUNTER (Wave 2A)
// =============================================================================

const TX_POS_CORE =
  '(?:QBs?|RBs?|FBs?|HBs?|WRs?|TEs?|OLs?|OTs?|OGs?|OCs?|LTs?|RTs?|LGs?|RGs?|Ts?|Gs?|Cs?|DLs?|DEs?|DTs?|NTs?|EDGEs?|EDs?|LDEs?|RDEs?|LDTs?|RDTs?|LBs?|ILBs?|OLBs?|MLBs?|WLBs?|SLBs?|CBs?|DBs?|Ss?|FSs?|SSs?|SAFs?|Ks?|PKs?|Ps?|LSs?|KRs?|PRs?)';
const TX_POS_TYPO_MAP = {
  OLD: 'OLB',
  LN: 'LB',
  RN: 'RB',
  RD: 'RB'
};
const POS_PREFIX_RE = new RegExp(
  `^(?:${TX_POS_CORE}(?:\\/${TX_POS_CORE})?|OLD|LN|RN|RD)\\s+`,
  'i'
);

const TX_SENTENCE_START_VERB_RE_SRC =
  '(?:Re-?signed|Re-?sign|SIgned|Signed|Waived\\/injured|Waived|Waiving|Released|Terminated|Cut|Activated|Activating|Placed|PLaced|Placing|Place|Paced|Elevated|Elevating|Elevate|Elevation|Designated|Reinstated|Acquired|Acquire|Traded|Claimed|Restored|Restructured|Promoted|Reverted|Agreed|Exercised|Declined|Tendered|Announced|Assigned|Hired|Fired|Named|Opened|Cleared|Received|Suspended)';

const TX_NON_PLAYER_STAFF_RE =
  /^(?:Hired|Fired|Named)\b|^Promoted\s+[^.]+\s+to\s+(?:senior\s+|executive\s+|vice\s+president|president|director|coordinator|general\s+manager|head\s+coach|assistant|chief\s+of\s+staff|scout|analyst)/i;

const TX_DRAFT_PICK_ONLY_RE =
  /^(?:a\s+|an\s+|their\s+|the\s+)?(?:conditional\s+)?(?:20\d{2}\s+)?(?:first|second|third|fourth|fifth|sixth|seventh|1st|2nd|3rd|[4-7]th)[- ]round(?:\s+draft)?\s+(?:pick|selection)s?\b/i;

const TX_LEADING_VERB_RE = new RegExp(
  `^(?:${TX_SENTENCE_START_VERB_RE_SRC})\\s+`,
  'i'
);

/**
 * Splits a multi-sentence ESPN transaction description into clean individual sentences.
 * Preserves dotted initials (C.J., A.J., D.K., N.Y.) and suffixes (Jr., Sr., St.) inside sentences,
 * while splitting properly when Jr./Sr. ends a sentence before the next transaction verb,
 * and avoiding splits on ESPN typos before lowercase words ("contract. extension.").
 */
export function splitEspnTransactionSentences(description = '') {
  const normalized = String(description || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\.\s+(Jr|Sr)\.{1,2}/gi, ' $1.')
    .replace(/\.\.(?=\s+[A-Z])/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return [];

  const suffixBeforeVerb = new RegExp(
    `\\b(Jr|Sr|St|II|III|IV|V)\\.(?=\\s+${TX_SENTENCE_START_VERB_RE_SRC}\\b)`,
    'gi'
  );
  const singleInitialNotBeforeVerb = new RegExp(
    `(^|\\s)([A-Z])\\.(?=\\s+(?!${TX_SENTENCE_START_VERB_RE_SRC}\\b)[A-Z][a-z])`,
    'g'
  );
  // Also repair occasional ESPN missing-period run-on sentences ("... Wesley Brown Released LB Benton Whitley")
  const missingPeriodBeforeVerbPos = new RegExp(
    `(?<=[a-z])\\s+(?=(?:Re-?signed|Signed|Waived\\/injured|Waived|Released|Placed|Activated|Elevated|Designated|Reinstated|Acquired|Traded|Claimed)\\s+${TX_POS_CORE}\\s+[A-Z])`,
    'g'
  );

  return normalized
    // 1. Mark genuine sentence boundaries right after Jr./Sr./St./V. when followed by a new action verb
    .replace(suffixBeforeVerb, '$1__DOT____SENT_BREAK__')
    // 2. Protect dotted initial pairs (C.J., A.J., T.J., N.Y., L.A., etc.)
    .replace(/\b([A-Za-z])\.([A-Za-z])\./g, '$1__DOT__$2__DOT__')
    // 3. Protect single-letter initials followed by a space & capitalized non-verb name (e.g. "T. Higgins")
    .replace(singleInitialNotBeforeVerb, '$1$2__DOT__')
    // 4. Protect remaining Jr./Sr./St./Mr./Dr. inside a sentence
    .replace(/\b(Jr|Sr|St|Mr|Dr)\./gi, '$1__DOT__')
    // 5. Repair ESPN mid-sentence period typo before lowercase word ("contract. extension.")
    .replace(/\.\s+(?=[a-z])/g, ' ')
    // 6. Repair occasional missing period before "<Verb> <POS> <Name>"
    .replace(missingPeriodBeforeVerbPos, '__SENT_BREAK__')
    // 7. Split on explicit sentence breaks or period followed by whitespace + uppercase letter / end
    .split(/__SENT_BREAK__\s*|\.\s+(?=[A-Z])|\.(?=$)/)
    .map(s =>
      s
        .replace(/__DOT__/g, '.')
        .replace(/__SENT_BREAK__/g, '')
        .replace(/^[.,;\s]+|[.,;\s]+$/g, '')
        .trim()
    )
    .filter(s => s.length >= 6 && /\s/.test(s));
}

/**
 * Splits compound sentences that combine two distinct destinations/actions under one verb, e.g.:
 * - "Placed TE Erick All Jr. on injured reserve and TE Josh Kattus on practice squad injured reserve"
 * - "Released OL Albert Reese IV from the active roster and WR James Proche II from the practice squad"
 * - "Signed LB Gabe Jacas to a rookie contract and placed him on the non-football injury list"
 * - "Released WR Bo Melton and signed him to the practice squad"
 * - "Signed CB Brandon Johnson and waived TE Harrison Bryant"
 */
function splitCompoundTransactionClause(sentence = '') {
  const s = String(sentence || '').trim();
  if (!s) return [];

  // Pattern A1: "<Verb> <Player> <optional prep...> and placed/designated/reverted/signed/re-signed him/them <rest>"
  const samePlayerFollowUp = s.match(
    /^((?:Signed|Re-?signed|Claimed|Acquired|Released|Waived)\s+(.+?)(?:\s+(?:to|from|off)\s+[^,]+?)?)\s+and\s+(placed|designated|reverted|re-?signed|signed)\s+(?:him|them)\s+(.+)$/i
  );
  if (samePlayerFollowUp) {
    return [
      samePlayerFollowUp[1].trim(),
      `${samePlayerFollowUp[3]} ${samePlayerFollowUp[2].trim()} ${samePlayerFollowUp[4].trim()}`
    ];
  }

  // Pattern A2: "<Verb1> <Player1> and <Verb2> <POS> <Player2...>" (e.g. "Signed CB X and waived TE Y")
  const twoActionVerbs = s.match(
    new RegExp(
      `^(.+?)\\s+and\\s+((?:re-?signed|signed|waived\\/injured|waived|released|placed|activated|elevated|designated|reinstated)\\s+${TX_POS_CORE}\\s+.+)$`,
      'i'
    )
  );
  if (twoActionVerbs) {
    return [twoActionVerbs[1].trim(), twoActionVerbs[2].trim()];
  }

  // Pattern B: "Placed <A> on <List1> and <B> on <List2>" (e.g. IR + NFI, or IR + PS IR)
  const dualPlaced = s.match(
    /^(Placed|PLaced|Placing|Place|Paced)\s+(.+?)\s+(?:on|in)\s+([^,]+?)\s+and\s+(.+?)\s+(?:on|in)\s+(.+)$/i
  );
  if (dualPlaced) {
    return [
      `${dualPlaced[1]} ${dualPlaced[2].trim()} on ${dualPlaced[3].trim()}`,
      `${dualPlaced[1]} ${dualPlaced[4].trim()} on ${dualPlaced[5].trim()}`
    ];
  }

  // Pattern C: "Released/Waived <A> from <List1> and <B> from <List2>" (e.g. active roster + practice squad)
  const dualFrom = s.match(
    /^(Released|Waived|Activated|Reinstated)\s+(.+?)\s+(?:from|off)\s+(.+?)\s+and\s+(.+?)\s+(?:from|off)\s+(.+)$/i
  );
  if (dualFrom && !/\bwaivers?\b/i.test(dualFrom[3])) {
    return [
      `${dualFrom[1]} ${dualFrom[2].trim()} from ${dualFrom[3].trim()}`,
      `${dualFrom[1]} ${dualFrom[4].trim()} from ${dualFrom[5].trim()}`
    ];
  }

  // Pattern D: "Signed <A> to <contract1> and <B> to <contract2>" (different destinations/deals)
  const dualSignedTo = s.match(
    /^(Signed|Re-?signed)\s+(.+?)\s+to\s+(a\s+[^,]+?contract[^,]*|the\s+practice\s+squad|the\s+active\s+roster)\s+and\s+(.+?)\s+to\s+(a\s+[^,]+?contract[^,]*|the\s+practice\s+squad|the\s+active\s+roster)$/i
  );
  if (dualSignedTo) {
    return [
      `${dualSignedTo[1]} ${dualSignedTo[2].trim()} to ${dualSignedTo[3].trim()}`,
      `${dualSignedTo[1]} ${dualSignedTo[4].trim()} to ${dualSignedTo[5].trim()}`
    ];
  }

  return [s];
}

function normalizePosToken(rawPos = '') {
  const cleaned = String(rawPos || '').trim().toUpperCase();
  if (!cleaned) return '';
  if (TX_POS_TYPO_MAP[cleaned]) return TX_POS_TYPO_MAP[cleaned];
  if (cleaned.includes('/')) {
    return cleaned
      .split('/')
      .map(p => p.replace(/S$/i, ''))
      .map(p => (p === '' ? 'S' : p))
      .join('/');
  }
  // Preserve "S" (Safety) and "LS" (Long Snapper), strip plural trailing "s" from WRs, DLs, Ts, Ss, etc.
  if (cleaned === 'S' || cleaned === 'LS' || cleaned === 'FS' || cleaned === 'SS') return cleaned;
  if (cleaned === 'SS' || cleaned === 'SSS') return 'S';
  if (/^[A-Z]+S$/.test(cleaned) && cleaned.length >= 2) {
    const singular = cleaned.slice(0, -1);
    if (singular === 'L') return 'LS';
    return singular;
  }
  return cleaned;
}

function extractPosAndPlayerName(rawChunk = '') {
  const cleaned = String(rawChunk || '')
    .replace(/^(?:and|with|for|the|undrafted\s+free\s+agents?|UDFAs?)\s+/i, '')
    .replace(/^(?:undrafted\s+free\s+agents?|UDFAs?)\s+/i, '')
    .replace(/[.,;]+$/g, '')
    .trim();
  if (!cleaned) return { pos: '', player: '' };

  let pos = '';
  let rest = cleaned;
  // Strip leading UDFA qualifier + position prefix; only strip a doubled position typo when identical (e.g. "DL DL Viliami Fehoko"),
  // so players whose first name resembles a different position token (e.g. "DT LT Overton") are never truncated!
  for (let i = 0; i < 3; i += 1) {
    if (/^(?:undrafted\s+free\s+agents?|UDFAs?)\s+/i.test(rest)) {
      rest = rest.replace(/^(?:undrafted\s+free\s+agents?|UDFAs?)\s+/i, '').trim();
      continue;
    }
    const m = rest.match(POS_PREFIX_RE);
    if (!m) break;
    const candidatePos = normalizePosToken(m[0].trim());
    if (pos && candidatePos !== pos) break;
    pos = candidatePos;
    rest = rest.slice(m[0].length).trim();
  }

  // Stop before trailing qualifiers ("from the practice squad", "off injured reserve", "in injured reserve", "active/non-football injury", "to a ...", "as a restricted free agent", "remains on ...")
  const player = rest
    .replace(/to\s+a\s+(?:one|two|three|four|five|six|seven|\d+)-year\b[\s\S]*$/i, '')
    .replace(
      /\s+(?:from|off|to|on|for|with|via|after|out of|by|in\s+(?:exchange|injured|the\s+reserve|reserve|pup|nfi)|active\/(?:pup|nfi|non-football)|pending|following|as an?\b|as\s+(?:restricted|exclusive|unrestricted)\b|remains?\s+on\b|will\s+remain\b|announced\s+his\b|one\s+game\b|\d+\s+games?\b)[\s\S]*$/i,
      ''
    )
    .replace(/['’]s\s+contract\b[\s\S]*$/i, '')
    .replace(/\s*\([^)]*\)\s*$/g, '')
    .replace(/\s+\.\s*$/g, '')
    .trim();

  return { pos, player };
}

function classifyTransactionClause(clause = '') {
  const low = String(clause || '').toLowerCase();

  // 0. Ignore front-office / coaching hires, firings, and stray non-player feed noise
  if (TX_NON_PLAYER_STAFF_RE.test(clause)) {
    return { cat: 'ignore', tag: 'Ignore', tone: 'neutral', isElevation: false };
  }

  // 1. Standard Practice Squad Elevations (including ESPN typos "Elevating"/"Elevate"/"Elevation" & club "standard elevation")
  if (
    /\b(?:elevated|elevating|elevate|elevation)\b/.test(low) ||
    /\bstandard\s+elevation\b/.test(low)
  ) {
    return { cat: 'ps', tag: 'PS Elev', tone: 'gold', isElevation: true };
  }

  // 2. Practice Squad Injured List / Exception List (must precede generic IR/Reserve checks!)
  if (/\b(?:placed|placing|place|paced)\b[\s\S]*\bpractice\s+squad[\s/]+injured\b/.test(low)) {
    return { cat: 'ps', tag: 'PS IR', tone: 'amber', isElevation: false };
  }
  if (/\b(?:placed|placing|place|paced)\b[\s\S]*\bpractice\s+squad\s+exception\b/.test(low)) {
    return { cat: 'ps', tag: 'PS Exmpt', tone: 'neutral', isElevation: false };
  }
  if (/\b(?:reinstated|activated|activating)\b[\s\S]*\bpractice\s+squad[\s/]+injured\b/.test(low)) {
    return { cat: 'ps', tag: 'PS Active', tone: 'emerald', isElevation: false };
  }

  // 3. Remaining on IR / 21-Day Practice Window
  if (/\b(?:remains|will\s+remain)\s+on\s+injured\s+reserve\b/.test(low)) {
    return { cat: 'ir', tag: 'On IR', tone: 'crimson', isElevation: false };
  }
  if (/\bdesignated\b[\s\S]*\breturn\b|\b21-day\b|\bopened\b[\s\S]*\bpractice\s+window\b/.test(low)) {
    return { cat: 'ir', tag: '21d Window', tone: 'emerald', isElevation: false };
  }

  // 4. Active-53 IR / PUP / NFI / Suspended / Exempt / Reserve Activations & Reinstatements (including standalone "Activated <Player>.")
  if (/\b(?:activated|activating)\b/.test(low)) {
    return { cat: 'ir', tag: 'Activated', tone: 'emerald', isElevation: false };
  }
  if (/\breinstated\b/.test(low)) {
    return { cat: 'ir', tag: 'Reinstated', tone: 'emerald', isElevation: false };
  }

  // 5. Retirements
  if (/\breserve\/retired\b|\bretirement\b/.test(low)) {
    return { cat: 'ir', tag: 'Retired', tone: 'neutral', isElevation: false };
  }

  // 6. Placed on waivers -> Waived (before general Placed Reserve check)
  if (/\b(?:placed|placing|place|paced)\b[\s\S]*\bon\s+waivers?\b/.test(low)) {
    return { cat: 'signing', tag: 'Waived', tone: 'crimson', isElevation: false };
  }

  // 7. Active-53 IR Placements & Reversions (incl. ESPN typos "Paced"/"Place"/"Placing")
  if (
    /\b(?:placed|placing|place|paced)\b[\s\S]*\b(?:injured\s+reserve|ir)\b/.test(low) ||
    /\breverted\b[\s\S]*\b(?:injured\s+reserve|ir)\b/.test(low)
  ) {
    return { cat: 'ir', tag: 'Placed IR', tone: 'crimson', isElevation: false };
  }
  if (
    /\b(?:placed|placing|place|paced)\b[\s\S]*\b(?:pup|physically\s+unable|nfi|non-football|reserve|suspended|exempt|left\s+squad)\b/.test(
      low
    ) ||
    /\bsuspended\b/.test(low)
  ) {
    return { cat: 'ir', tag: 'Reserve', tone: 'amber', isElevation: false };
  }
  if (/\breceived\s+practice\s+exemption\b|\binternational\s+(?:player\s+)?(?:pathway\s+)?(?:roster\s+)?exemption\b/.test(low)) {
    return { cat: 'ir', tag: 'Exempt', tone: 'neutral', isElevation: false };
  }
  if (/\bcleared\b[\s\S]*\bprotocol\b/.test(low)) {
    return { cat: 'ir', tag: 'Cleared', tone: 'emerald', isElevation: false };
  }

  // 8. Practice Squad Releases / Cuts (direction: FROM practice squad)
  if (
    /\b(?:released|terminated|cut|waived)\b[\s\S]*\b(?:from|off)\s+(?:the\s+)?practice\s+squad\b/.test(
      low
    ) ||
    /\breleased\b[\s\S]*\bto\s+the\s+practice\s+squad\b/.test(low)
  ) {
    return { cat: 'ps', tag: 'Cut PS', tone: 'neutral', isElevation: false };
  }

  // 9. Signed / Promoted FROM Practice Squad TO Active 53 (must precede Signed PS!)
  //    Covers:
  //    - "Signed WR Brandin Cooks from the practice squad to the active roster"
  //    - "Signed DT Naquan Jones from Minnesota's practice squad"
  //    - "Signed ... to the active roster from the practice squad"
  //    - "Signed ... off Buffalo's practice squad"
  //    - "Promoted FB Adam Prentice to the active roster"
  const signedOrPromotedFromPsToActive =
    (/\b(?:signed|re-?signed|re-?sign|promoted|agreed)\b/.test(low) &&
      (/\bto\s+the\s+active\s+roster\b/.test(low) ||
        /\b(?:from|off)\s+(?:the\s+|[a-z0-9.'’\s-]{2,36}\s+)?practice\s+squad\b/.test(low))) &&
    !/\bto\s+(?:the\s+)?practice\s+squad\b/.test(low);
  if (signedOrPromotedFromPsToActive) {
    return { cat: 'signing', tag: 'Signed 53', tone: 'blue', isElevation: false };
  }

  // 10. Signed / Re-signed / Assigned TO Practice Squad (direction: TO practice squad or ON PS contract)
  if (
    /\b(?:signed|re-?signed|re-?sign|restored|assigned|agreed)\b/.test(low) &&
    (/\bto\s+(?:the\s+)?practice\s+squad\b/.test(low) ||
      /\bon\s+a\s+practice\s+squad\s+contract\b/.test(low))
  ) {
    return { cat: 'ps', tag: 'Signed PS', tone: 'neutral', isElevation: false };
  }

  // 11. Trades
  if (/\b(?:acquired|acquire|traded)\b/.test(low)) {
    return { cat: 'signing', tag: 'Trade', tone: 'gold', isElevation: false };
  }

  // 12. Waiver Claims (handles ESPN typo "off waives" & standalone "Claimed <Player> from <Team>")
  if (/\bclaimed\b/.test(low)) {
    return { cat: 'signing', tag: 'Claimed', tone: 'blue', isElevation: false };
  }

  // 13. Extensions, Fifth-Year Options, Tenders, Restructures
  if (
    /\b(?:signed|re-?signed|re-?sign|agreed)\b[\s\S]*\b(?:extension|contract\s+extension)\b|\bagreed\s+to\s+(?:a\s+)?[\d-]+-year/.test(
      low
    )
  ) {
    return { cat: 'signing', tag: 'Extended', tone: 'emerald', isElevation: false };
  }
  if (/\bexercised\b[\s\S]*\b(?:fifth-year|5th[\s-]?year)\s+options?\b/.test(low)) {
    return { cat: 'signing', tag: '5th-Yr Opt', tone: 'emerald', isElevation: false };
  }
  if (/\btendered\b/.test(low)) {
    return { cat: 'signing', tag: 'Tendered', tone: 'blue', isElevation: false };
  }
  if (/\brestructured\b/.test(low)) {
    return { cat: 'signing', tag: 'Restructure', tone: 'gold', isElevation: false };
  }

  // 14. Active-Roster Signings / Agreed to Terms
  if (
    /\b(?:signed|re-?signed|re-?sign)\b|\bagreed\s+to\s+terms?\b|\bto\s+(?:udfa\s+|rookie\s+)?contracts?\b/.test(
      low
    )
  ) {
    return { cat: 'signing', tag: 'Signed 53', tone: 'blue', isElevation: false };
  }

  // 15. Waived / Waived-Injured / Released / Terminated
  if (/\bwaived\/injured\b/.test(low)) {
    return { cat: 'signing', tag: 'Waived/Inj', tone: 'crimson', isElevation: false };
  }
  if (/\b(?:waived|waiving)\b/.test(low)) {
    return { cat: 'signing', tag: 'Waived', tone: 'crimson', isElevation: false };
  }
  if (/\b(?:released|cut|terminated)\b/.test(low)) {
    return { cat: 'signing', tag: 'Released', tone: 'crimson', isElevation: false };
  }

  return { cat: 'signing', tag: 'Move', tone: 'neutral', isElevation: false };
}

function splitClauseIntoPlayers(clause = '') {
  let working = String(clause || '').trim();
  if (!working) return [];

  // Special phrasing: "T Lane Johnson announced his retirement"
  const subjRetired = working.match(/^(.+?)\s+announced\s+(?:his|their)\s+retirement\b/i);
  if (subjRetired) {
    working = subjRetired[1].trim();
  } else {
    // Strip leading action verb + known filler preambles
    working = working
      .replace(TX_LEADING_VERB_RE, '')
      .replace(/^to\s+terms?\s+with\s+/i, '')
      .replace(/^the\s+contracts?\s+of\s+/i, '')
      .replace(/^all\s+contracts\s+with\s+/i, '')
      .replace(/^the\s+retirement\s+of\s+/i, '')
      .replace(/^the\s+(?:fifth-year|5th[\s-]?year)\s+options?\s+(?:on|for)\s+/i, '')
      .replace(/^practice\s+exemption\s+for\s+/i, '')
      .replace(/^that\s+/i, '')
      .trim();
  }
  if (!working) return [];

  // Handle pick-for-player trades ("Traded a first-round pick... to Miami Dolphins for WR Jaylen Waddle...")
  if (/^(?:acquired|acquire|traded)\b/i.test(clause)) {
    const beforeExchange = working
      .replace(/\s+(?:from|to|in exchange|for)\b[\s\S]*$/i, '')
      .trim();
    if (TX_DRAFT_PICK_ONLY_RE.test(beforeExchange)) {
      const forMatch = working.match(/\b(?:in\s+exchange\s+)?for\s+(.+)$/i);
      if (forMatch && forMatch[1]) {
        working = forMatch[1].trim();
      } else {
        return [];
      }
    }
  }

  // Strip embedded per-player qualifiers inside multi-player lists BEFORE splitting on `,` / `and`:
  // e.g. "LB Yasir Abdullah off waivers from Jacksonville, OLB Jared Ivey from Seattle and T Cameron Williams from Philadelphia"
  // e.g. "TE Tanner Hudson from the practice squad and WR Mitchell Tinsley from Houston's practice squad to the active roster"
  // e.g. "TE Brenden Bates from injured reserve and DE Benton Whitley"
  const normalizedMulti = working
    .replace(
      /\s+off\s+(?:waivers?|waives?)(?:\s+from\s+(?:the\s+)?[A-Z][a-zA-Z.'\s]+?)?(?=\s*,\s*|\s+and\s+|$)/gi,
      ''
    )
    .replace(
      /\s+(?:from|off)\s+(?:the\s+|[A-Z][a-zA-Z.'\s]+?\s+)?practice\s+squad(?:\s+to\s+the\s+active\s+roster)?(?=\s*,\s*|\s+and\s+|$)/gi,
      ''
    )
    .replace(
      /\s+(?:from|off)\s+(?:the\s+)?(?:reserve\/)?(?:injured\s+reserve|physically\s+unable\s+to\s+perform|non-football\s+(?:injury|illness)|pup|nfi)(?:\s+list)?(?=\s*,\s*|\s+and\s+|$)/gi,
      ''
    )
    .replace(
      /\s+from\s+(?:the\s+)?(?:New\s+York\s+(?:Jets|Giants)|Los\s+Angeles\s+(?:Rams|Chargers)|Kansas\s+City|Green\s+Bay|New\s+England|New\s+Orleans|San\s+Francisco|Tampa\s+Bay|Las\s+Vegas|N\.Y\.\s+(?:Jets|Giants)|L\.A\.\s+(?:Rams|Chargers)|[A-Z][a-z]+)(?=\s*,\s*|\s+and\s+|$)/g,
      ''
    )
    .replace(/\s+to\s+(?:a\s+)?(?:rookie|UDFA|[\w-]+-year)?\s*contracts?(?=\s*,\s*|\s+and\s+|$)/gi, '');

  // Extract subject portion before trailing prepositional target
  const subjectPart = normalizedMulti
    .replace(
      /\s+(?:from|off|to|on|for|with|via|after|in\s+(?:exchange|injured|the\s+reserve|reserve|pup|nfi)|active\/(?:pup|nfi|non-football)|pending|following|as an?\b|as\s+(?:restricted|exclusive|unrestricted)\b|remains?\s+on\b|will\s+remain\b|one\s+game\b|\d+\s+games?\b)[\s\S]*$/i,
      ''
    )
    .trim();

  // Split multi-player lists ("LB Jalen Graham and WR Malik Turner", "DLs Kevin Givens and Sebastian Valdez", "A, B, and C")
  // Repair occasional ESPN typo ", P and Ryan Wright" -> ", P Ryan Wright"
  const repairedSubject = subjectPart.replace(
    new RegExp(`(,\\s*${TX_POS_CORE})\\s+and\\s+([A-Z])`, 'g'),
    '$1 $2'
  );
  const rawParts = repairedSubject
    .split(/\s*,\s*and\s+|\s+and\s+|\s*,\s*/i)
    .map(s => s.trim())
    .filter(Boolean);

  let inheritedPos = '';
  const results = [];
  for (const part of rawParts) {
    if (TX_DRAFT_PICK_ONLY_RE.test(part) || /\b(?:draft\s+)?picks?\b|\bselection\b/i.test(part)) {
      continue;
    }
    const parsed = extractPosAndPlayerName(part);
    if (parsed.pos) inheritedPos = parsed.pos;
    const playerName = parsed.player;
    if (!playerName || playerName.length < 3 || /^\d+$/.test(playerName)) continue;
    // Skip non-player prose fragments (single words without a space when no roster match can exist)
    if (!playerName.includes(' ')) continue;
    results.push({
      player: playerName,
      pos: parsed.pos || inheritedPos
    });
  }
  return results;
}

/**
 * Parses raw ESPN `transactions?team=...` array into clean atomic 1-line moves
 * plus an accurate regular-season Practice Squad standard elevation counter (`X/3`).
 */
export function parseEspnTransactionsToLedger(
  rawTransactions = [],
  { teamRoster = [], seasonYear = 2026, maxItems = 120 } = {}
) {
  const rosterByNorm = new Map();
  for (const p of teamRoster || []) {
    const nk = normNameKey(p?.name);
    if (nk && !rosterByNorm.has(nk)) rosterByNorm.set(nk, p);
  }

  const seasonStartIso = `${seasonYear}-03-01`;
  const regSeasonElevationStartIso = `${seasonYear}-09-01`;
  const atomicMoves = [];
  const seenKeys = new Set();

  for (const tx of rawTransactions || []) {
    if (!tx) continue;
    const rawDate = String(tx.date || tx.dateIso || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate) || rawDate < seasonStartIso) continue;
    const desc = String(tx.description || '').trim();
    if (!desc) continue;

    const sentences = splitEspnTransactionSentences(desc);

    for (const sentence of sentences) {
      const subClauses = splitCompoundTransactionClause(sentence);
      for (const clause of subClauses) {
        const cls = classifyTransactionClause(clause);
        if (cls.cat === 'ignore') continue;

        const subjects = splitClauseIntoPlayers(clause);
        if (subjects.length === 0) {
          // Skip pick-only trades or non-player sentences cleanly rather than emitting broken prose fragments
          if (cls.tag === 'Trade' || cls.tag === 'Move') continue;
          continue;
        }

        for (const subj of subjects) {
          const nk = normNameKey(subj.player);
          if (!nk) continue;
          const rosterMatch = rosterByNorm.get(nk) || null;
          const resolvedName = rosterMatch?.name || subj.player;
          const resolvedPos = rosterMatch?.position || subj.pos || '';
          const dedupeKey = `${rawDate}|${cls.tag}|${nk}`;
          if (seenKeys.has(dedupeKey)) continue;
          seenKeys.add(dedupeKey);

          atomicMoves.push({
            date: rawDate,
            cat: cls.cat,
            tag: cls.tag,
            tone: cls.tone,
            player: resolvedName,
            pos: resolvedPos,
            playerId: rosterMatch?.id || null,
            isElevation: Boolean(cls.isElevation && rawDate >= regSeasonElevationStartIso)
          });
        }
      }
    }
  }

  // Sort newest first
  atomicMoves.sort((a, b) => b.date.localeCompare(a.date));

  // Count regular-season Practice Squad elevations chronologically (oldest -> newest) so each move gets (1/3), (2/3), (3/3)
  const elevCountsByPlayer = new Map();
  const chronoElevations = atomicMoves.filter(m => m.isElevation).reverse();
  for (const m of chronoElevations) {
    const nk = normNameKey(m.player);
    const prev = elevCountsByPlayer.get(nk) || {
      player: m.player,
      pos: m.pos,
      playerId: m.playerId,
      used: 0,
      dates: []
    };
    prev.used += 1;
    prev.dates.push(m.date);
    if (!prev.pos && m.pos) prev.pos = m.pos;
    if (!prev.playerId && m.playerId) prev.playerId = m.playerId;
    elevCountsByPlayer.set(nk, prev);
    m.elevationNum = prev.used;
    m.tag = `PS Elev (${prev.used}/3)`;
  }

  const psElevations = [...elevCountsByPlayer.values()]
    .map(item => {
      const rosterMatch = rosterByNorm.get(normNameKey(item.player)) || null;
      return {
        player: rosterMatch?.name || item.player,
        pos: rosterMatch?.position || item.pos || '',
        playerId: rosterMatch?.id || item.playerId || null,
        used: item.used,
        max: 3,
        remaining: Math.max(0, 3 - item.used),
        rosterBucket: rosterMatch?.rosterBucket || 'other',
        lastDate: item.dates[item.dates.length - 1] || ''
      };
    })
    .sort((a, b) => {
      const aCur = a.rosterBucket === 'practice_squad' || a.rosterBucket === 'active' ? 1 : 0;
      const bCur = b.rosterBucket === 'practice_squad' || b.rosterBucket === 'active' ? 1 : 0;
      return bCur - aCur || b.used - a.used || b.lastDate.localeCompare(a.lastDate) || a.player.localeCompare(b.player);
    });

  return {
    transactions: atomicMoves.slice(0, maxItems),
    psElevations
  };
}

export function mergeTransactionsLedgers(
  existingMoves = [],
  incomingRawTransactions = [],
  { teamRoster = [], seasonYear = 2026, maxItems = 120, replaceCoveredRange = null } = {}
) {
  const incoming = parseEspnTransactionsToLedger(incomingRawTransactions, {
    teamRoster,
    seasonYear,
    maxItems
  });

  const rosterByNorm = new Map();
  for (const p of teamRoster || []) {
    const nk = normNameKey(p?.name);
    if (nk && !rosterByNorm.has(nk)) rosterByNorm.set(nk, p);
  }

  // Full live ESPN team feeds (typically 40–100+ raw entries covering the entire season) are authoritative
  // for all dates >= oldestIncomingDate, so stale or previously misparsed rows from static JSON never linger.
  const incomingDates = incoming.transactions.map(m => m.date).filter(Boolean).sort();
  const oldestIncomingDate = incomingDates[0] || '';
  const shouldReplaceRange =
    replaceCoveredRange === true ||
    (replaceCoveredRange !== false && Array.isArray(incomingRawTransactions) && incomingRawTransactions.length >= 10 && Boolean(oldestIncomingDate));

  // Track (date|player) pairs present in incoming so incremental merges also supersede stale tags on the same player/date
  const incomingDatePlayerSet = new Set();
  for (const m of incoming.transactions) {
    const nk = normNameKey(m.player);
    if (m.date && nk) incomingDatePlayerSet.add(`${m.date}|${nk}`);
  }

  const filteredExisting = (existingMoves || []).filter(m => {
    if (!m || !m.date || !m.player) return false;
    const pName = String(m.player).trim();
    // Always prune malformed single-word fragment rows (e.g. legacy "C.J" / "West" / "extension" artifacts)
    if (!pName.includes(' ')) return false;
    if (shouldReplaceRange && m.date >= oldestIncomingDate) return false;
    const nk = normNameKey(pName);
    if (incomingDatePlayerSet.has(`${m.date}|${nk}`)) return false;
    return true;
  });

  const merged = [];
  const seen = new Set();
  for (const m of [...incoming.transactions, ...filteredExisting]) {
    if (!m || !m.date || !m.player) continue;
    const baseTag = String(m.tag || 'Move').replace(/\s*\(\d+\/3\)$/, '');
    const nk = normNameKey(m.player);
    const key = `${m.date}|${baseTag}|${nk}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const rosterMatch = rosterByNorm.get(nk) || null;
    merged.push({
      date: m.date,
      cat: m.cat || 'signing',
      tag: baseTag,
      tone: m.tone || 'neutral',
      player: rosterMatch?.name || m.player,
      pos: rosterMatch?.position || m.pos || '',
      playerId: rosterMatch?.id || m.playerId || null,
      isElevation: Boolean(m.isElevation || /^PS Elev/i.test(baseTag))
    });
  }

  merged.sort((a, b) => b.date.localeCompare(a.date));

  const regSeasonElevationStartIso = `${seasonYear}-09-01`;
  const elevMap = new Map();
  for (const m of merged.filter(x => x.isElevation && x.date >= regSeasonElevationStartIso).reverse()) {
    const nk = normNameKey(m.player);
    const cur = elevMap.get(nk) || {
      player: m.player,
      pos: m.pos,
      playerId: m.playerId,
      used: 0,
      lastDate: ''
    };
    cur.used += 1;
    cur.lastDate = m.date;
    elevMap.set(nk, cur);
    m.elevationNum = cur.used;
    m.tag = `PS Elev (${cur.used}/3)`;
  }

  const psElevations = [...elevMap.values()]
    .map(item => {
      const rosterMatch = rosterByNorm.get(normNameKey(item.player)) || null;
      return {
        player: rosterMatch?.name || item.player,
        pos: rosterMatch?.position || item.pos || '',
        playerId: rosterMatch?.id || item.playerId || null,
        used: item.used,
        max: 3,
        remaining: Math.max(0, 3 - item.used),
        rosterBucket: rosterMatch?.rosterBucket || 'other',
        lastDate: item.lastDate
      };
    })
    .sort((a, b) => {
      const aCur = a.rosterBucket === 'practice_squad' || a.rosterBucket === 'active' ? 1 : 0;
      const bCur = b.rosterBucket === 'practice_squad' || b.rosterBucket === 'active' ? 1 : 0;
      return bCur - aCur || b.used - a.used || b.lastDate.localeCompare(a.lastDate) || a.player.localeCompare(b.player);
    });

  return {
    transactions: merged.slice(0, maxItems),
    psElevations
  };
}

// =============================================================================
// 5. UPCOMING FREE AGENTS (UFA / RFA / ERFA) & POSITIONAL CAP SPEND (Wave 2B)
// =============================================================================

export const DEFAULT_NFL_POSITIONAL_CAP_AVG_PCT = {
  dl: 15.4,
  ol: 15.6,
  wr_te: 14.8,
  db: 12.7,
  qb: 11.4,
  lb: 6.9,
  rb_st: 5.8
};

const CAP_UNIT_DEFS = [
  { id: 'dl', label: 'DL / Edge', positions: new Set(['DE', 'DT', 'NT', 'DL', 'EDGE', 'IDL']) },
  { id: 'ol', label: 'Off. Line', positions: new Set(['OT', 'OG', 'G', 'C', 'OL', 'T', 'LT', 'LG', 'RG', 'RT']) },
  { id: 'wr_te', label: 'WR / TE', positions: new Set(['WR', 'TE']) },
  { id: 'db', label: 'Secondary', positions: new Set(['CB', 'S', 'FS', 'SS', 'DB', 'SAF']) },
  { id: 'qb', label: 'QB Room', positions: new Set(['QB']) },
  { id: 'lb', label: 'Linebackers', positions: new Set(['LB', 'ILB', 'OLB', 'MLB']) },
  { id: 'rb_st', label: 'RB / ST', positions: new Set(['RB', 'FB', 'K', 'PK', 'P', 'LS']) }
];

export function classifyCapPositionUnit(pos = '') {
  const p = String(pos || '').toUpperCase().trim();
  for (const def of CAP_UNIT_DEFS) {
    if (def.positions.has(p)) return def.id;
  }
  return 'rb_st';
}

export function buildPositionalCapSpendModel(
  capData = {},
  { yearKey = '2026', leagueAvgByUnit = null } = {}
) {
  const yrStr = String(yearKey || '2026');
  const yrRow = capData?.years?.[yrStr] || {};
  const ceiling = Math.max(1, Number(yrRow.capCeiling || 304_000_000));
  const totals = Object.fromEntries(CAP_UNIT_DEFS.map(d => [d.id, 0]));

  for (const p of capData?.players || []) {
    const c = p?.contractsByYear?.[yrStr];
    if (!c || c.isVoidYear) continue;
    const capNum = Math.max(0, Number(c.capNumber || 0));
    if (capNum <= 0) continue;
    const uid = classifyCapPositionUnit(p.position);
    totals[uid] = (totals[uid] || 0) + capNum;
  }

  const avgMap = leagueAvgByUnit || capData?.nflPositionalAvgPct || DEFAULT_NFL_POSITIONAL_CAP_AVG_PCT;
  const units = CAP_UNIT_DEFS.map(d => {
    const dollars = totals[d.id] || 0;
    const teamPct = round1((dollars / ceiling) * 100);
    const nflAvgPct = round1(avgMap[d.id] ?? DEFAULT_NFL_POSITIONAL_CAP_AVG_PCT[d.id] ?? 10);
    return {
      id: d.id,
      label: d.label,
      dollars,
      teamPct,
      nflAvgPct,
      deltaPct: round1(teamPct - nflAvgPct)
    };
  }).sort((a, b) => b.teamPct - a.teamPct);

  return {
    yearKey: yrStr,
    capCeiling: ceiling,
    units
  };
}

/**
 * Identifies upcoming free agents whose current non-void contract expires after `baseYear`
 * (entering free agency in `baseYear + 1`), classified by CBA accrued seasons (`UFA`/`RFA`/`ERFA`).
 */
export function buildUpcomingFreeAgentsModel(
  capData = {},
  rosterPlayers = [],
  { baseYear = 2026, statusFilter = 'ALL' } = {}
) {
  const yrNum = Number(baseYear) || 2026;
  const yrStr = String(yrNum);
  const targetFaYear = yrNum + 1;
  const targetFaYearStr = String(targetFaYear);

  const rosterById = new Map();
  const rosterByNorm = new Map();
  for (const p of rosterPlayers || []) {
    if (p?.id) rosterById.set(String(p.id), p);
    const nk = normNameKey(p?.name);
    if (nk && !rosterByNorm.has(nk)) rosterByNorm.set(nk, p);
  }

  const allExpiring = [];
  for (const cp of capData?.players || []) {
    if (!cp || cp.rosterBucket === 'practice_squad') continue;
    const cMap = cp.contractsByYear || {};
    const curContract = cMap[yrStr];
    if (!curContract || curContract.isVoidYear) continue;

    // Check if player has any NON-void contract year strictly after baseYear
    const futureActiveYears = Object.keys(cMap)
      .map(Number)
      .filter(y => Number.isFinite(y) && y > yrNum && !cMap[String(y)]?.isVoidYear);
    if (futureActiveYears.length > 0) continue;

    const rMatch = rosterById.get(String(cp.id || '')) || rosterByNorm.get(normNameKey(cp.name)) || null;
    if (rMatch?.rosterBucket === 'practice_squad') continue;

    const expNow = Number.isFinite(Number(rMatch?.experienceYears)) ? Number(rMatch.experienceYears) : null;
    // After completing `baseYear`, accrued seasons = experienceYears + 1 (if already >= 0)
    const accruedAfterSeason = expNow !== null ? expNow + 1 : 4;
    const faStatus = accruedAfterSeason >= 4 ? 'UFA' : accruedAfterSeason === 3 ? 'RFA' : 'ERFA';
    const hasVoidYears = Boolean(cMap[targetFaYearStr]?.isVoidYear);
    const snapPct = Number(rMatch?.primarySnapPct || 0);
    const age = Number.isFinite(Number(rMatch?.age)) ? Number(rMatch.age) : null;
    const capHit = Number(curContract.capNumber || 0);

    allExpiring.push({
      id: rMatch?.id || cp.id || null,
      name: rMatch?.name || cp.name,
      shortName: rMatch?.shortName || cp.name,
      position: rMatch?.position || cp.position || '',
      rosterBucket: rMatch?.rosterBucket || cp.rosterBucket || 'active',
      faStatus,
      hasVoidYears,
      snapPct,
      age,
      capHit,
      otcUrl: cp.otcUrl || rMatch?.otcUrl || null
    });
  }

  allExpiring.sort((a, b) => b.snapPct - a.snapPct || b.capHit - a.capHit || a.name.localeCompare(b.name));

  const counts = {
    ALL: allExpiring.length,
    UFA: allExpiring.filter(x => x.faStatus === 'UFA').length,
    RFA: allExpiring.filter(x => x.faStatus === 'RFA').length,
    ERFA: allExpiring.filter(x => x.faStatus === 'ERFA').length
  };

  const normFilter = ['ALL', 'UFA', 'RFA', 'ERFA'].includes(String(statusFilter || '').toUpperCase())
    ? String(statusFilter).toUpperCase()
    : 'ALL';

  const players =
    normFilter === 'ALL' ? allExpiring : allExpiring.filter(x => x.faStatus === normFilter);

  return {
    baseYear: yrNum,
    targetFaYear,
    statusFilter: normFilter,
    counts,
    players
  };
}

// =============================================================================
// 6. LIVE NFL SCOREBOARD MAP FOR PLAYOFFS → ROOTING GUIDE (Wave 2C-2)
// =============================================================================

export function extractLiveScoreboardMap(espnScoreboardJson = {}) {
  const events = Array.isArray(espnScoreboardJson?.events) ? espnScoreboardJson.events : [];
  const weekNum = Number(espnScoreboardJson?.week?.number || 0);
  const byMatchup = {};

  for (const ev of events) {
    const sbSeasonType = Number(ev?.season?.type ?? espnScoreboardJson?.season?.type ?? 2);
    if (sbSeasonType !== 2) continue;
    const comp = ev?.competitions?.[0];
    if (!comp) continue;
    const comps = Array.isArray(comp.competitors) ? comp.competitors : [];
    const awayC = comps.find(c => c.homeAway === 'away');
    const homeC = comps.find(c => c.homeAway === 'home');
    if (!awayC || !homeC) continue;

    const away = normalizeTeamCode(awayC.team?.abbreviation || '');
    const home = normalizeTeamCode(homeC.team?.abbreviation || '');
    if (!away || !home) continue;

    const state = String(comp.status?.type?.state || ev.status?.type?.state || 'pre').toLowerCase();
    const completed = Boolean(comp.status?.type?.completed || state === 'post');
    const shortDetail = String(comp.status?.type?.shortDetail || comp.status?.type?.description || '').trim();
    const evWeek = Number(ev.week?.number || weekNum || 0);

    const entry = {
      espnGameId: String(ev.id || ''),
      week: evWeek,
      away,
      home,
      awayScore: Number(awayC.score ?? 0),
      homeScore: Number(homeC.score ?? 0),
      state: completed ? 'post' : state,
      completed,
      shortDetail
    };

    if (evWeek > 0) {
      byMatchup[`${evWeek}_${away}_${home}`] = entry;
    }
    byMatchup[`${away}_${home}`] = entry;
  }

  return byMatchup;
}

export function lookupRootingGameLiveScore(rootingGame = {}, liveScoresMap = null) {
  if (!rootingGame || !liveScoresMap || typeof liveScoresMap !== 'object') return null;
  const away = normalizeTeamCode(rootingGame.away || '');
  const home = normalizeTeamCode(rootingGame.home || '');
  const wk = Number(rootingGame.week || 0);
  if (!away || !home) return null;

  const exact = wk > 0 ? liveScoresMap[`${wk}_${away}_${home}`] : null;
  if (exact && (exact.state === 'in' || exact.state === 'post')) return exact;

  const loose = liveScoresMap[`${away}_${home}`] || null;
  if (loose && (!wk || !loose.week || Number(loose.week) === wk) && (loose.state === 'in' || loose.state === 'post')) {
    return loose;
  }
  return null;
}
