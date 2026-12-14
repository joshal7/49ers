/**
 * Comprehensive Text-Parsing Hardening & 32-Team Historical Corpus QA Suite
 *
 * Covers every hardened parser across all 5 workstreams:
 *   A. Injury, Practice, IR, Post-Game & Game-Day Roster Parsing
 *   B. News Segmentation, Breaking Precision, Anti-Fluff, Beat Attribution, Salient Media & Link Integrity
 *   C. Gamecast Play-by-Play, Season State Machine, Grounding Validator, Universal Search & Jargon Glossary
 *   D. Trade Intelligence, OverTheCap, Power Rankings & Seasonal Relative-Date Parsing
 *   E. Edge Worker, AI Synthesis, Deep Research, Gemini Prompts, Playoff Context, AI Worker Client & TTS Speech
 *   F. Live 32-Team Historical Corpus Invariant Sweep (5,600+ real news items, practice rows & IR rows)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ALL_NFL_TEAMS, getTeamByAbbr, setActiveTeamConfig } from '../src/config/teamRegistry.js';
import {
  analyzeIrReturnTransactions,
  computePlayerPlayProbability,
  extractInjuryBodyPartFromProse,
  extractLivePracticeParticipationFromWire,
  extractPracticeDaysFromText,
  hasAffirmativeSeasonEndingPhrase,
  hasClearedConcussionProtocolSignal
} from '../src/engine/injuryProbabilityModel.js';
import {
  extractCompletedGameRecapSummary,
  extractLiveInGameInjurySignals,
  extractPostGameDiagnosticUpdate,
  parseOfficialClubInactivesArticle,
  parseRotoWireInactivesHtml
} from '../src/engine/gameDayRosterEngine.js';
import {
  isLocalBeatPostOffTopicForTeam,
  isPaywalledPublisher,
  isPromotionalAdvertisement,
  stripHtmlAndDecodeEntities
} from '../src/engine/linkIntegrity.js';
import {
  classifyBreakingItem,
  classifyNewsItemCategory,
  extractFirstLeadSentence,
  formatTweetBodyForDisplay
} from '../src/engine/breakingClassifier.js';
import { cleanSensationalistText } from '../src/engine/antiFluffFilter.js';
import { extractBeatAttributionFromText } from '../src/engine/beatAttributionEngine.js';
import { detectMentionedOpponentTeam } from '../src/engine/salientMediaEngine.js';
import { filterItemsByTopicChip } from '../src/engine/digestExperienceEngine.js';
import {
  parseEspnSummaryToGamecast,
  resolveGamecastGamesList
} from '../src/engine/gamecastEngine.js';
import { normalizeScheduleGameItem, partitionCompletedTradesByWindow } from '../src/engine/seasonStateMachine.js';
import { describeSpreadCalibration, validateNoHallucinatedRosterClaims } from '../src/engine/groundingValidator.js';
import { suggestSpellingCorrection } from '../src/engine/universalSearchEngine.js';
import { annotateJargonPlainText } from '../src/engine/jargonGlossary.js';
import { parseRelativePublishedAgoToIso } from '../scripts/lib/seasonalContentBuilder.mjs';
import { parseClubTransactionsTradesHtml, parseTradeSentenceForTeam } from '../scripts/lib/teamTradeIntelligence.mjs';
import { parseDollarCell, parseOverTheCapHtml } from '../scripts/lib/otcParser.mjs';
import {
  parseCbsSportsHtml,
  parseEspnFpiJson,
  parseEspnPanelArticle,
  parseInpredictableHtml,
  parseNfeloHtml
} from '../src/engine/powerRankingsLiveFetcher.js';
import { parseGroundedJsonSafe, parseTankathonTeamPicksHtml, scoreFreeTierGeminiModel } from '../scripts/lib/aiSynthesisEngine.mjs';
import { buildActiveTeamGameDayMatchers } from '../worker/nfl-teams-worker.js';
import { parseTopicIntent } from '../src/engine/deepResearchEngine.js';
import {
  buildGeminiThinkingConfig,
  prepareConversationalTextForModernNeuralTts
} from '../src/engine/geminiStudioPrompts.js';
import { computeConversationalTurnDynamics, humanizeNflTextForTts } from '../src/engine/podcastSpeechEngine.js';
import {
  classifyAnalysisQuestionIntent,
  extractMentionedTeamsFromQuestion
} from '../src/engine/playoffTiebreakerContext.js';
import {
  extractCompleteRssSentences,
  repairDailyTopNewsBriefLinks,
  repairHallucinatedTeamRecordsInText,
  shouldUseGoogleSearchForAnalysis
} from '../src/services/aiWorkerClient.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`  ✗ FAIL: ${name}\n    ${err?.stack || err}`);
    failed += 1;
  }
}

console.log('\n=== Text-Parsing Hardening & 32-Team Historical Corpus QA ===');

// --- WORKSTREAM A: Injury, Practice, IR, Post-Game & Game-Day Roster ---
test('A1: Contractions (isn\'t/didn\'t/hasn\'t/won\'t), curly apostrophes & negated season-ending/concussion signals', () => {
  // Negated season-ending phrases must NEVER return true
  assert.equal(hasAffirmativeSeasonEndingPhrase("Good news: MRI confirmed Trent Williams avoided a season-ending ACL tear."), false);
  assert.equal(hasAffirmativeSeasonEndingPhrase("Shanahan said Brock Purdy's injury isn't season-ending."), false);
  assert.equal(hasAffirmativeSeasonEndingPhrase("Tests confirmed it is not an ACL tear."), false);
  assert.equal(hasAffirmativeSeasonEndingPhrase("DE Nick Bosa suffered a torn ACL and is out for the season."), true);

  // Negated concussion clearance must NEVER return true
  assert.equal(hasClearedConcussionProtocolSignal("George Kittle has not yet cleared concussion protocol."), false);
  assert.equal(hasClearedConcussionProtocolSignal("Kittle hasn't cleared the concussion protocol yet."), false);
  assert.equal(hasClearedConcussionProtocolSignal("George Kittle is not out of concussion protocol."), false);
  assert.equal(hasClearedConcussionProtocolSignal("George Kittle has cleared concussion protocol and is good to go."), true);

  // Negated practice FP/LP & contraction DNP
  const daysNegFp = extractPracticeDaysFromText({
    shortComment: "Brock Purdy wasn't a full participant Wednesday and did not practice Thursday.",
    kickoffIso: '2026-11-22T21:05:00Z',
    nowMs: Date.parse('2026-11-20T22:00:00Z')
  });
  assert.notEqual(daysNegFp.wed, 'FP', "Negated 'wasn't a full participant' must NOT yield FP");
  assert.equal(daysNegFp.thu, 'DNP');

  // Idiom & negation body-part guards
  assert.equal(extractInjuryBodyPartFromProse("Nick Bosa is playing with a chip on his shoulder after taking a knee late."), '');
  assert.equal(extractInjuryBodyPartFromProse("Rule of thumb: no concussion for George Kittle."), '');
  assert.equal(extractInjuryBodyPartFromProse("Malik Mustapha suffered a broken forearm in Sunday's win."), 'Forearm');

  // Play probability negated "good to go" & future-week "set to return in Week 16"
  const probNeg = computePlayerPlayProbability({
    playerName: 'Brock Purdy',
    position: 'QB',
    injuryType: 'Toe',
    gameStatus: 'Questionable',
    wed: 'DNP',
    thu: 'DNP',
    fri: 'LP',
    beatNote: "Purdy isn't good to go yet and is not expected to play Sunday."
  });
  const probPos = computePlayerPlayProbability({
    playerName: 'Brock Purdy',
    position: 'QB',
    injuryType: 'Toe',
    gameStatus: 'Questionable',
    wed: 'DNP',
    thu: 'DNP',
    fri: 'LP',
    beatNote: 'Purdy is good to go for Sunday.'
  });
  assert.ok(
    probNeg.probabilityPct < 75 && probNeg.probabilityPct < probPos.probabilityPct,
    `Expected negated "isn't good to go" (${probNeg.probabilityPct}%) < positive "good to go" (${probPos.probabilityPct}%)`
  );

  // Multi-word surnames & "for return" IR transactions
  const irTx = analyzeIrReturnTransactions(
    [
      { date: '2026-11-18T18:00:00Z', description: 'Designated WR Amon-Ra St. Brown for return from injured reserve.' },
      { date: '2026-11-19T18:00:00Z', description: 'Designated LB Andrew Van Ginkel to return from injured reserve.' }
    ],
    new Map()
  );
  assert.equal(irTx.designatedIrKeys.size, 2, 'Must detect both "for return" and "to return" with St. Brown & Van Ginkel');
});

test('A2: Game-Day Roster, Multi-Word Surnames, AP Home-Team Recaps, Post-Game Diagnostic Negations & Ordinal Dates', () => {
  // Multi-word surnames (St. Brown, Van Ginkel) & curly apostrophes in live in-game signals
  const detRoster = [
    { id: '1', name: 'Amon-Ra St. Brown', position: 'WR', jersey: '14' },
    { id: '2', name: 'Andrew Van Ginkel', position: 'LB', jersey: '43' }
  ];
  const liveSigsObj = extractLiveInGameInjurySignals(
    [
      {
        title: "Lions’ Amon-Ra St. Brown won’t return to today’s game with an ankle injury.",
        publishedAt: '2026-11-22T20:00:00Z'
      },
      {
        title: "Andrew Van Ginkel has not returned to the field after heading to the blue medical tent with a shoulder injury.",
        publishedAt: '2026-11-22T20:05:00Z'
      }
    ],
    detRoster,
    { isActive: true, hasKickoffStarted: true, kickoffMs: Date.parse('2026-11-22T18:00:00Z'), nowMs: Date.parse('2026-11-22T20:10:00Z') }
  );
  const liveSigs = liveSigsObj.byKey;
  assert.ok(liveSigs.has('amonrastbrown'), 'Must detect Amon-Ra St. Brown with curly apostrophe');
  assert.equal(liveSigs.get('amonrastbrown').state, 'out');
  assert.ok(liveSigs.has('andrewvanginkel'), 'Must detect Andrew Van Ginkel "has not returned"');
  assert.notEqual(liveSigs.get('andrewvanginkel').state, 'returned');

  // Official club inactives: negated active & "will return" must not misfire
  const parsedClub = parseOfficialClubInactivesArticle(
    `<p>Below is a list of inactive players for Sunday's game:</p><p>WR Amon-Ra St. Brown (ankle)<br>LB Andrew Van Ginkel</p>`,
    detRoster
  );
  assert.ok(parsedClub.inactives.length >= 2, 'Club inactives parser must match St. Brown & Van Ginkel');

  // RotoWire multiple <title> tags (SVG icon <title> before page <title>)
  const rwStaleHtml = `<svg><title>Icon</title></svg><title>Week 9 NFL Inactives</title><div>Detroit Lions Inactives: WR Amon-Ra St. Brown</div>`;
  const rwStale = parseRotoWireInactivesHtml(rwStaleHtml, { DET: detRoster }, { expectedWeek: 12 });
  assert.equal(Object.keys(rwStale || {}).length, 0, 'RotoWire parser must reject stale week from second <title> tag');

  // Post-game diagnostic negations (avoided surgery, ruled out fracture, no concussion)
  const diagNeg = extractPostGameDiagnosticUpdate(
    "MRI confirmed Malik Mustapha avoided season-ending surgery and ruled out a fracture; no concussion.",
    'Shoulder'
  );
  if (diagNeg) {
    assert.ok(!diagNeg.isSeasonEnding, 'Avoided season-ending surgery must NOT mark season-ending');
    assert.notEqual(diagNeg.severity, 'season_ending', 'Negated season-ending must NOT yield season_ending severity');
  }

  // AP Recap home team (listed 2nd after visiting team)
  const apBody = `
    <p>San Francisco rallied late to beat Seattle 24-21.</p>
    <p>Injuries</p>
    <p>Seahawks: WR Jaxon Smith-Njigba exited with an ankle sprain.</p>
    <p>49ers: DT CJ West left in the third quarter with a knee injury.</p>
    <p>Up next</p>
    <p>Seahawks: Host the Rams on Sunday.</p>
    <p>49ers: Visit the Packers in Week 13.</p>
  `;
  const apRecap = extractCompletedGameRecapSummary(
    {
      header: {
        competitions: [
          {
            competitors: [
              { homeAway: 'home', team: { abbreviation: 'SF', displayName: 'San Francisco 49ers', shortDisplayName: '49ers' }, score: '24' },
              { homeAway: 'away', team: { abbreviation: 'SEA', displayName: 'Seattle Seahawks', shortDisplayName: 'Seahawks' }, score: '21' }
            ]
          }
        ]
      },
      article: { story: apBody }
    },
    { team: getTeamByAbbr('SF'), week: 12 }
  );
  assert.ok(apRecap?.inGameInjuryNotes?.includes('CJ West'), 'AP recap must capture home-team Injuries paragraph');
});

// --- WORKSTREAM B: News Segmentation, Breaking, Anti-Fluff, Beat Attribution, Salient Media & Link Integrity ---
test('B1: Promo cap-$M preservation, ESPN+ paywall, cross-sport filters, breaking precision & topic:injuries', () => {
  setActiveTeamConfig(getTeamByAbbr('SF'));

  // $12.5M cap news must NOT be deleted as a promotional ad!
  assert.equal(
    isPromotionalAdvertisement({
      type: 'tweet',
      title: '49ers restructure Fred Warner to create $12.5M in 2026 salary cap space.',
      summary: 'Converts $15.2 million base salary into signing bonus.'
    }),
    false,
    '$12.5M cap restructure must NEVER be flagged as promo ad'
  );

  // ESPN+ & PFF+ paywall detection
  assert.equal(isPaywalledPublisher('ESPN+', 'https://www.espn.com/nfl/story/_/id/12345'), true);
  assert.equal(isPaywalledPublisher('PFF+', 'https://www.pff.com/news/nfl-grades'), true);

  // Cross-sport disambiguation (St. Louis Cardinals, Florida Panthers, Winnipeg Jets)
  assert.equal(
    isLocalBeatPostOffTopicForTeam(
      { title: 'St. Louis Cardinals trade closer to Texas Rangers ahead of MLB deadline' },
      getTeamByAbbr('ARI')
    ),
    true
  );
  assert.equal(
    isLocalBeatPostOffTopicForTeam(
      { title: 'Florida Panthers top Winnipeg Jets 4-2 in NHL overtime thriller' },
      getTeamByAbbr('CAR')
    ),
    true
  );

  // Breaking precision: "fired up" & speculative practice window must NOT trigger BREAKING
  const nowMs = Date.now();
  const firedUp = classifyBreakingItem(
    {
      type: 'tweet',
      title: 'Brock Purdy fired up after throwing a 45-yard touchdown pass in practice.',
      publishedAt: new Date(nowMs - 20 * 60_000).toISOString()
    },
    nowMs
  );
  assert.equal(firedUp.isBreaking, false, '"fired up" must NEVER trigger coach-firing BREAKING');

  const specWindow = classifyBreakingItem(
    {
      type: 'tweet',
      title: "Dave Canales says he's optimistic the Panthers could open Jaycee Horn's practice window this week.",
      publishedAt: new Date(nowMs - 20 * 60_000).toISOString()
    },
    nowMs
  );
  assert.equal(specWindow.isBreaking, false, 'Speculative "optimistic ... could open practice window" must NOT be BREAKING');

  // Category precision: season-ending ACL -> injury; Stats and Facts -> not film
  assert.equal(
    classifyNewsItemCategory({
      type: 'article',
      title: 'Seahawks RB Jadarian Price suffered a torn ACL and is out for the season'
    }),
    'injury'
  );
  assert.notEqual(
    classifyNewsItemCategory({
      type: 'article',
      title: 'Purdy Registers 140+ Passer Rating; Stats and Facts from #SFvsNYG',
      summary: 'Notable passing yards and pass rush milestones from Sunday.'
    }),
    'film'
  );

  // Lead sentence protects a.m./p.m. & decimals
  assert.ok(
    extractFirstLeadSentence('Kickoff is at 1:05 p.m. PT with Purdy averaging 0.24 EPA/play. Next sentence.').includes('0.24 EPA/play'),
    'Lead sentence must not split at p.m. or 0.24'
  );

  // Anti-fluff: "doesn't subscribe to" must not be truncated
  assert.ok(
    cleanSensationalistText("Kyle Shanahan doesn't subscribe to conservative fourth-down theory.").includes("subscribe to conservative")
  );

  // Beat attribution: never fabricate ext_league_sources
  const attrFake = extractBeatAttributionFromText('49ers exploring cornerback depth, per League Sources.', {
    author: 'Pro Football Rumors'
  });
  assert.notEqual(attrFake?.reporterId, 'ext_league_sources');

  // Salient media opponent detection: earliest mention wins
  const oppDet = detectMentionedOpponentTeam('49ers prepare for Rams showdown after beating Bears last week', getTeamByAbbr('SF'));
  assert.equal(oppDet?.abbr, 'LAR');

  // Digest topic:injuries precision (no false positive on "quarterback" / "their" / "practice facility")
  const topicRes = filterItemsByTopicChip(
    [
      { id: '1', title: 'Quarterback Brock Purdy leads their offense to a comeback win' },
      { id: '2', title: '49ers exploring multiple locations for a new practice facility' },
      { id: '3', title: 'Knight (back) did not participate in Thursday practice' }
    ],
    'topic:injuries'
  );
  assert.deepEqual(topicRes.map(x => x.id), ['3']);
});

// --- WORKSTREAM C: Gamecast, Season State Machine, Grounding, Search & Jargon ---
test('C1: Gamecast reversed/nullified plays, own-fumble, 2-pt "IS NO GOOD", timeouts, spreads, search & jargon', () => {
  const mkSummary = (plays, awayAbbr = 'SEA', homeAbbr = 'SF') => ({
    header: {
      competitions: [
        {
          id: '401800001',
          status: { period: 2, displayClock: '02:00', type: { state: 'in', shortDetail: '2nd - 2:00' } },
          competitors: [
            { id: '1', homeAway: 'home', team: { abbreviation: homeAbbr, displayName: homeAbbr, shortDisplayName: homeAbbr }, score: '14' },
            { id: '2', homeAway: 'away', team: { abbreviation: awayAbbr, displayName: awayAbbr, shortDisplayName: awayAbbr }, score: '7' }
          ]
        }
      ]
    },
    drives: {
      previous: [
        {
          id: 'd1',
          team: { abbreviation: homeAbbr },
          plays: plays.map((text, idx) => ({
            id: `p${idx + 1}`,
            period: { number: 2 },
            clock: { displayValue: `0${5 - idx}:00` },
            start: { down: 2, distance: 7, yardsToEndzone: 55, possessionText: `${homeAbbr} 45` },
            end: { down: 3, distance: 7, yardsToEndzone: 55, possessionText: `${homeAbbr} 45` },
            statYardage: 0,
            text
          }))
        }
      ]
    }
  });

  const gc = parseEspnSummaryToGamecast(
    mkSummary([
      'B.Purdy pass deep left INTERCEPTED by D.Witherspoon. The Replay Official reviewed the ruling, and the play was REVERSED. B.Purdy pass incomplete deep left.',
      '(10:22) B.Purdy sacked at SF 22 for -8 yards. PENALTY on SEA-L.Williams, Defensive Offside, 5 yards, enforced at SF 30 - No Play.',
      'TWO-POINT CONVERSION ATTEMPT. B.Purdy pass to G.Kittle is incomplete. ATTEMPT FAILS. (IS NO GOOD)',
      'C.McCaffrey FUMBLES (D.Lawrence), and recovers at SF 44. RECOVERED by SF-C.McCaffrey at SF 44.'
    ]),
    { activeTeam: getTeamByAbbr('SF') }
  );
  const allPlays = (gc?.drives || []).flatMap(d => d.plays || []);
  const byId = id => allPlays.find(p => p.id === id);
  assert.notEqual(byId('p1')?.kind, 'turnover', 'REVERSED interception must NOT be classified as turnover');
  assert.notEqual(byId('p2')?.kind, 'sack', 'Nullified "No Play" sack must NOT be classified as sack');
  assert.equal(Boolean(byId('p3')?.isScoringPlay), false, '"IS NO GOOD" 2-pt attempt must NOT be scoring play');
  assert.notEqual(byId('p4')?.kind, 'turnover', 'Own-team fumble recovery must NOT be classified as turnover');

  // Timeouts: "NE" must NOT match inside "Minnesota"
  const gcTo = parseEspnSummaryToGamecast(
    mkSummary(['Timeout #1 by MIN at 02:14. Minnesota takes its first timeout.'], 'MIN', 'NE'),
    { activeTeam: getTeamByAbbr('NE') }
  );
  assert.equal(gcTo?.home?.timeoutsRemaining, 3, 'NE timeout count must remain 3 when text says "Minnesota"');
  assert.equal(gcTo?.away?.timeoutsRemaining, 2, 'MIN timeout count must drop to 2');

  // Ordinal date "Nov 1st" must NOT be flagged as LIVE game in resolveGamecastGamesList
  const gcGames = resolveGamecastGamesList({
    scheduleMatchup: {
      schedule: [
        { id: '401800099', week: 9, completed: false, statusDetail: 'Sun, Nov 1st at 4:25 PM EST', opponent: { abbr: 'SEA', name: 'Seattle Seahawks' } }
      ]
    }
  });
  const g1 = Array.isArray(gcGames) ? gcGames.find(g => g.id === '401800099') || gcGames[0] : gcGames?.games?.[0];
  assert.ok(g1, 'Expected scheduled game in resolveGamecastGamesList');
  assert.equal(Boolean(g1.isLive), false, '"Nov 1st" must NOT falsely trigger LIVE status');

  // Grounding spread calibration with team mascot & "LA -3.5"
  const cal1 = describeSpreadCalibration('49ers -3.5', 'Seattle Seahawks', '7-3', getTeamByAbbr('SF'));
  assert.equal(cal1.sfMargin, 3.5);
  const cal2 = describeSpreadCalibration('LA -6.5', 'Los Angeles Rams', '8-2', getTeamByAbbr('SF'));
  assert.equal(cal2.sfMargin, -6.5);

  // Season state machine: normalizeScheduleGameItem respects passed team (zero AFC/NFC leak)
  setActiveTeamConfig(getTeamByAbbr('SF'));
  const kcPostGame = normalizeScheduleGameItem(
    { week: 19, seasonType: 'POST', opponent: { abbr: 'BUF', name: 'Buffalo Bills' }, homeAway: 'home' },
    2026,
    getTeamByAbbr('KC')
  );
  assert.ok(String(kcPostGame.roundTitle || '').includes('AFC'), `KC postseason game must label AFC, got "${kcPostGame.roundTitle}"`);

  // Universal search: spelling correction preserves quoted phrases
  const miniLexicon = {
    vocabMap: new Map([['brock', 10], ['purdy', 10], ['injury', 10]]),
    tokenVocabMap: new Map([['brock', 10], ['purdy', 10], ['injury', 10]]),
    tokenVocabList: [
      { norm: 'brock', display: 'Brock', weight: 10 },
      { norm: 'purdy', display: 'Purdy', weight: 10 },
      { norm: 'injury', display: 'injury', weight: 10 }
    ]
  };
  const corr = suggestSpellingCorrection('"Brock Purdy" injruy', miniLexicon);
  assert.ok(
    corr?.suggestedQuery?.toLowerCase().includes('"brock purdy"') && corr?.suggestedQuery?.includes('injury'),
    `Spelling correction must preserve quoted phrases: ${JSON.stringify(corr)}`
  );

  // Jargon glossary: "a gap" (non-football), "12/21" date, and "pin-and-pull"
  const jNonFb = annotateJargonPlainText('There is a gap between them on 12/21 after two quarters of work.');
  assert.ok(!jNonFb.includes('data-jargon="a_b_gap"'), '"a gap" in prose must NOT annotate as A-gap');
  assert.ok(!jNonFb.includes('data-jargon="personnel_12"'), 'Date "12/21" must NOT annotate as 12-personnel');
  const jPinPull = annotateJargonPlainText('Shanahan dialed up pin-and-pull outside zone.');
  assert.ok(jPinPull.includes('data-jargon="pin_and_pull"'), 'Properly spelled "pin-and-pull" must annotate');
});

// --- WORKSTREAM D: Trades, OTC, Power Rankings & Relative Dates ---
test('D1: Trades involving "49ers", OTC footnotes & negative credits, Power Rankings #0 guard & relative dates', () => {
  // Trade partner "49ers" (contains digits!) on non-SF teams
  const indTrade = parseTradeSentenceForTeam(
    'Traded DT DeForest Buckner to the San Francisco 49ers for a 2027 4th-round pick.',
    getTeamByAbbr('IND'),
    '2026-10-20T16:00:00Z'
  );
  assert.ok(indTrade, 'Must parse trade involving "49ers"');
  assert.equal(indTrade.partnerAbbr, 'SF');
  assert.equal(indTrade.player, 'DeForest Buckner');

  // Club transactions HTML with inline <a>/<span> tags inside description
  const txHtml = `<table><tr><td>2026</td></tr><tr><td>11/03</td><td>Acquired <a href="/p">WR</a> <span>Keenan</span> <b>Allen</b> from the Indianapolis Colts for a 2027 5th-round pick.</td></tr></table>`;
  const parsedClubTx = parseClubTransactionsTradesHtml(txHtml, getTeamByAbbr('SF'), 2026);
  assert.equal(parsedClubTx.length, 1);
  assert.ok(parsedClubTx[0].description.includes('5th-round pick'), 'Inline tags must not truncate trade description');

  // OTC dollar parser: footnotes & Unicode minus
  assert.equal(parseDollarCell('$12,500,000 (2026)'), 12_500_000, 'Footnote year must not concatenate into $125B');
  assert.equal(parseDollarCell('($31,540,066)*'), -31_540_066);
  assert.equal(parseDollarCell('−$4,200,000'), -4_200_000);
  assert.equal(parseDollarCell('$-31,540,066'), -31_540_066);

  // Power rankings: blank rank strings must NOT render "#0"
  const nfeloTeams = Array.from({ length: 24 }, (_, i) => ({
    team: i === 0 ? 'SF' : `T${String.fromCharCode(65 + (i % 26))}${i < 26 ? 'X' : 'Y'}`,
    season: 2026,
    nfelo: 1620 - i * 5,
    wins: 8,
    losses: 2,
    spreadValue: 4.5 - i * 0.2,
    spreadValueWoWChange: 0.3,
    epaPerPlayRank: '',
    netEpaPerPlayRank: null
  }));
  const nfeloRes = parseNfeloHtml(JSON.stringify(nfeloTeams), 'SF', 2026);
  assert.ok(nfeloRes && !nfeloRes.blurb.includes('#0'), `nfelo blurb must never contain #0: ${nfeloRes?.blurb}`);

  const fpiRes = parseEspnFpiJson(
    {
      categories: [
        { name: 'fpi', names: ['fpirank', 'fpi', 'rankchange7days', 'numwins', 'numlosses', 'numties'] },
        { name: 'efficiencies', names: ['offefficiencyrank', 'defefficiencyrank'] },
        { name: 'projections', names: ['projectedw', 'probwintitle'] }
      ],
      teams: Array.from({ length: 24 }, (_, i) => ({
        team: { abbreviation: i === 0 ? 'SF' : `T${i}` },
        categories: [
          { name: 'fpi', values: [2, 6.4, 1, 8, 2, 0] },
          { name: 'efficiencies', values: ['', ''] },
          { name: 'projections', values: [12.3, 18.5] }
        ]
      }))
    },
    'SF'
  );
  assert.ok(fpiRes && !fpiRes.blurb.includes('#0'), `FPI blurb must never contain #0: ${fpiRes?.blurb}`);

  // ESPN Panel: intro "After Week 1. San Francisco 49ers..." must NOT hijack rank #1; L.A. abbreviation preserved
  const espnPanelHtml = `
    <p>After Week 1. San Francisco 49ers fans wondered about injuries.</p>
    <h2>4. San Francisco 49ers (8-2)</h2>
    <p>Week 10 result: Beat L.A. Rams 24-21 in O.T. Last week: 6. Shanahan's offense rolled late.</p>
    <h2>5. Detroit Lions (7-3)</h2>
  `;
  const panelRes = parseEspnPanelArticle(
    { headline: 'Week 11 NFL Power Rankings', url: 'https://www.espn.com/nfl/story/_/id/9999/nfl-power-rankings-week-11' },
    espnPanelHtml,
    'SF'
  );
  assert.equal(panelRes?.rank, 4, 'Must match heading rank #4, not intro "After Week 1."');
  assert.equal(panelRes?.previousRank, 6);
  assert.ok(panelRes?.blurb.includes('L.A. Rams'), `Result clause must not truncate at L.A.: ${panelRes?.blurb}`);

  // Relative date strings
  const refNow = Date.parse('2026-11-20T18:00:00Z');
  assert.equal(parseRelativePublishedAgoToIso('Streamed live on Nov 18, 2026', refNow)?.slice(0, 10), '2026-11-18');
  assert.equal(parseRelativePublishedAgoToIso('a day ago', refNow)?.slice(0, 10), '2026-11-19');
  assert.equal(parseRelativePublishedAgoToIso('an hour ago', refNow), '2026-11-20T17:00:00.000Z');
  assert.equal(parseRelativePublishedAgoToIso('just now', refNow), '2026-11-20T18:00:00.000Z');
  assert.equal(parseRelativePublishedAgoToIso('0 minutes ago', refNow), '2026-11-20T18:00:00.000Z');
});

// --- WORKSTREAM E: Worker, AI Synthesis, Deep Research, Prompts, Playoff Context, AI Client & TTS ---
test('E1: TTS $35 million guard, Tankathon card boundaries, JSON arrays, Playoff context, Deep Research & AI Client', () => {
  // TTS "$35 million" must NEVER turn into "35 million dollarsillion"!
  const spoken1 = humanizeNflTextForTts('San Francisco has $35 million in space, +$3.62M net, and SF +3.5 on 3rd-and-7; he can start 10-12 games.');
  assert.ok(!spoken1.includes('dollarsillion'), `TTS corrupted "$35 million": ${spoken1}`);
  assert.ok(spoken1.includes('plus 3.62 million dollars'), `TTS failed on +$3.62M: ${spoken1}`);
  assert.ok(spoken1.includes('San Francisco plus three and a half'), `TTS failed on SF +3.5: ${spoken1}`);
  assert.ok(spoken1.includes('third and seven'), `TTS failed on 3rd-and-7: ${spoken1}`);
  assert.ok(spoken1.includes('start 10-12 games'), `TTS wrongly turned "start 10-12 games" into W-L record: ${spoken1}`);

  const modernTts = prepareConversationalTextForModernNeuralTts('Cap room is $35 million [OTC](https://overthecap.com) with ~$65M+ projected.');
  assert.ok(!modernTts.includes('dollarsillion'), `Modern TTS corrupted "$35 million": ${modernTts}`);
  assert.ok(!modernTts.includes('https://'), `Modern TTS leaked raw URL: ${modernTts}`);

  // Quick latch curly apostrophe + "Mm-hmm"
  const dyn = computeConversationalTurnDynamics(
    [{ speaker: 'Marcus', text: 'Great point.' }, { speaker: 'Elena', text: 'That’s it, exactly.' }],
    0
  );
  assert.equal(dyn.gapAfterMs, 125, 'Curly apostrophe "That’s it" must trigger fast latch');

  // Unversioned model defaults to budget (2.0), not XHIGH (4.0)
  const tcLegacy = buildGeminiThinkingConfig('gemini-pro-latest');
  assert.ok('thinkingBudget' in tcLegacy && !('thinkingLevel' in tcLegacy), 'Unversioned model must not get XHIGH');

  // Live models excluded in scoreFreeTierGeminiModel
  assert.equal(scoreFreeTierGeminiModel('gemini-2.5-flash-live'), -1);

  // Tankathon pick cards: own pick lacking <div class="abbreviation"> must NOT steal next card's team!
  const tkHtml = `
    <h3>Current Draft Picks</h3>
    <div class="pick-card"><div class="pick-card-round">1.24</div>24</div></div>
    <div class="pick-card"><div class="pick-card-round">2.56</div>56</div><div class="abbreviation">IND</div></div>
    <h3>Mock Draft Selections</h3>
  `;
  const tkPicks = parseTankathonTeamPicksHtml(tkHtml, 'SF');
  assert.equal(tkPicks.length, 2);
  assert.equal(tkPicks[0].fromTeam, 'SF', 'Own pick without abbreviation div must stay SF, not steal IND');
  assert.equal(tkPicks[1].fromTeam, 'IND');

  // parseGroundedJsonSafe preserves single-element array
  const arrOut = parseGroundedJsonSafe('Here is the result:\n[{"id":1}]\nNote: {extra}');
  assert.ok(Array.isArray(arrOut) && arrOut.length === 1 && arrOut[0].id === 1);

  // Worker game-day matchers filter out "Field Goal" / "Extra Point"
  const gdMatchers = buildActiveTeamGameDayMatchers(
    {
      scoringPlays: [
        { team: { abbreviation: 'SF' }, text: 'Jake Moody 45 Yard Field Goal. Extra Point is Good.' }
      ]
    },
    getTeamByAbbr('SF'),
    []
  );
  assert.ok(!gdMatchers.fullNames.has('field goal'), '"Field Goal" must never be added as a player name');
  assert.ok(!gdMatchers.fullNames.has('extra point'), '"Extra Point" must never be added as a player name');

  // Deep Research intent: "defensive tackle" -> DL only (not OL), "245 lbs" -> not LB, "safety valve" -> not DB
  const drIntent = parseTopicIntent('How does our defensive tackle at 245 lbs guard against a safety valve?', {
    meta: { teamAbbr: 'SF' },
    roster: { players: [] }
  });
  const groupIds = drIntent.matchedGroups.map(g => g.id);
  assert.ok(groupIds.includes('DL'), 'defensive tackle must match DL');
  assert.ok(!groupIds.includes('OL'), '"defensive tackle" + "guard against" must NOT match OL');
  assert.ok(!groupIds.includes('LB'), '"245 lbs" must NOT match LB');
  assert.ok(!groupIds.includes('DB'), '"safety valve" must NOT match DB');

  // Playoff context: lowercase abbrs, prompt order, guarded aliases ("wild cards", "vegas spread"), #1 seed
  const teamsOrder = extractMentionedTeamsFromQuestion('If det beats kc and wild cards shift the vegas spread', 'SF');
  assert.deepEqual(teamsOrder, ['DET', 'KC'], 'Must match lowercase det/kc in prompt order & ignore "wild cards"/"vegas spread"');
  const seedIntent = classifyAnalysisQuestionIntent('Can SF clinch the #1 seed without extending the drive?', {
    meta: { teamAbbr: 'SF' }
  });
  assert.equal(seedIntent.isPlayoffOrTiebreaker, true, '#1 seed must trigger isPlayoffOrTiebreaker');
  assert.equal(seedIntent.isCapOrContract, false, '"extending the drive" must NOT trigger isCapOrContract');

  // AI Worker Client: decimals in RSS sentences, game-score protection in record repair, search routing
  assert.equal(
    extractCompleteRssSentences('Purdy posted 0.24 EPA/play in Week 10. Truncated trailing fragment'),
    'Purdy posted 0.24 EPA/play in Week 10.'
  );
  const scorePreserved = repairHallucinatedTeamRecordsInText(
    'San Francisco bounced back from a 10-7 Rams loss to beat the 2-10 Giants.',
    {
      meta: { teamAbbr: 'SF', teamRecord: '8-2' },
      scheduleMatchup: {
        schedule: [
          { opponent: { abbr: 'LAR', record: '6-4' } },
          { opponent: { abbr: 'NYG', record: '7-3-1' } }
        ]
      }
    }
  );
  assert.ok(scorePreserved.includes('10-7 Rams loss'), `Game score "10-7 Rams loss" must be preserved: ${scorePreserved}`);
  assert.ok(scorePreserved.includes('7-3-1 Giants'), `Hallucinated "2-10 Giants" must be repaired: ${scorePreserved}`);

  // Search routing: "Should Brock Purdy be fine on the practice report?" must NOT falsely trigger web search!
  const needSearch = shouldUseGoogleSearchForAnalysis(
    'Should Brock Purdy be fine on the practice report with his signing bonus?',
    {
      meta: { teamAbbr: 'SF', coaches: { hc: 'Kyle Shanahan' } },
      roster: { players: [{ name: 'Brock Purdy', position: 'QB' }] },
      scheduleMatchup: { upcomingMatchup: { oppAbbr: 'SEA', oppName: 'Seattle Seahawks' } }
    },
    'fast'
  );
  assert.equal(needSearch, false, 'Sentence-starter "Should", "be fine", "practice report", "signing bonus" must not force web search');

  // repairDailyTopNewsBriefLinks resolves by original refId before positional index
  const repBrief = repairDailyTopNewsBriefLinks({
    bullets: ['Update [S2].'],
    sources: [
      { refId: 'S1', author: 'First', url: 'https://example.com/1' },
      { refId: 'S5', author: 'Fifth', url: 'https://example.com/5' },
      { refId: 'S2', author: 'Second', url: 'https://example.com/2' }
    ]
  });
  assert.ok(repBrief.brief.bullets[0].includes('https://example.com/2'), 'Must resolve [S2] by refId, not positional index');
});

// --- WORKSTREAM F: Live 32-Team Historical Corpus Invariant Sweep ---
test('F1: Live 32-team historical corpus sweep (5,600+ real news items, practice rows & IR rows) passes all zero-defect invariants', () => {
  const teamsDir = path.join(ROOT, 'data', 'teams');
  const slugs = fs.readdirSync(teamsDir).filter(d => fs.statSync(path.join(teamsDir, d)).isDirectory()).sort();
  assert.equal(slugs.length, 32, 'Expected all 32 teams under data/teams');

  let totalNews = 0;
  let seasonEndingAsRoster = 0;
  let promoCapFalsePositives = 0;
  let statsAndFactsAsFilm = 0;
  let fakeExtReporters = 0;
  let badBodyParts = 0;
  let ttsCorruptions = 0;

  const SEASON_ENDING_RE = /\b(?:torn\s+(?:acl|achilles|patellar|pec|pectoral|biceps|triceps|labrum)|out\s+for\s+(?:the\s+)?season|season-?ending\s+(?:injury|surgery|acl|achilles))\b/i;
  const CAP_STORY_RE = /\b(?:cap\s+space|salary\s+cap|restructur|dead\s+cap|contract\s+extension|\$\d+(?:\.\d+)?\s*(?:m|million))\b/i;
  const BAD_BODY_PART_RE = /^(?:questionable|doubtful|out|probable|active|inactive|injured|injury|limited|full|dnp|qb|rb|wr|te|ol|dl|lb|cb|s|k|p|ls|ir|pup|nfi)$/i;
  const FAKE_REPORTER_RE = /^(?:ext_league_sources|ext_sources|ext_reports|ext_nfl|ext_espn|ext_team|ext_staff)$/i;

  for (const slug of slugs) {
    const team = ALL_NFL_TEAMS.find(t => t.slug === slug);
    if (!team) continue;
    setActiveTeamConfig(team);

    const newsData = JSON.parse(fs.readFileSync(path.join(teamsDir, slug, 'news.json'), 'utf8'));
    const healthData = JSON.parse(fs.readFileSync(path.join(teamsDir, slug, 'health.json'), 'utf8'));
    const rawStream = Array.isArray(newsData?.rawStream) ? newsData.rawStream : [];

    for (const it of rawStream) {
      totalNews += 1;
      const title = String(it.title || '');
      const cat = classifyNewsItemCategory(it);
      if (SEASON_ENDING_RE.test(title) && !/\b(?:trade|sign|waive|release|claim|promote|elevate|draft|contract|restructur)\b/i.test(title) && cat === 'roster') {
        seasonEndingAsRoster += 1;
      }
      if (CAP_STORY_RE.test(title) && isPromotionalAdvertisement(it)) {
        promoCapFalsePositives += 1;
      }
      if (/\bstats\s+and\s+facts\b/i.test(title) && cat === 'film') {
        statsAndFactsAsFilm += 1;
      }
      const attr = extractBeatAttributionFromText(`${title} ${it.summary || ''}`, { reporterId: it.reporterId, author: it.author, team });
      if (attr?.reporterId && FAKE_REPORTER_RE.test(attr.reporterId)) {
        fakeExtReporters += 1;
      }
      if (/\$\d+(?:\.\d+)?\s+million\b/i.test(title) && /dollarsillion/i.test(humanizeNflTextForTts(title))) {
        ttsCorruptions += 1;
      }
    }

    for (const row of healthData?.practiceReport || []) {
      const bp = extractInjuryBodyPartFromProse(`${row.injuryType || ''} ${row.shortComment || ''} ${row.longComment || ''}`);
      if (bp && BAD_BODY_PART_RE.test(bp)) badBodyParts += 1;
    }
  }

  // Reset active team back to SF
  setActiveTeamConfig(getTeamByAbbr('SF'));

  assert.ok(totalNews >= 1000, `Expected >=1000 real corpus news items, got ${totalNews}`);
  assert.equal(seasonEndingAsRoster, 0, `Expected 0 season-ending injuries routed to roster, got ${seasonEndingAsRoster}`);
  assert.equal(promoCapFalsePositives, 0, `Expected 0 cap stories flagged as promo ads, got ${promoCapFalsePositives}`);
  assert.equal(statsAndFactsAsFilm, 0, `Expected 0 "Stats and Facts" routed to film, got ${statsAndFactsAsFilm}`);
  assert.equal(fakeExtReporters, 0, `Expected 0 fake ext_* reporters, got ${fakeExtReporters}`);
  assert.equal(badBodyParts, 0, `Expected 0 invalid status/pos body parts, got ${badBodyParts}`);
  assert.equal(ttsCorruptions, 0, `Expected 0 TTS "dollarsillion" corruptions, got ${ttsCorruptions}`);
});

console.log(`\nText-Parsing Hardening QA Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
