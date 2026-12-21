/**
 * Unified 32-Team Local Beat RSS & Curated YouTube Film Channel Registry
 *
 * Gives ALL 32 NFL clubs equal high-SNR local beat article + embedded-X video/GIF coverage:
 *  - Verified SB Nation club blog Atom feeds (`/rss/index.xml`, auto-derived from `config/reporters/<abbr>.json`)
 *  - Verified USA Today NFL Wire feeds (site-scoped Bing News RSS cleanly unwrapped to direct `https://<wireSlug>.usatoday.com/...` URLs since Gannett discontinued `/feed/` with HTTP 402)
 *  - Verified high-SNR regional TV/radio/independent beat & All-22 analysis RSS feeds across all 32 clubs
 *  - Verified A to Z Sports per-team beat RSS feeds across all 32 clubs
 *  - Curated official & local All-22 film YouTube channel IDs
 */

export const USA_TODAY_WIRE_SLUG_BY_ABBR = Object.freeze({
  ARI: 'cardswire',
  ATL: 'thefalconswire',
  BAL: 'ravenswire',
  BUF: 'billswire',
  CAR: 'pantherswire',
  CHI: 'bearswire',
  CIN: 'bengalswire',
  CLE: 'brownswire',
  DAL: 'cowboyswire',
  DEN: 'broncoswire',
  DET: 'lionswire',
  GB: 'packerswire',
  HOU: 'texanswire',
  IND: 'coltswire',
  JAX: 'jaguarswire',
  KC: 'chiefswire',
  LAC: 'chargerswire',
  LAR: 'theramswire',
  LV: 'raiderswire',
  MIA: 'dolphinswire',
  MIN: 'vikingswire',
  NE: 'patriotswire',
  NO: 'saintswire',
  NYG: 'giantswire',
  NYJ: 'jetswire',
  PHI: 'theeagleswire',
  PIT: 'steelerswire',
  SEA: 'seahawkswire',
  SF: 'ninerswire',
  TB: 'bucswire',
  TEN: 'titanswire',
  WAS: 'commanderswire'
});

/**
 * Builds a fresh, date-sorted Bing News site-scoped RSS query URL for free publishers that
 * discontinued native `/feed/` XML (e.g., Gannett's 32 USA Today NFL Wire subdomains) or gate
 * direct RSS behind Cloudflare bot checks. Every item's `<link>` is unwrapped to its direct
 * canonical `https://<siteHost>/...` publisher URL via `extractRssCanonicalLink`.
 */
export function buildBingNewsSiteRssUrl(siteHost = '', teamQuery = '') {
  const host = String(siteHost || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  const queryTerm = String(teamQuery || '').trim();
  const q = queryTerm ? `site:${host} ${queryTerm}` : `site:${host}`;
  return `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&qft=sortbydate%3d%221%22`;
}

/**
 * Additional verified free, high-SNR regional beat, flagship radio/TV, and independent analysis RSS
 * feeds beyond Club Official, PFR, ESPN, SB Nation, USA Today Wire, and A to Z Sports.
 */
export const EXTRA_TEAM_BEAT_RSS_BY_ABBR = Object.freeze({
  ARI: [
    { outletId: 'arizona_sports', outletName: 'Arizona Sports 98.7', url: 'https://arizonasports.com/category/arizona-cardinals/feed/', trustTier: 1 }
  ],
  ATL: [
    { outletId: 'sportstalkatl', outletName: 'SportsTalkATL', url: 'https://www.sportstalkatl.com/feed/', trustTier: 2, filterByTeam: true }
  ],
  BAL: [
    { outletId: 'russell_street_report', outletName: 'Russell Street Report', url: 'https://russellstreetreport.com/feed/', trustTier: 2, isOriginalAnalysis: true }
  ],
  CAR: [
    { outletId: 'wcnc_panthers', outletName: 'WCNC Charlotte', url: 'https://www.wcnc.com/feeds/syndication/rss/sports/nfl/panthers', trustTier: 2 }
  ],
  CHI: [
    { outletId: 'bleacher_nation_bears', outletName: 'Bleacher Nation', url: 'https://www.bleachernation.com/bears/feed/', trustTier: 2, filterByTeam: true, isOriginalAnalysis: true }
  ],
  CIN: [
    { outletId: 'wcpo_bengals', outletName: 'WCPO 9 Cincinnati', url: 'https://www.wcpo.com/sports/football/bengals.rss', trustTier: 2 },
    { outletId: 'local12_bengals', outletName: 'Local 12 Cincinnati', url: 'https://local12.com/sports/bengals.rss', trustTier: 2 }
  ],
  CLE: [
    { outletId: 'browns_nation', outletName: 'Browns Nation', url: 'https://www.brownsnation.com/feed/', trustTier: 2 }
  ],
  DAL: [
    { outletId: 'inside_the_star', outletName: 'Inside The Star', url: 'https://insidethestar.com/feed/', trustTier: 2, isOriginalAnalysis: true }
  ],
  DEN: [
    { outletId: 'dnvr_broncos', outletName: 'DNVR Sports', url: 'https://thednvr.com/category/broncos/feed/', trustTier: 2, isOriginalAnalysis: true },
    { outletId: 'mile_high_sports', outletName: 'Mile High Sports', url: 'https://milehighsports.com/category/broncos/feed/', trustTier: 2 }
  ],
  GB: [
    { outletId: 'cheesehead_tv', outletName: 'Cheesehead TV', url: 'https://cheeseheadtv.com/rss.xml', trustTier: 2, isOriginalAnalysis: true },
    { outletId: 'packers_talk', outletName: 'Packers Talk', url: 'https://packerstalk.com/feed/', trustTier: 2 }
  ],
  HOU: [
    { outletId: 'khou_texans', outletName: 'KHOU 11 Houston', url: 'https://www.khou.com/feeds/syndication/rss/sports/nfl/texans', trustTier: 2 }
  ],
  IND: [
    { outletId: '1075_the_fan', outletName: '107.5 The Fan', url: 'https://1075thefan.com/category/colts/feed/', trustTier: 2 }
  ],
  JAX: [
    { outletId: 'news4jax_jaguars', outletName: 'News4JAX', url: 'https://www.news4jax.com/arc/outboundfeeds/rss/category/sports/?outputType=xml', trustTier: 2, filterByTeam: true }
  ],
  KC: [
    { outletId: 'kshb_chiefs', outletName: 'KSHB 41 Kansas City', url: 'https://www.kshb.com/sports/football/chiefs.rss', trustTier: 2 }
  ],
  LAC: [
    {
      outletId: 'lafb_chargers',
      outletName: 'LAFB Network',
      url: buildBingNewsSiteRssUrl('lafbnetwork.com', 'Chargers'),
      trustTier: 2,
      filterByTeam: true,
      isBingNewsFeed: true,
      expectedHostSuffix: 'lafbnetwork.com'
    }
  ],
  LAR: [
    { outletId: 'rams_newswire', outletName: 'Rams Newswire', url: 'https://ramsnewswire.com/feed/', trustTier: 2 },
    {
      outletId: 'lafb_rams',
      outletName: 'LAFB Network',
      url: buildBingNewsSiteRssUrl('lafbnetwork.com', 'Rams'),
      trustTier: 2,
      filterByTeam: true,
      isBingNewsFeed: true,
      expectedHostSuffix: 'lafbnetwork.com'
    }
  ],
  LV: [
    { outletId: 'raiders_beat', outletName: 'Raiders Beat', url: 'https://www.raidersbeat.com/feed/', trustTier: 2 }
  ],
  MIA: [
    { outletId: 'dolphins_talk', outletName: 'DolphinsTalk', url: 'https://dolphinstalk.com/feed/', trustTier: 2 }
  ],
  MIN: [
    { outletId: 'vikings_territory', outletName: 'Vikings Territory', url: 'https://vikingsterritory.com/feed/', trustTier: 2 },
    { outletId: 'zone_coverage', outletName: 'Zone Coverage', url: 'https://zonecoverage.com/feed/', trustTier: 2, filterByTeam: true, isOriginalAnalysis: true },
    { outletId: 'purple_ptsd', outletName: 'PurplePTSD', url: 'https://purpleptsd.com/feed/', trustTier: 2 }
  ],
  NE: [
    { outletId: 'nbcs_bos', outletName: 'NBC Sports Boston', url: 'https://www.nbcsportsboston.com/nfl/new-england-patriots/?rss=1', trustTier: 1 },
    { outletId: 'boston_com_patriots', outletName: 'Boston.com', url: 'https://www.boston.com/tag/new-england-patriots/feed/', trustTier: 1 }
  ],
  NO: [
    { outletId: 'crescent_city_sports', outletName: 'Crescent City Sports', url: 'https://crescentcitysports.com/category/new-orleans-saints/feed/', trustTier: 2 }
  ],
  NYG: [
    { outletId: 'big_blue_interactive', outletName: 'Big Blue Interactive', url: 'https://www.bigblueinteractive.com/feed/', trustTier: 2, isOriginalAnalysis: true }
  ],
  NYJ: [
    { outletId: 'jet_nation', outletName: 'JetNation', url: 'https://www.jetnation.com/feed/', trustTier: 2 }
  ],
  PHI: [
    { outletId: 'nbcs_phi', outletName: 'NBC Sports Philadelphia', url: 'https://www.nbcsportsphiladelphia.com/nfl/philadelphia-eagles/?rss=1', trustTier: 1 },
    {
      outletId: 'phillyvoice_eagles',
      outletName: 'PhillyVoice',
      url: buildBingNewsSiteRssUrl('phillyvoice.com', 'Eagles'),
      trustTier: 1,
      filterByTeam: true,
      isBingNewsFeed: true,
      isOriginalAnalysis: true,
      expectedHostSuffix: 'phillyvoice.com'
    },
    { outletId: 'iggles_blitz', outletName: 'Iggles Blitz', url: 'https://igglesblitz.com/feed/', trustTier: 2, isOriginalAnalysis: true }
  ],
  PIT: [
    { outletId: 'steelers_depot', outletName: 'Steelers Depot', url: 'https://steelersdepot.com/feed/', trustTier: 1, isOriginalAnalysis: true },
    { outletId: 'steelers_now', outletName: 'Steelers Now', url: 'https://steelersnow.com/feed/', trustTier: 2 }
  ],
  SEA: [
    { outletId: 'hawk_blogger', outletName: 'Hawk Blogger', url: 'https://www.hawkblogger.com/feed/', trustTier: 2, isOriginalAnalysis: true },
    { outletId: 'seahawks_draft_blog', outletName: 'Seahawks Draft Blog', url: 'https://seahawksdraftblog.com/feed/', trustTier: 2, isOriginalAnalysis: true },
    { outletId: 'seattle_sports_710', outletName: 'Seattle Sports 710', url: 'https://sports.mynorthwest.com/feed/', trustTier: 1, filterByTeam: true }
  ],
  SF: [
    { outletId: 'nbcsba', outletName: 'NBC Sports Bay Area', url: 'https://www.nbcsportsbayarea.com/nfl/san-francisco-49ers/?rss=1', trustTier: 1 },
    { outletId: 'sf_standard', outletName: 'The SF Standard', url: 'https://www.sfstandard.com/sports/feed/', trustTier: 2, filterByTeam: true },
    { outletId: '49ers_webzone', outletName: '49ers Webzone', url: 'https://feeds.feedburner.com/49erswebzone', trustTier: 2, maxItems: 10 },
    { outletId: 'knbr_radio', outletName: 'KNBR', url: 'https://www.knbr.com/category/49ers/feed/', trustTier: 2 }
  ],
  TB: [
    {
      outletId: 'pewter_report',
      outletName: 'Pewter Report',
      url: buildBingNewsSiteRssUrl('pewterreport.com', 'Buccaneers'),
      trustTier: 1,
      filterByTeam: true,
      isBingNewsFeed: true,
      isOriginalAnalysis: true,
      expectedHostSuffix: 'pewterreport.com'
    },
    { outletId: 'joe_bucs_fan', outletName: 'JoeBucsFan', url: 'https://www.joebucsfan.com/feed/', trustTier: 2 }
  ],
  TEN: [
    { outletId: 'wkrn_titans', outletName: 'WKRN News 2', url: 'https://www.wkrn.com/sports/tennessee-titans/feed/', trustTier: 2 }
  ],
  WAS: [
    { outletId: 'nbcs_was', outletName: 'NBC4 Washington', url: 'https://www.nbcwashington.com/tag/washington-commanders/feed/', trustTier: 1, filterByTeam: true }
  ]
});

/**
 * Builds an official YouTube Atom XML URL for a channel:
 *  - `uulf`: Long-form uploads only (`playlist_id=UULF...`) — prevents meme Shorts from crowding out highlights/film
 *  - `uush`: YouTube Shorts only (`playlist_id=UUSH...`) — used strictly behind our selective high-SNR Short gate
 *  - `all`: Default mixed channel feed (`channel_id=UC...`)
 */
export function buildYouTubeFeedUrl(channelId = '', mode = 'uulf') {
  const cid = String(channelId || '').trim();
  if (!cid) return '';
  if (cid.startsWith('UC') && cid.length >= 20) {
    if (mode === 'uulf') {
      return `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(`UULF${cid.slice(2)}`)}`;
    }
    if (mode === 'uush') {
      return `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(`UUSH${cid.slice(2)}`)}`;
    }
  }
  return `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(cid)}`;
}

/**
 * Shared Stage-1 National All-22 Film, Analytics & Highlight/Mic'd-Up YouTube Channels.
 * Polled ONCE per multi-team run using `UULF` (long-form) feeds and filtered cleanly to all 32 teams.
 */
export const NATIONAL_YOUTUBE_FEEDS = Object.freeze([
  { id: 'nfl_official', channelId: 'UCDVYQ4Zhbm3S2dlz7P1GBDg', name: 'NFL', handle: '@NFL', category: 'highlights', embeddable: false, trustTier: 1, feedMode: 'uulf' },
  { id: 'nfl_films', channelId: 'UCY3NEq2LYrmdoGkevo9BH5A', name: 'NFL Films', handle: '@NFLFilms', category: 'highlights', embeddable: false, trustTier: 1, feedMode: 'uulf' },
  { id: 'nfl_on_fox', channelId: 'UCvQrivswRDGK0lZ_AcUHp8g', name: 'NFL on FOX', handle: '@NFLonFOX', category: 'highlights', embeddable: true, trustTier: 1, feedMode: 'uulf' },
  { id: 'nfl_on_cbs', channelId: 'UC7ZUfHFsuQcW7BkTHnXJtqw', name: 'NFL on CBS', handle: '@NFLonCBS', category: 'highlights', embeddable: true, trustTier: 1, feedMode: 'uulf' },
  { id: 'nfl_network', channelId: 'UC_1H9v258pXiyLDaW0R5exw', name: 'NFL Network', handle: '@NFLNetwork', category: 'highlights', embeddable: true, trustTier: 1, feedMode: 'uulf' },
  { id: 'all_22_films', channelId: 'UC7Dbn36zT6XjfBh9YDLmGIg', name: 'All_22_Films', handle: '@All_22_Films', category: 'film', embeddable: true, trustTier: 2, feedMode: 'uulf' },
  { id: 'jackson_krueger', channelId: 'UC9LrQByjJFCGqUgvylTiVLQ', name: 'Jackson Krueger Sports', handle: '@JacksonKruegerSports', category: 'film', embeddable: true, trustTier: 2, feedMode: 'uulf' },
  { id: 'kurt_warner_studyball', channelId: 'UCI9A2lRNGq52OUWgPtuYbIQ', name: "Kurt Warner's Study Ball", handle: '@kurtwarnerqbc', category: 'film', embeddable: true, trustTier: 1, feedMode: 'uulf' },
  { id: 'the_qb_school', channelId: 'UCGfxHp2yuimtLsFaq1r7aIQ', name: 'The QB School', handle: '@TheQBSchool', category: 'film', embeddable: true, trustTier: 1, feedMode: 'uulf' },
  { id: 'pff_official_yt', channelId: 'UCY-IDqcyz8tev_jmRboQRsg', name: 'Pro Football Focus', handle: '@ProFootballFocus', category: 'film', embeddable: true, trustTier: 1, feedMode: 'uulf' },
  { id: 'sumersports_yt', channelId: 'UCV2zhEdAxJqjQjY63TXzsrw', name: 'SumerSports', handle: '@SumerSports', category: 'film', embeddable: true, trustTier: 1, feedMode: 'uulf' },
  { id: 'bootleg_football', channelId: 'UCWSxLqyVmZ2b8LDNMucX3uw', name: 'Bootleg Football', handle: '@BootlegFootball', category: 'film', embeddable: true, trustTier: 2, feedMode: 'uulf' },
  { id: 'check_the_mic', channelId: 'UCD7ft3cvhVZmkED0FwwqADg', name: 'Check the Mic', handle: '@CheckTheMic', category: 'film', embeddable: true, trustTier: 2, feedMode: 'uulf' },
  { id: 'brett_kollmann', channelId: 'UCYzfVBuCfGz-oF3aOCGgOmw', name: 'Brett Kollmann', handle: '@BrettKollmann', category: 'film', embeddable: true, trustTier: 2, feedMode: 'all' },
  { id: 'alex_rollins', channelId: 'UCSnTko7TBHGlGlA7yvzQVpA', name: 'Alex Rollins', handle: '@AlexRollinsNFL', category: 'film', embeddable: true, trustTier: 2, feedMode: 'uulf' },
  { id: 'thinking_football', channelId: 'UCQOWfCDu3u1qdpjbautPKfA', name: 'Thinking Football', handle: '@ThinkingFootball', category: 'film', embeddable: true, trustTier: 2, feedMode: 'uulf' },
  { id: 'baldys_breakdowns', channelId: 'UCHdXqjAWwGqEGfC1a9319Mw', name: "Baldy's Breakdowns", handle: '@BaldysBreakdowns', category: 'film', embeddable: true, trustTier: 1, feedMode: 'uulf' }
]);

/**
 * Shared Stage-1 & Edge `/api/film-wire` National Free Scheme, Trench, PFF Grade & EPA Analytics RSS Feeds.
 * Polled ONCE per multi-team run (and 15-min edge-cached on the Worker) and strictly filtered for
 * zero paywalls, zero betting/fantasy spam, and zero cross-team leaks across all 32 NFL clubs.
 */
export const NATIONAL_FILM_ANALYTICS_RSS_FEEDS = Object.freeze([
  {
    id: 'matchquarters',
    name: 'MatchQuarters',
    author: 'Cody Alexander',
    handle: '@The_Coach_A',
    profileUrl: 'https://www.matchquarters.com',
    url: 'https://www.matchquarters.com/feed',
    category: 'film',
    trustTier: 1,
    checkSubstackPaywall: false,
    allowLeagueWideFilmOnly: true,
    allowDeepBodyTeamMatch: true,
    maxAgeDays: 14
  },
  {
    id: 'pff_news',
    name: 'PFF',
    author: 'Pro Football Focus',
    handle: '@PFF',
    profileUrl: 'https://www.pff.com/news',
    url: 'https://www.pff.com/feed',
    category: 'film',
    trustTier: 1,
    checkSubstackPaywall: false,
    allowLeagueWideFilmOnly: false,
    allowDeepBodyTeamMatch: true,
    maxAgeDays: 10
  },
  {
    id: 'unexpected_points',
    name: 'Unexpected Points',
    author: 'Kevin Cole',
    handle: '@KevinCole___',
    profileUrl: 'https://www.unexpectedpoints.com',
    url: 'https://unexpectedpoints.substack.com/feed',
    category: 'film',
    trustTier: 1,
    checkSubstackPaywall: true,
    allowLeagueWideFilmOnly: false,
    allowDeepBodyTeamMatch: true,
    maxAgeDays: 14
  },
  {
    id: 'coach_dan_casey',
    name: 'Coach Dan Casey',
    author: 'Coach Dan Casey',
    handle: '@CoachDanCasey',
    profileUrl: 'https://coachdancasey.substack.com',
    url: 'https://coachdancasey.substack.com/feed',
    category: 'film',
    trustTier: 2,
    checkSubstackPaywall: true,
    allowLeagueWideFilmOnly: false,
    allowDeepBodyTeamMatch: true,
    maxAgeDays: 14
  },
  {
    id: 'sharp_football',
    name: 'Sharp Football Analysis',
    author: 'Sharp Football Analysis',
    handle: '@SharpFBAnalysis',
    profileUrl: 'https://www.sharpfootballanalysis.com',
    url: 'https://www.sharpfootballanalysis.com/feed/',
    category: 'film',
    trustTier: 2,
    checkSubstackPaywall: false,
    allowLeagueWideFilmOnly: false,
    allowDeepBodyTeamMatch: true,
    strictAnalyticalOnly: true,
    maxAgeDays: 10
  }
]);

/**
 * Shared Stage-1 & Edge `/api/media-wire` National Free High-SNR NFL News, Transactions & Cap RSS Feeds.
 * Polled ONCE per 10-min window across all 32 teams and strictly gated against betting/fantasy/promo spam.
 */
export const NATIONAL_NEWS_ARTICLE_RSS_FEEDS = Object.freeze([
  {
    id: 'nbc_pft',
    name: 'NBC ProFootballTalk',
    author: 'ProFootballTalk',
    handle: '@ProFootballTalk',
    profileUrl: 'https://www.nbcsports.com/nfl/profootballtalk',
    url: 'https://www.nbcsports.com/nfl/profootballtalk.rss',
    trustTier: 1,
    maxAgeDays: 7,
    includeInStaticStage1: false
  },
  {
    id: 'nfl_trade_rumors',
    name: 'NFL Trade Rumors',
    author: 'NFL Trade Rumors',
    handle: '@nfltrade_rumors',
    profileUrl: 'https://nfltraderumors.co/',
    url: 'https://nfltraderumors.co/feed/',
    trustTier: 2,
    maxAgeDays: 7,
    includeInStaticStage1: false
  },
  {
    id: 'yahoo_nfl',
    name: 'Yahoo Sports NFL',
    author: 'Yahoo Sports NFL',
    handle: '@YahooSportsNFL',
    profileUrl: 'https://sports.yahoo.com/nfl/',
    url: 'https://sports.yahoo.com/nfl/rss/',
    trustTier: 1,
    allowedUrlPathPattern: '/nfl/(?:article|articles)/',
    blockedUrlPathPattern: '/(?:fantasy|betting|live)/',
    maxAgeDays: 7,
    includeInStaticStage1: true
  },
  {
    id: 'fox_sports_nfl',
    name: 'FOX Sports NFL',
    author: 'FOX Sports NFL',
    handle: '@NFLonFOX',
    profileUrl: 'https://www.foxsports.com/nfl',
    url: 'https://api.foxsports.com/v2/content/optimized-rss?partnerKey=MB0Wehpmuj2lUhuRhQaafhBjAJqaPU244mlTDK1i&size=30&tags=fs/nfl',
    trustTier: 1,
    allowedUrlPathPattern: '/stories/nfl/',
    blockedUrlPathPattern: '/(?:betting|odds|fantasy)/',
    maxAgeDays: 7,
    includeInStaticStage1: true
  },
  {
    id: 'cbs_sports_nfl',
    name: 'CBS Sports NFL',
    author: 'CBS Sports NFL',
    handle: '@NFLonCBS',
    profileUrl: 'https://www.cbssports.com/nfl/',
    url: 'https://www.cbssports.com/rss/headlines/nfl/',
    trustTier: 1,
    allowedUrlPathPattern: '/nfl/news/',
    blockedUrlPathPattern: '/(?:betting|prediction|fantasy)/',
    maxAgeDays: 7,
    includeInStaticStage1: true
  },
  {
    id: 'overthecap',
    name: 'OverTheCap',
    author: 'Jason Fitzgerald (OverTheCap)',
    handle: '@Jason_OTC',
    profileUrl: 'https://overthecap.com/',
    url: 'https://overthecap.com/feed',
    defaultCategory: 'roster',
    trustTier: 1,
    maxAgeDays: 21,
    includeInStaticStage1: true
  }
]);

/**
 * Verified Official YouTube Channels for ALL 32 NFL Clubs + Local All-22 Film Creators.
 * Every official club channel polls `UULF` (clean long-form highlights & Mic'd Up) PLUS
 * selectively gated `UUSH` Shorts (high-SNR locker-room / Mic'd Up / player moments, max 2/48h).
 */
export const TEAM_CURATED_YOUTUBE_CHANNELS_BY_ABBR = Object.freeze({
  ARI: [{ id: 'UCzNfiKcvNjLHljohEkO83Rg', name: 'Arizona Cardinals', handle: '@azcardinals', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  ATL: [{ id: 'UCzjCfV3LHyarKbdb-2ScGZg', name: 'Atlanta Falcons', handle: '@AtlantaFalcons', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  BAL: [{ id: 'UCbpj2JAUMb8G_oQQFPeGrhg', name: 'Baltimore Ravens', handle: '@BaltimoreRavens', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  BUF: [{ id: 'UCcEvCxUe2Sm5W6MliEUv0vg', name: 'Buffalo Bills', handle: '@buffalobills', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  CAR: [{ id: 'UC6vl4XAyO5mZLczhFC8MgpA', name: 'Carolina Panthers', handle: '@CarolinaPanthers', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  CHI: [{ id: 'UCP0Cdc6moLMyDJiO0s-yhbQ', name: 'Chicago Bears', handle: '@ChicagoBears', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  CIN: [{ id: 'UCnQUpSnJ39KsjZKbT0CprHQ', name: 'Cincinnati Bengals', handle: '@Bengals', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  CLE: [{ id: 'UCQQQO7Kdo0cu9iEb19qOoYA', name: 'Cleveland Browns', handle: '@browns', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  DAL: [{ id: 'UCC0BPKJxAyxjQoRTYbpW0FQ', name: 'Dallas Cowboys', handle: '@DallasCowboys', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  DEN: [{ id: 'UCDGdBexlDZA8T7hnweWWyow', name: 'Denver Broncos', handle: '@broncos', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  DET: [{ id: 'UCv5J06V-ESk5_1uriG65f3w', name: 'Detroit Lions', handle: '@detroitlionsnfl', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  GB:  [{ id: 'UCJtI-l6La0zniodFtSHYrBg', name: 'Green Bay Packers', handle: '@packers', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  HOU: [{ id: 'UCa_FcpOBe8G6VAR18RYS-aA', name: 'Houston Texans', handle: '@HoustonTexans', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  IND: [{ id: 'UCyYn26HPC4HIedifGnNbjBw', name: 'Indianapolis Colts', handle: '@colts', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  JAX: [{ id: 'UCsGacW6z0GedR-Wv45SBRZg', name: 'Jacksonville Jaguars', handle: '@jaguars', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  KC:  [{ id: 'UC-hXefb6XBFSubWz6Ezf_lA', name: 'Kansas City Chiefs', handle: '@KansasCityChiefs', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  LAC: [{ id: 'UCUyz_gEY_N-KBU4zjt2s-uQ', name: 'Los Angeles Chargers', handle: '@chargers', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  LAR: [{ id: 'UCyJ6yZdVUkBvt2vl4R03jcA', name: 'Los Angeles Rams', handle: '@LARams', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  LV:  [{ id: 'UC1es5fp8FEK1L0EgHjCvmtQ', name: 'Las Vegas Raiders', handle: '@raiders', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  MIA: [{ id: 'UCHUSfEzpSRkUUsRkk_aJwDw', name: 'Miami Dolphins', handle: '@MiamiDolphins', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  MIN: [{ id: 'UCcsw_KrB_wg5lQ5nXWR_LFA', name: 'Minnesota Vikings', handle: '@vikings', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  NE:  [{ id: 'UCMm_V8YjmnZRhToXIqDYDuw', name: 'New England Patriots', handle: '@patriots', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  NO:  [{ id: 'UCwuddf1JrodMlc5fYpVlrQA', name: 'New Orleans Saints', handle: '@NewOrleansSaints', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  NYG: [{ id: 'UCk2FqoG8dN5EAz5WU3A0D7A', name: 'New York Giants', handle: '@nygiants', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  NYJ: [{ id: 'UCROj9vBjc4ZW3AL4cd_BjHg', name: 'New York Jets', handle: '@nyjets', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  PHI: [{ id: 'UCaogx6OHpsGg0zuGRKsjbtQ', name: 'Philadelphia Eagles', handle: '@eagles', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  PIT: [{ id: 'UChaRXjMDs4ppKfnTPE6Z89w', name: 'Pittsburgh Steelers', handle: '@steelers', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  SEA: [{ id: 'UCzkFCRiMcOBeef8xcaqipmw', name: 'Seattle Seahawks', handle: '@seahawks', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  SF: [
    { id: 'UCeIOarQkwmGhimim9cDUTng', name: 'San Francisco 49ers', handle: '@49ers', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true },
    { id: 'UCt1LfHRE5eGiacPVtiaC10w', name: "Jonnydel's Football Academy", handle: '@jonnydels', category: 'film', embeddable: true, trustTier: 2 },
    { id: 'UC7gIEoJDYihnVc_7FkHARoA', name: '49ers Rush', handle: '@49ersRush', category: 'beat', embeddable: true, trustTier: 2 },
    { id: 'UCdn6zbhFQ7_vMLYfjSiLSYA', name: 'Gold Standard Network', handle: '@GoldStandardNetwork', category: 'beat', embeddable: true, trustTier: 2, includeSelectiveShorts: true },
    { id: 'UC_iZU1mCi72-18O-RRGwPCw', name: '95.7 The Game', handle: '@957TheGame', category: 'beat', embeddable: true, trustTier: 2, filterByTeam: true, filterRadioHotTakes: true, includeSelectiveShorts: true }
  ],
  TB:  [{ id: 'UC0Wwu7r1ybaaR09ANhudTzA', name: 'Tampa Bay Buccaneers', handle: '@buccaneers', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  TEN: [{ id: 'UCHBsqVkFraWvtNd1w0Qx4_g', name: 'Tennessee Titans', handle: '@titans', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }],
  WAS: [{ id: 'UC2a0ENbCZqIO5C1fWXGXZXA', name: 'Washington Commanders', handle: '@commanders', category: 'beat', embeddable: false, trustTier: 1, includeSelectiveShorts: true }]
});

/**
 * Canonical SB Nation club analysis blog registry for all 32 NFL clubs.
 * Ensures SB Nation `/rss/index.xml` is ALWAYS resolved even if `reportersData` is omitted.
 */
export const SB_NATION_BLOG_BY_ABBR = Object.freeze({
  ARI: { outletId: 'revenge_of_the_birds', outletName: 'Revenge of the Birds', baseUrl: 'https://www.revengeofthebirds.com' },
  ATL: { outletId: 'the_falcoholic', outletName: 'The Falcoholic', baseUrl: 'https://www.thefalcoholic.com' },
  BAL: { outletId: 'baltimore_beatdown', outletName: 'Baltimore Beatdown', baseUrl: 'https://www.baltimorebeatdown.com' },
  BUF: { outletId: 'buffalo_rumblings', outletName: 'Buffalo Rumblings', baseUrl: 'https://www.buffalorumblings.com' },
  CAR: { outletId: 'cat_scratch_reader', outletName: 'Cat Scratch Reader', baseUrl: 'https://www.catscratchreader.com' },
  CHI: { outletId: 'windy_city_gridiron', outletName: 'Windy City Gridiron', baseUrl: 'https://www.windycitygridiron.com' },
  CIN: { outletId: 'cincy_jungle', outletName: 'Cincy Jungle', baseUrl: 'https://www.cincyjungle.com' },
  CLE: { outletId: 'dawgs_by_nature', outletName: 'Dawgs By Nature', baseUrl: 'https://www.dawgsbynature.com' },
  DAL: { outletId: 'blogging_the_boys', outletName: 'Blogging The Boys', baseUrl: 'https://www.bloggingtheboys.com' },
  DEN: { outletId: 'mile_high_report', outletName: 'Mile High Report', baseUrl: 'https://www.milehighreport.com' },
  DET: { outletId: 'pride_of_detroit', outletName: 'Pride of Detroit', baseUrl: 'https://www.prideofdetroit.com' },
  GB: { outletId: 'acme_packing_company', outletName: 'Acme Packing Company', baseUrl: 'https://www.acmepackingcompany.com' },
  HOU: { outletId: 'battle_red_blog', outletName: 'Battle Red Blog', baseUrl: 'https://www.battleredblog.com' },
  IND: { outletId: 'stampede_blue', outletName: 'Stampede Blue', baseUrl: 'https://www.stampedeblue.com' },
  JAX: { outletId: 'big_cat_country', outletName: 'Big Cat Country', baseUrl: 'https://www.bigcatcountry.com' },
  KC: { outletId: 'arrowhead_pride', outletName: 'Arrowhead Pride', baseUrl: 'https://www.arrowheadpride.com' },
  LAC: { outletId: 'bolts_from_the_blue', outletName: 'Bolts From The Blue', baseUrl: 'https://www.boltsfromtheblue.com' },
  LAR: { outletId: 'turf_show_times', outletName: 'Turf Show Times', baseUrl: 'https://www.turfshowtimes.com' },
  LV: { outletId: 'silver_and_black_pride', outletName: 'Silver And Black Pride', baseUrl: 'https://www.silverandblackpride.com' },
  MIA: { outletId: 'the_phinsider', outletName: 'The Phinsider', baseUrl: 'https://www.thephinsider.com' },
  MIN: { outletId: 'daily_norseman', outletName: 'Daily Norseman', baseUrl: 'https://www.dailynorseman.com' },
  NE: { outletId: 'pats_pulpit', outletName: 'Pats Pulpit', baseUrl: 'https://www.patspulpit.com' },
  NO: { outletId: 'canal_street_chronicles', outletName: 'Canal Street Chronicles', baseUrl: 'https://www.canalstreetchronicles.com' },
  NYG: { outletId: 'big_blue_view', outletName: 'Big Blue View', baseUrl: 'https://www.bigblueview.com' },
  NYJ: { outletId: 'gang_green_nation', outletName: 'Gang Green Nation', baseUrl: 'https://www.ganggreennation.com' },
  PHI: { outletId: 'bleeding_green_nation', outletName: 'Bleeding Green Nation', baseUrl: 'https://www.bleedinggreennation.com' },
  PIT: { outletId: 'behind_the_steel_curtain', outletName: 'Behind The Steel Curtain', baseUrl: 'https://www.behindthesteelcurtain.com' },
  SEA: { outletId: 'field_gulls', outletName: 'Field Gulls', baseUrl: 'https://www.fieldgulls.com' },
  SF: { outletId: 'niners_nation', outletName: 'Niners Nation', baseUrl: 'https://www.ninersnation.com' },
  TB: { outletId: 'bucs_nation', outletName: 'Bucs Nation', baseUrl: 'https://www.bucsnation.com' },
  TEN: { outletId: 'music_city_miracles', outletName: 'Music City Miracles', baseUrl: 'https://www.musiccitymiracles.com' },
  WAS: { outletId: 'hogs_haven', outletName: 'Hogs Haven', baseUrl: 'https://www.hogshaven.com' }
});

const USA_TODAY_WIRE_DISPLAY_NAME_OVERRIDES = Object.freeze({
  SF: 'Niners Wire',
  TB: 'Bucs Wire'
});

/**
 * Resolves all high-SNR local beat RSS feeds for any of the 32 NFL clubs.
 * Ordering is intentional so Edge Worker slices always prioritize:
 *   1. SB Nation club analysis blog (`/rss/index.xml`, original film/analytics)
 *   2. USA Today NFL Wire (site-scoped Bing News RSS unwrapped to direct `*.usatoday.com` URLs)
 *   3. Regional high-SNR TV/radio/independent beat & All-22 analysis sites
 *   4. A to Z Sports per-team beat RSS (verified 32/32 active)
 */
export function resolveTeamBeatRssFeeds(team, reportersData = null) {
  const abbr = String(team?.abbr || '').toUpperCase();
  const feeds = [];
  const seenUrls = new Set();
  const push = f => {
    if (!f?.url || seenUrls.has(f.url)) return;
    seenUrls.add(f.url);
    feeds.push(f);
  };

  // 1. SB Nation team blog Atom RSS (direct `/rss/index.xml` avoids `/rss/current.xml` 301 redirect)
  const outlets = Array.isArray(reportersData?.outlets) ? reportersData.outlets : [];
  const sbNationOutlet = outlets.find(
    o =>
      o?.type === 'blog_analysis' &&
      /^https:\/\/(?:www\.)?[a-z0-9-]+\.com\/?$/i.test(String(o.url || '').trim())
  );
  const sbFallback = SB_NATION_BLOG_BY_ABBR[abbr];
  if (sbNationOutlet || sbFallback) {
    const base = String(sbNationOutlet?.url || sbFallback.baseUrl).trim().replace(/\/+$/, '');
    push({
      outletId: sbNationOutlet?.id || sbFallback.outletId,
      outletName: String(sbNationOutlet?.name || sbFallback.outletName).replace(/\s*\(SB Nation\)\s*$/i, '').trim(),
      url: `${base}/rss/index.xml`,
      trustTier: Number(sbNationOutlet?.tier) || 2,
      isOriginalAnalysis: true
    });
  }

  // 2. USA Today NFL Wire (all 32 teams via date-sorted Bing News site-scoped RSS, unwrapped to direct canonical URLs)
  const wireSlug = USA_TODAY_WIRE_SLUG_BY_ABBR[abbr];
  if (wireSlug) {
    const wireHost = `${wireSlug}.usatoday.com`;
    const wireDisplayName = USA_TODAY_WIRE_DISPLAY_NAME_OVERRIDES[abbr] || `${team?.nickname || abbr} Wire`;
    push({
      outletId: abbr === 'SF' ? 'niners_wire' : `${wireSlug}_rss`,
      outletName: wireDisplayName,
      url: buildBingNewsSiteRssUrl(wireHost, team?.nickname || ''),
      trustTier: 2,
      filterByTeam: true,
      isBingNewsFeed: true,
      expectedHostSuffix: wireHost
    });
  }

  // 3. Regional high-SNR TV/radio/independent beat & analysis RSS feeds
  for (const extra of EXTRA_TEAM_BEAT_RSS_BY_ABBR[abbr] || []) {
    push(extra);
  }

  // 4. A to Z Sports per-team beat RSS (verified 32/32 free WordPress RSS)
  const fullNameSlug = String(team?.fullName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  if (fullNameSlug) {
    push({
      outletId: `atoz_${abbr.toLowerCase()}`,
      outletName: 'A to Z Sports',
      url: `https://atozsports.com/nfl/${fullNameSlug}-news/feed/`,
      trustTier: 2
    });
  }

  return feeds;
}

const EXPLICIT_TZ_RE = /(?:[+-]\d{2}:?\d{2}|Z|\b(?:GMT|UTC|EST|EDT|CST|CDT|MST|MDT|PST|PDT)\b)\s*$/i;

function decodeBasicXmlEntities(str = '') {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#0*38;/g, '&')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

/**
 * Unwraps a Bing News RSS `apiclick.aspx?...&url=...` redirect link into its direct canonical
 * `https://` publisher URL, validating an optional expected hostname suffix.
 */
export function unwrapBingNewsLink(rawLink = '', expectedHostSuffix = '') {
  const s = decodeBasicXmlEntities(rawLink);
  if (!s) return '';
  let candidate = s;
  try {
    const parsed = new URL(s.startsWith('http://') ? `https://${s.slice(7)}` : s);
    if (/(?:^|\.)bing\.com$/i.test(parsed.hostname) && /\/news\/apiclick/i.test(parsed.pathname)) {
      const inner = parsed.searchParams.get('url');
      if (!inner) return '';
      candidate = inner.trim();
    }
  } catch {
    return '';
  }
  if (candidate.startsWith('http://')) candidate = `https://${candidate.slice(7)}`;
  if (!/^https:\/\//i.test(candidate)) return '';
  if (expectedHostSuffix) {
    try {
      const host = new URL(candidate).hostname.toLowerCase();
      const suffix = String(expectedHostSuffix).toLowerCase().replace(/^\.+/, '');
      if (host !== suffix && !host.endsWith(`.${suffix}`)) return '';
    } catch {
      return '';
    }
  }
  return candidate;
}

/**
 * Extracts the canonical direct `https://` article link from an RSS 2.0 `<item>` or Atom `<entry>`,
 * cleanly unwrapping Bing News RSS redirect URLs when `spec.isBingNewsFeed` is enabled.
 */
export function extractRssCanonicalLink(block = '', spec = null) {
  const raw =
    (block.match(/<link\b[^>]*\brel=["']alternate["'][^>]*\bhref=["']([^"']+)["']/i) || [])[1] ||
    (block.match(/<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']alternate["']/i) || [])[1] ||
    (block.match(/<link\b[^>]*\bhref=["']([^"']+)["']/i) || [])[1] ||
    (block.match(/<link\b[^>]*>([\s\S]*?)<\/link>/i) || [])[1] ||
    '';
  const decoded = decodeBasicXmlEntities(raw);
  if (!decoded) return '';
  if (spec?.isBingNewsFeed || /bing\.com\/news\/apiclick/i.test(decoded)) {
    return unwrapBingNewsLink(decoded, spec?.expectedHostSuffix || '');
  }
  const normalized = decoded.startsWith('http://') ? `https://${decoded.slice(7)}` : decoded;
  return /^https:\/\//i.test(normalized) ? normalized : '';
}

/**
 * Extracts the best publication timestamp string from an RSS/Atom entry.
 * Crucially prefers `<pubDate>` (RSS 2.0) and `<published>` (Atom) over pre-publish draft `<updated>`
 * timestamps (Vox Media / SB Nation WordPress VIP Atom feeds emit `<updated>` BEFORE `<published>`,
 * where scheduled morning posts carry the prior evening's draft save in `<updated>` — 2 to 17h stale!).
 * When both `<published>` and `<updated>` exist, returns whichever is newer (respecting genuine
 * post-publish updates while preventing pre-publish drafts from backdating articles).
 */
export function extractRssPubDateRaw(block = '') {
  const pubDate = decodeBasicXmlEntities((block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i) || [])[1] || '');
  if (pubDate) return pubDate;
  const published = decodeBasicXmlEntities((block.match(/<published[^>]*>([\s\S]*?)<\/published>/i) || [])[1] || '');
  const updated = decodeBasicXmlEntities((block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i) || [])[1] || '');
  if (published && updated) {
    const pubMs = Date.parse(published);
    const updMs = Date.parse(updated);
    if (Number.isFinite(pubMs) && Number.isFinite(updMs)) {
      return updMs > pubMs ? updated : published;
    }
    return published;
  }
  return published || updated || '';
}

const RSS_IMG_TRACKER_OR_ICON_RE =
  /(?:pixel|tracker|beacon|1x1|fb-og-image|gravatar|emoji|s\.w\.org\/images\/core|doubleclick|googlesyndication|scorecardresearch|feeds\.feedburner\.com\/~|\/avatars?\/|\/icons?\/|logo[_-]?small|favicon)/i;

/**
 * Upgrades Bing News `<News:Image>` URLs (`http://www.bing.com/th?id=...&pid=News`) to crisp HTTPS
 * 16:9 editorial thumbnails (`w=660&h=372&c=14`).
 */
export function normalizeBingNewsThumb(rawImg = '') {
  const s = decodeBasicXmlEntities(rawImg);
  if (!s) return '';
  let u = s.startsWith('http://') ? `https://${s.slice(7)}` : s;
  if (!/^https:\/\//i.test(u)) return '';
  if (/^https:\/\/(?:www\.)?bing\.com\/th\?/i.test(u) && !/[?&]w=\d+/i.test(u)) {
    u = `${u}&w=660&h=372&c=14`;
  }
  return u;
}

/**
 * Extracts a clean HTTPS editorial hero image URL from an RSS/Atom `<item>` or `<entry>`:
 *  1. `<media:content>` / `<media:thumbnail>` (excluding video streams)
 *  2. `<enclosure>` image URLs
 *  3. `<News:Image>` (Bing News RSS thumbnails, upgraded to HTTPS 660x372)
 *  4. First editorial `<img src="https://...">` inside `<content>` / `<content:encoded>` / `<description>`
 *     (restores Getty/USA Today/Imagn hero photos for ALL 32 SB Nation WordPress VIP Atom feeds!)
 */
export function extractRssHeroImageUrl(block = '') {
  const mediaTags = block.match(/<media:(?:content|thumbnail)\b[^>]*>/gi) || [];
  for (const tag of mediaTags) {
    if (/medium=["']video["']|type=["']video\//i.test(tag)) continue;
    const raw = (tag.match(/\burl=["']([^"']+)["']/i) || [])[1] || '';
    const u = decodeBasicXmlEntities(raw).replace(/^http:\/\//i, 'https://');
    if (/^https:\/\//i.test(u) && !/\.(?:mp4|m3u8|mov)(?:\?|$)/i.test(u) && !RSS_IMG_TRACKER_OR_ICON_RE.test(u)) {
      return u;
    }
  }

  const enc = (block.match(/<enclosure\b[^>]*\burl=["']([^"']+\.(?:jpg|jpeg|png|webp)[^"']*)["']/i) || [])[1] || '';
  if (enc) {
    const u = decodeBasicXmlEntities(enc).replace(/^http:\/\//i, 'https://');
    if (/^https:\/\//i.test(u) && !RSS_IMG_TRACKER_OR_ICON_RE.test(u)) return u;
  }

  const bingImg = (block.match(/<News:Image[^>]*>([\s\S]*?)<\/News:Image>/i) || [])[1] || '';
  if (bingImg) {
    const u = normalizeBingNewsThumb(bingImg);
    if (u && !RSS_IMG_TRACKER_OR_ICON_RE.test(u)) return u;
  }

  // Fallback: extract editorial hero `<img src="...">` embedded inside Atom `<content>` or RSS `<content:encoded>` / `<description>`
  const htmlBodies = [
    (block.match(/<content:encoded[^>]*>([\s\S]*?)<\/content:encoded>/i) || [])[1] || '',
    (block.match(/<content(?:\s[^>]*)?>([\s\S]*?)<\/content>/i) || [])[1] || '',
    (block.match(/<description[^>]*>([\s\S]*?)<\/description>/i) || [])[1] || ''
  ].filter(Boolean);
  for (const rawHtml of htmlBodies) {
    const html = decodeBasicXmlEntities(rawHtml);
    for (const m of html.matchAll(/<img\b[^>]*?\bsrc=["']([^"']+)["'][^>]*>/gi)) {
      const tag = m[0];
      const u = decodeBasicXmlEntities(m[1]).replace(/^http:\/\//i, 'https://');
      if (!/^https:\/\//i.test(u)) continue;
      if (RSS_IMG_TRACKER_OR_ICON_RE.test(u)) continue;
      if (/\b(?:width|height)=["']?(?:1|2|16|24|32)["']?(?:\s|\/|>)/i.test(tag)) continue;
      if (/\.(?:gif|svg)(?:\?|$)/i.test(u)) continue;
      return u;
    }
  }

  return '';
}

/**
 * Extracts the channel-level timezone offset/abbreviation (e.g. `-0800`, `-0500`, `PST`, `GMT`)
 * from an RSS/Atom XML header BEFORE the first `<item>` / `<entry>`.
 * Prevents NBC Sports Regional feeds (`nbcsportsbayarea.com`, `nbcsportsphiladelphia.com`,
 * `nbcsportsboston.com`, `nbcsportschicago.com`) — whose `<channel><pubDate>` carries `-0800`/`-0500`
 * while `<item><pubDate>` omits the timezone (`Sun, Dec 13 2026 06:28:03 PM`) — from being parsed
 * as UTC on Cloudflare Workers and shifted 5-8 hours into the past (before game kickoff!).
 */
export function extractRssChannelTzOffset(xml = '') {
  const raw = String(xml || '');
  if (!raw) return '';
  const firstEntryIdx = raw.search(/<(?:item|entry)\b/i);
  const header = firstEntryIdx > 0 ? raw.slice(0, firstEntryIdx) : raw.slice(0, 2000);
  const pubMatch = header.match(
    /<(?:pubDate|lastBuildDate|updated)[^>]*>[\s\S]*?([+-]\d{2}:?\d{2}|\b(?:GMT|UTC|EST|EDT|CST|CDT|MST|MDT|PST|PDT)\b)\s*(?:\]\]>)?\s*<\/(?:pubDate|lastBuildDate|updated)>/i
  );
  return pubMatch ? pubMatch[1].trim() : '';
}

/**
 * Parses an RSS/Atom `<pubDate>` string, inheriting `channelTzOffset` whenever the item date
 * lacks an explicit timezone suffix so local-time feeds parse accurately on UTC runtimes.
 */
export function parseRssPubDateMs(pubRaw = '', channelTzOffset = '', fallbackMs = NaN) {
  const s = String(pubRaw || '').trim();
  if (!s) return fallbackMs;
  if (channelTzOffset && !EXPLICIT_TZ_RE.test(s)) {
    const withTz = Date.parse(`${s} ${channelTzOffset}`);
    if (Number.isFinite(withTz)) return withTz;
  }
  const direct = Date.parse(s);
  return Number.isFinite(direct) ? direct : fallbackMs;
}
