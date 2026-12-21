/**
 * 49ers Beat Attribution, Reporter Trust-Tiering, First-Mover Injury Scoop & X Live Search Engine
 *
 * Deterministic, zero-dependency engine shared across browser live polling (`src/services/dataService.js`),
 * breaking/salience ranking (`src/engine/breakingClassifier.js`, `src/engine/antiFluffFilter.js`),
 * UI views, and server-side ingestion (`scripts/fetch-live-data.mjs`).
 *
 * Core Philosophy:
 * 1. Prioritize Tier-1 Trusted 49ers Beat Reporters & NFL Insiders for general coverage and corroborated stories.
 * 2. Consider ALL viable beat/sideline writers — elevating the FIRST viable writer to report an acute
 *    injury, warmup, practice, or in-game status update immediately to #1 ("First-Mover Injury Scoop"),
 *    then surfacing multi-reporter corroboration as Tier-1 confirmations arrive.
 * 3. Resolve X (`x.com`) handles & prose citations from real-time wire feeds (ESPN Player Wire, RotoWire,
 *    Official Transactions, Bluesky mirrors) so users always get X-first attribution and 1-tap X verification.
 */

import { getActiveTeamConfig, resolveTeamConfig } from '../config/teamRegistry.js';

export const TRUST_TIER_LABELS = {
  1: 'Tier 1 • Primary Trusted',
  2: 'Tier 2 • Verified Beat & Film',
  3: 'Tier 3 • Viable Column & Sideline'
};

export const BEAT_REPORTER_DIRECTORY = [
  // Tier 1: Official Podium + Primary Credentialed 49ers Beat + Top National Transaction Insiders
  { id: 'kyle_shanahan', name: 'Kyle Shanahan', handle: '@49ers', outletId: '49ers_official', outletName: '49ers Official', trustTier: 1, credibilityScore: 99, teamAbbr: 'SF' },
  { id: 'john_lynch', name: 'John Lynch', handle: '@JohnLynch49ers', outletId: '49ers_official', outletName: '49ers Official', trustTier: 1, credibilityScore: 97, teamAbbr: 'SF' },
  { id: '49ers_news', name: 'San Francisco 49ers Official', handle: '@49ers', outletId: '49ers_official', outletName: '49ers.com Official', trustTier: 1, credibilityScore: 98, teamAbbr: 'SF' },
  { id: 'brianna_jeannel', name: 'Briana Jeannel', handle: '@BrianaJeannel', outletId: '49ers_official', outletName: '49ers.com', trustTier: 1, credibilityScore: 95, aliases: ['brianna jeannel', 'brooke evans'], teamAbbr: 'SF' },
  { id: 'matt_maiocco', name: 'Matt Maiocco', handle: '@MaioccoNBCS', outletId: 'nbcsba', outletName: 'NBC Sports Bay Area', trustTier: 1, credibilityScore: 98, teamAbbr: 'SF' },
  { id: 'nick_wagoner', name: 'Nick Wagoner', handle: '@nwagoner', outletId: 'espn', outletName: 'ESPN 49ers Beat', trustTier: 1, credibilityScore: 98, teamAbbr: 'SF' },
  { id: 'matt_barrows', name: 'Matt Barrows', handle: '@mattbarrows', outletId: 'athletic', outletName: 'The Athletic', trustTier: 1, credibilityScore: 98, teamAbbr: 'SF' },
  { id: 'david_lombardi', name: 'David Lombardi', handle: '@LombardiHimself', outletId: 'sf_standard', outletName: 'The SF Standard', trustTier: 1, credibilityScore: 95, teamAbbr: 'SF' },
  { id: 'jennifer_lee_chan', name: 'Jennifer Lee Chan', handle: '@jenniferleechan', outletId: 'nbcsba', outletName: 'NBC Sports Bay Area', trustTier: 1, credibilityScore: 95, teamAbbr: 'SF' },
  { id: 'eric_branch', name: 'Eric Branch', handle: '@Eric_Branch', outletId: 'sf_chronicle', outletName: 'SF Chronicle', trustTier: 1, credibilityScore: 95, teamAbbr: 'SF' },
  { id: 'cam_inman', name: 'Cam Inman', handle: '@CamInman', outletId: 'bay_area_news', outletName: 'Bay Area News Group', trustTier: 1, credibilityScore: 95, teamAbbr: 'SF' },
  { id: 'adam_schefter', name: 'Adam Schefter', handle: '@AdamSchefter', outletId: 'espn', outletName: 'ESPN NFL Insider', trustTier: 1, credibilityScore: 99 },
  { id: 'ian_rapoport', name: 'Ian Rapoport', handle: '@RapSheet', outletId: 'nfl_network', outletName: 'NFL Network', trustTier: 1, credibilityScore: 98 },
  { id: 'tom_pelissero', name: 'Tom Pelissero', handle: '@TomPelissero', outletId: 'nfl_network', outletName: 'NFL Network', trustTier: 1, credibilityScore: 97 },
  { id: 'mike_garafolo', name: 'Mike Garafolo', handle: '@MikeGarafolo', outletId: 'nfl_network', outletName: 'NFL Network', trustTier: 1, credibilityScore: 96 },

  // Tier 2: Verified Beat Reporters, National Reporters, Cap & All-22 Film Analysts
  { id: 'harrison_rich', name: 'Harrison Rich', handle: '@harrisonrich_', outletId: 'sf_chronicle', outletName: 'San Francisco Chronicle', trustTier: 2, credibilityScore: 88, teamAbbr: 'SF' },
  { id: 'matt_lively', name: 'Matt Lively', handle: '@mattblively', outletId: 'knbr_radio', outletName: 'CBS News Bay Area (KPIX)', trustTier: 2, credibilityScore: 90, teamAbbr: 'SF' },
  { id: 'chris_biderman', name: 'Chris Biderman', handle: '@ChrisBiderman', outletId: 'youtube_film', outletName: 'Candlestick Chronicles', trustTier: 2, credibilityScore: 90, teamAbbr: 'SF' },
  { id: 'dianna_russini', name: 'Dianna Russini', handle: '@DMRussini', outletId: 'nfl_network', outletName: 'The Russini Report', trustTier: 2, credibilityScore: 94 },
  { id: 'albert_breer', name: 'Albert Breer', handle: '@AlbertBreer', outletId: 'nfl_network', outletName: 'MMQB / SI', trustTier: 2, credibilityScore: 92 },
  { id: 'field_yates', name: 'Field Yates', handle: '@FieldYates', outletId: 'espn', outletName: 'ESPN NFL', trustTier: 2, credibilityScore: 92 },
  { id: 'jeremy_fowler', name: 'Jeremy Fowler', handle: '@JFowlerESPN', outletId: 'espn', outletName: 'ESPN NFL', trustTier: 2, credibilityScore: 91 },
  { id: 'jordan_schultz', name: 'Jordan Schultz', handle: '@Schultz_Report', outletId: 'nfl_network', outletName: 'NFL Insider', trustTier: 2, credibilityScore: 88 },
  { id: 'aaron_wilson', name: 'Aaron Wilson', handle: '@AaronWilson_NFL', outletId: 'nfl_network', outletName: 'KPRC 2 NFL', trustTier: 2, credibilityScore: 90 },
  { id: 'vic_tafur', name: 'Vic Tafur', handle: '@VicTafur', outletId: 'athletic', outletName: 'The Athletic', trustTier: 2, credibilityScore: 89, teamAbbr: 'SF' },
  { id: 'tim_kawakami', name: 'Tim Kawakami', handle: '@timkawakami', outletId: 'sf_standard', outletName: 'The SF Standard', trustTier: 2, credibilityScore: 89, teamAbbr: 'SF' },
  { id: 'tim_ryan', name: 'Tim Ryan', handle: '@TimRyan99', outletId: 'knbr_radio', outletName: 'KNBR / 49ers Radio', trustTier: 2, credibilityScore: 93, handleAliases: ['@TimRyan49ers'], teamAbbr: 'SF' },
  { id: 'greg_papa', name: 'Greg Papa', handle: '', outletId: 'knbr_radio', outletName: 'KNBR / 49ers Radio', trustTier: 2, credibilityScore: 88, profileUrl: 'https://www.knbr.com/49ers/', teamAbbr: 'SF' },
  { id: 'guy_haberman', name: 'Guy Haberman', handle: '@GuyHaberman', outletId: 'youtube_film', outletName: 'Haberman & Middlekauff', trustTier: 2, credibilityScore: 91, teamAbbr: 'SF' },
  { id: 'rob_guerrera', name: 'Rob "Stats" Guerrera', handle: '@StatsOnFire', outletId: 'youtube_film', outletName: 'The Gold Standard', trustTier: 2, credibilityScore: 90, aliases: ['rob guerrera'], teamAbbr: 'SF' },
  { id: 'john_chapman', name: 'John Chapman', handle: '@JL_Chapman', outletId: 'youtube_film', outletName: '49ers Rush', trustTier: 2, credibilityScore: 90, teamAbbr: 'SF' },
  { id: 'brian_peacock', name: 'Brian Peacock', handle: '@BDPeacock', outletId: 'youtube_film', outletName: 'Locked On 49ers', trustTier: 2, credibilityScore: 90, teamAbbr: 'SF' },
  { id: 'eric_crocker', name: 'Eric Crocker', handle: '@Crocky209', outletId: 'youtube_film', outletName: 'Locked On 49ers', trustTier: 2, credibilityScore: 91, handleAliases: ['@eric_crocker'], teamAbbr: 'SF' },
  { id: 'jonnydel', name: "Jonnydel's Football Academy", handle: '@jonnydels', outletId: 'youtube_film', outletName: "Jonnydel's FA", category: 'film', trustTier: 2, credibilityScore: 93, aliases: ['jonnydel'], handleAliases: ['@SulligentHUB', '@jonnydelsfa'], teamAbbr: 'SF' },
  { id: 'brady_grustas', name: 'Brady Grustas', handle: '@GrustasBrady', outletId: 'youtube_film', outletName: '49ers Film Clips', category: 'film', trustTier: 2, credibilityScore: 87, teamAbbr: 'SF' },
  { id: 'brian_baldinger', name: 'Brian Baldinger', handle: '@BaldyNFL', outletId: 'national_film', outletName: "Baldy's Breakdowns", category: 'film_analyst', scope: 'national', trustTier: 1, credibilityScore: 95, aliases: ['baldy', "baldy's breakdowns"] },
  { id: 'brandon_thorn', name: 'Brandon Thorn', handle: '@BrandonThornNFL', outletId: 'national_film', outletName: 'Trench Warfare', category: 'film_analyst', scope: 'national', trustTier: 1, credibilityScore: 94, aliases: ['trench warfare'] },
  { id: 'ted_nguyen', name: 'Ted Nguyen', handle: '@FB_FilmAnalysis', outletId: 'national_film', outletName: 'The Athletic Film', category: 'film_analyst', scope: 'national', trustTier: 1, credibilityScore: 94 },
  { id: 'tej_seth', name: 'Tej Seth', handle: '@tejfbanalytics', outletId: 'national_film', outletName: 'SumerSports Analytics', category: 'analytics', scope: 'national', trustTier: 2, credibilityScore: 91 },
  { id: 'sumersports', name: 'SumerSports', handle: '@SumerSports', outletId: 'national_film', outletName: 'SumerSports', category: 'analytics', scope: 'national', trustTier: 2, credibilityScore: 91 },
  { id: 'timo_riske', name: 'Timo Riske', handle: '@PFF_Moo', outletId: 'national_film', outletName: 'PFF Analytics', category: 'analytics', scope: 'national', trustTier: 2, credibilityScore: 90 },
  { id: 'derrik_klassen', name: 'Derrik Klassen', handle: '@QBKlass', outletId: 'national_film', outletName: 'All-22 Film', category: 'film_analyst', scope: 'national', trustTier: 2, credibilityScore: 91 },
  { id: 'dan_orlovsky', name: 'Dan Orlovsky', handle: '@danorlovsky7', outletId: 'espn', outletName: 'ESPN NFL Film', category: 'film_analyst', scope: 'national', trustTier: 2, credibilityScore: 90 },
  { id: 'kurt_warner', name: 'Kurt Warner', handle: '@kurt13warner', outletId: 'national_film', outletName: 'QB Confidential', category: 'film_analyst', scope: 'national', trustTier: 1, credibilityScore: 93, aliases: ['qb confidential'] },
  { id: 'cris_collinsworth', name: 'Cris Collinsworth', handle: '@CollinsworthPFF', outletId: 'national_film', outletName: 'PFF', category: 'analytics', scope: 'national', trustTier: 2, credibilityScore: 91, aliases: ['collinsworth'] },
  { id: 'judah_fortgang', name: 'Judah Fortgang', handle: '@throwthedamball', outletId: 'national_film', outletName: 'PFF Analytics', category: 'analytics', scope: 'national', trustTier: 2, credibilityScore: 91, aliases: ['jrfortgang', 'judah fortgang (pff)'] },
  { id: 'george_hatzadony', name: 'George Hatzadony', handle: '@ghatz_28', outletId: 'national_film', outletName: 'Statyx NFL', category: 'analytics', scope: 'national', trustTier: 2, credibilityScore: 88, aliases: ['statyx'] },
  { id: 'nate_tice', name: 'Nate Tice', handle: '@Nate_Tice', outletId: 'national_film', outletName: 'Yahoo Sports NFL', category: 'film_analyst', scope: 'national', trustTier: 1, credibilityScore: 93 },
  { id: 'ben_baldwin', name: 'Ben Baldwin', handle: '@benbbaldwin', outletId: 'national_film', outletName: 'rbsdm / NFL Analytics', category: 'analytics', scope: 'national', trustTier: 2, credibilityScore: 91 },
  { id: 'seth_walder', name: 'Seth Walder', handle: '@SethWalder', outletId: 'espn', outletName: 'ESPN Analytics', category: 'analytics', scope: 'national', trustTier: 2, credibilityScore: 91 },
  { id: 'pff_official', name: 'PFF', handle: '@PFF', outletId: 'national_film', outletName: 'PFF', category: 'analytics', scope: 'national', trustTier: 2, credibilityScore: 90, aliases: ['pro football focus'] },
  { id: 'next_gen_stats', name: 'Next Gen Stats', handle: '@NextGenStats', outletId: 'nfl_network', outletName: 'NFL Next Gen Stats', category: 'analytics', scope: 'national', trustTier: 1, credibilityScore: 93 },
  { id: 'football_insights', name: 'Football Insights', handle: '@fball_insights', outletId: 'national_film', outletName: 'Football Insights', category: 'analytics', scope: 'national', trustTier: 2, credibilityScore: 88 },
  { id: 'jt_osullivan', name: "JT O'Sullivan", handle: '@theqbschool', outletId: 'youtube_film', outletName: 'The QB School', category: 'film_analyst', scope: 'national', trustTier: 2, credibilityScore: 92, aliases: ['the qb school', 'qb school'], handleAliases: ['@jt_osullivan'] },
  { id: 'chase_daniel', name: 'Chase Daniel', handle: '@ChaseDaniel', outletId: 'youtube_film', outletName: 'Chase Daniel Film', category: 'film_analyst', scope: 'national', trustTier: 2, credibilityScore: 90, aliases: ["chase daniel and bussin' with the boys"] },
  { id: 'alex_rollins', name: 'Alex Rollins', handle: '@AlexRollinsNFL', outletId: 'youtube_film', outletName: 'Alex Rollins NFL', category: 'film_analyst', scope: 'national', trustTier: 2, credibilityScore: 91, aliases: ['alex rollins nfl'] },
  { id: 'mike_florio', name: 'ProFootballTalk', handle: '@ProFootballTalk', outletId: 'nfl_network', outletName: 'NBC ProFootballTalk', trustTier: 2, credibilityScore: 88, aliases: ['mike florio', 'pft'] },
  { id: 'jeff_deeney', name: 'Jeff Deeney', handle: '@PFF_Jeff', outletId: 'youtube_film', outletName: '49ers Analytics', trustTier: 2, credibilityScore: 89, teamAbbr: 'SF' },
  { id: 'brad_graham', name: 'Brad Graham', handle: '@Graham_SFN', outletId: 'youtube_film', outletName: 'TheSFNiners', trustTier: 2, credibilityScore: 88, handleAliases: ['@TheSFNiners'], teamAbbr: 'SF' },
  { id: 'al_sacco', name: 'Al Sacco', handle: '@AlSacco49', outletId: '49ers_webzone', outletName: '49ers Webzone', trustTier: 2, credibilityScore: 85, teamAbbr: 'SF' },
  { id: 'kyle_posey', name: 'Kyle Posey', handle: '@KP_Show', outletId: 'niners_nation', outletName: 'Niners Nation', trustTier: 2, credibilityScore: 89, teamAbbr: 'SF' },
  { id: 'rohan_chakravarthi', name: 'Rohan Chakravarthi', handle: '@RohanChakrav', outletId: 'niners_nation', outletName: 'Niners Nation', trustTier: 2, credibilityScore: 84, teamAbbr: 'SF' },
  { id: 'akash_anavarathan', name: 'Akash Anavarathan', handle: '@akashanav', outletId: 'youtube_film', outletName: '49ers Analytics', trustTier: 2, credibilityScore: 87, teamAbbr: 'SF' },
  { id: 'steph_sanchez', name: 'Steph Sanchez', handle: '@Steph49K', outletId: 'youtube_film', outletName: '49ers Know It All', trustTier: 2, credibilityScore: 84, teamAbbr: 'SF' },
  { id: 'jason_aponte', name: 'Jason Aponte', handle: '@JasonAponte2103', outletId: 'youtube_film', outletName: 'Sprint Right Option', trustTier: 2, credibilityScore: 84, teamAbbr: 'SF' },
  { id: 'vish_kumaran', name: 'Vish Kumaran', handle: '@VishKumaran', outletId: 'niners_nation', outletName: 'Niners Nation', trustTier: 2, credibilityScore: 84, teamAbbr: 'SF' },
  { id: 'mina_kimes', name: 'Mina Kimes', handle: '@minakimes', outletId: 'espn', outletName: 'ESPN NFL', trustTier: 2, credibilityScore: 93 },
  { id: 'ben_solak', name: 'Ben Solak', handle: '@BenjaminSolak', outletId: 'espn', outletName: 'ESPN NFL', trustTier: 2, credibilityScore: 91 },
  { id: 'brett_kollmann', name: 'Brett Kollmann', handle: '@BrettKollmann', outletId: 'youtube_film', outletName: 'The Film Room', trustTier: 2, credibilityScore: 89 },

  // Tier 3: Viable Columnists, Camp & Sideline Observers (lower weight on opinion, full First-Mover elevation on acute injury observations)
  { id: 'dieter_kurtenbach', name: 'Dieter Kurtenbach', handle: '@dieter', outletId: 'bay_area_news', outletName: 'Bay Area News Group', trustTier: 3, credibilityScore: 80, handleAliases: ['@dkurtenbach'], teamAbbr: 'SF' },
  { id: 'larry_krueger', name: 'Larry Krueger', handle: '@sportslarryk', outletId: 'youtube_film', outletName: 'The Krueg Show', trustTier: 3, credibilityScore: 78, handleAliases: ['@sportslarryknbr'], teamAbbr: 'SF' },
  { id: 'grant_cohn', name: 'Grant Cohn', handle: '@grantcohn', outletId: 'youtube_film', outletName: '49ers On SI', trustTier: 3, credibilityScore: 76, teamAbbr: 'SF' },
  { id: 'sam_warren', name: 'Sam Warren', handle: '@samwarren83', outletId: 'athletic', outletName: 'The Athletic', trustTier: 2, credibilityScore: 91, teamAbbr: 'SF' },
  { id: 'noah_furtado', name: 'Noah Furtado', handle: '@bynoahfurtado', outletId: 'athletic', outletName: 'The Athletic', trustTier: 2, credibilityScore: 91, handleAliases: ['@_noahfurtado'], teamAbbr: 'SF' },
  { id: 'dane_brugler', name: 'Dane Brugler', handle: '@dpbrugler', outletId: 'athletic', outletName: 'The Athletic Draft', trustTier: 1, credibilityScore: 95 },
  { id: 'mel_kiper', name: 'Mel Kiper Jr.', aliases: ['Mel Kiper'], handle: '@MelKiperESPN', outletId: 'espn', outletName: 'ESPN NFL Draft', trustTier: 2, credibilityScore: 88 },
  { id: 'daniel_jeremiah', name: 'Daniel Jeremiah', handle: '@MoveTheSticks', outletId: 'nfl_network', outletName: 'NFL Network', trustTier: 1, credibilityScore: 95 },
  { id: 'lance_zierlein', name: 'Lance Zierlein', handle: '@LanceZierlein', outletId: 'nfl_network', outletName: 'NFL.com Draft', trustTier: 1, credibilityScore: 93 },
  { id: 'todd_archer', name: 'Todd Archer', handle: '@toddarcher', outletId: 'espn', outletName: 'ESPN', trustTier: 1, credibilityScore: 93, teamAbbr: 'DAL' },
  { id: 'jon_machota', name: 'Jon Machota', handle: '@jonmachota', outletId: 'athletic', outletName: 'The Athletic', trustTier: 2, credibilityScore: 91, teamAbbr: 'DAL' },
  { id: 'calvin_watkins', name: 'Calvin Watkins', handle: '@calvinwatkins', outletId: 'national_nfl', outletName: 'Dallas Morning News', trustTier: 2, credibilityScore: 89, teamAbbr: 'DAL' },
  { id: 'tommy_yarrish', name: 'Tommy Yarrish', handle: '@tommy_yarrish', outletId: 'national_nfl', outletName: 'DallasCowboys.com', trustTier: 2, credibilityScore: 89, teamAbbr: 'DAL' },
  { id: 'patrik_walker', name: 'Patrik Walker', handle: '@VoiceOfTheStar', outletId: 'national_nfl', outletName: 'DallasCowboys.com', trustTier: 2, credibilityScore: 89, teamAbbr: 'DAL' },
  { id: 'brady_henderson', name: 'Brady Henderson', handle: '@BradyHenderson', outletId: 'espn', outletName: 'ESPN', trustTier: 1, credibilityScore: 92, teamAbbr: 'SEA' },
  { id: 'gregg_bell', name: 'Gregg Bell', handle: '@gbellseattle', outletId: 'national_nfl', outletName: 'Tacoma News Tribune', trustTier: 2, credibilityScore: 90, teamAbbr: 'SEA' },
  { id: 'bob_condotta', name: 'Bob Condotta', handle: '@bcondotta', outletId: 'national_nfl', outletName: 'Seattle Times', trustTier: 2, credibilityScore: 90, teamAbbr: 'SEA' },
  { id: 'michael_shawn_dugar', name: 'Michael-Shawn Dugar', handle: '@MikeDugar', outletId: 'athletic', outletName: 'The Athletic', trustTier: 2, credibilityScore: 90, teamAbbr: 'SEA' },
  { id: 'jourdan_rodrigue', name: 'Jourdan Rodrigue', handle: '@JourdanRodrigue', outletId: 'athletic', outletName: 'The Athletic', trustTier: 1, credibilityScore: 94, scope: 'national' },
  { id: 'sarah_barshop', name: 'Sarah Barshop', handle: '@sarahbarshop', outletId: 'espn', outletName: 'ESPN', trustTier: 2, credibilityScore: 90, teamAbbr: 'LAR' },
  { id: 'gary_klein', name: 'Gary Klein', handle: '@LATimesklein', outletId: 'national_nfl', outletName: 'Los Angeles Times', trustTier: 2, credibilityScore: 90, teamAbbr: 'LAR' },
  { id: 'stu_jackson', name: 'Stu Jackson', handle: '@StuJRams', outletId: 'national_nfl', outletName: 'TheRams.com', trustTier: 2, credibilityScore: 89, teamAbbr: 'LAR' },
  { id: 'josh_weinfuss', name: 'Josh Weinfuss', handle: '@joshweinfuss', outletId: 'espn', outletName: 'ESPN', trustTier: 2, credibilityScore: 89, teamAbbr: 'ARI' },
  { id: 'darren_urban', name: 'Darren Urban', handle: '@Cardschatter', outletId: 'national_nfl', outletName: 'AZCardinals.com', trustTier: 2, credibilityScore: 89, teamAbbr: 'ARI' },
  { id: 'tyler_drake', name: 'Tyler Drake', handle: '@Tdrake4sports', outletId: 'national_nfl', outletName: 'Arizona Sports', trustTier: 2, credibilityScore: 88, teamAbbr: 'ARI' },
  { id: 'tashan_reed', name: 'Tashan Reed', handle: '@tashanreed', outletId: 'national_nfl', outletName: 'Washington Post', trustTier: 2, credibilityScore: 90, teamAbbr: 'WAS' },
  { id: 'vinny_bonsignore', name: 'Vinny Bonsignore', handle: '@VinnyBonsignore', outletId: 'national_nfl', outletName: 'Las Vegas Review-Journal', trustTier: 2, credibilityScore: 89, teamAbbr: 'LV' },
  { id: 'paul_gutierrez', name: 'Paul Gutierrez', handle: '@PGutierrezESPN', outletId: 'national_nfl', outletName: 'Raiders.com', trustTier: 2, credibilityScore: 89, teamAbbr: 'LV' },
  { id: 'rob_demovsky', name: 'Rob Demovsky', handle: '@RobDemovsky', outletId: 'espn', outletName: 'ESPN', trustTier: 2, credibilityScore: 90, teamAbbr: 'GB' },
  { id: 'matt_schneidman', name: 'Matt Schneidman', handle: '@mattschneidman', outletId: 'athletic', outletName: 'The Athletic', trustTier: 2, credibilityScore: 90, teamAbbr: 'GB' },
  { id: 'courtney_cronin', name: 'Courtney Cronin', handle: '@CourtneyRCronin', outletId: 'espn', outletName: 'ESPN', trustTier: 2, credibilityScore: 91, teamAbbr: 'CHI' },
  { id: 'colton_pouncy', name: 'Colton Pouncy', handle: '@colton_pouncy', outletId: 'athletic', outletName: 'The Athletic', trustTier: 2, credibilityScore: 90, teamAbbr: 'DET' },
  { id: 'john_keim', name: 'John Keim', handle: '@john_keim', outletId: 'espn', outletName: 'ESPN', trustTier: 1, credibilityScore: 92, teamAbbr: 'WAS' },
  { id: 'nicki_jhabvala', name: 'Nicki Jhabvala', handle: '@NickiJhabvala', outletId: 'athletic', outletName: 'The Athletic', trustTier: 2, credibilityScore: 90, teamAbbr: 'WAS' },
  { id: 'jeff_legwold', name: 'Jeff Legwold', handle: '@Jeff_Legwold', outletId: 'espn', outletName: 'ESPN', trustTier: 2, credibilityScore: 90, teamAbbr: 'DEN' },
  { id: 'marc_raimondi', name: 'Marc Raimondi', handle: '@marcraimondi', outletId: 'espn', outletName: 'ESPN', trustTier: 2, credibilityScore: 89, teamAbbr: 'ATL' },
  { id: 'marcel_louis_jacques', name: 'Marcel Louis-Jacques', handle: '@Marcel_LJ', outletId: 'espn', outletName: 'ESPN', trustTier: 2, credibilityScore: 90, teamAbbr: 'MIA' }
];

const BY_ID = new Map();
const BY_LOWER_NAME = new Map();
const BY_LOWER_HANDLE = new Map();
const UNIQUE_SURNAME_MAP = new Map();

const AMBIGUOUS_SURNAMES = new Set([
  'williams', 'wilson', 'warren', 'ryan', 'sanchez', 'graham', 'chan', 'branch', 'cohn',
  'warner', 'jackson', 'walker', 'watkins', 'henderson', 'drake', 'fowler', 'schultz',
  'daniel', 'urban', 'yates', 'posey', 'smith', 'brown', 'johnson', 'jones', 'davis',
  'miller', 'moore', 'taylor', 'morris', 'campbell', 'allen', 'clark', 'hill', 'king',
  'green', 'white', 'black', 'thomas', 'martin', 'harris', 'lewis', 'robinson', 'wright'
]);

(function indexDirectory() {
  const surnameCounts = new Map();
  for (const entry of BEAT_REPORTER_DIRECTORY) {
    const cleanHandle = String(entry.handle || '').replace(/^@/, '');
    const enriched = {
      ...entry,
      xUrl: cleanHandle ? `https://x.com/${cleanHandle}` : null,
      profileUrl: entry.profileUrl || (cleanHandle ? `https://x.com/${cleanHandle}` : null),
      trustTierLabel: TRUST_TIER_LABELS[entry.trustTier] || TRUST_TIER_LABELS[2]
    };
    BY_ID.set(enriched.id, enriched);
    BY_LOWER_NAME.set(enriched.name.toLowerCase(), enriched);
    if (cleanHandle) {
      BY_LOWER_HANDLE.set(cleanHandle.toLowerCase(), enriched);
    }
    for (const hal of enriched.handleAliases || []) {
      const cleanAlias = String(hal || '').replace(/^@/, '').trim().toLowerCase();
      if (cleanAlias && !BY_LOWER_HANDLE.has(cleanAlias)) {
        BY_LOWER_HANDLE.set(cleanAlias, enriched);
      }
    }
    for (const al of enriched.aliases || []) {
      BY_LOWER_NAME.set(String(al).toLowerCase(), enriched);
    }
    const parts = enriched.name.trim().split(/\s+/);
    const surname = (parts[parts.length - 1] || '').toLowerCase().replace(/[^a-z]/g, '');
    if (surname.length >= 5) {
      surnameCounts.set(surname, (surnameCounts.get(surname) || 0) + 1);
    }
  }
  for (const entry of BY_ID.values()) {
    const parts = entry.name.trim().split(/\s+/);
    const surname = (parts[parts.length - 1] || '').toLowerCase().replace(/[^a-z]/g, '');
    if (surname.length >= 5 && surnameCounts.get(surname) === 1 && !AMBIGUOUS_SURNAMES.has(surname)) {
      UNIQUE_SURNAME_MAP.set(surname, entry);
    }
  }
})();

let ACTIVE_TEAM_CONTEXT = null;

function registerReporterEntry(entry, outletNameById = null) {
  if (!entry || !entry.id || !entry.name) return;
  const existing = BY_ID.get(entry.id) || null;
  const rawHandle = entry.handle || existing?.handle || '';
  const cleanHandle = rawHandle
    ? rawHandle.startsWith('@')
      ? rawHandle
      : `@${rawHandle}`
    : null;
  const trustTier = Number(entry.trustTier) || existing?.trustTier || 2;
  const rawOutletName =
    entry.outletName ||
    existing?.outletName ||
    (outletNameById && entry.outletId ? outletNameById.get(entry.outletId) : '') ||
    '';
  const resolvedOutletName = rawOutletName
    ? String(rawOutletName).replace(/\s*\(Public Beat Wire\)\s*$/i, '').trim()
    : undefined;
  const resolvedCredibility =
    Number(entry.credibilityScore) ||
    existing?.credibilityScore ||
    Number(entry.baseScore) ||
    (trustTier === 1 ? 95 : trustTier === 2 ? 89 : 82);
  const mergedAliases = [
    ...new Set([...(existing?.aliases || []), ...(entry.aliases || [])].filter(Boolean))
  ];
  const mergedHandleAliases = [
    ...new Set([...(existing?.handleAliases || []), ...(entry.handleAliases || [])].filter(Boolean))
  ];
  const isPodium = Boolean(
    entry.isPodiumSubject || existing?.isPodiumSubject || PODIUM_SUBJECT_IDS.has(entry.id)
  );
  const enriched = {
    ...(existing || {}),
    ...entry,
    handle: cleanHandle,
    trustTier,
    trustTierLabel: TRUST_TIER_LABELS[trustTier] || existing?.trustTierLabel || TRUST_TIER_LABELS[2],
    outletName: resolvedOutletName,
    credibilityScore: resolvedCredibility,
    aliases: mergedAliases.length > 0 ? mergedAliases : undefined,
    handleAliases: mergedHandleAliases.length > 0 ? mergedHandleAliases : undefined,
    isPodiumSubject: isPodium || undefined,
    xUrl:
      entry.xUrl ||
      existing?.xUrl ||
      (cleanHandle ? `https://x.com/${cleanHandle.replace(/^@/, '')}` : null),
    profileUrl:
      entry.profileUrl ||
      existing?.profileUrl ||
      entry.xUrl ||
      (cleanHandle ? `https://x.com/${cleanHandle.replace(/^@/, '')}` : null)
  };
  BY_ID.set(enriched.id, enriched);
  BY_LOWER_NAME.set(enriched.name.toLowerCase(), enriched);
  if (enriched.handle) {
    const handleKey = enriched.handle.replace(/^@/, '').toLowerCase();
    const curHandleOwner = BY_LOWER_HANDLE.get(handleKey);
    const curIsNonPodium =
      curHandleOwner && !PODIUM_SUBJECT_IDS.has(curHandleOwner.id) && !curHandleOwner.isPodiumSubject;
    if (!isPodium || !curIsNonPodium) {
      BY_LOWER_HANDLE.set(handleKey, enriched);
    }
  }
  for (const hal of mergedHandleAliases) {
    const cleanAlias = String(hal || '').replace(/^@/, '').trim().toLowerCase();
    if (cleanAlias && !BY_LOWER_HANDLE.has(cleanAlias)) {
      BY_LOWER_HANDLE.set(cleanAlias, enriched);
    }
  }
  for (const al of mergedAliases) {
    BY_LOWER_NAME.set(String(al).toLowerCase(), enriched);
  }
  const parts = enriched.name.trim().split(/\s+/);
  const surname = (parts[parts.length - 1] || '').toLowerCase().replace(/[^a-z]/g, '');
  if (surname && UNIQUE_SURNAME_MAP.get(surname)?.id === enriched.id) {
    UNIQUE_SURNAME_MAP.set(surname, enriched);
  }
  if (enriched.bskyHandle && enriched.handle) {
    BSKY_ACTOR_TO_X_HANDLE[String(enriched.bskyHandle).toLowerCase()] = enriched.handle;
  }
  if (isPodium) {
    PODIUM_SUBJECT_IDS.add(enriched.id);
    NON_REPORTER_PREFIX_WORDS.add(enriched.name.toLowerCase());
    const last = enriched.name.trim().split(/\s+/).pop()?.toLowerCase();
    if (last && last.length >= 4) NON_REPORTER_PREFIX_WORDS.add(last);
  }
  clearReporterResolveCache();
}

export function configureBeatAttributionForTeam(teamInput = null, reportersData = null, coaches = null) {
  clearReporterResolveCache();
  const team = resolveTeamConfig(teamInput || getActiveTeamConfig());
  const reps = Array.isArray(reportersData?.reporters) ? reportersData.reporters : [];
  ACTIVE_TEAM_CONTEXT = { team, coaches: coaches || team.coachesSeed || null, reporters: reps };

  if (coaches && typeof coaches === 'object') {
    for (const val of Object.values(coaches)) {
      const clean = String(val || '').trim();
      if (!clean) continue;
      const id = clean.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
      PODIUM_SUBJECT_IDS.add(id);
      NON_REPORTER_PREFIX_WORDS.add(clean.toLowerCase());
      const surname = clean.split(/\s+/).pop()?.toLowerCase();
      if (surname && surname.length >= 4) NON_REPORTER_PREFIX_WORDS.add(surname);
    }
  }

  const outletNameById = new Map();
  for (const out of reportersData?.outlets || []) {
    if (out?.id && out?.url) {
      OUTLET_DEFAULT_HUB_URLS[out.id] = out.url;
    }
    if (out?.id && out?.name) {
      outletNameById.set(out.id, out.name);
    }
  }
  OUTLET_DEFAULT_HUB_URLS.espn = `https://www.espn.com/nfl/team/_/name/${team.espnAbbr}/${team.otcSlug}`;
  OUTLET_DEFAULT_HUB_URLS.nfl_network = `https://www.nfl.com/teams/${team.otcSlug}/`;
  OUTLET_DEFAULT_HUB_URLS.pfrumors = `https://www.profootballrumors.com/${team.otcSlug}`;
  OUTLET_DEFAULT_HUB_URLS[`${team.slug}_official`] = team.clubNewsUrl || `https://www.${team.clubDomain}/news/`;

  for (const r of reps) {
    const isNationalVoice =
      r?.scope === 'national' ||
      NATIONAL_NFL_SETTINGS_REPORTER_IDS.has(r?.id) ||
      ['national_insider', 'draft'].includes(String(r?.category || '').toLowerCase()) ||
      ['espn_national', 'nfl_network', 'national_film', 'overthecap'].includes(String(r?.outletId || ''));
    const isLocalTeamVoice = !isNationalVoice;
    registerReporterEntry(
      isLocalTeamVoice && !r?.teamAbbr ? { ...r, teamAbbr: team.abbr } : r,
      outletNameById
    );
  }
  if (Array.isArray(reportersData?.podiumSubjectIds)) {
    for (const pid of reportersData.podiumSubjectIds) {
      PODIUM_SUBJECT_IDS.add(pid);
    }
  }
  return ACTIVE_TEAM_CONTEXT;
}

function applyTeamBeatScope(entry, teamInput = null) {
  if (!entry) return null;
  if (!entry.teamAbbr) return entry;
  const activeTeam = resolveTeamConfig(teamInput || ACTIVE_TEAM_CONTEXT?.team || getActiveTeamConfig());
  if (!activeTeam || entry.teamAbbr === activeTeam.abbr) return entry;
  return {
    ...entry,
    trustTier: 3,
    trustTierLabel: TRUST_TIER_LABELS[3],
    credibilityScore: Math.min(Number(entry.credibilityScore) || 78, 78),
    isOtherTeamBeat: true
  };
}

const REPORTER_RESOLVE_CACHE = new Map();

function clearReporterResolveCache() {
  REPORTER_RESOLVE_CACHE.clear();
}

export function getReporterDirectoryEntry(reporterId = '', teamInput = null) {
  const entry = BY_ID.get(String(reporterId || '').trim()) || null;
  return applyTeamBeatScope(entry, teamInput);
}

export function getReporterTrustTier(reporterId = '', teamInput = null) {
  const entry = getReporterDirectoryEntry(reporterId, teamInput);
  return entry ? entry.trustTier : 2;
}

export function resolveReporterFromNameOrHandle(candidate = '', teamInput = null) {
  const raw = String(candidate || '').trim();
  if (!raw) return null;
  const scopeAbbr = resolveTeamConfig(teamInput || ACTIVE_TEAM_CONTEXT?.team || getActiveTeamConfig())?.abbr || 'SF';
  const cacheKey = `${scopeAbbr}|${raw}`;
  if (REPORTER_RESOLVE_CACHE.has(cacheKey)) {
    return REPORTER_RESOLVE_CACHE.get(cacheKey);
  }
  const store = val => {
    if (REPORTER_RESOLVE_CACHE.size >= 1200) REPORTER_RESOLVE_CACHE.clear();
    REPORTER_RESOLVE_CACHE.set(cacheKey, val);
    return val;
  };
  if (BY_ID.has(raw)) return store(applyTeamBeatScope(BY_ID.get(raw), teamInput));

  const handleClean = raw.replace(/^@/, '').toLowerCase();
  if (BY_LOWER_HANDLE.has(handleClean)) {
    return store(applyTeamBeatScope(BY_LOWER_HANDLE.get(handleClean), teamInput));
  }

  const lower = raw.toLowerCase().replace(/\s+/g, ' ');
  if (BY_LOWER_NAME.has(lower)) {
    return store(applyTeamBeatScope(BY_LOWER_NAME.get(lower), teamInput));
  }

  for (const [fullLower, entry] of BY_LOWER_NAME.entries()) {
    if (fullLower.length >= 7 && lower.includes(fullLower)) {
      return store(applyTeamBeatScope(entry, teamInput));
    }
  }

  const tokenClean = lower.replace(/[^a-z]/g, '');
  if (UNIQUE_SURNAME_MAP.has(tokenClean)) {
    return store(applyTeamBeatScope(UNIQUE_SURNAME_MAP.get(tokenClean), teamInput));
  }

  return store(null);
}

const SOCIAL_PREFIX_PATTERNS = [
  // Retweet / hat-tip prefixes: "RT @MaioccoNBCS: ..." or "H/T @nwagoner: ..."
  /^(?:RT|H\/T)\s+@([A-Za-z0-9_]{2,28})[:,]?\s+([\s\S]+)$/i,
  // Emoji / alert / bracket prefixes on mirror or aggregator accounts:
  // e.g. "‼️ Schefter: ...", "🚨 Ian Rapoport: ...", "[Pelissero] ...", "BREAKING (Garafolo): ..."
  /^[^\w@[\n]{0,10}\[?\(?(?:breaking\s*[-:•]?\s*)?@?([A-Za-z][A-Za-z0-9_.' -]{2,28})\)?\]?\s*:\s+([\s\S]+)$/i,
  // Leading "Per @MaioccoNBCS, ..." or "Via Matt Barrows: ..."
  /^(?:per|via)\s+@?([A-Za-z0-9_.' -]{3,28})[,:]\s+([\s\S]+)$/i
];

const PROSE_CITATION_PATTERNS = [
  // "... , Nick Wagoner of ESPN.com reports" / "... , Matt Maiocco of NBC Sports Bay Area reports"
  /,\s+([A-Z][a-z'.-]+(?:\s+[A-Z][a-z'.-]+){1,2})\s+of\s+([A-Za-z0-9'.&\s-]+?)\s+(?:reports|reported|notes|noted|writes|tweets|tweeted|posted|relayed|confirmed|confirms)\b/i,
  // "... per Matt Maiocco of NBC Sports Bay Area" / "... according to Sam Warren of The Athletic"
  /\b(?:per|according to|via)\s+([A-Z][a-z'.-]+(?:\s+[A-Z][a-z'.-]+){1,2})\s+of\s+([A-Za-z0-9'.&\s-]+?)(?:[.,;]|$)/i,
  // "Nick Wagoner of ESPN.com reports that ..."
  /^([A-Z][a-z'.-]+(?:\s+[A-Z][a-z'.-]+){1,2})\s+of\s+([A-Za-z0-9'.&\s-]+?)\s+(?:reports|reported|notes|writes|confirmed)\b/i,
  // "... , per Nick Wagoner." / "... , per @MaioccoNBCS" / "... per Matt Maiocco on KNBR" / "H/T @nwagoner"
  /\b(?:per|via|according to|h\/t)\s+@?([A-Z][a-zA-Z0-9_'.-]+(?:\s+[A-Z][a-z'.-]+){0,2})(?:\s+on\s+[A-Za-z0-9'.&\s-]+)?(?:[.,;)]|$)/
];

const NON_REPORTER_PREFIX_WORDS = new Set([
  'injury update',
  'breaking',
  'breaking news',
  'update',
  'roster move',
  'roster update',
  'transaction',
  'final',
  'halftime',
  'inactives',
  '49ers',
  'san francisco',
  'kyle shanahan',
  'shanahan',
  'john lynch',
  'lynch',
  'note',
  'watch',
  'video'
]);

export const PODIUM_SUBJECT_IDS = new Set(['kyle_shanahan', 'john_lynch']);

export function isPodiumSubjectId(reporterId = '') {
  return PODIUM_SUBJECT_IDS.has(String(reporterId || '').trim());
}

export const BSKY_ACTOR_TO_X_HANDLE = {
  'mattmaiocco.bsky.social': '@MaioccoNBCS',
  'mattbarrows.bsky.social': '@mattbarrows',
  'jenniferleechan.bsky.social': '@jenniferleechan',
  'eric-branch.bsky.social': '@Eric_Branch',
  'timkawakami.bsky.social': '@timkawakami',
  'nbcs49ers.bsky.social': '@NBCS49ers',
  'nbcsportsbayarea.com': '@NBCSAuthentic',
  '49erswebzone.bsky.social': '@49erswebzone',
  'statsonfire.bsky.social': '@StatsOnFire',
  'victafur.bsky.social': '@VicTafur',
  'adamscheftermirror.bsky.social': '@AdamSchefter',
  'rapsheet.bsky.social': '@RapSheet',
  'tompelissero.bsky.social': '@TomPelissero',
  'diannarussini.bsky.social': '@DMRussini',
  'profootballtalk.bsky.social': '@ProFootballTalk',
  'minakimes.bsky.social': '@minakimes',
  'throwthedamball.bsky.social': '@throwthedamball',
  'benbbaldwin.bsky.social': '@benbbaldwin',
  'rbsdm.com': '@benbbaldwin',
  'natetice.bsky.social': '@Nate_Tice',
  'bensolak.bsky.social': '@BenjaminSolak',
  'benjaminsolak.bsky.social': '@BenjaminSolak',
  'tednguyen.bsky.social': '@FB_FilmAnalysis',
  'derrikklassen.bsky.social': '@QBKlass',
  'danpizzuta.bsky.social': '@DanPizzuta',
  'robertmays.bsky.social': '@robertmays',
  'sumersports.bsky.social': '@SumerSports',
  'brettkollmann.bsky.social': '@BrettKollmann',
  'sethwalder.bsky.social': '@SethWalder',
  'nfltraderumors.bsky.social': '@nfltrade_rumors',
  'insidenflnews.bsky.social': '@NFL',
  'nflnewsreposterbot.bsky.social': '@NFL'
};

export function extractXHandleFromBskyUrl(url = '') {
  const m = String(url || '').trim().match(/^https?:\/\/bsky\.app\/profile\/([^/?#]+)/i);
  if (!m) return '';
  const actor = m[1].toLowerCase();
  if (BSKY_ACTOR_TO_X_HANDLE[actor]) return BSKY_ACTOR_TO_X_HANDLE[actor];
  const prefix = actor.replace(/\.bsky\.social$/i, '').replace(/mirror$/i, '');
  const entry = resolveReporterFromNameOrHandle(prefix);
  return entry?.handle || '';
}

const OUTLET_DEFAULT_HUB_URLS = {
  espn: 'https://www.espn.com/nfl/team/_/name/sf/san-francisco-49ers',
  '49ers_official': 'https://www.49ers.com/news/',
  nbcsba: 'https://www.nbcsportsbayarea.com/nfl/san-francisco-49ers/',
  sf_standard: 'https://sfstandard.com/sports/',
  niners_nation: 'https://www.ninersnation.com/',
  niners_wire: 'https://ninerswire.usatoday.com/',
  '49ers_webzone': 'https://www.49erswebzone.com/',
  pfrumors: 'https://www.profootballrumors.com/san-francisco-49ers',
  nfl_trade_rumors: 'https://nfltraderumors.co/',
  nfl_network: 'https://www.nfl.com/teams/san-francisco-49ers/',
  knbr_radio: 'https://www.knbr.com/49ers/'
};

function getOutletDefaultHubUrl(outletId = '', teamInput = null) {
  const id = String(outletId || '').trim();
  if (!id) return null;
  const team = resolveTeamConfig(teamInput || ACTIVE_TEAM_CONTEXT?.team || getActiveTeamConfig());
  if (id === 'espn') return `https://www.espn.com/nfl/team/_/name/${team.espnAbbr}/${team.otcSlug}`;
  if (id === 'nfl_network') return `https://www.nfl.com/teams/${team.otcSlug}/`;
  if (id === 'pfrumors') return `https://www.profootballrumors.com/${team.otcSlug}`;
  if (id === `${team.slug}_official`) return team.clubNewsUrl || `https://www.${team.clubDomain}/news/`;
  return OUTLET_DEFAULT_HUB_URLS[id] || null;
}

/**
 * Resolves the authentic profile or outlet link for an item's author, strictly preventing
 * cross-reporter X profile mismatches (e.g., never linking "Dan Graziano" to "@nwagoner"
 * or "Kerry Crowley" to "@timkawakami", and never treating podium coaches as article authors).
 */
export function resolveItemAuthorProfileUrl(item = {}, fallbackUrl = null) {
  const activeTeamInit = resolveTeamConfig(ACTIVE_TEAM_CONTEXT?.team || getActiveTeamConfig());
  const genericBeatLower = `${activeTeamInit?.nickname || '49ers'} beat`.toLowerCase();
  const teamNickLow = String(activeTeamInit?.nickname || '').toLowerCase();
  const isGenericAuthor = v => {
    const s = String(v || '').trim().toLowerCase();
    return !s || s === genericBeatLower || s === '49ers beat' || s === 'nfl beat';
  };
  const rawAuthCandidates = [item?.author, item?.reporterName, item?.channel, item?.outletName]
    .map(v => String(v || '').trim())
    .filter(Boolean);
  const authorStr = rawAuthCandidates.find(v => !isGenericAuthor(v)) || rawAuthCandidates[0] || '';
  const matchedAuthor = authorStr ? resolveReporterFromNameOrHandle(authorStr) : null;
  if (matchedAuthor && !PODIUM_SUBJECT_IDS.has(matchedAuthor.id) && matchedAuthor.xUrl) {
    return matchedAuthor.xUrl;
  }

  const rawProfileUrl = String(item?.authorProfileUrl || '').trim();
  if (/^https?:\/\/bsky\.app\//i.test(rawProfileUrl)) {
    const mappedHandle = extractXHandleFromBskyUrl(rawProfileUrl).replace(/^@/, '');
    if (mappedHandle) return `https://x.com/${mappedHandle}`;
  } else if (rawProfileUrl && !/\/search\?/i.test(rawProfileUrl) && !/^https?:\/\/(?:www\.)?youtube\.com\/watch\?/i.test(rawProfileUrl)) {
    const xHandleMatch = rawProfileUrl.match(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{2,25})\/?$/i);
    if (xHandleMatch) {
      const handleOwner = resolveReporterFromNameOrHandle(xHandleMatch[1]);
      if (handleOwner && authorStr) {
        const lowerAuth = authorStr.toLowerCase();
        const ownerLower = handleOwner.name.toLowerCase();
        const handleLower = handleOwner.handle.replace(/^@/, '').toLowerCase();
        const outletLower = String(handleOwner.outletName || '').toLowerCase();
        const isSameAuthorOrOrg =
          lowerAuth === ownerLower ||
          lowerAuth.includes(ownerLower) ||
          lowerAuth.replace(/^@/, '') === handleLower ||
          (PODIUM_SUBJECT_IDS.has(handleOwner.id) &&
            (lowerAuth.includes('official') || (teamNickLow && lowerAuth.includes(teamNickLow)))) ||
          lowerAuth === outletLower;
        if (!isSameAuthorOrOrg) {
          return getOutletDefaultHubUrl(item?.outletId, activeTeamInit) || fallbackUrl;
        }
      }
    }
    return rawProfileUrl;
  }

  const cleanHandle = String(item?.authorHandle || extractXHandleFromBskyUrl(item?.url) || '')
    .replace(/^@/, '')
    .trim();
  if (cleanHandle) {
    return `https://x.com/${cleanHandle}`;
  }

  const teamOfficialHandle = String(activeTeamInit?.officialXHandle || activeTeamInit?.slug || 'NFL')
    .replace(/^@/, '')
    .trim();
  const teamOfficialX = `https://x.com/${teamOfficialHandle}`;
  const safeFallback =
    fallbackUrl && /^https?:\/\/bsky\.app\//i.test(String(fallbackUrl))
      ? teamOfficialX
      : fallbackUrl;
  return getOutletDefaultHubUrl(item?.outletId, activeTeamInit) || safeFallback;
}

/**
 * Extracts canonical beat reporter / insider attribution from social mirror posts,
 * RotoWire/ESPN Player Wire blurbs, and press-box prose citations.
 * Preserves author carriage returns (`\n` / `\n\n`) while normalizing horizontal whitespace.
 */
export function extractBeatAttributionFromText(rawText = '', fallback = {}) {
  const original = String(rawText || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v\u00A0]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const activeTeamBeat = resolveTeamConfig(ACTIVE_TEAM_CONTEXT?.team || getActiveTeamConfig());
  const defaultTeamBeatLabel = `${activeTeamBeat?.nickname || 'NFL'} Beat`;
  const defaultTeamWireLabel = `${activeTeamBeat?.nickname || 'NFL'} Beat Wire`;
  const fallbackEntry =
    resolveReporterFromNameOrHandle(fallback.reporterId || fallback.reporterName || fallback.authorHandle) || null;

  const buildResult = (entry, cleanedBody, customName = null, customOutlet = null, viaWire = false) => {
    if (entry) {
      return {
        cleanedText: cleanedBody || original,
        reporterId: entry.id,
        reporterName: entry.name,
        author: entry.name,
        authorHandle: entry.handle,
        xUrl: entry.xUrl,
        authorProfileUrl: entry.xUrl || fallback.authorProfileUrl || null,
        outletId: entry.outletId || fallback.outletId || 'espn',
        outletName: customOutlet || entry.outletName || fallback.outletName || defaultTeamBeatLabel,
        trustTier: entry.trustTier,
        credibilityScore: entry.credibilityScore,
        isOtherTeamBeat: Boolean(entry.isOtherTeamBeat),
        viaWire
      };
    }
    const finalName = customName || fallback.reporterName || fallback.author || defaultTeamWireLabel;
    const isCustomExternalWriter = Boolean(customName);
    const cleanFallbackHandle = isCustomExternalWriter ? '' : String(fallback.authorHandle || '').replace(/^@/, '');
    const fallbackXUrl = cleanFallbackHandle ? `https://x.com/${cleanFallbackHandle}` : null;
    const customSlug = isCustomExternalWriter
      ? `ext_${String(customName).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`
      : null;
    return {
      cleanedText: cleanedBody || original,
      reporterId: customSlug || fallback.reporterId || null,
      reporterName: finalName,
      author: finalName,
      authorHandle: isCustomExternalWriter ? '' : fallback.authorHandle || '',
      xUrl: fallbackXUrl,
      authorProfileUrl: fallbackXUrl || (isCustomExternalWriter ? null : fallback.authorProfileUrl || null),
      outletId: fallback.outletId || 'espn',
      outletName: customOutlet || fallback.outletName || defaultTeamWireLabel,
      trustTier: fallbackEntry?.trustTier || 2,
      credibilityScore: fallbackEntry?.credibilityScore || 86,
      viaWire
    };
  };

  if (!original) {
    return buildResult(fallbackEntry, '');
  }

  // 1. Check leading social mirror prefixes ("‼️ Schefter: ...", "Mike Garafolo: ...", "[Maiocco] ...")
  for (const rx of SOCIAL_PREFIX_PATTERNS) {
    const m = original.match(rx);
    if (m) {
      const candidateLabel = m[1].trim();
      if (!NON_REPORTER_PREFIX_WORDS.has(candidateLabel.toLowerCase())) {
        const matched = resolveReporterFromNameOrHandle(candidateLabel);
        if (matched && !PODIUM_SUBJECT_IDS.has(matched.id)) {
          return buildResult(matched, m[2].trim(), null, null, true);
        }
      }
    }
  }

  // 2. Check RotoWire / ESPN Player Wire prose citations ("..., Nick Wagoner of ESPN.com reports")
  for (const rx of PROSE_CITATION_PATTERNS) {
    const m = original.match(rx);
    if (m) {
      const candidatePerson = String(m[1] || '').trim();
      const candidateOutlet = m[2] ? String(m[2]).replace(/^the\s+/i, '').trim() : null;
      if (!candidatePerson || NON_REPORTER_PREFIX_WORDS.has(candidatePerson.toLowerCase())) continue;
      const matched = resolveReporterFromNameOrHandle(candidatePerson);
      if (matched) {
        if (PODIUM_SUBJECT_IDS.has(matched.id)) continue;
        return buildResult(matched, original, null, null, true);
      }
      // Valid 2-word capitalized reporter name from wire (e.g. "Brooke Evans", "Paul Gutierrez")
      // Guard against non-reporter phrases ("League Sources", "Team Sources", "Christian McCaffrey", NFL head coaches/GMs)
      const isGenericOrNonReporterPhrase =
        /\b(Head Coach|General Manager|Coordinator|League Sources?|Team Sources?|Multiple Sources?|NFL Sources?|Injury Report|Practice Report|Depth Chart|San Francisco|Las Vegas|New York|Los Angeles|New England|Green Bay|Kansas City|Tampa Bay|New Orleans|Kyle Shanahan|John Lynch|Robert Saleh|Raheem Morris|Andy Reid|Sean McVay|Dan Campbell|Mike Macdonald|Sean Payton|John Harbaugh|Jim Harbaugh|Mike Tomlin|Nick Sirianni|Kevin O'Connell|Matt LaFleur|Brock Purdy|Christian McCaffrey|George Kittle|Fred Warner|Nick Bosa|Patrick Mahomes|Josh Allen|Lamar Jackson)\b/i.test(
          candidatePerson
        ) ||
        /\b(?:scored|rushed|passed|threw|caught|ran|yards|touchdowns?|td)\b[^.;]{0,28}\bvia\s+/i.test(
          original.slice(Math.max(0, (m.index || 0) - 36), (m.index || 0) + 6)
        );
      if (/^[A-Z][a-z'.-]+\s+[A-Z][a-z'.-]+$/.test(candidatePerson) && !isGenericOrNonReporterPhrase) {
        return buildResult(null, original, candidatePerson, candidateOutlet, true);
      }
    }
  }

  return buildResult(fallbackEntry && !PODIUM_SUBJECT_IDS.has(fallbackEntry.id) ? fallbackEntry : null, original);
}

const ACUTE_INJURY_OBSERVATION_REGEX =
  /\b(questionable to return|probable to return|doubtful to return|ruled out|will not return|out for the rest|cleared to return|medical tent|blue tent|carted off|limped off|limping|helped off|athletic trainer|with trainers|examined on the sideline|helmet off|concussion evaluation|concussion protocol|not practicing|not seen at practice|missed practice|side field|rehab field|working on a side|in warmups|pregame warmups|during warmups|non-contact jersey|blue non-contact|walking boot|setback|aggravated|re-aggravated|tweaked|mri|x-ray|high-ankle|meniscus|acl|mcl|achilles|pectoral|activated from injured reserve|activated off ir|activated from ir|21-day practice window|designated to return|placed on injured reserve|placed on ir|didn't activate|did not activate|game-time decision|officially active|officially inactive|full workload|no limitations)\b/i;

const ACUTE_RETURN_TO_GAME_PHRASE_REGEX =
  /\b(?:returned to (?:the|tonight['’]?s|sunday['’]?s|monday['’]?s|thursday['’]?s|saturday['’]?s|today['’]?s)?\s*(?:game|action)|returning to the game|back in the game)\b/i;

const TEAM_COMEBACK_RETURN_EXCLUSION_REGEX =
  /\b(?:(?:let|lets|letting|get|gets|got|getting|put|puts|putting|bring|brings|brought|bringing|keep|keeps|kept|keeping|pull|pulls|pulled|pulling|lead|leads|led|leading|claw|claws|clawed|clawing|fight|fights|fought|fighting|way|right|still|stay|stays|stayed|staying)\s+(?:[a-z0-9#'’.-]+\s+){0,4}back\s+in\s+the\s+game|(?:them|us|themselves|they(?:'re|’re|\s+are)?|we(?:'re|’re|\s+are)?|(?:the\s+)?(?:offense|defense|team|squad|49ers|niners|cardinals|falcons|ravens|bills|panthers|bears|bengals|browns|cowboys|broncos|lions|packers|texans|colts|jaguars|jags|chiefs|raiders|chargers|rams|dolphins|vikings|patriots|pats|saints|giants|jets|eagles|steelers|seahawks|buccaneers|bucs|titans|commanders|dallas|san\s+francisco|minnesota))\s+(?:is\s+|are\s+|'s\s+|’s\s+|'re\s+|’re\s+|right\s+)?(?:back\s+in\s+the\s+game|returning\s+to\s+the\s+game|returned\s+to\s+(?:the\s+)?game))\b/i;

const ACUTE_LOCKER_ROOM_REGEX = /\blocker room\b/i;
const ROUTINE_HALFTIME_OR_POSTGAME_LOCKER_ROOM_REGEX =
  /\b(?:at\s+halftime|for\s+halftime|into\s+halftime|for\s+the\s+half|at\s+the\s+half|after\s+the\s+(?:game|win|loss|victory)|locker\s+room\s+(?:interview|speech|celebration))\b/i;

const SPECULATIVE_EXCLUSION_REGEX =
  /\b(mock trade|trade proposal|trade idea|trade pitch|hypothetical|what if|flashback|on this day|\d+\s+years ago|way-too-early|mailbag)\b/i;

const SECONDARY_OR_TRIVIA_TOPIC_EXCLUSION_REGEX =
  /\b(explains? why|reveals? (?:why|what)|freely gave|jersey (?:no\.|number)|addresses? (?:past )?beef|beef [\s\S]{0,25}(?:squashed|past)|feud resurfaces|called (?:the 49ers )?(?:about|to inquire)|inquired about|on (?:their )?trade radar|were eyeing a trade|traded for a reason|just because people are trading|isn['’]?t surprising|not (?:a )?(?:particularly )?surprising|wife celebrates|makes? strong statement|drops? strong [\s\S]{0,20}statement)\b/i;

function extractPrimaryLeadClaim(item = {}) {
  const isTw = item?.type === 'tweet' || item?.type === 'social';
  const raw = isTw
    ? String(item?.fullText || item?.title || item?.headline || '').trim()
    : String(item?.title || item?.headline || '').trim();
  if (!raw) return '';
  const masked = raw
    .replace(/\b([A-Z])\.([A-Z])\./g, '$1\u0000$2\u0000')
    .replace(/\b([A-Z])\.(?=\s+[A-Z])/g, '$1\u0000')
    .replace(/\b(vs|no|st|jr|sr|mr|dr|mt)\./gi, '$1\u0000');
  const m = masked.match(/^[\s\S]{10,240}?[.!?](?=\s+[A-Z"“]|$)/);
  const picked = m ? m[0].trim() : masked.slice(0, 240).trim();
  return picked.replace(/\u0000/g, '.');
}

/**
 * Returns true if the text describes a concrete, actionable player injury, practice, warmup,
 * or game-availability observation (eligible for First-Mover Injury Scoop elevation).
 */
export function isAcuteInjuryOrAvailabilityScoop(text = '') {
  const clean = String(text || '').trim();
  if (!clean || SPECULATIVE_EXCLUSION_REGEX.test(clean) || SECONDARY_OR_TRIVIA_TOPIC_EXCLUSION_REGEX.test(clean)) {
    return false;
  }
  if (ACUTE_INJURY_OBSERVATION_REGEX.test(clean)) {
    return true;
  }
  if (ACUTE_LOCKER_ROOM_REGEX.test(clean) && !ROUTINE_HALFTIME_OR_POSTGAME_LOCKER_ROOM_REGEX.test(clean)) {
    return true;
  }
  if (ACUTE_RETURN_TO_GAME_PHRASE_REGEX.test(clean)) {
    if (TEAM_COMEBACK_RETURN_EXCLUSION_REGEX.test(clean)) return false;
    if (
      /\b(?:\d+[- ]point\s+(?:lead|deficit)|led\s+[a-z0-9#'’.-]+\s+by\s+\d+|lead(?:s|ing)?\s+by\s+\d+|trail(?:s|ed|ing)?\s+by\s+\d+|cut\s+the\s+(?:lead|deficit)|comeback)\b/i.test(
        clean
      ) &&
      !/\b(?:injur\w*|tent|trainer|concussion|ankle|knee|leg|shoulder|hamstring|calf|groin|rib|evaluated|cleared|sideline)\b/i.test(
        clean
      )
    ) {
      return false;
    }
    // Require singular player subject or medical context for bare "back in the game"
    if (/\bback\s+in\s+the\s+game\b/i.test(clean) && !/\b(?:returned|returning)\s+to\s+(?:the\s+|tonight['’]?s\s+|sunday['’]?s\s+)?(?:game|action)\b/i.test(clean)) {
      const hasMedicalCue = /\b(?:injur\w*|tent|trainer|concussion|ankle|knee|leg|shoulder|hamstring|calf|groin|rib|evaluated|cleared|sideline)\b/i.test(clean);
      const hasPlayerSubject = /(?:^|[.!?;:\n]\s*|\s)(?:[A-Z][a-z'.-]{1,16}(?:\s+[A-Z][a-z'.-]{1,16})?|[Hh]e)(?:\s+(?:is|was|looks|appears|now|already)|['’]s|\s)\s*back\s+in\s+the\s+game\b/.test(clean);
      return hasMedicalCue || hasPlayerSubject;
    }
    return true;
  }
  return false;
}

function classifyWireEventTopic(text = '') {
  const s = String(text || '').trim();
  if (!s || SPECULATIVE_EXCLUSION_REGEX.test(s) || SECONDARY_OR_TRIVIA_TOPIC_EXCLUSION_REGEX.test(s)) {
    return null;
  }
  if (/\b(activated (?:from|off)|placed on (?:ir|injured reserve)|21-day|practice window|designate[sd]? [\s\S]{0,35}(?:for|to) return)\b/i.test(s)) {
    return 'roster_ir_tx';
  }
  if (/\b(\btrade[!: ]|agree[sd]? to (?:a )?trade|completing a trade|finalizing a trade|sending [\s\S]{0,55}to (?:the )?[a-z0-9 ]{2,24}|traded (?:to|for)|(?:officially )?(?:acquire[sd]?|acquiring|re-acquir(?:e[sd]?|ing)|sign(?:ed|s)?|re-sign(?:ed|s)?|waive[sd]?|release[sd]?|claim(?:ed|s)?)|practice squad)\b/i.test(s)) {
    return 'roster_tx_move';
  }
  if (isAcuteInjuryOrAvailabilityScoop(s)) {
    return 'acute_injury';
  }
  if (/\b(restructure[sd]?|cap space|contract extension|signed a \d+-year|signs a \d+-year)\b/i.test(s)) {
    return 'contract_cap';
  }
  return null;
}

const NON_PLAYER_PROPER_NOUNS = new Set([
  'san francisco',
  'bay area',
  'santa clara',
  'head coach',
  'general manager',
  'kyle shanahan',
  'john lynch',
  'robert saleh',
  'gus bradley',
  'raheem morris',
  'super bowl',
  'injured reserve',
  'practice squad',
  'active roster',
  'los angeles',
  'new york',
  'green bay',
  'kansas city',
  'las vegas',
  'new orleans',
  'new england',
  'tampa bay',
  'nfl network',
  'nbc sports',
  'associated press',
  'levi stadium',
  'monday night',
  'sunday night',
  'thursday night',
  'free agency',
  'free agent',
  'draft pick',
  'red zone',
  'salary cap',
  'practice squad',
  'injured reserve',
  'super bowl',
  'wild card',
  'trade deadline',
  'training camp',
  'head coach',
  'general manager',
  'pro bowl'
]);

function extractFallbackPlayerKeys(text = '') {
  const keys = [];
  const rx = /\b([A-Z][a-z'.-]{1,14}\s+(?:Mc[A-Z][a-z]+|De[A-Z][a-z]+|[A-Z][a-z'.-]{2,16}))\b/g;
  let m;
  while ((m = rx.exec(String(text || ''))) !== null) {
    const candidate = m[1].trim().toLowerCase();
    if (NON_PLAYER_PROPER_NOUNS.has(candidate)) continue;
    if (BY_LOWER_NAME.has(candidate)) continue;
    keys.push(candidate);
    if (keys.length >= 2) break;
  }
  return keys;
}

/**
 * Annotates a stream of wire items with:
 * - `trustTier` (1 = Primary Trusted, 2 = Verified Beat/Film, 3 = Viable Column/Sideline)
 * - `isFirstMoverInjuryScoop` (true when ANY viable writer is the FIRST to report a fresh player injury/status update)
 * - `corroborationCount` & `corroboratedBy` (multi-reporter confirmation across X/ESPN Wire/RotoWire/Bluesky)
 * - `firstReportedBy` (preserves credit for the beat writer who broke the injury first)
 */
export function corroborateAndAnnotateWireStream(items = [], nowMs = Date.now(), { clusterWindowHours = 12 } = {}) {
  if (!Array.isArray(items) || items.length === 0) return [];

  const annotated = items.map(it => {
    const rawDirEntry = resolveReporterFromNameOrHandle(it.author || it.reporterName || it.authorHandle || it.reporterId);
    const dirEntry = rawDirEntry && !PODIUM_SUBJECT_IDS.has(rawDirEntry.id) ? rawDirEntry : null;
    const trustTier = Number(it.trustTier) || rawDirEntry?.trustTier || 2;
    const credibilityScore = Number(it.credibilityScore) || rawDirEntry?.credibilityScore || 86;
    const leadClaimText = extractPrimaryLeadClaim(it);
    const combinedText = `${it.title || it.headline || ''} ${it.fullText || ''} ${it.summary || ''}`.trim();
    const eventTopic = it.type === 'video' ? null : classifyWireEventTopic(leadClaimText);
    const explicitPlayerKeys = Array.isArray(it.mentionedPlayers)
      ? it.mentionedPlayers.map(mp => String(mp.name || mp.id || '').toLowerCase()).filter(Boolean)
      : [];
    const playerKeys = explicitPlayerKeys.length > 0 ? explicitPlayerKeys : extractFallbackPlayerKeys(leadClaimText || combinedText);
    const pubMs = it.publishedAt ? new Date(it.publishedAt).getTime() : NaN;
    return {
      ...it,
      trustTier,
      credibilityScore,
      authorHandle: it.authorHandle || dirEntry?.handle || '',
      authorProfileUrl: resolveItemAuthorProfileUrl(it, it.url || null),
      _eventTopic: eventTopic,
      _playerKeys: playerKeys,
      _pubMs: Number.isFinite(pubMs) ? pubMs : 0
    };
  });

  // Group recent player-specific injury / transaction items into corroboration clusters
  const windowMs = clusterWindowHours * 3_600_000;
  const clusters = new Map();

  for (let idx = 0; idx < annotated.length; idx++) {
    const it = annotated[idx];
    if (!it._eventTopic || it._playerKeys.length === 0 || !it._pubMs) continue;
    if (nowMs - it._pubMs > windowMs) continue;

    // Key by primary mentioned player + event topic
    const primaryPlayerKey = it._playerKeys[0];
    const clusterKey = `${primaryPlayerKey}::${it._eventTopic}`;
    if (!clusters.has(clusterKey)) clusters.set(clusterKey, []);
    clusters.get(clusterKey).push(idx);
  }

  for (const memberIndices of clusters.values()) {
    // Sort chronologically ascending (oldest = first to tweet/report!)
    const sortedAsc = [...memberIndices].sort((a, b) => annotated[a]._pubMs - annotated[b]._pubMs);
    const firstIdx = sortedAsc[0];
    const firstItem = annotated[firstIdx];

    // Distinct reporter names in this cluster
    const distinctReporters = [];
    const seenAuthorKeys = new Set();
    for (const idx of sortedAsc) {
      const cand = annotated[idx];
      const authName = String(cand.author || cand.reporterName || '').trim();
      const authKey = (cand.reporterId || authName).toLowerCase();
      if (!authName || seenAuthorKeys.has(authKey)) continue;
      seenAuthorKeys.add(authKey);
      distinctReporters.push({
        reporterId: cand.reporterId || '',
        name: authName,
        handle: cand.authorHandle || '',
        trustTier: cand.trustTier
      });
    }

    const firstAgeHours = Math.max(0, (nowMs - firstItem._pubMs) / 3_600_000);
    if (
      (firstItem._eventTopic === 'acute_injury' ||
        firstItem._eventTopic === 'roster_ir_tx' ||
        firstItem._eventTopic === 'roster_tx_move') &&
      firstAgeHours <= 12
    ) {
      firstItem.isFirstMoverInjuryScoop = true;
    }

    for (const idx of memberIndices) {
      const cur = annotated[idx];
      const curAuthKey = String(cur.reporterId || cur.author || cur.reporterName || '').toLowerCase();
      const others = distinctReporters.filter(
        r => (r.reporterId || r.name).toLowerCase() !== curAuthKey
      );
      cur.corroborationCount = Math.max(1, distinctReporters.length);
      if (others.length > 0) {
        cur.corroboratedBy = others
          .sort((a, b) => a.trustTier - b.trustTier)
          .slice(0, 3)
          .map(r => r.name);
      }
      if (idx !== firstIdx && distinctReporters.length >= 2) {
        const firstAuthor = String(firstItem.author || firstItem.reporterName || '').trim();
        if (firstAuthor && firstAuthor.toLowerCase() !== curAuthKey) {
          cur.firstReportedBy = firstAuthor;
        }
      }
    }
  }

  return annotated.map(({ _eventTopic, _playerKeys, _pubMs, ...clean }) => clean);
}

export const MAX_X_SEARCH_RAW_QUERY_LENGTH = 500;

/**
 * League-wide NFL insiders, draft evaluators, and national film/analytics voices in Settings (`5. Beat Reporters & Analysts`).
 * Scoped with 49ers keywords (`(49ers OR Niners OR Shanahan OR Lynch OR Purdy)`) on X so non-49ers league chatter never floods the feed.
 */
export const NATIONAL_NFL_SETTINGS_REPORTER_IDS = new Set([
  'adam_schefter',
  'ian_rapoport',
  'tom_pelissero',
  'mike_garafolo',
  'dianna_russini',
  'jeremy_fowler',
  'albert_breer',
  'field_yates',
  'jordan_schultz',
  'dan_graziano',
  'jason_otc',
  'stephania_bell',
  'dane_brugler',
  'daniel_jeremiah',
  'ben_solak',
  'jt_osullivan',
  'mina_kimes',
  'brett_kollmann',
  'brian_baldinger',
  'brandon_thorn',
  'ted_nguyen',
  'tej_seth',
  'sumersports',
  'timo_riske',
  'derrik_klassen',
  'dan_orlovsky',
  'kurt_warner',
  'cris_collinsworth',
  'judah_fortgang',
  'george_hatzadony',
  'nate_tice',
  'ben_baldwin',
  'seth_walder',
  'pff_official',
  'next_gen_stats',
  'football_insights'
]);

/**
 * Canonical fallback seed matching all 49 Tier 1–3 reporters & analysts in `Settings -> 5. Beat Reporters & Analysts`
 * (`data/reporters.json`), used whenever live `appData.reporters.reporters` is not passed explicitly.
 */
export const SETTINGS_DIRECT_X_REPORTER_SEEDS = [
  // Local 49ers Beat & Official Voices (Tiers 1–3)
  { id: 'kyle_shanahan', handle: '@49ers', outletId: '49ers_official', category: 'official', styleTag: 'factual-scheme', trustTier: 1 },
  { id: '49ers_news', handle: '@49ers', outletId: '49ers_official', category: 'official', styleTag: 'factual-beat', trustTier: 1 },
  { id: 'john_lynch', handle: '@JohnLynch49ers', outletId: '49ers_official', category: 'official', styleTag: 'factual-roster', trustTier: 1 },
  { id: 'brianna_jeannel', handle: '@BrianaJeannel', outletId: '49ers_official', category: 'official', styleTag: 'factual-beat', trustTier: 1 },
  { id: 'matt_maiocco', handle: '@MaioccoNBCS', outletId: 'nbcsba', category: 'beat', styleTag: 'factual-beat', trustTier: 1 },
  { id: 'nick_wagoner', handle: '@nwagoner', outletId: 'espn', category: 'beat', styleTag: 'factual-beat', trustTier: 1 },
  { id: 'jennifer_lee_chan', handle: '@jenniferleechan', outletId: 'nbcsba', category: 'beat', styleTag: 'factual-beat', trustTier: 1 },
  { id: 'matt_barrows', handle: '@mattbarrows', outletId: 'athletic', category: 'beat', styleTag: 'factual-beat', trustTier: 1 },
  { id: 'david_lombardi', handle: '@LombardiHimself', outletId: 'sf_standard', category: 'beat', styleTag: 'analytics-cap', trustTier: 1 },
  { id: 'eric_branch', handle: '@Eric_Branch', outletId: 'sf_chronicle', category: 'beat', styleTag: 'factual-beat', trustTier: 1 },
  { id: 'cam_inman', handle: '@CamInman', outletId: 'bay_area_news', category: 'beat', styleTag: 'factual-beat', trustTier: 1 },
  { id: 'harrison_rich', handle: '@harrisonrich_', outletId: 'sf_chronicle', category: 'beat', styleTag: 'factual-beat', trustTier: 2 },
  { id: 'matt_lively', handle: '@mattblively', outletId: 'knbr_radio', category: 'beat', styleTag: 'factual-beat', trustTier: 2 },
  { id: 'rohan_chakravarthi', handle: '@RohanChakrav', outletId: 'niners_nation', category: 'beat', styleTag: 'analytics-cap', trustTier: 2 },
  { id: 'chris_biderman', handle: '@ChrisBiderman', outletId: 'youtube_film', category: 'beat', styleTag: 'factual-beat', trustTier: 2 },
  { id: 'tim_kawakami', handle: '@timkawakami', outletId: 'sf_standard', category: 'beat', styleTag: 'columnist-insider', trustTier: 2 },
  { id: 'vic_tafur', handle: '@VicTafur', outletId: 'athletic', category: 'beat', styleTag: 'factual-beat', trustTier: 2 },
  { id: 'al_sacco', handle: '@AlSacco49', outletId: '49ers_webzone', category: 'beat', styleTag: 'factual-beat', trustTier: 2 },
  { id: 'dieter_kurtenbach', handle: '@dieter', outletId: 'bay_area_news', category: 'beat', styleTag: 'opinion-hot-take', trustTier: 3 },
  { id: 'grant_cohn', handle: '@grantcohn', outletId: 'youtube_film', category: 'beat', styleTag: 'opinion-hot-take', trustTier: 3 },

  // Dedicated 49ers Film, Analytics & Podcast Voices (Tiers 2–3)
  { id: 'kyle_posey', handle: '@KP_Show', outletId: 'niners_nation', category: 'film', styleTag: 'film-breakdown', trustTier: 2 },
  { id: 'jonnydel', handle: '@jonnydels', outletId: 'youtube_film', category: 'film', styleTag: 'film-breakdown', trustTier: 2 },
  { id: 'tim_ryan', handle: '@TimRyan99', outletId: 'knbr_radio', category: 'film', styleTag: 'film-breakdown', trustTier: 2 },
  { id: 'guy_haberman', handle: '@GuyHaberman', outletId: 'youtube_film', category: 'video_pod', styleTag: 'analytical-pod', trustTier: 2 },
  { id: 'brian_peacock', handle: '@BDPeacock', outletId: 'youtube_film', category: 'video_pod', styleTag: 'analytical-pod', trustTier: 2 },
  { id: 'eric_crocker', handle: '@Crocky209', outletId: 'youtube_film', category: 'film', styleTag: 'film-breakdown', trustTier: 2 },
  { id: 'jason_aponte', handle: '@JasonAponte2103', outletId: 'youtube_film', category: 'film', styleTag: 'film-breakdown', trustTier: 2 },
  { id: 'john_chapman', handle: '@JL_Chapman', outletId: 'youtube_film', category: 'film', styleTag: 'film-breakdown', trustTier: 2 },
  { id: 'jeff_deeney', handle: '@PFF_Jeff', outletId: 'youtube_film', category: 'analytics', styleTag: 'analytics-cap', trustTier: 2 },
  { id: 'akash_anavarathan', handle: '@akashanav', outletId: 'youtube_film', category: 'analytics', styleTag: 'analytics-cap', trustTier: 2 },
  { id: 'brad_graham', handle: '@Graham_SFN', outletId: 'youtube_film', category: 'video_pod', styleTag: 'factual-beat', trustTier: 2 },
  { id: 'vish_kumaran', handle: '@VishKumaran', outletId: 'niners_nation', category: 'film', styleTag: 'film-breakdown', trustTier: 2 },
  { id: 'steph_sanchez', handle: '@Steph49K', outletId: 'youtube_film', category: 'analytics', styleTag: 'analytics-cap', trustTier: 2 },
  { id: 'larry_krueger', handle: '@sportslarryk', outletId: 'youtube_film', category: 'video_pod', styleTag: 'opinion-hot-take', trustTier: 3 },

  // National NFL Insiders, Draft Evaluators & League-Wide Film/Analytics Voices (Tiers 1–2: 15 unique X handles)
  { id: 'adam_schefter', handle: '@AdamSchefter', outletId: 'espn', category: 'national_insider', styleTag: 'factual-roster', trustTier: 1 },
  { id: 'ian_rapoport', handle: '@RapSheet', outletId: 'nfl_network', category: 'national_insider', styleTag: 'factual-roster', trustTier: 1 },
  { id: 'tom_pelissero', handle: '@TomPelissero', outletId: 'nfl_network', category: 'national_insider', styleTag: 'factual-roster', trustTier: 1 },
  { id: 'mike_garafolo', handle: '@MikeGarafolo', outletId: 'nfl_network', category: 'national_insider', styleTag: 'factual-roster', trustTier: 1 },
  { id: 'dane_brugler', handle: '@dpbrugler', outletId: 'athletic', category: 'draft', styleTag: 'film-breakdown', trustTier: 1 },
  { id: 'daniel_jeremiah', handle: '@MoveTheSticks', outletId: 'nfl_network', category: 'draft', styleTag: 'film-breakdown', trustTier: 1 },
  { id: 'dianna_russini', handle: '@DMRussini', outletId: 'nfl_network', category: 'national_insider', styleTag: 'factual-roster', trustTier: 2 },
  { id: 'jeremy_fowler', handle: '@JFowlerESPN', outletId: 'espn', category: 'national_insider', styleTag: 'factual-roster', trustTier: 2 },
  { id: 'albert_breer', handle: '@AlbertBreer', outletId: 'nfl_network', category: 'national_insider', styleTag: 'factual-scheme', trustTier: 2 },
  { id: 'field_yates', handle: '@FieldYates', outletId: 'espn', category: 'national_insider', styleTag: 'analytics-cap', trustTier: 2 },
  { id: 'jordan_schultz', handle: '@Schultz_Report', outletId: 'nfl_network', category: 'national_insider', styleTag: 'factual-roster', trustTier: 2 },
  { id: 'ben_solak', handle: '@BenjaminSolak', outletId: 'espn', category: 'film', styleTag: 'film-breakdown', trustTier: 2 },
  { id: 'jt_osullivan', handle: '@theqbschool', outletId: 'youtube_film', category: 'film', styleTag: 'film-breakdown', trustTier: 2 },
  { id: 'mina_kimes', handle: '@minakimes', outletId: 'espn', category: 'analytics', styleTag: 'film-breakdown', trustTier: 2 },
  { id: 'brett_kollmann', handle: '@BrettKollmann', outletId: 'youtube_film', category: 'film', styleTag: 'film-breakdown', trustTier: 2 }
];

export const ALL_VIABLE_49ERS_INJURY_X_HANDLES = [
  'MaioccoNBCS',
  'nwagoner',
  'mattbarrows',
  'LombardiHimself',
  'jenniferleechan',
  'Eric_Branch',
  'CamInman',
  'BrianaJeannel',
  '49ers',
  'harrisonrich_',
  'mattblively',
  'ChrisBiderman',
  'timkawakami',
  'VicTafur',
  'AlSacco49',
  'Graham_SFN',
  'dieter',
  'sportslarryk',
  'grantcohn'
];

/**
 * Resolves the enabled Settings (`5. Beat Reporters & Analysts`) Tier 1–3 entries after applying
 * user mute preferences (`disabledReporterIds`, `disabledOutlets`, and `muteHotTakePersonalities`).
 */
export function resolveEnabledDirectXReporters({
  reporters = null,
  userPrefs = null,
  includeHotTakes = false
} = {}) {
  const activeTeam = resolveTeamConfig(ACTIVE_TEAM_CONTEXT?.team || getActiveTeamConfig());
  const sourceList =
    Array.isArray(reporters) && reporters.length > 0
      ? reporters
      : Array.isArray(ACTIVE_TEAM_CONTEXT?.reporters) && ACTIVE_TEAM_CONTEXT.reporters.length > 0
        ? ACTIVE_TEAM_CONTEXT.reporters
        : activeTeam?.abbr === 'SF'
          ? SETTINGS_DIRECT_X_REPORTER_SEEDS
          : [];
  const disabledReps = new Set(userPrefs?.disabledReporterIds || []);
  const disabledOutlets = new Set(userPrefs?.disabledOutlets || []);
  const muteHotTakes = !includeHotTakes && Boolean(userPrefs?.muteHotTakePersonalities);

  return sourceList
    .filter(r => {
      if (!r || !r.handle) return false;
      if (r.id && disabledReps.has(r.id)) return false;
      if (r.outletId && disabledOutlets.has(r.outletId)) return false;
      if (muteHotTakes && r.styleTag === 'opinion-hot-take') return false;
      const tier = Number(r.trustTier) || getReporterTrustTier(r.id);
      return tier >= 1 && tier <= 3;
    })
    .sort((a, b) => {
      const ta = Number(a.trustTier) || getReporterTrustTier(a.id) || 2;
      const tb = Number(b.trustTier) || getReporterTrustTier(b.id) || 2;
      if (ta !== tb) return ta - tb;
      return (Number(b.baseScore) || 0) - (Number(a.baseScore) || 0);
    });
}

function packXSearchQueryWithinBudget(handles = [], suffixClause = '', maxChars = MAX_X_SEARCH_RAW_QUERY_LENGTH) {
  const seen = new Set();
  const cleanHandles = [];
  for (const h of handles) {
    const clean = String(h || '').replace(/^@/, '').trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    cleanHandles.push(clean);
  }
  if (cleanHandles.length === 0) {
    const activeTeam = resolveTeamConfig(ACTIVE_TEAM_CONTEXT?.team || getActiveTeamConfig());
    const fallbackHandle = String(activeTeam?.officialXHandle || activeTeam?.slug || 'NFL')
      .replace(/^@/, '')
      .trim();
    cleanHandles.push(fallbackHandle);
  }

  const suffix = suffixClause ? ` ${suffixClause.trim()}` : '';
  const selected = [];
  for (const h of cleanHandles) {
    const next = [...selected, `from:${h}`];
    const candidateQuery = `(${next.join(' OR ')})${suffix}`;
    if (candidateQuery.length > maxChars && selected.length > 0) {
      break;
    }
    selected.push(`from:${h}`);
  }
  return `(${selected.join(' OR ')})${suffix}`;
}

/**
 * Builds a 1-tap Live X (`x.com`) search URL sorted by Latest (`f=live`) across ALL enabled Tier 1–3
 * reporters & analysts in `Settings -> 5. Beat Reporters & Analysts`, partitioned cleanly so every
 * link stays strictly under X's 512-character `rawQuery` limit and national NFL voices stay 49ers-scoped:
 * - `'trusted'`: All Tier 1–3 local 49ers Beat Reporters, Columnists, Broadcast & Official Team handles
 * - `'film'`: All Tier 1–3 dedicated 49ers Film, Analytics & Podcast Analysts
 * - `'injuries'`: Tier 1–3 49ers Beat, Official & Camp Sideline observers filtered for acute injury/practice scoops
 * - `'insiders'`: All Tier 1–3 National NFL Insiders, Draft Evaluators & League-Wide Analysts scoped to 49ers
 */
export function buildXBeatListSearchUrl(mode = 'trusted', options = {}) {
  const isNationalReporter = r =>
    NATIONAL_NFL_SETTINGS_REPORTER_IDS.has(r.id) ||
    r.category === 'national_insider' ||
    r.category === 'draft';

  if (mode === 'injuries') {
    const enabled = resolveEnabledDirectXReporters({ ...options, includeHotTakes: true });
    // Prioritize frontline beat/sideline injury reporters first so the 500-char budget always keeps acute practice/warmup voices
    const priorityOrder = new Map(ALL_VIABLE_49ERS_INJURY_X_HANDLES.map((h, idx) => [h.toLowerCase(), idx]));
    const injuryCandidates = enabled
      .filter(
        r =>
          r.category === 'injury_analyst' ||
          (!isNationalReporter(r) &&
            (r.category === 'beat' ||
              r.category === 'official' ||
              priorityOrder.has(String(r.handle || '').replace(/^@/, '').toLowerCase())))
      )
      .sort((a, b) => {
        const ha = String(a.handle || '').replace(/^@/, '').toLowerCase();
        const hb = String(b.handle || '').replace(/^@/, '').toLowerCase();
        const pa = priorityOrder.has(ha) ? priorityOrder.get(ha) : 999;
        const pb = priorityOrder.has(hb) ? priorityOrder.get(hb) : 999;
        return pa - pb || (Number(a.trustTier) || 2) - (Number(b.trustTier) || 2);
      })
      .map(r => r.handle);
    const q = packXSearchQueryWithinBudget(
      injuryCandidates,
      '(injury OR tent OR practice OR questionable OR return OR IR OR warmups OR DNP)'
    );
    return `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`;
  }

  const enabled = resolveEnabledDirectXReporters(options);

  const activeTeam = resolveTeamConfig(options?.team || ACTIVE_TEAM_CONTEXT?.team || getActiveTeamConfig());
  const activeCoaches = options?.coaches || ACTIVE_TEAM_CONTEXT?.coaches || activeTeam?.coachesSeed || {};

  if (mode === 'insiders') {
    const nationalHandles = enabled.filter(isNationalReporter).map(r => r.handle);
    const nickAliases =
      Array.isArray(activeTeam.keywordRules?.requiredNicknames) && activeTeam.keywordRules.requiredNicknames.length > 0
        ? activeTeam.keywordRules.requiredNicknames
        : [activeTeam.nickname];
    const terms = [...nickAliases];
    if (!activeTeam.keywordRules?.excludeGenericCity && activeTeam.city && activeTeam.city !== activeTeam.nickname) {
      terms.push(activeTeam.city);
    }
    const hcLast = String(activeCoaches.hc || '').trim().split(/\s+/).pop();
    const gmLast = String(activeCoaches.gm || '').trim().split(/\s+/).pop();
    if (hcLast && hcLast.length >= 4) terms.push(hcLast);
    if (gmLast && gmLast.length >= 4 && gmLast !== hcLast) terms.push(gmLast);
    const scopeTerms = `(${[...new Set(terms.filter(Boolean))].map(t => (t.includes(' ') ? `"${t}"` : t)).join(' OR ')})`;
    const q = packXSearchQueryWithinBudget(nationalHandles, scopeTerms);
    return `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`;
  }

  if (mode === 'film') {
    const localFilmAndAnalyticsHandles = enabled
      .filter(r => !isNationalReporter(r) && r.category !== 'beat' && r.category !== 'official')
      .map(r => r.handle);
    const q = packXSearchQueryWithinBudget(localFilmAndAnalyticsHandles);
    return `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`;
  }

  // Default `'trusted'`: All enabled Tier 1–3 local Beat Reporters & Official Team Voices
  const localBeatHandles = enabled
    .filter(r => !isNationalReporter(r) && (r.category === 'beat' || r.category === 'official'))
    .map(r => r.handle);
  const q = packXSearchQueryWithinBudget(localBeatHandles);
  return `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`;
}

/**
 * Builds a 1-tap Live X (`x.com`) search URL for breaking beat updates on a specific team player.
 */
export function buildXPlayerScoopSearchUrl(playerName = '', options = {}) {
  const cleanName = String(playerName || '')
    .replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '')
    .trim();
  if (!cleanName) return buildXBeatListSearchUrl('trusted', options);
  const remoteCtx = options?.isRemoteTeam ? options : options?.teamContext?.isRemoteTeam ? options.teamContext : null;
  const activeTeam = resolveTeamConfig(remoteCtx?.abbr || options?.team || ACTIVE_TEAM_CONTEXT?.team || getActiveTeamConfig());
  const dotlessName = cleanName.replace(/\b([A-Za-z])\.([A-Za-z])\./g, '$1$2');
  const nameClause = dotlessName !== cleanName ? `("${cleanName}" OR "${dotlessName}")` : `"${cleanName}"`;
  if (remoteCtx) {
    const remoteBeatHandles = Array.isArray(remoteCtx.beatHandles)
      ? remoteCtx.beatHandles
          .map(h => String(h || '').replace(/^@/, '').trim())
          .filter(h => /^[A-Za-z0-9_]{2,25}$/.test(h))
          .slice(0, 5)
          .map(h => `from:${h}`)
      : [];
    const nickname = String(remoteCtx.nickname || activeTeam.nickname || '').trim();
    const city = String(remoteCtx.city || activeTeam.city || '').trim();
    const teamTerms = [
      nickname ? (nickname.includes(' ') ? `"${nickname}"` : nickname) : '',
      city && city.toLowerCase() !== nickname.toLowerCase()
        ? city.includes(' ')
          ? `"${city}"`
          : city
        : '',
      ...remoteBeatHandles
    ].filter(Boolean);
    const q = `${nameClause} (${(teamTerms.length ? teamTerms : ['NFL']).join(' OR ')})`;
    return `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`;
  }
  const reporterPool =
    Array.isArray(options?.reporters) && options.reporters.length > 0
      ? options.reporters
      : Array.isArray(ACTIVE_TEAM_CONTEXT?.reporters) && ACTIVE_TEAM_CONTEXT.reporters.length > 0
        ? ACTIVE_TEAM_CONTEXT.reporters
        : activeTeam.abbr === 'SF'
          ? SETTINGS_DIRECT_X_REPORTER_SEEDS
          : [];
  const repHandles = reporterPool
    .filter(
      r =>
        r &&
        r.handle &&
        r.category === 'beat' &&
        !NATIONAL_NFL_SETTINGS_REPORTER_IDS.has(r.id) &&
        Number(r.trustTier || getReporterTrustTier(r.id) || 2) === 1
    )
    .slice(0, 7)
    .map(r => `from:${String(r.handle).replace(/^@/, '')}`);
  const nickTerms =
    Array.isArray(activeTeam.keywordRules?.requiredNicknames) && activeTeam.keywordRules.requiredNicknames.length > 0
      ? activeTeam.keywordRules.requiredNicknames
      : [activeTeam.nickname];
  const teamTerms = [
    ...nickTerms
      .map(n => String(n || '').trim())
      .filter(Boolean)
      .map(n => (n.includes(' ') ? `"${n}"` : n)),
    ...repHandles
  ];
  const dedupTeamTerms = [...new Set(teamTerms)];
  const q = `${nameClause} (${(dedupTeamTerms.length ? dedupTeamTerms : ['NFL']).join(' OR ')})`;
  return `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`;
}

/**
 * Decodes a 64-bit X/Twitter Snowflake status ID into its exact UTC creation timestamp (ms).
 */
export function extractXSnowflakeTimestampMs(tweetId = '') {
  const clean = String(tweetId || '').trim();
  if (!/^\d{15,22}$/.test(clean)) return null;
  try {
    const ms = Number((BigInt(clean) >> 22n) + 1288834974657n);
    return Number.isFinite(ms) && ms > 1_288_834_974_657 ? ms : null;
  } catch {
    return null;
  }
}

/**
 * Returns true if `url` points to a generic ESPN player bio/profile page (`/nfl/player/_/id/...`),
 * which should NEVER be used as the destination link for a tweet.
 */
export function isEspnPlayerProfileUrl(url = '') {
  return /^https?:\/\/(?:www\.|m\.)?espn\.com\/nfl\/player\/_\/id\/\d+/i.test(String(url || '').trim());
}

/**
 * Reporters whose daily beat social posts live exclusively on Bluesky rather than X (`from:<handle>` on X returns 0 results).
 */
export const BLUESKY_PRIMARY_REPORTER_IDS = new Set([
  'tim_kawakami'
]);

/**
 * Returns true if `url` is a verified direct X (`x.com` / `twitter.com`) status permalink.
 */
export function isDirectXStatusUrl(url = '') {
  return /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[A-Za-z0-9_]+\/status\/\d+/i.test(String(url || '').trim());
}

/**
 * Returns true if `url` is a Bluesky (`bsky.app`) post permalink.
 */
export function isBlueskyPostUrl(url = '') {
  return /^https?:\/\/bsky\.app\/profile\/[^/?#]+\/post\/[A-Za-z0-9]+/i.test(String(url || '').trim());
}

/**
 * Returns true if `url` is a verified direct social post permalink (`x.com/<handle>/status/<id>` or
 * `bsky.app/profile/<actor>/post/<rkey>`), a RotoWire player news permalink, or an official 49ers transaction entry.
 */
export function isDirectSocialPostUrl(url = '') {
  const clean = String(url || '').trim();
  if (isDirectXStatusUrl(clean)) return true;
  if (isBlueskyPostUrl(clean)) return true;
  if (/^https?:\/\/(?:www\.)?[a-z0-9-]+\.com\/team\/transactions\//i.test(clean)) return true;
  if (/^https?:\/\/(?:www\.)?rotowire\.com\/+football\/player\/[a-z0-9-]+/i.test(clean)) return true;
  return false;
}

const NON_PLAYER_TWO_WORD_PHRASES = new Set([
  'san francisco',
  'santa clara',
  'bay area',
  'sports bay',
  'las vegas',
  'los angeles',
  'new york',
  'new orleans',
  'green bay',
  'kansas city',
  'tampa bay',
  'new england',
  'dallas cowboys',
  'seattle seahawks',
  'arizona cardinals',
  'kyle shanahan',
  'john lynch',
  'robert saleh',
  'gus bradley',
  'klay kubiak',
  'klint kubiak',
  'super bowl',
  'pro bowl',
  'head coach',
  'practice squad',
  'injured reserve',
  'active roster',
  'medical tent',
  'blue tent',
  'locker room',
  'nfl network',
  'associated press',
  'the athletic',
  'niners nation'
]);

/**
 * Builds a precision X (`x.com`) tweet lookup URL (`from:<handle> "<PlayerSurname>" since:YYYY-MM-DD`)
 * so wire-cited tweets and Bluesky mirrors open directly on the reporter's original post on X.
 */
export function buildTargetedOriginalTweetUrl({
  authorHandle = '',
  authorName = '',
  playerName = '',
  text = '',
  publishedAt = ''
} = {}) {
  const resolvedEntry = resolveReporterFromNameOrHandle(authorHandle || authorName);
  const cleanHandle = String(authorHandle || resolvedEntry?.handle || '')
    .replace(/^@/, '')
    .trim();

  const cleanText = String(text || '').trim();
  const leadBodySubjectMatch = cleanText.match(
    /\b([A-Z][A-Za-z'.-]{2,18})\s+\((?:ankle|knee|hamstring|achilles|groin|shoulder|back|foot|calf|quad|hip|wrist|hand|thumb|rib|ribs|neck|illness|concussion|pectoral|biceps|triceps|oblique|toe|elbow|lower leg|leg|head|shin|nir|rest|personal)[^)]*\)/i
  );
  const textSubjectSurname =
    leadBodySubjectMatch && !/^(The|San|Las|Los|New|Week|Sunday|Monday|Friday|Coach)$/i.test(leadBodySubjectMatch[1])
      ? leadBodySubjectMatch[1].replace(/\b(?:Jr\.?|Sr\.?|II|III|IV|V)\b\.?$/i, '').trim()
      : '';

  const cleanPlayer = String(playerName || '')
    .replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '')
    .trim();
  const surname = cleanPlayer ? cleanPlayer.split(/\s+/).slice(-1)[0] : '';

  let focusTerm =
    textSubjectSurname && textSubjectSurname.length >= 3
      ? textSubjectSurname
      : surname && surname.length >= 3
        ? surname
        : '';
  if (!focusTerm && cleanText) {
    const twoWordMatches = cleanText.matchAll(/\b([A-Z][a-z'.-]{2,15})\s+([A-Z][A-Za-z'.-]{2,18})\b/g);
    for (const m of twoWordMatches) {
      const w1 = m[1];
      const w2 = m[2].replace(/\b(?:Jr\.?|Sr\.?|II|III|IV|V)\b\.?$/i, '').trim();
      const pairLower = `${w1} ${w2}`.toLowerCase();
      if (
        w2.length >= 3 &&
        !NON_PLAYER_TWO_WORD_PHRASES.has(pairLower) &&
        !/^(The|San|Las|Los|New|Week|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Coach|Head|Rookie|Veteran|Injury|Update)$/i.test(w1) &&
        !/^(Stadium|Update|Report|Practice|Quarter|Season|Offense|Defense|Special|Teams|Raiders|Cowboys|Seahawks|Rams|Cardinals|Niners)$/i.test(w2)
      ) {
        focusTerm = w2;
        break;
      }
    }
  }
  if (!focusTerm && cleanText) {
    const leadProper = cleanText.match(/^([A-Z][a-z'.-]{2,18})\b/);
  if (
    leadProper &&
    !/^(The|San|Las|Los|New|Head|Coach|Week|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Rookie|Veteran|Starter|Backup|Injury|Update|Breaking|Practice|Report|Source|Sources|Official|Niners|Today|Tomorrow|Yesterday|Here|There|After|Before|During|Despite|While|With|From|More|Pretty|Just|Watch|Teams|Another|If|Welcome|Agent)$/i.test(
      leadProper[1]
    )
  ) {
    focusTerm = leadProper[1];
  }
}

let sinceClause = '';
const pubMs = publishedAt ? Date.parse(publishedAt) : NaN;
if (Number.isFinite(pubMs)) {
  const sinceIso = new Date(pubMs - 36 * 3_600_000).toISOString().slice(0, 10);
  sinceClause = ` since:${sinceIso}`;
}

// Never lock X search to `from:<handle>` for Bluesky-primary writers who do not post daily updates on X
if (resolvedEntry && BLUESKY_PRIMARY_REPORTER_IDS.has(resolvedEntry.id)) {
  if (cleanPlayer) return buildXPlayerScoopSearchUrl(cleanPlayer);
  if (focusTerm) return buildXPlayerScoopSearchUrl(focusTerm);
  return buildXBeatListSearchUrl('trusted');
}

const activeTeamSearch = resolveTeamConfig(ACTIVE_TEAM_CONTEXT?.team || getActiveTeamConfig());
const teamQueryToken = activeTeamSearch?.nickname || 'NFL';

if (cleanHandle) {
  const q = focusTerm ? `from:${cleanHandle} "${focusTerm}"${sinceClause}` : `from:${cleanHandle} ${teamQueryToken}${sinceClause}`;
  return `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`;
}

  const cleanAuthor = String(authorName || '').trim();
  if (cleanAuthor && cleanAuthor.length >= 4 && !/beat wire|espn|rotowire/i.test(cleanAuthor)) {
    const q = focusTerm ? `"${cleanAuthor}" "${focusTerm}"${sinceClause}` : `"${cleanAuthor}" ${teamQueryToken}${sinceClause}`;
    return `https://x.com/search?q=${encodeURIComponent(q)}&src=typed_query&f=live`;
  }

  if (cleanPlayer) {
    return buildXPlayerScoopSearchUrl(cleanPlayer);
  }
  return buildXBeatListSearchUrl('trusted');
}

function normalizeComparableHref(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return '';
  return s
    .replace(/^https?:\/\/(?:www\.|mobile\.)?/i, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
    .toLowerCase();
}

function tokenizeSocialMatchText(raw = '') {
  const activeTeam = resolveTeamConfig(ACTIVE_TEAM_CONTEXT?.team || getActiveTeamConfig());
  const teamStopTokens = new Set(
    [
      '49ers', 'niners', 'francisco', 'shanahan',
      activeTeam?.nickname,
      activeTeam?.city,
      activeTeam?.coachesSeed?.hc,
      activeTeam?.coachesSeed?.gm
    ]
      .filter(Boolean)
      .flatMap(v => String(v).toLowerCase().split(/\s+/))
      .filter(w => w.length >= 3)
  );
  return String(raw || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\bwww\.\S+/g, ' ')
    .replace(/\bread:\s*$/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(
      w =>
        w.length >= 4 &&
        !teamStopTokens.has(w) &&
        !/^(today|practice|week|sunday|monday|tuesday|wednesday|thursday|friday|saturday|coach|said|says|report|reports|season|team|teams|players|player|have|been|with|from|that|this|they|their|will|after|before|into|more|also)$/.test(
          w
        )
    );
}

/**
 * Resolves the best authentic destination permalink for a social/wire item (strictly X-first):
 * 1. Preserves real direct `x.com/<handle>/status/<id>` (upgrading `twitter.com` -> `x.com`) URLs.
 * 2. Cross-matches against `directSocialPosts` to upgrade Bluesky mirrors and wire blurbs to an
 *    analogous direct `https://x.com/<handle>/status/<id>` post whenever discoverable!
 * 3. Falls back to verified `bsky.app/profile/<actor>/post/<rkey>`, `rotowire.com/football/player/...`,
 *    `49ers.com/team/transactions/...`, and verified article URLs only when no analogous X link exists.
 * 4. Falls back to `buildTargetedOriginalTweetUrl` only when a tweet item has no direct post URL at all.
 */
export function resolveOriginalTweetUrl(item = {}, directSocialPosts = []) {
  const rawUrl = String(item?.url || '').trim();
  if (isDirectXStatusUrl(rawUrl)) {
    const m = rawUrl.match(/\/([A-Za-z0-9_]+)\/status\/(\d+)/i);
    return `https://x.com/${m[1]}/status/${m[2]}`;
  }
  if (/^https?:\/\/(?:www\.)?[a-z0-9-]+\.com\/team\/transactions\//i.test(rawUrl)) {
    return rawUrl.startsWith('http://') ? `https://${rawUrl.slice(7)}` : rawUrl;
  }
  if (/^https?:\/\/(?:www\.)?rotowire\.com\/+football\/player\/[a-z0-9-]+/i.test(rawUrl)) {
    const httpsRw = rawUrl.startsWith('http://') ? `https://${rawUrl.slice(7)}` : rawUrl;
    return httpsRw.replace(/^(https:\/\/[^/?#]+)\/\/+/i, '$1/');
  }

  // Preserve direct ESPN full story URLs
  if (/^https?:\/\/(?:www\.|m\.)?espn\.com\/nfl\/story\/_\/id\/\d+/i.test(rawUrl)) {
    return rawUrl.startsWith('http://') ? `https://${rawUrl.slice(7)}` : rawUrl;
  }

  // For non-tweet article items (including ESPN Injury Wire articles with #:~:text= anchors), keep their HTTPS URL
  if (
    rawUrl &&
    !/^https?:\/\/bsky\.app\//i.test(rawUrl) &&
    item?.type !== 'tweet' &&
    item?.type !== 'social'
  ) {
    return rawUrl.startsWith('http://') ? `https://${rawUrl.slice(7)}` : rawUrl;
  }

  const primaryPlayerName =
    item?.mentionedPlayers?.[0]?.name ||
    item?.primaryPlayer?.name ||
    '';
  const normPlayer = primaryPlayerName
    .toLowerCase()
    .replace(/\b(jr\.?|sr\.?|ii|iii|iv|v)\b/g, '')
    .replace(/[^a-z0-9]/g, '');
  const surname = primaryPlayerName
    .replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '')
    .trim()
    .split(/\s+/)
    .slice(-1)[0]
    ?.toLowerCase();

  const bskyHandleFallback = extractXHandleFromBskyUrl(rawUrl) || extractXHandleFromBskyUrl(item?.authorProfileUrl);
  const itemAuthorEntry = resolveReporterFromNameOrHandle(
    item?.reporterId || item?.authorHandle || bskyHandleFallback || item?.author || item?.reporterName
  );
  const effectiveHandle = item?.authorHandle || itemAuthorEntry?.handle || bskyHandleFallback || '';
  const itemHandleLower = String(effectiveHandle)
    .replace(/^@/, '')
    .toLowerCase();
  const itemAuthorLower = String(item?.author || item?.reporterName || itemAuthorEntry?.name || '')
    .trim()
    .toLowerCase();
  const itemPubMs = item?.publishedAt ? Date.parse(item.publishedAt) : NaN;

  const hasExistingBskyPermalink = isBlueskyPostUrl(rawUrl);
  const isAggregatorMirrorBsky =
    hasExistingBskyPermalink &&
    /\/profile\/(?:nfltraderumors|insidenflnews|nflnewsreposterbot|49erswebzone|nbcs49ers|nbcsportsbayarea|profootballtalk|adamscheftermirror)/i.test(
      rawUrl
    );
  const itemExtComparable = normalizeComparableHref(item?.externalUrl || '');
  const itemTextTokens = new Set(
    tokenizeSocialMatchText(`${item?.fullText || ''} ${item?.title || ''} ${item?.headline || ''}`)
  );

  // Cross-match against direct `x.com/.../status/...` (strictly prioritized #1) or `bsky.app/profile/.../post/...` posts in the feed
  if (Array.isArray(directSocialPosts) && directSocialPosts.length > 0 && (itemHandleLower || itemAuthorLower || isAggregatorMirrorBsky)) {
    let bestDirectXUrl = null;
    let bestDirectXScore = 0;
    let bestDirectBskyUrl = null;

    for (const dp of directSocialPosts) {
      const dpUrl = String(dp?.url || '').trim();
      if (!dpUrl || !isDirectSocialPostUrl(dpUrl) || /\/team\/transactions\//i.test(dpUrl) || dpUrl.includes('rotowire.com')) {
        continue;
      }

      const dpIsX = isDirectXStatusUrl(dpUrl);
      if (hasExistingBskyPermalink && !dpIsX) {
        continue;
      }

      const dpBskyFallback = extractXHandleFromBskyUrl(dpUrl) || extractXHandleFromBskyUrl(dp?.authorProfileUrl);
      const dpEntry = resolveReporterFromNameOrHandle(
        dp?.reporterId || dp?.authorHandle || dpBskyFallback || dp?.author || dp?.reporterName
      );
      const dpHandleLower = String(dp?.authorHandle || dpEntry?.handle || dpBskyFallback || '')
        .replace(/^@/, '')
        .toLowerCase();
      const dpAuthorLower = String(dp?.author || dp?.reporterName || dpEntry?.name || '')
        .trim()
        .toLowerCase();
      const dpExtComparable = normalizeComparableHref(dp?.externalUrl || '');
      const sharesExactExternalArticle = Boolean(
        itemExtComparable && dpExtComparable && itemExtComparable === dpExtComparable
      );

      const sameAuthorOrHandle = itemHandleLower
        ? dpHandleLower === itemHandleLower ||
          (itemHandleLower === 'nbcsauthentic' && dpHandleLower === 'nbcs49ers') ||
          (itemHandleLower === 'nbcs49ers' && dpHandleLower === 'nbcsauthentic')
        : Boolean(itemAuthorLower && dpAuthorLower === itemAuthorLower);

      if (!sameAuthorOrHandle && !sharesExactExternalArticle && !isAggregatorMirrorBsky) {
        continue;
      }

      const dpPubMs = dp?.publishedAt ? Date.parse(dp.publishedAt) : NaN;
      const maxWindowMs = sharesExactExternalArticle
        ? 24 * 3_600_000
        : hasExistingBskyPermalink
          ? 12 * 3_600_000
          : 10 * 3_600_000;
      if (Number.isFinite(itemPubMs) && Number.isFinite(dpPubMs)) {
        if (Math.abs(itemPubMs - dpPubMs) > maxWindowMs) continue;
      }

      const dpTextRaw = `${dp?.fullText || ''} ${dp?.title || ''}`;
      const dpTextLower = dpTextRaw.toLowerCase();
      const mentionsSamePlayer =
        (normPlayer &&
          Array.isArray(dp?.mentionedPlayers) &&
          dp.mentionedPlayers.some(
            mp =>
              String(mp?.name || '')
                .toLowerCase()
                .replace(/\b(jr\.?|sr\.?|ii|iii|iv|v)\b/g, '')
                .replace(/[^a-z0-9]/g, '') === normPlayer
          )) ||
        (surname &&
          surname.length >= 4 &&
          new RegExp(`\\b${surname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(dpTextLower));

      if (!mentionsSamePlayer && normPlayer && !sharesExactExternalArticle) continue;

      let containment = 0;
      let jaccard = 0;
      let sharedCount = 0;
      if (itemTextTokens.size >= 2) {
        const dpTokenSet = new Set(tokenizeSocialMatchText(dpTextRaw));
        for (const w of dpTokenSet) {
          if (itemTextTokens.has(w)) sharedCount++;
        }
        const denomMin = Math.min(itemTextTokens.size, dpTokenSet.size || 1);
        const union = itemTextTokens.size + dpTokenSet.size - sharedCount;
        containment = denomMin > 0 ? sharedCount / denomMin : 0;
        jaccard = union > 0 ? sharedCount / union : 0;
      }

      if (!sharesExactExternalArticle) {
        if (hasExistingBskyPermalink) {
          // Strict overlap threshold prevents unrelated same-day tweets by the same reporter from hijacking each other,
          // while accurately pairing true cross-posts (and aggregator mirrors citing the same exact transaction/restructure)
          const minShared = Math.min(sameAuthorOrHandle ? 4 : 5, itemTextTokens.size);
          const minContainment = sameAuthorOrHandle ? 0.56 : 0.72;
          const minJaccard = sameAuthorOrHandle ? 0.4 : 0.55;
          if (
            itemTextTokens.size >= 3 &&
            (sharedCount < minShared || (containment < minContainment && jaccard < minJaccard))
          ) {
            continue;
          }
        } else if (itemTextTokens.size >= 3) {
          const minRequiredOverlap = Math.min(3, itemTextTokens.size);
          if (sharedCount < minRequiredOverlap) continue;
        }
      }

      if (dpIsX) {
        const candidateX = dpUrl.replace(/^https?:\/\/(?:www\.|mobile\.)?twitter\.com\//i, 'https://x.com/').replace(/^http:\/\/x\.com\//i, 'https://x.com/');
        const matchScore =
          (sharesExactExternalArticle ? 10 : 0) +
          (sameAuthorOrHandle ? 4 : 0) +
          containment * 5 +
          jaccard * 3;
        if (matchScore > bestDirectXScore) {
          bestDirectXScore = matchScore;
          bestDirectXUrl = candidateX;
        }
        continue;
      }
      if (!hasExistingBskyPermalink && !bestDirectBskyUrl && isBlueskyPostUrl(dpUrl)) {
        bestDirectBskyUrl = dpUrl.startsWith('http://') ? `https://${dpUrl.slice(7)}` : dpUrl;
      }
    }

    if (bestDirectXUrl) return bestDirectXUrl;
    if (!hasExistingBskyPermalink && bestDirectBskyUrl) return bestDirectBskyUrl;
  }

  // When no analogous X status link is discoverable, preserve verified direct Bluesky post permalinks
  // (`https://bsky.app/profile/<actor>/post/<rkey>`) rather than overwriting with speculative X searches
  if (hasExistingBskyPermalink) {
    return rawUrl.startsWith('http://') ? `https://${rawUrl.slice(7)}` : rawUrl;
  }

  return buildTargetedOriginalTweetUrl({
    authorHandle: effectiveHandle,
    authorName: item?.author || item?.reporterName || '',
    playerName: primaryPlayerName,
    text: item?.fullText || item?.title || item?.headline || '',
    publishedAt: item?.publishedAt || ''
  });
}
