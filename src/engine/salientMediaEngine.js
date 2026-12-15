/**
 * Salient Visual & Latency-Optimized Media Engine
 *
 * Pure, synchronous, deterministic (<0.05ms/card) visual resolution & CDN resizing engine
 * inspired by Google News (uniform right-rail scannability & cluster photo promotion),
 * Bleacher Report (stadium-lit player spotlight tiles & lead editorial hero cards),
 * and The Athletic (clean, restrained photojournalism with zero clutter).
 *
 * Performance & Latency Guarantees:
 * - Zero runtime network lookups or DOM scraping
 * - Verified CDN resize transforms (ESPN combiner, Twitter/X WebP 360x360, NFL Clubs f_auto,
 *   NinersNation w=320, Apple Podcasts 160x160) reduce thumbnail payloads by 65-95%
 * - Every rewritten URL carries an automatic original-URL `fallbackSrc` for 100% resilience
 * - Inside a player-scoped card or dossier (`excludePlayerId`), allows only Tier-1 editorial photos
 *   and suppresses redundant/substituted player headshots and synthetic crest tiles
 */

import { getActiveTeamConfig } from '../config/teamRegistry.js';
import {
  AMBIGUOUS_PLAYER_SURNAMES,
  MARKDOWN_HTTPS_INLINE_LINK_SOURCE,
  decodeMarkdownLinkUrlParens,
  hasSafeStandaloneSurnameMatch
} from './linkIntegrity.js';

const ESPN_HEADSHOT_PATH_RE = /\/i\/headshots\/nfl\/players\/full\/(\d+)\.png/i;
const ESPN_PHOTO_PATH_RE = /^https:\/\/a\.espncdn\.com(\/photo\/.+)$/i;
const TWIMG_MEDIA_RE = /^https:\/\/pbs\.twimg\.com\/media\/([A-Za-z0-9_-]+)(?:\.(jpg|jpeg|png|webp))?(?:\?(.*))?$/i;
const SBNATION_WP_IMG_RE = /^https:\/\/platform\.[a-z0-9-]+\.com\/wp-content\/uploads\/.+$/i;
const NFL_CLUBS_UPLOAD_RE = /^(https:\/\/static\.clubs\.nfl\.com\/image\/upload\/)(t_[a-z0-9_]+)(\/.+)$/i;
const APPLE_POD_ART_RE = /^(https:\/\/is\d+-ssl\.mzstatic\.com\/image\/thumb\/.+\/)(\d+x\d+bb\.(?:jpg|jpeg|png))$/i;
const YT_HQ_THUMB_RE = /^https:\/\/i\.ytimg\.com\/vi\/([A-Za-z0-9_-]{8,15})\/hqdefault\.jpg$/i;

const LOW_SALIENCE_URL_RE =
  /stitcher\/sports|applewatch|1x1|pixel|tracker|spacer|\/teamlogos\/|default_profile|blank\.gif/i;

const ESPN_WIRE_PHOTO_RE = /\/photo\/(\d{4})\/(\d{2})(\d{2})\/r\d+/i;
const CDN_EMBEDDED_DATE_RE = /\/(?:photo|common|media)\/(\d{4})\/(\d{2})(\d{2})\//i;
const WP_UPLOADS_DATE_RE = /\/uploads\/(\d{4})\/(\d{2})\//i;
const CUSTOM_GRAPHIC_URL_RE =
  /(?:data[_-]?viz|power[_-]?rankings|playoff[_-]?tiers|mock[_-]?draft|unis\d*x?\d*|graphic|collage|infographic|bracket|tracker|arrivals|fashionable|countdown|sleeper|fantasy)/i;
const SQUARE_OR_PORTRAIT_URL_RE =
  /(?:[_-]1-1\.(?:jpg|jpeg|png|webp)|(?:^|[_-])(\d{3,4})x\1(?:[_.-]|$)|[_-](?:3-4|2-3|4-5)\.(?:jpg|jpeg|png|webp))/i;
const WIRE_PHOTO_CREDIT_RE =
  /\b(?:getty|associated press|ap photo|usa today|imagn|reuters|icon sportswire|nfl photos|wireimage|zuma|sipa)\b/i;
const LEAGUE_ROUNDUP_TITLE_RE =
  /\b(?:all-time\s+sack\s+list|week\s+\d{1,2}\s+nfl\s+highlights|nfl\s+week\s+\d{1,2}\s+(?:highlights|arrivals|predictions|latest\s+intel|buzz|winners|losers|grades|trolls)|fashionable\s+arrivals|stacking\s+all\s+32\s+teams|all\s+32\s+(?:teams|picks)|where\s+all\s+32\s+teams|playoff\s+chance\s+tiers|countdown\s+to\s+super\s+bowl|nfl\s+power\s+rankings|draft\s+order\s+projections|fantasy\s+(?:sleepers|tips|rankings|start\s*\/?\s*sit)|mock\s+draft:\s+.*\ball\s+32\b)\b/i;
const DEPARTED_PLAYER_PHOTO_TITLE_RE =
  /\b(?:despite\s+trading|after\s+trading|following\s+(?:the\s+)?trade\s+of|traded\s+away|post-[a-z][a-z\s,'&-]{2,42}\btrades?\b|ex-(?:49ers|bears|bengals|bills|broncos|browns|buccaneers|bucs|cardinals|chargers|chiefs|colts|commanders|cowboys|dolphins|eagles|falcons|giants|jaguars|jags|jets|lions|packers|panthers|patriots|pats|raiders|rams|ravens|saints|seahawks|steelers|texans|titans|vikings)\b|former\s+(?:49ers|bears|bengals|bills|broncos|browns|buccaneers|bucs|cardinals|chargers|chiefs|colts|commanders|cowboys|dolphins|eagles|falcons|giants|jaguars|jags|jets|lions|packers|panthers|patriots|pats|raiders|rams|ravens|saints|seahawks|steelers|texans|titans|vikings)\b|departures?\s+of)\b/i;
const RIVAL_TROLL_TITLE_RE =
  /\b(?:jab\s+at|poke(?:s|d)?\s+fun\s+at|troll(?:s|ed|ing)?|mocks?|mocked|roast(?:s|ed)?)\b/i;
const GENERIC_CLUB_GRAPHIC_TITLE_RE =
  /\b(?:power\s+rankings?|playoff\s+picture|game\s+recap|coaching\s+notebook|how\s+to\s+watch|where\s+to\s+watch|watch,?\s*listen|tv,?\s*stream|ways\s+to\s+watch|where\s+the\s+[a-z0-9\s]+\s+stand|viewing\s+guide|broadcast\s+info|game\s+preview|matchup\s+preview|keys\s+to\s+(?:victory|winning|beat(?:ing)?)|bold\s+predictions?|score\s+predictions?|staff\s+predictions?|expert\s+picks|injury\s+report|practice\s+report|game\s+status(?:\s+report)?|game\s+designations?|inactives?(?:\s+list|\s+report)?|depth\s+chart|roster\s+moves?|transactions?|waiver\s+claims?|uniform\s+combination|release\s+uniform|schedule\s+release|mailbag|wallpaper|sweepstakes|giveaway|foodie\s+passport|small\s+business|community\s+(?:support|event|clinic|outreach)|cheerleaders?|junior\s+cheer|cheer\s+clinic|off\s+the\s+field|mock\s+draft|betting\s+odds|point\s+spreads?|s\d+\s*ep\.?\s*\d+|season\s+\d+\s*,?\s*ep(?:isode)?\.?\s*\d+|the\s+sound\s+of\s+the\s+)\b/i;
const GENERIC_CLUB_GRAPHIC_URL_RE =
  /(?:[/_-])(?:injury-report|practice-report|game-status|inactives|how-to-watch|where-to-watch|broadcast-info|viewing-guide|power-rankings|depth-chart|roster-moves|transactions|uniform-combination|schedule-release|mailbag|betting-odds)(?:[/_.-]|$)/i;
const BRANDED_LOWER_THIRD_TITLE_RE =
  /\b(?:game\s+within\s+the\s+game|what\s+to\s+watch\s+for|quick\s+hits|by\s+the\s+numbers|quote\s+sheet|scouting\s+report|after\s+further\s+review|from\s+the\s+press\s+room|things\s+that\s+stood\s+out|(?:top\s+)?(?:\d+|two|three|four|five|six|seven|eight|nine|ten)\s+(?:things|takeaways?|observations?|keys|storylines)|press\s+conference|speaks\s+to\s+the\s+media|meets\s+with\s+the\s+media|talks\s+after|postgame\s+press|on\s+outcome\s+in)\b/i;
const BRIEF_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'amid', 'after', 'before',
  'against', 'ahead', 'about', 'while', 'where', 'their', 'they', 'will', 'have', 'been', 'more',
  'most', 'best', 'nfl', 'week', 'game', 'team', 'season', 'football', 'monday', 'sunday',
  'thursday', 'night', 'hosts', 'faces', 'face', 'enters', 'enter', 'prepares', 'prepare',
  'daily', 'briefing', 'report', 'update', 'news', 'latest', 'still', 'both', 'than', 'when',
  'what', 'could', 'would', 'should', 'under', 'through', 'remains', 'remain', 'expected', 'full'
]);

/**
 * Selects the highest-quality editorial photograph from an ESPN `article.images` array.
 * Prefers crisp landscape wire photojournalism (Getty/AP/USA Today `r<digits>`) over
 * Apple Watch stitcher graphics, 1:1 square crops, or custom ESPN data-viz collages.
 */
export function selectBestEspnArticleImage(images = [], { preferLandscape = true } = {}) {
  const list = Array.isArray(images) ? images : [];
  if (list.length === 0) return '';

  let bestUrl = '';
  let bestScore = -Infinity;

  for (let i = 0; i < list.length; i += 1) {
    const img = list[i];
    let rawUrl = String(img?.url || '').trim();
    if (rawUrl.startsWith('http://')) rawUrl = `https://${rawUrl.slice(7)}`;
    if (!isEditorialPhotoUrl(rawUrl)) continue;

    const imgType = String(img?.type || '').toLowerCase();
    if (imgType === 'stitcher') continue;

    const name = String(img?.name || '');
    const credit = String(img?.credit || '');
    const w = Number(img?.width || 0);
    const h = Number(img?.height || 0);
    const ratio = w > 0 && h > 0 ? w / h : 0;

    let score = i === 0 ? 4 : 0;

    // Aspect ratio preference for editorial cards & wide hero banners
    if (preferLandscape && ratio > 0) {
      if (ratio >= 1.35 && ratio <= 2.1) score += 28;
      else if (ratio >= 1.15 && ratio < 1.35) score += 10;
      else if (ratio >= 0.9 && ratio <= 1.1) score -= 14;
      else if (ratio < 0.9) score -= 24;
    } else if (SQUARE_OR_PORTRAIT_URL_RE.test(rawUrl)) {
      score -= 14;
    }

    // Authentic wire photojournalism vs custom studio collages / graphics
    const isWireUrl = ESPN_WIRE_PHOTO_RE.test(rawUrl);
    const isWireCredit = WIRE_PHOTO_CREDIT_RE.test(credit);
    if (isWireUrl || isWireCredit) {
      score += 26;
    }
    if (imgType === 'header') {
      score += 10;
    } else if (imgType === 'media') {
      score += 4;
    }

    const isCustomGraphic =
      CUSTOM_GRAPHIC_URL_RE.test(rawUrl) ||
      /\b(?:data\s*viz|graphic|collage|illustration|inline:)\b/i.test(name) ||
      (/^espn$/i.test(credit.trim()) && !isWireUrl && /a\.espncdn\.com\/photo\//i.test(rawUrl));
    if (isCustomGraphic) {
      score -= 26;
    }

    if (w >= 900) score += 8;
    else if (w >= 600) score += 4;

    if (score > bestScore) {
      bestScore = score;
      bestUrl = rawUrl;
    }
  }

  return bestUrl;
}

function extractPhotoDateMsFromUrl(url = '') {
  const s = String(url || '');
  const m = s.match(CDN_EMBEDDED_DATE_RE);
  if (m) {
    const yr = Number(m[1]);
    const mo = Number(m[2]);
    const dy = Number(m[3]);
    if (yr >= 2020 && yr <= 2035 && mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) {
      return Date.UTC(yr, mo - 1, dy, 12, 0, 0);
    }
  }
  const wp = s.match(WP_UPLOADS_DATE_RE);
  if (wp) {
    const yr = Number(wp[1]);
    const mo = Number(wp[2]);
    if (yr >= 2020 && yr <= 2035 && mo >= 1 && mo <= 12) {
      return Date.UTC(yr, mo - 1, 15, 12, 0, 0);
    }
  }
  return null;
}

function extractInlineCitedUrlsFromBrief(dailyBrief = null) {
  const urls = new Set();
  if (!dailyBrief || typeof dailyBrief !== 'object') return urls;
  const blocks = [
    String(dailyBrief.summary || ''),
    ...(Array.isArray(dailyBrief.bullets) ? dailyBrief.bullets : [])
  ];
  const mdLinkRe = new RegExp(MARKDOWN_HTTPS_INLINE_LINK_SOURCE, 'gi');
  for (const blk of blocks) {
    let m;
    while ((m = mdLinkRe.exec(String(blk || ''))) !== null) {
      const rawUrl = String(m[2]).trim().toLowerCase().replace(/\/+$/, '');
      urls.add(rawUrl);
      urls.add(decodeMarkdownLinkUrlParens(rawUrl));
    }
  }
  return urls;
}

function tokenizeBriefRelevanceTerms(text = '') {
  const out = new Set();
  const matches = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .match(/[a-z]{4,}/g);
  if (!matches) return out;
  for (const tok of matches) {
    if (!BRIEF_STOP_WORDS.has(tok)) out.add(tok);
  }
  return out;
}

function buildActiveTeamPhotoMatcher(teamCfg = null) {
  const cfg = teamCfg || getActiveTeamConfig();
  const terms = new Set();
  for (const raw of [
    cfg?.nickname,
    cfg?.city,
    cfg?.fullName,
    cfg?.slug,
    ...(cfg?.keywordRules?.requiredNicknames || []),
    ...(cfg?.aliases || [])
  ]) {
    const clean = String(raw || '').trim().toLowerCase();
    if (clean.length >= 3) terms.add(clean);
  }
  const escaped = Array.from(terms)
    .sort((a, b) => b.length - a.length)
    .map(t => escapeRegExp(t));
  const re = escaped.length ? new RegExp(`\\b(?:${escaped.join('|')})\\b`, 'i') : null;
  const clubDomain = String(cfg?.clubDomain || '').toLowerCase();
  const slug = String(cfg?.slug || '').toLowerCase();
  return { re, clubDomain, slug };
}

const TEAM_LOGO_SLUGS = {
  ARI: 'ari',
  ATL: 'atl',
  BAL: 'bal',
  BUF: 'buf',
  CAR: 'car',
  CHI: 'chi',
  CIN: 'cin',
  CLE: 'cle',
  DAL: 'dal',
  DEN: 'den',
  DET: 'det',
  GB: 'gb',
  HOU: 'hou',
  IND: 'ind',
  JAX: 'jax',
  KC: 'kc',
  LAC: 'lac',
  LAR: 'lar',
  LV: 'lv',
  MIA: 'mia',
  MIN: 'min',
  NE: 'ne',
  NO: 'no',
  NYG: 'nyg',
  NYJ: 'nyj',
  PHI: 'phi',
  PIT: 'pit',
  SEA: 'sea',
  SF: 'sf',
  TB: 'tb',
  TEN: 'ten',
  WAS: 'wsh',
  WSH: 'wsh'
};

// High-precision NFL team patterns (all 32 teams; active team is skipped dynamically)
const OPPONENT_PATTERNS = [
  { abbr: 'SF', name: '49ers', re: /\b(?:49ers|niners|san francisco 49ers|vs\.?\s*san francisco|at san francisco|against san francisco)\b/i },
  { abbr: 'DAL', name: 'Cowboys', re: /\b(?:cowboys|dallas cowboys|vs\.?\s*dallas|in dallas|against dallas|beat dallas)\b/i },
  { abbr: 'MIN', name: 'Vikings', re: /\b(?:vikings|minnesota vikings|vs\.?\s*minnesota|at minnesota)\b/i },
  { abbr: 'LAR', name: 'Rams', re: /\b(?:rams|los angeles rams|la rams)\b/i },
  { abbr: 'SEA', name: 'Seahawks', re: /\b(?:seahawks|seattle seahawks)\b/i },
  { abbr: 'ARI', name: 'Cardinals', re: /\b(?:cardinals|arizona cardinals)\b/i },
  { abbr: 'PHI', name: 'Eagles', re: /\b(?:eagles|philadelphia eagles)\b/i },
  { abbr: 'KC', name: 'Chiefs', re: /\b(?:chiefs|kansas city chiefs)\b/i },
  { abbr: 'DET', name: 'Lions', re: /\b(?:lions|detroit lions)\b/i },
  { abbr: 'GB', name: 'Packers', re: /\b(?:packers|green bay packers)\b/i },
  { abbr: 'BUF', name: 'Bills', re: /\b(?:bills|buffalo bills)\b/i },
  { abbr: 'BAL', name: 'Ravens', re: /\b(?:ravens|baltimore ravens)\b/i },
  { abbr: 'LV', name: 'Raiders', re: /\b(?:raiders|las vegas raiders)\b/i },
  { abbr: 'DEN', name: 'Broncos', re: /\b(?:broncos|denver broncos)\b/i },
  { abbr: 'WSH', name: 'Commanders', re: /\b(?:commanders|washington commanders)\b/i },
  { abbr: 'CHI', name: 'Bears', re: /\b(?:bears|chicago bears)\b/i },
  { abbr: 'TB', name: 'Buccaneers', re: /\b(?:buccaneers|bucs|tampa bay buccaneers)\b/i },
  { abbr: 'HOU', name: 'Texans', re: /\b(?:texans|houston texans)\b/i },
  { abbr: 'PIT', name: 'Steelers', re: /\b(?:steelers|pittsburgh steelers)\b/i },
  { abbr: 'CIN', name: 'Bengals', re: /\b(?:bengals|cincinnati bengals)\b/i },
  { abbr: 'MIA', name: 'Dolphins', re: /\b(?:dolphins|miami dolphins)\b/i },
  { abbr: 'NYJ', name: 'Jets', re: /\b(?:jets|new york jets|ny jets)\b/i },
  { abbr: 'NYG', name: 'Giants', re: /\b(?:giants|new york giants|ny giants)\b/i },
  { abbr: 'NE', name: 'Patriots', re: /\b(?:patriots|new england patriots)\b/i },
  { abbr: 'LAC', name: 'Chargers', re: /\b(?:chargers|la chargers|los angeles chargers)\b/i },
  { abbr: 'NO', name: 'Saints', re: /\b(?:saints|new orleans saints)\b/i },
  { abbr: 'ATL', name: 'Falcons', re: /\b(?:falcons|atlanta falcons)\b/i },
  { abbr: 'CAR', name: 'Panthers', re: /\b(?:panthers|carolina panthers)\b/i },
  { abbr: 'IND', name: 'Colts', re: /\b(?:colts|indianapolis colts)\b/i },
  { abbr: 'JAX', name: 'Jaguars', re: /\b(?:jaguars|jags|jacksonville jaguars)\b/i },
  { abbr: 'TEN', name: 'Titans', re: /\b(?:titans|tennessee titans)\b/i },
  { abbr: 'CLE', name: 'Browns', re: /\b(?:browns|cleveland browns)\b/i }
];

const STAR_NICKNAME_ALIASES = {
  cmc: 'christian mccaffrey'
};

const COMMON_BARE_SURNAME_BLOCKLIST_RE =
  /^(?:green|brown|white|black|smith|jones|young|allen|clark|hill|king|west|east|north|south|short|small|strong|swift|price|banks|grant|cross|stone|field|woods|house|marsh|baker|cook|miller|taylor|davis|moore|lewis|walker|hall|wright|lopez|scott|adams|nelson|carter|mitchell|roberts|turner|phillips|campbell|parker|evans|edwards|collins|stewart|morris|rogers|reed|morgan|bell|murphy|bailey|rivera|cooper|richardson|cox|howard|ward|torres|peterson|gray|ramirez|james|watson|brooks|kelly|sanders|bennett|wood|barnes|ross|henderson|coleman|jenkins|perry|powell|long|patterson|hughes|flores|washington|butler|simmons|foster|gonzales|bryant|alexander|russell|griffin|diaz|hayes|thomas|jackson|martin|lee|thompson|harris|robinson|wilson|anderson|johnson|williams)$/i;

const INJURY_OR_POS_PAREN_RE = /\b([A-Z][a-zA-Z'-]{2,})\s*\(([^)]{1,40})\)/g;
const INJURY_OR_POS_CUE_RE =
  /\b(?:knee|ankle|achilles|shoulder|hamstring|hip|groin|foot|toe|calf|quad|quadricep|back|neck|concussion|ribs?|wrist|hand|finger|thumb|elbow|arm|biceps?|triceps?|pec|pectoral|chest|oblique|abdomen|abdominal|core|illness|sick|rest|nir|personal|acl|mcl|pcl|meniscus|labrum|hernia|turf\s+toe|heel|shin|thigh|glute|pelvis|collarbone|clavicle|jaw|eye|head|trapezius|adductor|flexor|leg|stinger|lumbar|cervical|out|doubtful|questionable|ir|pup|nfi|dnp|limited|full|qb|rb|fb|wr|te|ot|og|ol|dl|de|dt|edge|lb|ilb|olb|mlb|cb|db|fs|ss|k|p|ls|g|c|t|s)\b/i;

const rosterIndexCache = new WeakMap();

export function isValidHttpsImageUrl(url = '') {
  const s = String(url || '').trim();
  if (!/^https:\/\//i.test(s)) return false;
  if (/^https:\/\/(?:localhost|127\.|0\.0\.0\.0)/i.test(s)) return false;
  return true;
}

export function isHeadshotImageUrl(url = '') {
  const s = String(url || '').trim();
  return /\/i\/headshots\/nfl\/players\//i.test(s);
}

export function extractEspnHeadshotPlayerId(url = '') {
  const m = String(url || '').match(ESPN_HEADSHOT_PATH_RE);
  return m ? m[1] : null;
}

export function isEditorialPhotoUrl(url = '') {
  if (!isValidHttpsImageUrl(url)) return false;
  if (isHeadshotImageUrl(url)) return false;
  if (LOW_SALIENCE_URL_RE.test(url)) return false;
  return true;
}

/**
 * Deterministically rewrites verified sports & news CDN image URLs to compact,
 * high-DPI slot-appropriate dimensions (typically cutting image payload by 65-95%)
 * while returning the unmodified `fallbackSrc` for automatic single-step error recovery.
 */
export function optimizeImageUrlForSlot(rawUrl = '', slot = 'thumb') {
  const clean = String(rawUrl || '').trim();
  if (!isValidHttpsImageUrl(clean)) {
    return { src: '', fallbackSrc: '' };
  }

  // Already routed through ESPN combiner -> leave untouched
  if (/^https:\/\/a\.espncdn\.com\/combiner\/i\?/i.test(clean)) {
    return { src: clean, fallbackSrc: '' };
  }

  // 1. ESPN Player Headshots (238 KB -> 14-24 KB via ESPN Combiner)
  const hsMatch = clean.match(/^https:\/\/a\.espncdn\.com(\/i\/headshots\/nfl\/players\/full\/\d+\.png)$/i);
  if (hsMatch) {
    const dims =
      slot === 'avatar'
        ? { w: 112, h: 82 }
        : slot === 'hero'
          ? { w: 260, h: 190 }
          : { w: 180, h: 131 };
    const optimized = `https://a.espncdn.com/combiner/i?img=${hsMatch[1]}&w=${dims.w}&h=${dims.h}&scale=crop`;
    return { src: optimized, fallbackSrc: clean };
  }

  // 2. ESPN Team Logos (48 KB -> 5.6 KB via ESPN Combiner)
  const logoMatch = clean.match(/^https:\/\/a\.espncdn\.com(\/i\/teamlogos\/nfl\/500\/[a-z0-9_-]+\.png)$/i);
  if (logoMatch) {
    const dim = slot === 'hero' ? 144 : 96;
    const optimized = `https://a.espncdn.com/combiner/i?img=${logoMatch[1]}&w=${dim}&h=${dim}`;
    return { src: optimized, fallbackSrc: clean };
  }

  // 3. ESPN Editorial Photos (51 KB -> 20 KB for compact thumbs; keep full res for hero)
  const espnPhotoMatch = clean.match(ESPN_PHOTO_PATH_RE);
  if (espnPhotoMatch && slot !== 'hero') {
    const optimized = `https://a.espncdn.com/combiner/i?img=${espnPhotoMatch[1]}&w=320&scale=crop`;
    return { src: optimized, fallbackSrc: clean };
  }

  // 4. Twitter/X Media Photos (229 KB -> 22.8 KB WebP 360x360 for thumbs, 71 KB small for hero, crisp medium for inline analytics charts)
  const twMatch = clean.match(TWIMG_MEDIA_RE);
  if (twMatch) {
    const mediaId = twMatch[1];
    const twSize = slot === 'chart' ? 'medium' : slot === 'hero' ? 'small' : '360x360';
    const optimized = `https://pbs.twimg.com/media/${mediaId}?format=webp&name=${twSize}`;
    return { src: optimized, fallbackSrc: clean };
  }

  // 5. SB Nation / WordPress Editorial Photos (833 KB -> 37 KB via native WordPress resize params)
  if (SBNATION_WP_IMG_RE.test(clean)) {
    const targetW = slot === 'hero' ? 680 : 320;
    try {
      const u = new URL(clean);
      u.searchParams.set('w', String(targetW));
      u.searchParams.set('quality', '80');
      const optimized = u.toString();
      if (optimized !== clean) {
        return { src: optimized, fallbackSrc: clean };
      }
    } catch {
      // Keep original URL on parse failure
    }
  }

  // 6. Official 49ers.com / NFL Clubs Cloudinary CDN (110 KB -> 31 KB)
  const nflClubMatch = clean.match(NFL_CLUBS_UPLOAD_RE);
  if (nflClubMatch) {
    const targetW = slot === 'hero' ? 720 : 360;
    const optimized = `${nflClubMatch[1]}f_auto,q_auto,w_${targetW}${nflClubMatch[3]}`;
    return { src: optimized, fallbackSrc: clean };
  }

  // 7. Apple Podcasts Show Artwork (101 KB 600x600 -> 11 KB 160x160 for compact cards)
  const appleMatch = clean.match(APPLE_POD_ART_RE);
  if (appleMatch && slot !== 'hero') {
    const optimized = `${appleMatch[1]}160x160bb.jpg`;
    return { src: optimized, fallbackSrc: clean };
  }

  // 8. YouTube Thumbnails for compact side thumbnails -> crisp 16:9 mqdefault (no 4:3 black bars)
  const ytMatch = clean.match(YT_HQ_THUMB_RE);
  if (ytMatch && slot === 'thumb') {
    const optimized = `https://i.ytimg.com/vi/${ytMatch[1]}/mqdefault.jpg`;
    return { src: optimized, fallbackSrc: clean };
  }

  return { src: clean, fallbackSrc: '' };
}

/**
 * Resolves the crispest full-resolution URL for the click-to-maximize image lightbox
 * while retaining a verified fallback URL if the high-res CDN variant fails.
 */
export function resolveLightboxFullImageUrl(rawUrl = '', fallbackUrl = '') {
  const base = String(fallbackUrl || rawUrl || '').trim();
  const secondary = String(rawUrl || fallbackUrl || '').trim();
  if (!isValidHttpsImageUrl(base)) {
    return isValidHttpsImageUrl(secondary)
      ? { fullSrc: secondary, fallbackSrc: '' }
      : { fullSrc: '', fallbackSrc: '' };
  }

  let fullSrc = base;
  // 1. Bluesky CDN feed thumbnails -> full-resolution original image
  if (/cdn\.bsky\.app\/img\/feed_thumbnail\//i.test(fullSrc)) {
    fullSrc = fullSrc.replace('/img/feed_thumbnail/', '/img/feed_fullsize/');
  }
  // 2. Twitter/X Media -> crisp large resolution
  const twMatch = fullSrc.match(TWIMG_MEDIA_RE);
  if (twMatch) {
    const ext = twMatch[2] && twMatch[2].toLowerCase() !== 'jpeg' ? twMatch[2].toLowerCase() : 'jpg';
    fullSrc = `https://pbs.twimg.com/media/${twMatch[1]}?format=${ext}&name=large`;
  }
  // 3. SB Nation / WordPress -> full width up to 1200px
  if (SBNATION_WP_IMG_RE.test(fullSrc)) {
    try {
      const u = new URL(fullSrc);
      u.searchParams.set('w', '1200');
      u.searchParams.set('quality', '90');
      fullSrc = u.toString();
    } catch {}
  }
  // 4. Official NFL Clubs Cloudinary CDN -> high-res 1200px
  const nflClubMatch = fullSrc.match(NFL_CLUBS_UPLOAD_RE);
  if (nflClubMatch) {
    fullSrc = `${nflClubMatch[1]}f_auto,q_auto,w_1200${nflClubMatch[3]}`;
  }

  const safeFallback =
    secondary && secondary !== fullSrc && isValidHttpsImageUrl(secondary)
      ? secondary
      : base !== fullSrc
        ? base
        : '';
  return { fullSrc, fallbackSrc: safeFallback };
}

export function buildOptimizedTeamLogo(abbr = '', slot = 'logo') {
  const clean = String(abbr || getActiveTeamConfig()?.abbr || 'SF').toUpperCase().trim();
  const slug = TEAM_LOGO_SLUGS[clean] || clean.toLowerCase();
  const raw = `https://a.espncdn.com/i/teamlogos/nfl/500/${encodeURIComponent(slug)}.png`;
  return optimizeImageUrlForSlot(raw, slot);
}

const OPPONENT_COMMON_WORD_SCRUB_RE =
  /\b(?:bears\s+watching|rams\s+(?:through|into|home)|dollar\s+bills|sf\s+giants|san\s+francisco\s+giants|st\.?\s+louis\s+cardinals|florida\s+panthers|winnipeg\s+jets|cal\s+bears|nittany\s+lions)\b/gi;

export function detectMentionedOpponentTeam(text = '') {
  const hay = String(text || '').replace(OPPONENT_COMMON_WORD_SCRUB_RE, ' ');
  if (!hay) return null;
  const activeAbbr = getActiveTeamConfig().abbr;
  let best = null;
  let bestIdx = Infinity;
  for (const entry of OPPONENT_PATTERNS) {
    if (entry.abbr === activeAbbr) continue;
    const m = entry.re.exec(hay);
    if (m && m.index < bestIdx) {
      bestIdx = m.index;
      best = { abbr: entry.abbr, name: entry.name };
    }
  }
  return best;
}

function stripNameSuffixLower(name = '') {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/,?\s+\b(?:jr\.?|sr\.?|ii|iii|iv|v)\b\.?$/i, '')
    .trim();
}

function extractNormalizedSurname(name = '') {
  const noSuffix = stripNameSuffixLower(name);
  const parts = noSuffix.split(/\s+/).filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 1] : '';
}

function buildWordBoundRegex(patterns = []) {
  const unique = Array.from(new Set(patterns.filter(Boolean)));
  if (unique.length === 0) return null;
  const escaped = unique.sort((a, b) => b.length - a.length).map(escapeRegExp);
  return new RegExp(`(?:^|[^a-z0-9])(${escaped.join('|')})(?=$|[^a-z0-9])`, 'i');
}

function findWordBoundMatchIndex(text = '', re = null) {
  if (!text || !re) return -1;
  const m = re.exec(text);
  if (!m) return -1;
  const fullIdx = m.index;
  const captured = m[1] || '';
  const offsetInside = m[0].toLowerCase().indexOf(captured.toLowerCase());
  return fullIdx + (offsetInside >= 0 ? offsetInside : 0);
}

function getRosterLookupIndex(rosterPlayers = []) {
  if (!Array.isArray(rosterPlayers) || rosterPlayers.length === 0) return null;
  if (rosterIndexCache.has(rosterPlayers)) return rosterIndexCache.get(rosterPlayers);

  const byId = new Map();
  const byFullName = [];
  const lastNameCounts = new Map();
  const byUniqueLastName = new Map();
  const byUniqueAnyLastName = new Map();

  for (const p of rosterPlayers) {
    if (!p?.id || !p?.name) continue;
    const pid = String(p.id);
    byId.set(pid, p);

    const full = String(p.name).trim();
    const fullLower = full.toLowerCase();
    const noSuffix = stripNameSuffixLower(full);
    const last = extractNormalizedSurname(full);

    if (p.headshotUrl && isValidHttpsImageUrl(p.headshotUrl)) {
      const patterns = [fullLower];
      if (noSuffix && noSuffix !== fullLower && noSuffix.length >= 6) {
        patterns.push(noSuffix);
      }
      byFullName.push({
        player: p,
        fullLower,
        noSuffix,
        last,
        matchRe: buildWordBoundRegex(patterns),
        priority: (p.rosterBucket === 'active' ? 100 : 30) + Number(p.primarySnapPct || 0)
      });
      if (last.length >= 3) {
        lastNameCounts.set(last, (lastNameCounts.get(last) || 0) + 1);
      }
    }
  }

  byFullName.sort((a, b) => b.priority - a.priority || b.fullLower.length - a.fullLower.length);

  for (const entry of byFullName) {
    const last = entry.last;
    if (last.length >= 3 && lastNameCounts.get(last) === 1) {
      byUniqueAnyLastName.set(last, entry);
      // Bare surname matching (outside explicit `<Surname> (<injury/pos>)` cues) stays strict
      if (
        last.length >= 5 &&
        !COMMON_BARE_SURNAME_BLOCKLIST_RE.test(last) &&
        !AMBIGUOUS_PLAYER_SURNAMES.has(last)
      ) {
        byUniqueLastName.set(last, entry);
      }
    }
  }

  const index = { byId, byFullName, byUniqueLastName, byUniqueAnyLastName };
  rosterIndexCache.set(rosterPlayers, index);
  return index;
}

function escapeRegExp(s = '') {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findSalientRosterPlayer(item = {}, rosterPlayers = [], excludePlayerId = null) {
  const excl = excludePlayerId != null && excludePlayerId !== '' ? String(excludePlayerId) : null;
  const idx = getRosterLookupIndex(rosterPlayers);
  const rawTitle = String(item.title || item.headline || '').trim();
  const rawBody = String(item.fullText || item.summary || '').trim();
  const titleRaw = rawTitle || rawBody;
  const bodyRemainder =
    rawTitle && rawBody
      ? rawBody.toLowerCase().startsWith(rawTitle.toLowerCase())
        ? rawBody.slice(rawTitle.length).trim()
        : rawBody
      : '';

  const mentioned = Array.isArray(item.mentionedPlayers) ? item.mentionedPlayers : [];
  const validMentioned = mentioned
    .map(mp => {
      const full = idx?.byId.get(String(mp?.id || '')) || mp;
      return full && full.headshotUrl && isValidHttpsImageUrl(full.headshotUrl) ? full : null;
    })
    .filter(p => p && String(p.id || '') !== excl);

  const playerPriority = p => (p?.rosterBucket === 'active' ? 100 : 30) + Number(p?.primarySnapPct || 0);

  const findBestMatchInText = (textRaw, { allowBareSurname = false, allowInjuryParen = false } = {}) => {
    if (!textRaw) return null;
    const textLower = textRaw.toLowerCase();
    const candidates = [];
    const seenBestByPid = new Map();

    const recordHit = (player, index, kindRank, priority) => {
      if (!player || index < 0) return;
      const pid = String(player.id || '');
      if (!pid || pid === excl) return;
      const cand = { player, index, kindRank, priority };
      const prev = seenBestByPid.get(pid);
      if (
        !prev ||
        cand.index < prev.index ||
        (cand.index === prev.index && cand.kindRank > prev.kindRank)
      ) {
        seenBestByPid.set(pid, cand);
      }
    };

    // A. Pre-tagged mentionedPlayers matched by earliest occurrence (full name or suffix-stripped surname)
    for (const mp of validMentioned) {
      const fullLower = String(mp.name || '').trim().toLowerCase();
      const noSuffix = stripNameSuffixLower(mp.name || '');
      const last = extractNormalizedSurname(mp.name || '');
      const fullRe = buildWordBoundRegex([fullLower, noSuffix.length >= 6 ? noSuffix : '']);
      const fullIdx = findWordBoundMatchIndex(textRaw, fullRe);
      if (fullIdx >= 0) {
        recordHit(mp, fullIdx, 4, playerPriority(mp));
        continue;
      }
      if (last.length >= 4) {
        const lastRe = buildWordBoundRegex([last]);
        const lastIdx = findWordBoundMatchIndex(textRaw, lastRe);
        if (lastIdx >= 0) {
          recordHit(mp, lastIdx, 2, playerPriority(mp));
        }
      }
    }

    // B. Active-team roster full-name matches (word-bounded, earliest occurrence wins)
    if (idx) {
      for (const entry of idx.byFullName) {
        if (String(entry.player.id) === excl) continue;
        const pos = findWordBoundMatchIndex(textRaw, entry.matchRe);
        if (pos >= 0) {
          recordHit(entry.player, pos, 4, entry.priority);
        }
      }

      // C. Unambiguous star nicknames (e.g. CMC)
      for (const [nick, canonical] of Object.entries(STAR_NICKNAME_ALIASES)) {
        const nickRe = new RegExp(`\\b${nick}\\b`, 'i');
        const m = nickRe.exec(textRaw);
        if (m) {
          const found = idx.byFullName.find(e => e.fullLower === canonical);
          if (found && String(found.player.id) !== excl) {
            recordHit(found.player, m.index, 3, found.priority);
          }
        }
      }

      // D. Explicit `<CapitalizedUniqueSurname> (<injury/status/pos>)` cues (e.g. "Puni (knee)", "Evans (Achilles)", "Love (groin)")
      if (allowInjuryParen) {
        INJURY_OR_POS_PAREN_RE.lastIndex = 0;
        let pm;
        while ((pm = INJURY_OR_POS_PAREN_RE.exec(textRaw)) !== null) {
          const rawSurname = String(pm[1] || '').toLowerCase();
          const parenCue = String(pm[2] || '');
          if (!INJURY_OR_POS_CUE_RE.test(parenCue)) continue;
          const entry = idx.byUniqueAnyLastName.get(rawSurname);
          if (entry && String(entry.player.id) !== excl) {
            recordHit(entry.player, pm.index, 3, entry.priority);
          }
        }
      }

      // E. Unambiguous bare unique surname match in headline/title (e.g. "Purdy", "McCaffrey", "Kittle", "Samuel")
      if (allowBareSurname) {
        const tokRe = /[a-z]{5,}/g;
        let tm;
        while ((tm = tokRe.exec(textLower)) !== null) {
          const entry = idx.byUniqueLastName.get(tm[0]);
          if (
            entry &&
            String(entry.player.id) !== excl &&
            hasSafeStandaloneSurnameMatch(textRaw, entry.last, entry.player.name)
          ) {
            recordHit(entry.player, tm.index, 1, entry.priority);
          }
        }
      }
    }

    for (const c of seenBestByPid.values()) candidates.push(c);
    if (candidates.length === 0) return null;
    candidates.sort(
      (a, b) => a.index - b.index || b.kindRank - a.kindRank || b.priority - a.priority
    );
    return candidates[0].player;
  };

  // Pass 1: Title / Headline always takes priority over secondary players buried in body/summary
  const titleHit = findBestMatchInText(titleRaw, {
    allowBareSurname: true,
    allowInjuryParen: true
  });
  if (titleHit) return titleHit;

  // Pass 2: Body / Summary fallback only when no roster player appeared in the headline
  if (bodyRemainder) {
    const bodyHit = findBestMatchInText(bodyRemainder, {
      allowBareSurname: false,
      allowInjuryParen: true
    });
    if (bodyHit) return bodyHit;
  }

  // Pass 3: Fallback to highest-impact tagged mentionedPlayer (e.g. pronoun/nickname-only copy)
  if (validMentioned.length > 0) {
    validMentioned.sort((a, b) => playerPriority(b) - playerPriority(a));
    return validMentioned[0];
  }

  return null;
}

/**
 * Classifies whether an item's attached image is likely a pure boilerplate text-banner /
 * ad graphic ('text_banner', e.g. official club "INJURY REPORT", "HOW TO WATCH",
 * "POWER RANKINGS PRESENTED BY SAP", "SEASON 5 EP 5", or custom data-viz graphics),
 * a branded lower-third template / talking-head podium still ('lower_third'), or a
 * clean full-bleed editorial photograph ('clean').
 *
 * Works across both `.jpg` and `.png` because NFL clubs serve opaque Cloudinary hashes
 * (e.g. `static.clubs.nfl.com/.../bengals/yrwojc9rgvrgxzx5xfun.jpg`) for text banners.
 */
export function classifyEditorialImageRisk(item = {}, rawUrl = '') {
  const url = String(rawUrl || item?.imageUrl || '').trim();
  const title = String(item?.title || item?.headline || '').trim();
  const itemUrl = String(item?.url || item?.externalUrl || '').trim();
  const isClubHosted = /static\.clubs\.nfl\.com\/image\/upload\//i.test(url);

  if (CUSTOM_GRAPHIC_URL_RE.test(url)) {
    return 'text_banner';
  }
  if (GENERIC_CLUB_GRAPHIC_TITLE_RE.test(title) || GENERIC_CLUB_GRAPHIC_URL_RE.test(itemUrl)) {
    return 'text_banner';
  }
  if (
    BRANDED_LOWER_THIRD_TITLE_RE.test(title) ||
    (isClubHosted &&
      item?.type === 'video' &&
      /\b(?:press\s+conference|speaks|talks|media|sound\s+of|episode|ep\.|recap|hype\s+trailer)\b/i.test(title))
  ) {
    return 'lower_third';
  }
  return 'clean';
}

function findClusterEditorialPhoto(
  item = {},
  { allowTextBanner = true, allowSquareOrGraphic = true } = {}
) {
  const candidates = [];
  if (isEditorialPhotoUrl(item.imageUrl)) {
    candidates.push({
      rawUrl: String(item.imageUrl).trim(),
      sourceLabel: item.outletName || item.author || `${getActiveTeamConfig().nickname} Beat`,
      ownerItem: item
    });
  }
  const confirming = Array.isArray(item.confirmingReports) ? item.confirmingReports : [];
  for (const cr of confirming) {
    if (isEditorialPhotoUrl(cr?.imageUrl)) {
      candidates.push({
        rawUrl: String(cr.imageUrl).trim(),
        sourceLabel: cr.outletName || cr.author || `${getActiveTeamConfig().nickname} Beat`,
        ownerItem: cr
      });
    }
  }
  if (candidates.length === 0) return null;

  const isAcceptable = c => {
    const risk = classifyEditorialImageRisk(c.ownerItem, c.rawUrl);
    if (!allowTextBanner && risk === 'text_banner') return false;
    if (
      !allowSquareOrGraphic &&
      (risk === 'text_banner' ||
        SQUARE_OR_PORTRAIT_URL_RE.test(c.rawUrl) ||
        CUSTOM_GRAPHIC_URL_RE.test(c.rawUrl))
    ) {
      return false;
    }
    return true;
  };

  // Prefer a clean full-bleed photo over a lower-third or text-banner when clustered reports exist
  const cleanFirst = candidates.find(
    c => isAcceptable(c) && classifyEditorialImageRisk(c.ownerItem, c.rawUrl) === 'clean'
  );
  if (cleanFirst) {
    return {
      rawUrl: cleanFirst.rawUrl,
      sourceLabel: cleanFirst.sourceLabel,
      imageRisk: 'clean'
    };
  }
  const lowerThirdNext = candidates.find(
    c => isAcceptable(c) && classifyEditorialImageRisk(c.ownerItem, c.rawUrl) === 'lower_third'
  );
  if (lowerThirdNext) {
    return {
      rawUrl: lowerThirdNext.rawUrl,
      sourceLabel: lowerThirdNext.sourceLabel,
      imageRisk: 'lower_third'
    };
  }
  const fallbackHit = candidates.find(isAcceptable);
  if (fallbackHit) {
    return {
      rawUrl: fallbackHit.rawUrl,
      sourceLabel: fallbackHit.sourceLabel,
      imageRisk: classifyEditorialImageRisk(fallbackHit.ownerItem, fallbackHit.rawUrl)
    };
  }
  return null;
}

function classifyTeamEmblemTag(text = '', author = '') {
  const activeTeam = getActiveTeamConfig();
  const hay = `${text} ${author}`;
  const coaches = activeTeam?.coachesSeed || {};
  const extractCoachPatterns = names =>
    names
      .filter(Boolean)
      .flatMap(n => {
        const clean = String(n).trim();
        const last = clean.split(/\s+/).slice(-1)[0] || '';
        const out = [clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')];
        if (last.length >= 5) out.push(last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        return out;
      });
  const coachNames = extractCoachPatterns([coaches.hc, coaches.oc, coaches.dc]);
  const gmNames = extractCoachPatterns([coaches.gm]);
  const coachRe = new RegExp(
    `\\b(?:${[...new Set([...coachNames, 'coach', 'podium', 'presser'])].join('|')})\\b`,
    'i'
  );
  if (coachRe.test(hay)) {
    return 'COACH';
  }
  const gmRe = new RegExp(
    `\\b(?:${[...new Set([...gmNames, 'front office', 'cap space', 'salary cap', 'trade deadline', 'draft'])].join('|')})\\b`,
    'i'
  );
  if (gmRe.test(hay)) {
    return 'GM';
  }
  if (/\b(?:all-22|film|tape|scheme|epa|dvoa|pass rush|snap count|yards per play)\b/i.test(hay)) {
    return 'FILM';
  }
  return String(activeTeam?.nickname || 'NFL').toUpperCase();
}

const INLINE_SOCIAL_PHOTO_HOST_RE = /^https:\/\/(?:pbs\.twimg\.com\/media\/|cdn\.bsky\.app\/img\/)/i;

/**
 * Returns all unique valid inline social photo URLs (`pbs.twimg.com/media/...` or
 * `cdn.bsky.app/img/...`) attached to a tweet or Bluesky post (up to 4).
 *
 * For mixed-media posts that carry both a playable video/GIF AND separate attached photos
 * (e.g., X mixed media), only returns distinct photos that differ from the video poster.
 */
export function getItemInlineSocialPhotoUrls(item = {}) {
  if (!item || typeof item !== 'object') return [];
  const isTw = item.type === 'tweet' || item.type === 'social';
  if (!isTw) return [];

  const hasVideo = Boolean(item.videoId || item.videoStreamUrl);
  const posterNorm = hasVideo ? String(item.imageUrl || '').trim() : '';
  const candidates = [];
  if (Array.isArray(item.imageUrls)) {
    candidates.push(...item.imageUrls);
  }
  if (!hasVideo && item.imageUrl) {
    candidates.push(item.imageUrl);
  }

  const out = [];
  const seen = new Set();
  for (const raw of candidates) {
    if (out.length >= 4) break;
    const url = String(raw || '').trim();
    if (!url || seen.has(url)) continue;
    if (hasVideo && posterNorm && url === posterNorm) continue;
    if (!INLINE_SOCIAL_PHOTO_HOST_RE.test(url)) continue;
    if (LOW_SALIENCE_URL_RE.test(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

/**
 * Returns true when a tweet carries genuine social photos or analytics scatter charts
 * (`pbs.twimg.com/media/...` or `cdn.bsky.app/img/...`) that should render as a crisp,
 * readable inline single-photo or multi-photo gallery card inside `Film & Trench` / `Tweets` / `All`
 * instead of getting cropped into a single 84x84 square thumbnail.
 */
export function isInlineFilmPhotoOrChartTweet(item = {}) {
  if (!item || typeof item !== 'object') return false;
  const photos = getItemInlineSocialPhotoUrls(item);
  if (photos.length === 0) return false;
  // Multi-file posts (2-4 attached images) or mixed-media posts (video + separate photos)
  // always render inline so no attached file is ever hidden behind a single thumbnail.
  if (photos.length >= 2) return true;
  if (item.videoId || item.videoStreamUrl) return true;
  if (item.hasInlineChartImage || item.isLeagueWideFilmChart) return true;
  return item.category === 'film';
}

/**
 * Resolves the single most salient, non-redundant visual for an article, tweet, or source row.
 *
 * Priority Cascade:
 * 1. Verified Editorial / Action Photo (from lead item or confirming cluster report)
 * 2. Player Spotlight Portrait (from headshot imageUrl, mentionedPlayers, or roster match)
 * 3. Opponent Matchup Dual-Crest Tile (`SF × OPP`)
 * 4. Official 49ers Emblem Tile (only when `allowTeamFallback` is true and no redundant context)
 */
export function resolveSalientCardVisual(
  item = {},
  {
    rosterPlayers = [],
    excludePlayerId = null,
    slot = 'thumb',
    allowTeamFallback = true
  } = {}
) {
  if (!item || typeof item !== 'object') return null;

  const titleOrBody = String(item.title || item.headline || item.fullText || '').trim();
  const excl = excludePlayerId != null && excludePlayerId !== '' ? String(excludePlayerId) : null;

  const activeTeamMedia = getActiveTeamConfig();
  const teamNickMedia = activeTeamMedia?.nickname || 'NFL';

  // Tier 1: True editorial / game / practice photo (lead or cluster confirming report).
  // Never promote boilerplate text-banner graphics ("INJURY REPORT", "HOW TO WATCH",
  // "POWER RANKINGS", data-viz collages) or 1:1 square crops into hero banners; on compact
  // thumbs, prefer salient Player Spotlight or Matchup Dual-Crest tiles over text banners.
  const isHeroSlot = slot === 'hero';
  const editorialHit = findClusterEditorialPhoto(item, {
    allowTextBanner: false,
    allowSquareOrGraphic: !isHeroSlot
  });
  if (editorialHit) {
    // On player-scoped cards (`excl` set, e.g. Dominick Puni's Injury News card), reject a multi-player
    // roundup's editorial photo when the headline's lead player is clearly a DIFFERENT teammate (e.g. Purdy).
    let blockWrongPlayerEditorial = false;
    if (excl) {
      const headlineSubject = findSalientRosterPlayer(
        { title: item.title || '', summary: '', fullText: '' },
        rosterPlayers,
        null
      );
      if (headlineSubject && String(headlineSubject.id) !== excl) {
        blockWrongPlayerEditorial = true;
      }
    }
    const opt = blockWrongPlayerEditorial ? { src: '' } : optimizeImageUrlForSlot(editorialHit.rawUrl, slot);
    if (opt.src) {
      return {
        kind: 'editorial',
        src: opt.src,
        fallbackSrc: opt.fallbackSrc,
        rawUrl: editorialHit.rawUrl,
        alt: titleOrBody || `${teamNickMedia} news photo`,
        sourceLabel: editorialHit.sourceLabel
      };
    }
  }

  // Inside a player-scoped container (Health Injury News entry or Player Dossier, where the subject
  // player's avatar/portrait is already displayed in the header), ONLY allow genuine Tier-1 editorial
  // photography. Never repeat the same player's headshot, never substitute a different teammate's
  // headshot (e.g. Carver Willis for Dominick Puni, Brock Purdy for Deebo Samuel or Mike Evans), and
  // never synthesize matchup/team crest clutter from body mentions.
  if (excl) {
    return null;
  }

  // Tier 2: Salient Player Spotlight Portrait
  if (isHeadshotImageUrl(item.imageUrl)) {
    const hsPid = extractEspnHeadshotPlayerId(item.imageUrl);
    const idx = getRosterLookupIndex(rosterPlayers);
    const headlineSubject = findSalientRosterPlayer(item, rosterPlayers, null);
    const headshotPlayer = hsPid ? idx?.byId.get(hsPid) || null : null;
    // Never render a mismatched upstream ESPN headshot (e.g. Purdy's headshot attached to a Deebo/Evans item,
    // or an unrelated off-team player headshot when the headline names an active roster player).
    const headshotMatchesHeadline =
      !headlineSubject || !hsPid || String(headlineSubject.id) === String(hsPid);
    const rosterMatch = headshotMatchesHeadline ? headshotPlayer || headlineSubject : null;
    const opt = headshotMatchesHeadline && rosterMatch ? optimizeImageUrlForSlot(item.imageUrl, slot) : { src: '' };
    if (opt.src) {
      return {
        kind: 'player',
        src: opt.src,
        fallbackSrc: opt.fallbackSrc,
        rawUrl: String(item.imageUrl).trim(),
        playerId: rosterMatch?.id || hsPid || null,
        playerName: rosterMatch?.name || '',
        shortName: rosterMatch?.shortName || '',
        jersey: rosterMatch?.jersey ?? null,
        position: rosterMatch?.position || '',
        alt: rosterMatch?.name || titleOrBody || `${teamNickMedia} player`
      };
    }
  }

  const matchedPlayer = findSalientRosterPlayer(item, rosterPlayers, null);
  if (matchedPlayer && matchedPlayer.headshotUrl) {
    const opt = optimizeImageUrlForSlot(matchedPlayer.headshotUrl, slot);
    if (opt.src) {
      return {
        kind: 'player',
        src: opt.src,
        fallbackSrc: opt.fallbackSrc,
        rawUrl: matchedPlayer.headshotUrl,
        playerId: String(matchedPlayer.id),
        playerName: matchedPlayer.name,
        shortName: matchedPlayer.shortName || matchedPlayer.name,
        jersey: matchedPlayer.jersey ?? null,
        position: matchedPlayer.position || '',
        alt: `${matchedPlayer.name} (${matchedPlayer.position || teamNickMedia})`
      };
    }
  }

  // Tier 3: Opponent / Matchup Dual-Crest Tile (e.g., Cowboys, Vikings, Rams, Seahawks)
  const activeTeamVisual = getActiveTeamConfig();
  const opp = detectMentionedOpponentTeam(`${titleOrBody} ${item.fullText || ''} ${item.summary || ''}`);
  if (opp) {
    const sfLogo = buildOptimizedTeamLogo(activeTeamVisual.abbr, 'logo');
    const oppLogo = buildOptimizedTeamLogo(opp.abbr, 'logo');
    return {
      kind: 'matchup',
      sfLogoSrc: sfLogo.src,
      sfLogoFallback: sfLogo.fallbackSrc,
      oppAbbr: opp.abbr,
      oppName: opp.name,
      oppLogoSrc: oppLogo.src,
      oppLogoFallback: oppLogo.fallbackSrc,
      alt: `${activeTeamVisual.nickname} vs ${opp.name}`
    };
  }

  // Tier 4: Official Team Podium / Editorial Crest
  if (allowTeamFallback) {
    const sfLogo = buildOptimizedTeamLogo(activeTeamVisual.abbr, 'logo');
    const tagLabel = classifyTeamEmblemTag(
      `${titleOrBody} ${item.fullText || ''}`,
      item.author || item.reporterName || ''
    );
    return {
      kind: 'team',
      sfLogoSrc: sfLogo.src,
      sfLogoFallback: sfLogo.fallbackSrc,
      tagLabel,
      alt: `${activeTeamVisual.fullName} (${tagLabel})`
    };
  }

  return null;
}

/**
 * Resolves the single best editorial hero photograph for the Daily Top News Brief.
 * Strictly requires a real, team-relevant, timely photojournalistic / game image
 * (`isEditorialPhotoUrl`), prioritizing inline-cited sources and headline topical match
 * while rejecting stale evergreen collages, custom data-viz graphics, square 1:1 crops,
 * and generic league-wide roundups featuring unrelated NFL teams.
 */
export function resolveDailyBriefHeroMedia(
  dailyBrief = null,
  rawStream = [],
  { rosterPlayers = [], nowMs = null, teamConfig = null, appData = null } = {}
) {
  const stream = Array.isArray(rawStream) ? rawStream : [];
  if (stream.length === 0) return null;

  const activeTeamCfg = teamConfig || getActiveTeamConfig();
  const teamMatcher = buildActiveTeamPhotoMatcher(activeTeamCfg);
  const inlineCitedUrls = extractInlineCitedUrlsFromBrief(dailyBrief);
  const headlineTerms = tokenizeBriefRelevanceTerms(dailyBrief?.headline || '');
  const bodyTerms = tokenizeBriefRelevanceTerms(
    [dailyBrief?.summary || '', ...(Array.isArray(dailyBrief?.bullets) ? dailyBrief.bullets : [])].join(' ')
  );
  const parsedBriefGenMs = dailyBrief?.generatedAt ? Date.parse(dailyBrief.generatedAt) : NaN;
  const refNowMs = Number.isFinite(parsedBriefGenMs)
    ? parsedBriefGenMs
    : Number.isFinite(Number(nowMs)) && Number(nowMs) > 0
      ? Number(nowMs)
      : Date.now();
  const rosterIdx = getRosterLookupIndex(rosterPlayers);

  // Detect recent completed game kickoff so post-game briefs strongly favor post-game action photos over pre-game previews
  let recentCompletedKoMs = null;
  const schedListHero = Array.isArray(appData?.scheduleMatchup?.schedule) ? appData.scheduleMatchup.schedule : [];
  for (const g of schedListHero) {
    if (!g || g.isByeWeek) continue;
    const ko = g.dateIso || g.kickoffIso ? Date.parse(g.dateIso || g.kickoffIso) : NaN;
    if (!Number.isFinite(ko) || ko > refNowMs) continue;
    const isDone = Boolean(g.completed || String(g.statusState || '').toLowerCase() === 'post' || /\bfinal\b/i.test(String(g.statusDetail || '')));
    if (isDone && refNowMs - ko <= 72 * 3_600_000) {
      if (recentCompletedKoMs === null || ko > recentCompletedKoMs) recentCompletedKoMs = ko;
    }
  }
  const isPostGameHeroContext = Boolean(
    recentCompletedKoMs !== null ||
      dailyBrief?.isPostGame ||
      /@postgame-/i.test(String(dailyBrief?.cycleKey || ''))
  );

  const normalizeKey = u => String(u || '').trim().toLowerCase().replace(/\/+$/, '');
  const byUrl = new Map();
  for (const it of stream) {
    if (it?.url) byUrl.set(normalizeKey(it.url), it);
    if (it?.externalUrl) byUrl.set(normalizeKey(it.externalUrl), it);
    if (it?.promotedFromSocialUrl) byUrl.set(normalizeKey(it.promotedFromSocialUrl), it);
  }

  const candidateItems = [];
  const seenIds = new Set();

  // 1. Prioritize URLs explicitly cited inline in dailyBrief.bullets / summary
  for (const citedKey of inlineCitedUrls) {
    const matched = byUrl.get(citedKey);
    if (matched && !seenIds.has(matched.id)) {
      seenIds.add(matched.id);
      candidateItems.push({ item: matched, bulletCited: true, listedSource: true });
    }
  }

  // 2. Include sources listed in dailyBrief.sources (checking if inline-cited too)
  const sources = Array.isArray(dailyBrief?.sources) ? dailyBrief.sources : [];
  for (const s of sources) {
    const key = normalizeKey(s?.url || '');
    const matched = key ? byUrl.get(key) : null;
    if (matched && !seenIds.has(matched.id)) {
      seenIds.add(matched.id);
      candidateItems.push({
        item: matched,
        bulletCited: inlineCitedUrls.has(key),
        listedSource: true
      });
    }
  }

  // 3. Fallback to highest-ranked team editorial articles/tweets in rawStream
  for (const it of stream.slice(0, 45)) {
    if (!it || seenIds.has(it.id)) continue;
    seenIds.add(it.id);
    const key = normalizeKey(it.url || '');
    candidateItems.push({
      item: it,
      bulletCited: key ? inlineCitedUrls.has(key) : false,
      listedSource: false
    });
  }

  let best = null;
  let bestScore = -Infinity;

  for (const { item, bulletCited, listedSource } of candidateItems) {
    if (item.type === 'video' && !isEditorialPhotoUrl(item.imageUrl)) continue;
    const hit = findClusterEditorialPhoto(item, { allowTextBanner: false, allowSquareOrGraphic: true });
    if (!hit) continue;

    const rawUrl = hit.rawUrl;
    const itemTitle = String(item.title || item.headline || '').trim();
    const itemSummary = String(item.summary || item.fullText || '').trim();
    const itemUrlLower = String(item.url || '').toLowerCase();
    const rawUrlLower = rawUrl.toLowerCase();

    // Strictly reject pure boilerplate text-banner / ad-graphic cards (e.g., "INJURY REPORT",
    // "HOW TO WATCH", "POWER RANKINGS PRESENTED BY SAP", "SEASON 5 EP 5", data-viz graphics)
    // regardless of `.jpg` vs `.png` extension or citation status.
    const imageRisk = hit.imageRisk || classifyEditorialImageRisk(item, rawUrl);
    if (imageRisk === 'text_banner') {
      continue;
    }

    const isOfficialClubPhoto =
      /static\.clubs\.nfl\.com\/image\/upload\//i.test(rawUrl) &&
      (!teamMatcher.slug ||
        rawUrlLower.includes(`/${teamMatcher.slug}/`) ||
        (teamMatcher.clubDomain && itemUrlLower.includes(teamMatcher.clubDomain)));

    const mentionsActiveTeamInTitle = Boolean(teamMatcher.re && teamMatcher.re.test(itemTitle));
    const mentionsActiveTeamInBody = Boolean(
      mentionsActiveTeamInTitle ||
        (teamMatcher.re && teamMatcher.re.test(itemSummary)) ||
        (teamMatcher.clubDomain && itemUrlLower.includes(teamMatcher.clubDomain))
    );
    const hasRosterMatchInTitle = Boolean(
      rosterIdx && findSalientRosterPlayer({ title: itemTitle, fullText: '' }, rosterPlayers)
    );
    const isTeamSpecificItem = isOfficialClubPhoto || mentionsActiveTeamInTitle || hasRosterMatchInTitle;

    // Detect generic league-wide roundups (e.g. "Week 11 NFL highlights", "all-time sack list",
    // "NFL Power Rankings", "George Kittle rocks luchador mask") that show unrelated NFL teams
    const isLeagueRoundup = LEAGUE_ROUNDUP_TITLE_RE.test(itemTitle) || CUSTOM_GRAPHIC_URL_RE.test(rawUrl);
    if (isLeagueRoundup && !isOfficialClubPhoto && !mentionsActiveTeamInTitle) {
      continue;
    }

    // Detect articles/tweets primarily about ANOTHER NFL team without mentioning the active team,
    // OR rival-led trolling/jab articles where another team is the lead subject ("Bills' jab at Dolphins")
    const mentionedOtherTeam = detectMentionedOpponentTeam(itemTitle);
    const isOtherTeamFocused = Boolean(mentionedOtherTeam && !isTeamSpecificItem);
    const isRivalLedTrollOrSubject = Boolean(
      mentionedOtherTeam &&
        !isOfficialClubPhoto &&
        (RIVAL_TROLL_TITLE_RE.test(itemTitle) ||
          new RegExp(`^(?:the\\s+)?${escapeRegExp(mentionedOtherTeam.name)}(?:['’]s?|s['’])?\\b`, 'i').test(itemTitle))
    );

    // Detect departed / traded-away / former-player farewell articles where ESPN often attaches an
    // archival game photo of the traded player (frequently showing an unrelated earlier opponent)
    const isDepartedPlayerArticle =
      !isOfficialClubPhoto && DEPARTED_PLAYER_PHOTO_TITLE_RE.test(`${itemTitle} ${item.imageCaption || ''}`);
    const hasAccidental49ersPhotoLeak =
      activeTeamCfg.abbr !== 'SF' &&
      !/\b(?:49ers|niners|san francisco)\b/i.test(String(dailyBrief?.headline || '')) &&
      /\b(?:49ers|niners|san francisco|george kittle|brock purdy|kyle shanahan|christian mccaffrey|nick bosa|fred warner|trent williams)\b/i.test(
        `${item.imageCaption || ''} ${item.imageAlt || ''} ${rawUrl}`
      );
    // Hard-block accidental 49ers photo leaks on non-SF clubs (never let citation/wire bonuses override!)
    if (hasAccidental49ersPhotoLeak) continue;

    // Source media quality & authenticity
    const isYtThumb = /i\.ytimg\.com/i.test(rawUrl);
    const isEspnPhoto = /a\.espncdn\.com\/photo\//i.test(rawUrl);
    const isEspnWirePhoto = ESPN_WIRE_PHOTO_RE.test(rawUrl);
    const isEspnMediaStill = /espnmedia-cdn\.akamaized\.net/i.test(rawUrl);
    const isTrustedBeatPhoto = /platform\.[a-z0-9-]+\.com\/wp-content\/uploads\/|cdn\.49erswebzone\.com|nbcsports|pbs\.twimg\.com\/media\/|(?:www\.)?bing\.com\/th\?|atozsports\.com|steelersdepot\.com|gannett-cdn\.com|usatoday\.com/i.test(
      rawUrl
    );
    const isCustomEspnGraphic = isEspnPhoto && !isEspnWirePhoto;
    const isExplicitGraphicSlug = CUSTOM_GRAPHIC_URL_RE.test(rawUrl);
    const isSquareOrPortrait = SQUARE_OR_PORTRAIT_URL_RE.test(rawUrl);

    let score = 0;

    // Citation weight: inline-cited sources outrank passive context-only sources
    if (bulletCited) score += 34;
    else if (listedSource) score += 12;

    // Team specificity & off-team protection
    if (isOfficialClubPhoto) score += 34;
    else if (isTeamSpecificItem) score += 26;
    else if (mentionsActiveTeamInBody) score += 8;
    else score -= 35;

    if (isOtherTeamFocused) score -= 55;
    if (isRivalLedTrollOrSubject) score -= 52;
    if (isLeagueRoundup) score -= 45;
    if (isDepartedPlayerArticle) score -= 38;
    if (imageRisk === 'lower_third') score -= 26;
    if (hasAccidental49ersPhotoLeak) score -= 55;

    // Editorial photo authenticity (clean full-bleed wire/action photography >> branded templates/collages)
    // Note: Official club `.png` uploads are frequently split-screen ad/title graphics (e.g. "GAME RECAP
    // POWERED BY LG", "COACHING NOTEBOOK", "PLAYOFF PICTURE", BuzzBallz/SAP overlays), whereas DSLR action photos are `.jpg`.
    const isClubPngTemplateRisk = isOfficialClubPhoto && /\.png(?:\?|$)/i.test(rawUrl);
    if (isOfficialClubPhoto) {
      score += item.type === 'video' ? 8 : isClubPngTemplateRisk ? -42 : 20;
    } else if (isEspnWirePhoto) {
      score += 30;
    } else if (isTrustedBeatPhoto) {
      score += 24;
    } else if (isEspnMediaStill) {
      score += 14;
    } else if (isCustomEspnGraphic) {
      score -= 30;
    } else {
      score += 10;
    }

    if (isExplicitGraphicSlug) score -= 42;
    if (isSquareOrPortrait) score -= 30;
    if (isYtThumb) score -= 30;

    // Topical relevance to brief headline (2x weight) & bullets
    if (headlineTerms.size > 0 || bodyTerms.size > 0) {
      const itemTerms = tokenizeBriefRelevanceTerms(`${itemTitle} ${itemSummary.slice(0, 180)}`);
      let headlineHits = 0;
      for (const t of headlineTerms) {
        if (itemTerms.has(t)) headlineHits += 1;
      }
      let bodyHits = 0;
      for (const t of bodyTerms) {
        if (itemTerms.has(t)) bodyHits += 1;
      }
      score += Math.min(28, headlineHits * 11) + Math.min(16, bodyHits * 3);
    }

    // Embedded CDN photo date freshness guard (rewards latest-week photos & catches archival/evergreen photos!)
    const photoDateMs = extractPhotoDateMsFromUrl(rawUrl);
    const itemPubMsHero = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
    if (isPostGameHeroContext && recentCompletedKoMs !== null) {
      if (Number.isFinite(itemPubMsHero) && itemPubMsHero < recentCompletedKoMs - 15 * 60_000) {
        score -= 48;
      } else if (Number.isFinite(itemPubMsHero) && itemPubMsHero >= recentCompletedKoMs) {
        score += 22;
      }
    }
    if (photoDateMs != null && Number.isFinite(refNowMs) && photoDateMs <= refNowMs + 2 * 86_400_000) {
      const ageDays = Math.max(0, (refNowMs - photoDateMs) / 86_400_000);
      if (ageDays <= 4) score += 20;
      else if (ageDays <= 7) score += 15;
      else if (ageDays <= 14) score += 6;
      else if (ageDays <= 30) score -= 4;
      else if (ageDays <= 60) score -= 26;
      else score -= 58;
    } else if (isOfficialClubPhoto && item.publishedAt && Number.isFinite(refNowMs)) {
      // Official NFL Club Cloudinary URLs omit /YYYY/MMDD/ in their path; reward fresh club posts fairly
      const pubMs = Date.parse(item.publishedAt);
      if (Number.isFinite(pubMs) && pubMs <= refNowMs + 2 * 86_400_000) {
        const pubAgeDays = Math.max(0, (refNowMs - pubMs) / 86_400_000);
        if (pubAgeDays <= 7) score += 16;
        else if (pubAgeDays <= 14) score += 8;
      }
    }

    // Format preference & modest storyRank tiebreaker (clean articles over talking-head video stills)
    score += item.type === 'article' ? 10 : item.type === 'video' ? -6 : 6;
    score += Math.min(10, Number(item.storyRank || 0) * 0.12);

    if (score > bestScore) {
      bestScore = score;
      best = { item, hit, score };
    }
  }

  // Quality floor: omit the hero banner rather than rendering a stale collage or off-topic league photo
  if (!best || bestScore < 20) return null;

  const opt = optimizeImageUrlForSlot(best.hit.rawUrl, 'hero');
  if (!opt.src) return null;

  // Also collect up to 3 salient players mentioned in the brief headline + bullets for compact visual grounding
  const briefProse = [dailyBrief?.headline || '', ...(dailyBrief?.bullets || [])].join(' ');
  const featuredPlayers = [];
  if (rosterIdx && briefProse) {
    const lowerProse = briefProse.toLowerCase();
    for (const entry of rosterIdx.byFullName) {
      if (lowerProse.includes(entry.fullLower)) {
        featuredPlayers.push(entry.player);
        if (featuredPlayers.length >= 3) break;
      }
    }
  }

  return {
    src: opt.src,
    fallbackSrc: opt.fallbackSrc,
    rawUrl: best.hit.rawUrl,
    alt: best.item.title || dailyBrief?.headline || `${activeTeamCfg.nickname} Daily Briefing photo`,
    creditLabel: best.hit.sourceLabel || best.item.outletName || `${activeTeamCfg.nickname} Beat`,
    creditUrl: best.item.url || '',
    featuredPlayers
  };
}

/**
 * Resolves salient visual accents (up to 2 mentioned players + optional opponent logo)
 * for Auto Podcast episodes so the Audio & AI library is visually distinct per episode.
 */
export function resolveAudioEpisodeVisual(episode = {}, { rosterPlayers = [] } = {}) {
  const text = `${episode.title || ''} ${episode.topic || ''}`;
  const lower = text.toLowerCase();
  const idx = getRosterLookupIndex(rosterPlayers);
  const players = [];
  const seenIds = new Set();

  if (idx && lower) {
    for (const entry of idx.byFullName) {
      if (lower.includes(entry.fullLower) || (entry.noSuffix.length >= 6 && lower.includes(entry.noSuffix))) {
        if (!seenIds.has(entry.player.id)) {
          seenIds.add(entry.player.id);
          players.push(entry.player);
          if (players.length >= 2) break;
        }
      }
    }
    if (players.length < 2) {
      const tokens = lower.match(/[a-z]{5,}/g) || [];
      for (const tok of tokens) {
        const entry = idx.byUniqueLastName.get(tok);
        const p = entry?.player || null;
        if (p && !seenIds.has(p.id) && hasSafeStandaloneSurnameMatch(text, entry.last, p.name)) {
          seenIds.add(p.id);
          players.push(p);
          if (players.length >= 2) break;
        }
      }
    }
  }

  const opp = detectMentionedOpponentTeam(text);
  const opponent = opp
    ? {
        ...opp,
        logo: buildOptimizedTeamLogo(opp.abbr, 'logo')
      }
    : null;

  return { players, opponent };
}
