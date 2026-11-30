/**
 * Cross-Team Deep-Linking & Original-Site Back-Navigation Service (`*.joshal.com` + `nfl.joshal.com`)
 *
 * Replaces external ESPN / OverTheCap / PFR team & player jumps with direct deep links
 * into the applicable view on the target team's `<team>.joshal.com` app (or same-origin
 * `./?team=<slug>` on `nfl.joshal.com` Hub / localhost) while propagating the original
 * team site & exact view where the user first started browsing.
 *
 * Security & Resilience Guarantees:
 * - Strictly allowlists team slugs (32 NFL franchises), tab/sub-tab tokens, numeric ESPN
 *   game IDs, and bounded player identifiers. Zero raw external URLs accepted (zero open-redirect risk).
 * - Preserves the FIRST browsing origin across multi-hop team jumps (`49ers -> Seahawks -> Rams`
 *   keeps the upper-left back arrow pointing to `49ers.joshal.com` at the exact starting tab).
 * - Clears return context automatically when returning to the original team or clicking Back.
 * - Persists return state in per-tab `sessionStorage` (6h TTL) so navigating tabs or reloading
 *   on the visited team site keeps the back arrow intact while keeping copied URLs clean.
 */

import {
  getActiveTeamConfig,
  isNflHubMode,
  resolveTeamConfig
} from '../config/teamRegistry.js';
import { resolveNflTeamMeta } from './remoteTeamDossierService.js';

export const VALID_CROSS_TABS = new Set(['home', 'news', 'season', 'roster', 'audio']);

export const VALID_CROSS_SUBS_BY_TAB = Object.freeze({
  home: new Set(),
  news: new Set(['all', 'tweets', 'articles', 'videos', 'film', 'roster']),
  season: new Set([
    'matchup',
    'health',
    'schedule',
    'stats',
    'trade',
    'playoffs',
    'draft_prep',
    'draft_class',
    'gamecast'
  ]),
  roster: new Set(['roster', 'depth', 'moves', 'cap']),
  audio: new Set(['beat_podcasts', 'podcast', 'analysis'])
});

export const VALID_PLAYER_SHEET_TABS = new Set([
  'overview',
  'health',
  'stats',
  'spider',
  'contract'
]);

export const VALID_STANDINGS_VIEWS = new Set(['picture', 'division', 'conference', 'league']);
export const VALID_STANDINGS_CONFS = new Set(['NFC', 'AFC']);

const CROSS_RETURN_STORAGE_PREFIX = 'nfl_cross_return_v1:';
const CROSS_RETURN_TTL_MS = 6 * 60 * 60 * 1000;

let activeCrossReturnBySlug = new Map();
let currentNavContext = {
  tab: 'home',
  sub: '',
  gameId: '',
  player: '',
  ppos: '',
  ptab: '',
  sview: '',
  sconf: ''
};

function escAttr(str = '') {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanPlayerToken(raw = '') {
  const s = String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  return s.slice(0, 80);
}

function cleanPosToken(raw = '') {
  const s = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9/+-]/g, '')
    .trim();
  return s.slice(0, 12);
}

function cleanGameIdToken(raw = '') {
  const s = String(raw || '').trim();
  return /^\d{6,14}$/.test(s) ? s : '';
}

function isLocalhostHostname(hostname = '') {
  const host = String(hostname || '').trim().toLowerCase().split(':')[0];
  return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '[::1]';
}

export function shouldUseSameOriginTeamQuery(locationLike = null) {
  const loc = locationLike || (typeof window !== 'undefined' ? window.location : null);
  if (!loc) return false;
  if (isNflHubMode(loc)) return true;
  if (isLocalhostHostname(loc.hostname)) return true;
  const host = String(loc.hostname || '').trim().toLowerCase();
  if (host && !host.endsWith('.joshal.com')) {
    const params = new URLSearchParams(String(loc.search || '').replace(/^\?/, ''));
    if (params.has('team')) return true;
  }
  return false;
}

export function sanitizeCrossRoute({
  tab = '',
  sub = '',
  gameId = '',
  player = '',
  ppos = '',
  ptab = '',
  sview = '',
  sconf = ''
} = {}) {
  let cleanTab = String(tab || '').trim().toLowerCase();
  let cleanSub = String(sub || '').trim().toLowerCase();
  const cleanGameId = cleanGameIdToken(gameId);
  const cleanPlayer = cleanPlayerToken(player);
  const cleanPpos = cleanPosToken(ppos);
  const rawPtab = String(ptab || '').trim().toLowerCase();
  const cleanPtab = VALID_PLAYER_SHEET_TABS.has(rawPtab) ? rawPtab : '';
  const rawSview = String(sview || '').trim().toLowerCase();
  const cleanSview = VALID_STANDINGS_VIEWS.has(rawSview) ? rawSview : '';
  const rawSconf = String(sconf || '').trim().toUpperCase();
  const cleanSconf = VALID_STANDINGS_CONFS.has(rawSconf) ? rawSconf : '';

  if (!VALID_CROSS_TABS.has(cleanTab)) {
    if (cleanSub && VALID_CROSS_SUBS_BY_TAB.season.has(cleanSub)) {
      cleanTab = 'season';
    } else if (cleanSub && VALID_CROSS_SUBS_BY_TAB.roster.has(cleanSub)) {
      cleanTab = 'roster';
    } else if (cleanSub && VALID_CROSS_SUBS_BY_TAB.audio.has(cleanSub)) {
      cleanTab = 'audio';
    } else if (cleanPlayer) {
      cleanTab = 'roster';
    } else {
      cleanTab = '';
    }
  }

  if (cleanTab) {
    const allowedSubs = VALID_CROSS_SUBS_BY_TAB[cleanTab];
    if (!allowedSubs || !allowedSubs.has(cleanSub)) {
      cleanSub = '';
    }
  } else {
    cleanSub = '';
  }

  if (cleanTab === 'season' && !cleanSub && cleanGameId) {
    cleanSub = 'gamecast';
  }

  return {
    tab: cleanTab,
    sub: cleanSub,
    gameId: cleanTab === 'season' && cleanSub === 'gamecast' ? cleanGameId : '',
    player: cleanPlayer,
    ppos: cleanPlayer ? cleanPpos : '',
    ptab: cleanPlayer ? cleanPtab : '',
    sview: cleanTab === 'season' && cleanSub === 'playoffs' ? cleanSview : '',
    sconf: cleanTab === 'season' && cleanSub === 'playoffs' ? cleanSconf : ''
  };
}

export function parseIncomingDeepLinkRoute(search = '') {
  const params = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  const route = sanitizeCrossRoute({
    tab: params.get('tab') || '',
    sub: params.get('sub') || '',
    gameId: params.get('gameId') || '',
    player: params.get('player') || '',
    ppos: params.get('ppos') || '',
    ptab: params.get('ptab') || '',
    sview: params.get('sview') || '',
    sconf: params.get('sconf') || ''
  });
  const hasRoute = Boolean(
    route.tab || route.sub || route.gameId || route.player || route.sview || route.sconf
  );
  return { hasRoute, ...route };
}

export function parseCrossTeamReturnFromSearch(search = '', activeTeamInput = null) {
  const params = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  const rawFrom = String(params.get('from') || '').trim();
  if (!rawFrom) return null;

  const fromTeam = resolveNflTeamMeta(rawFrom);
  if (!fromTeam) return null;

  const activeTeam = activeTeamInput ? resolveTeamConfig(activeTeamInput) : getActiveTeamConfig();
  if (activeTeam && fromTeam.slug === activeTeam.slug) return null;

  const returnRoute = sanitizeCrossRoute({
    tab: params.get('ft') || 'home',
    sub: params.get('fs') || '',
    gameId: params.get('fg') || '',
    player: params.get('fp') || '',
    ppos: params.get('fpp') || '',
    ptab: params.get('fpt') || '',
    sview: params.get('fsv') || '',
    sconf: params.get('fsc') || ''
  });

  return {
    fromSlug: fromTeam.slug,
    fromAbbr: fromTeam.abbr,
    fromNickname: fromTeam.nickname,
    fromBrandName: fromTeam.brandName,
    fromDomain: fromTeam.domain,
    ...returnRoute,
    tab: returnRoute.tab || 'home',
    capturedAt: Date.now()
  };
}

function getStorageKey(activeTeamInput = null) {
  const team = activeTeamInput ? resolveTeamConfig(activeTeamInput) : getActiveTeamConfig();
  return `${CROSS_RETURN_STORAGE_PREFIX}${team?.slug || '49ers'}`;
}

function getSafeSessionStorage(storageOverride = null) {
  if (storageOverride) return storageOverride;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {}
  return null;
}

export function readStoredCrossTeamReturn(activeTeamInput = null, storageOverride = null) {
  const team = activeTeamInput ? resolveTeamConfig(activeTeamInput) : getActiveTeamConfig();
  const slug = team?.slug || '49ers';
  const storage = getSafeSessionStorage(storageOverride);
  if (storage) {
    try {
      const raw = storage.getItem(getStorageKey(team));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.fromSlug) {
          const fromTeam = resolveNflTeamMeta(parsed.fromSlug);
          const age = Date.now() - Number(parsed.capturedAt || 0);
          if (fromTeam && fromTeam.slug !== slug && age >= 0 && age <= CROSS_RETURN_TTL_MS) {
            const sanitized = sanitizeCrossRoute(parsed);
            const normalized = {
              fromSlug: fromTeam.slug,
              fromAbbr: fromTeam.abbr,
              fromNickname: fromTeam.nickname,
              fromBrandName: fromTeam.brandName,
              fromDomain: fromTeam.domain,
              ...sanitized,
              tab: sanitized.tab || 'home',
              capturedAt: Number(parsed.capturedAt) || Date.now()
            };
            activeCrossReturnBySlug.set(slug, normalized);
            return normalized;
          }
        }
        storage.removeItem(getStorageKey(team));
      }
    } catch {}
  }
  const mem = activeCrossReturnBySlug.get(slug) || null;
  if (mem && Date.now() - Number(mem.capturedAt || 0) <= CROSS_RETURN_TTL_MS && mem.fromSlug !== slug) {
    return mem;
  }
  return null;
}

export function writeStoredCrossTeamReturn(activeTeamInput = null, returnState = null, storageOverride = null) {
  const team = activeTeamInput ? resolveTeamConfig(activeTeamInput) : getActiveTeamConfig();
  const slug = team?.slug || '49ers';
  if (!returnState || !returnState.fromSlug || returnState.fromSlug === slug) {
    clearStoredCrossTeamReturn(team, storageOverride);
    return null;
  }
  activeCrossReturnBySlug.set(slug, returnState);
  const storage = getSafeSessionStorage(storageOverride);
  if (storage) {
    try {
      storage.setItem(getStorageKey(team), JSON.stringify(returnState));
    } catch {}
  }
  return returnState;
}

export function clearStoredCrossTeamReturn(activeTeamInput = null, storageOverride = null) {
  const team = activeTeamInput ? resolveTeamConfig(activeTeamInput) : getActiveTeamConfig();
  const slug = team?.slug || '49ers';
  activeCrossReturnBySlug.delete(slug);
  const storage = getSafeSessionStorage(storageOverride);
  if (storage) {
    try {
      storage.removeItem(getStorageKey(team));
    } catch {}
  }
}

const CROSS_RETURN_URL_PARAMS = ['from', 'ft', 'fs', 'fg', 'fp', 'fpp', 'fpt', 'fsv', 'fsc'];

export function initCrossTeamReturnState({
  locationLike = typeof window !== 'undefined' ? window.location : null,
  historyLike = typeof window !== 'undefined' ? window.history : null,
  storage = null,
  activeTeam = null
} = {}) {
  const team = activeTeam ? resolveTeamConfig(activeTeam) : getActiveTeamConfig();
  const search = String(locationLike?.search || '');
  const params = new URLSearchParams(search.replace(/^\?/, ''));
  const rawFrom = params.get('from');
  const fromUrl = parseCrossTeamReturnFromSearch(search, team);

  if (fromUrl) {
    writeStoredCrossTeamReturn(team, fromUrl, storage);
    // Keep the address bar clean so shared/copied URLs don't leak ephemeral return params
    if (historyLike && typeof historyLike.replaceState === 'function' && locationLike) {
      try {
        const cleaned = new URLSearchParams(search.replace(/^\?/, ''));
        for (const k of CROSS_RETURN_URL_PARAMS) cleaned.delete(k);
        const qs = cleaned.toString();
        const nextUrl = `${locationLike.pathname || '/'}${qs ? `?${qs}` : ''}${locationLike.hash || ''}`;
        historyLike.replaceState(historyLike.state || null, '', nextUrl);
      } catch {}
    }
    return fromUrl;
  }

  // If user arrived with ?from=<self> (loop-back) or ?returned=1, clear any stale return session
  if (rawFrom && resolveNflTeamMeta(rawFrom)?.slug === team.slug) {
    clearStoredCrossTeamReturn(team, storage);
    return null;
  }
  if (params.get('cross_back') === '1') {
    clearStoredCrossTeamReturn(team, storage);
    if (historyLike && typeof historyLike.replaceState === 'function' && locationLike) {
      try {
        const cleaned = new URLSearchParams(search.replace(/^\?/, ''));
        cleaned.delete('cross_back');
        const qs = cleaned.toString();
        const nextUrl = `${locationLike.pathname || '/'}${qs ? `?${qs}` : ''}${locationLike.hash || ''}`;
        historyLike.replaceState(historyLike.state || null, '', nextUrl);
      } catch {}
    }
    return null;
  }

  return readStoredCrossTeamReturn(team, storage);
}

export function getActiveCrossTeamReturnState(activeTeam = null, storage = null) {
  return readStoredCrossTeamReturn(activeTeam, storage);
}

export function setCurrentNavigationContext(ctx = {}) {
  const sanitized = sanitizeCrossRoute(ctx);
  currentNavContext = {
    tab: sanitized.tab || 'home',
    sub: sanitized.sub || '',
    gameId: sanitized.gameId || '',
    player: sanitized.player || '',
    ppos: sanitized.ppos || '',
    ptab: sanitized.ptab || '',
    sview: sanitized.sview || '',
    sconf: sanitized.sconf || ''
  };
  return currentNavContext;
}

export function getCurrentNavigationContext() {
  return { ...currentNavContext };
}

function appendRouteParams(params, route) {
  if (route.tab && route.tab !== 'home') {
    params.set('tab', route.tab);
  }
  if (route.sub) {
    params.set('sub', route.sub);
  }
  if (route.gameId) {
    params.set('gameId', route.gameId);
  }
  if (route.player) {
    params.set('player', route.player);
  }
  if (route.ppos) {
    params.set('ppos', route.ppos);
  }
  if (route.ptab && route.ptab !== 'overview') {
    params.set('ptab', route.ptab);
  }
  if (route.sview && route.sview !== 'picture') {
    params.set('sview', route.sview);
  }
  if (route.sconf) {
    params.set('sconf', route.sconf);
  }
}

export function buildCrossTeamUrl(
  targetTeamInput,
  routeInput = {},
  {
    activeTeam = null,
    fromContext = null,
    activeCrossReturn = undefined,
    locationLike = typeof window !== 'undefined' ? window.location : null,
    allowSameTeam = false
  } = {}
) {
  const targetTeam = resolveNflTeamMeta(targetTeamInput);
  if (!targetTeam) return null;

  const currentTeam = activeTeam ? resolveTeamConfig(activeTeam) : getActiveTeamConfig();
  if (!allowSameTeam && currentTeam && targetTeam.abbr === currentTeam.abbr) {
    return null;
  }

  const route = sanitizeCrossRoute(routeInput);
  const useSameOriginQuery = shouldUseSameOriginTeamQuery(locationLike);
  const params = new URLSearchParams();

  if (useSameOriginQuery) {
    params.set('team', targetTeam.slug);
  }

  appendRouteParams(params, route);

  // Determine the original browsing site to propagate to the target team's back arrow:
  // If we are already visiting a cross-linked team site, preserve the FIRST team we started on!
  const existingReturn =
    activeCrossReturn !== undefined
      ? activeCrossReturn
      : getActiveCrossTeamReturnState(currentTeam);

  let originSlug = '';
  if (existingReturn && existingReturn.fromSlug) {
    if (existingReturn.fromSlug !== targetTeam.slug) {
      // Multi-hop: keep original starting site & original return location
      originSlug = existingReturn.fromSlug;
      params.set('from', existingReturn.fromSlug);
      if (existingReturn.tab && existingReturn.tab !== 'home') params.set('ft', existingReturn.tab);
      if (existingReturn.sub) params.set('fs', existingReturn.sub);
      if (existingReturn.gameId) params.set('fg', existingReturn.gameId);
      if (existingReturn.player) params.set('fp', existingReturn.player);
      if (existingReturn.ppos) params.set('fpp', existingReturn.ppos);
      if (existingReturn.ptab && existingReturn.ptab !== 'overview') params.set('fpt', existingReturn.ptab);
      if (existingReturn.sview && existingReturn.sview !== 'picture') params.set('fsv', existingReturn.sview);
      if (existingReturn.sconf) params.set('fsc', existingReturn.sconf);
    } else {
      // Clicking back into the original starting team site: clear return arrow on arrival
      params.set('cross_back', '1');
    }
  } else if (currentTeam && currentTeam.slug !== targetTeam.slug) {
    originSlug = currentTeam.slug;
    const rawFromCtx = fromContext ? sanitizeCrossRoute(fromContext) : getCurrentNavigationContext();
    params.set('from', currentTeam.slug);
    if (rawFromCtx.tab && rawFromCtx.tab !== 'home') params.set('ft', rawFromCtx.tab);
    if (rawFromCtx.sub) params.set('fs', rawFromCtx.sub);
    if (rawFromCtx.gameId) params.set('fg', rawFromCtx.gameId);
    if (rawFromCtx.player) params.set('fp', rawFromCtx.player);
    if (rawFromCtx.ppos) params.set('fpp', rawFromCtx.ppos);
    if (rawFromCtx.ptab && rawFromCtx.ptab !== 'overview') params.set('fpt', rawFromCtx.ptab);
    if (rawFromCtx.sview && rawFromCtx.sview !== 'picture') params.set('fsv', rawFromCtx.sview);
    if (rawFromCtx.sconf) params.set('fsc', rawFromCtx.sconf);
  }

  const qs = params.toString();
  const href = useSameOriginQuery
    ? `./${qs ? `?${qs}` : ''}`
    : `https://${targetTeam.domain}/${qs ? `?${qs}` : ''}`;

  return {
    href,
    targetTeam,
    isCrossOrigin: !useSameOriginQuery,
    isSameOriginQuery: useSameOriginQuery,
    originSlug
  };
}

export function buildCrossTeamReturnHref(
  returnState,
  { locationLike = typeof window !== 'undefined' ? window.location : null } = {}
) {
  if (!returnState || !returnState.fromSlug) return null;
  const originTeam = resolveNflTeamMeta(returnState.fromSlug);
  if (!originTeam) return null;

  const useSameOriginQuery = shouldUseSameOriginTeamQuery(locationLike);
  const params = new URLSearchParams();
  if (useSameOriginQuery) {
    params.set('team', originTeam.slug);
  }
  const route = sanitizeCrossRoute(returnState);
  appendRouteParams(params, route);
  params.set('cross_back', '1');

  const qs = params.toString();
  return {
    href: useSameOriginQuery
      ? `./${qs ? `?${qs}` : ''}`
      : `https://${originTeam.domain}/${qs ? `?${qs}` : ''}`,
    originTeam,
    isCrossOrigin: !useSameOriginQuery
  };
}

export function buildCrossTeamLinkAttrs(targetTeamInput, routeInput = {}, opts = {}) {
  const built = buildCrossTeamUrl(targetTeamInput, routeInput, opts);
  if (!built) return '';
  const parts = [
    `href="${escAttr(built.href)}"`,
    'data-cross-team-link="true"',
    `data-cross-team-target="${escAttr(built.targetTeam.slug)}"`
  ];
  if (built.isCrossOrigin) {
    parts.push('data-nfl-key-handoff="1"');
  }
  return parts.join(' ');
}

export function applyCrossTeamBackButtonToDocument(
  activeTeamInput = null,
  returnStateInput = undefined,
  { locationLike = typeof window !== 'undefined' ? window.location : null } = {}
) {
  if (typeof document === 'undefined') return null;
  const activeTeam = activeTeamInput ? resolveTeamConfig(activeTeamInput) : getActiveTeamConfig();
  const returnState =
    returnStateInput !== undefined ? returnStateInput : getActiveCrossTeamReturnState(activeTeam);
  const root = document.documentElement;
  const btn = document.getElementById('nflHubBackBtn');
  const inHubMode = isNflHubMode(locationLike);

  if (returnState && returnState.fromSlug && returnState.fromSlug !== activeTeam.slug) {
    const built = buildCrossTeamReturnHref(returnState, { locationLike });
    if (built && btn) {
      btn.hidden = false;
      btn.setAttribute('href', built.href);
      btn.setAttribute('aria-label', `Back to ${built.originTeam.brandName}`);
      btn.setAttribute('title', `Back to ${built.originTeam.nickname}`);
      btn.setAttribute('data-cross-team-back', built.originTeam.slug);
      if (built.isCrossOrigin) {
        btn.setAttribute('data-nfl-key-handoff', '1');
      } else {
        btn.removeAttribute('data-nfl-key-handoff');
      }
      root.setAttribute('data-cross-team-return', built.originTeam.slug);
      if (inHubMode) {
        root.setAttribute('data-nfl-hub', 'true');
      } else {
        root.removeAttribute('data-nfl-hub');
      }
      return built;
    }
  }

  root.removeAttribute('data-cross-team-return');
  if (btn) {
    btn.removeAttribute('data-cross-team-back');
    btn.removeAttribute('data-nfl-key-handoff');
    if (inHubMode) {
      btn.hidden = false;
      btn.setAttribute('href', './');
      btn.setAttribute('aria-label', 'Back to NFL Team Hub');
      btn.setAttribute('title', 'All 32 NFL Teams');
      root.setAttribute('data-nfl-hub', 'true');
    } else {
      btn.hidden = true;
      btn.setAttribute('href', './');
      btn.setAttribute('aria-label', 'Back to NFL Team Hub');
      btn.setAttribute('title', 'All 32 NFL Teams');
      root.removeAttribute('data-nfl-hub');
    }
  }
  return null;
}

function normalizeNameKey(raw = '') {
  return String(raw || '')
    .toLowerCase()
    .replace(/\b(jr\.?|sr\.?|ii|iii|iv|v)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const peerDirectoryIndexCache = new WeakMap();
let registeredPeerDirectory = null;

export function registerPeerDirectoryForCrossLinks(peerDirectory = null) {
  registeredPeerDirectory =
    peerDirectory && typeof peerDirectory === 'object' ? peerDirectory : null;
}

export function getRegisteredPeerDirectory() {
  return registeredPeerDirectory;
}

/**
 * Resolves an active NFL player from `appData.roster.peerDirectory` (1,100+ active players
 * across all 32 teams) so Dead Cap charges, Spider Chart comparables, and Trade pitfalls
 * can deep-link directly to that player's current `<team>.joshal.com` dossier.
 */
export function lookupPeerDirectoryPlayer(
  playerName = '',
  peerDirectory = null,
  { excludeTeamAbbr = '' } = {}
) {
  const effectiveDir =
    peerDirectory && typeof peerDirectory === 'object' ? peerDirectory : registeredPeerDirectory;
  if (!effectiveDir || typeof effectiveDir !== 'object') return null;
  const norm = normalizeNameKey(playerName);
  if (!norm || norm.length < 4) return null;

  let index = peerDirectoryIndexCache.get(effectiveDir);
  if (!index) {
    index = new Map();
    for (const entry of Object.values(effectiveDir)) {
      if (!entry || !entry.name || !entry.team) continue;
      const key = normalizeNameKey(entry.name);
      if (!key) continue;
      const teamMeta = resolveNflTeamMeta(entry.team);
      if (!teamMeta) continue;
      if (!index.has(key)) {
        const espnMatch = String(entry.espnUrl || '').match(/\/id\/(\d+)/);
        index.set(key, {
          name: String(entry.name).trim(),
          teamAbbr: teamMeta.abbr,
          teamSlug: teamMeta.slug,
          pos: String(entry.pos || '').trim(),
          espnId: espnMatch ? espnMatch[1] : '',
          espnUrl: entry.espnUrl || null,
          pfrUrl: entry.pfrUrl || null
        });
      }
    }
    peerDirectoryIndexCache.set(effectiveDir, index);
  }

  const hit = index.get(norm);
  if (!hit) return null;
  if (excludeTeamAbbr && hit.teamAbbr === String(excludeTeamAbbr).toUpperCase()) {
    return null;
  }
  return hit;
}

/**
 * Parses trade pitfall example labels like:
 * - `"Ahmad Gardner (IND CB — $24.95M 2027 Gtd)"`
 * - `"Calvin Ridley (TEN WR, Age 31)"`
 * into `{ name, teamAbbr, position }` when a valid 32-team NFL abbreviation is present.
 */
export function parseTeamPlayerExampleLabel(label = '') {
  const clean = String(label || '').trim();
  if (!clean) return null;
  const m = clean.match(/^([^(]+?)\s*\(([A-Z]{2,3})\s+([A-Z0-9/]{1,5})\b/i);
  if (!m) return null;
  const name = m[1].trim();
  const teamMeta = resolveNflTeamMeta(m[2]);
  const position = String(m[3] || '').toUpperCase().trim();
  if (!name || !teamMeta) return null;
  return {
    name,
    teamAbbr: teamMeta.abbr,
    teamSlug: teamMeta.slug,
    position
  };
}
