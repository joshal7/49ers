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
  evaluateCorroboratedNewsInjurySignal,
  extractInjuryBodyPartFromProse,
  extractLivePracticeParticipationFromWire,
  extractPracticeDaysFromText,
  hasAffirmativePlayOrActivationSignal,
  hasAffirmativeRuledOutSignal,
  hasAffirmativeSeasonEndingPhrase,
  hasClearedConcussionProtocolSignal,
  hasConfirmedActivatedFromIrSignal,
  hasConfirmedOpen21DayIrWindowSignal,
  hasExpectedPracticeReturnSignal,
  hasObservedPracticeReturnSignal,
  hasPlacedOnIrSignal,
  hasTrendingDownwardSignal,
  hasTrendingUpwardSignal,
  hasWindowDefinitelyNotOpeningSignal,
  reconcileRosterAndHealthWithNews
} from '../src/engine/injuryProbabilityModel.js';
import {
  extractCompletedGameRecapSummary,
  extractLiveInGameInjurySignals,
  extractPostGameDiagnosticUpdate,
  extractWireGameDaySignals,
  parseOfficialClubInactivesArticle,
  parseRotoWireInactivesHtml,
  resolveEarlyWeekRolloverInput
} from '../src/engine/gameDayRosterEngine.js';
import {
  hasSafeStandaloneSurnameMatch,
  isCommercialFantasyOrBettingFiller,
  isLocalBeatPostOffTopicForTeam,
  isPaywalledPublisher,
  isPromotionalAdvertisement,
  stripHtmlAndDecodeEntities
} from '../src/engine/linkIntegrity.js';
import {
  classifyBreakingItem,
  classifyNewsItemCategory,
  computeInGameInjurySeverity,
  extractFirstLeadSentence,
  formatTweetBodyForDisplay,
  isOpposingTeamOnlyInjuryOrRosterStory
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
import { normalizePositionBucket, parseClubTransactionsTradesHtml, parseTradeSentenceForTeam } from '../scripts/lib/teamTradeIntelligence.mjs';
import { parseDollarCell, parseOverTheCapHtml } from '../scripts/lib/otcParser.mjs';
import {
  parseCbsSportsHtml,
  parseEspnFpiJson,
  parseEspnPanelArticle,
  parseInpredictableHtml,
  parseNfeloHtml
} from '../src/engine/powerRankingsLiveFetcher.js';
import { parseGroundedJsonSafe, parseTankathonTeamPicksHtml, scoreFreeTierGeminiModel } from '../scripts/lib/aiSynthesisEngine.mjs';
import { buildActiveTeamGameDayMatchers, parseOfficialXSyndicationTimelineHtml } from '../worker/nfl-teams-worker.js';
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
  assert.ok(spoken1.includes('35 million dollars'), `TTS failed to speak "$35 million" cleanly: ${spoken1}`);
  assert.ok(spoken1.includes('start 10 to 12 games'), `TTS failed to speak "start 10-12 games" as "start 10 to 12 games": ${spoken1}`);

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

// --- WORKSTREAM G: Adversarial Red-Team Regressions & Cross-Parser Consistency ---
test('G1: Health/IR/Practice red-team — interrogative IR, negated/upgraded Friday practice, Reserve/Injured & gerund IR', () => {
  setActiveTeamConfig(getTeamByAbbr('SF'));
  // Interrogative speculation must NEVER trigger IR placement
  assert.equal(
    hasPlacedOnIrSignal('Could the 49ers place Ricky Pearsall on IR?', {
      playerName: 'Ricky Pearsall',
      rosterPlayerNames: ['Ricky Pearsall']
    }),
    false
  );
  // Corresponding-move gerund IR: promoted player gets false, placed player gets true
  const corrText = '49ers sign DL Kevin Givens to the active roster after placing DT C.J. West (knee) on IR.';
  assert.equal(
    hasPlacedOnIrSignal(corrText, { playerName: 'Kevin Givens', rosterPlayerNames: ['Kevin Givens', 'C.J. West'] }),
    false
  );
  assert.equal(
    hasPlacedOnIrSignal(corrText, { playerName: 'C.J. West', rosterPlayerNames: ['Kevin Givens', 'C.J. West'] }),
    true
  );

  // Negated-slot coordinated prose & upgraded/downgraded transitions in BOTH extractPracticeDaysFromText & extractLivePracticeParticipationFromWire
  const pNeg = extractPracticeDaysFromText({
    statusRaw: 'Questionable',
    shortComment: "Trent Williams was not limited in Friday's practice and practiced in full."
  });
  assert.equal(pNeg.fri, 'FP', `Expected FP for negated limited + full, got ${JSON.stringify(pNeg)}`);
  const pUp = extractPracticeDaysFromText({
    statusRaw: 'Questionable',
    shortComment: 'George Kittle upgraded from limited to full on Friday.'
  });
  assert.equal(pUp.fri, 'FP', `Expected FP for upgraded limited->full, got ${JSON.stringify(pUp)}`);
  const pDown = extractPracticeDaysFromText({
    statusRaw: 'Doubtful',
    shortComment: 'Nick Bosa downgraded from limited to DNP on Friday.'
  });
  assert.equal(pDown.fri, 'DNP', `Expected DNP for downgraded limited->DNP, got ${JSON.stringify(pDown)}`);

  const friMs = Date.UTC(2026, 10, 13, 22, 0, 0);
  const wireMap = extractLivePracticeParticipationFromWire({
    newsItems: [
      {
        id: 'rt_pr1',
        type: 'tweet',
        title:
          "#49ers Friday practice report: Trent Williams was not limited in Friday's practice and practiced in full. George Kittle upgraded from limited to full on Friday. Nick Bosa did not practice Friday (ankle).",
        publishedAt: new Date(friMs - 10 * 60_000).toISOString()
      }
    ],
    rosterPlayers: [
      { id: 'tw', name: 'Trent Williams', position: 'LT', injury: 'Ankle' },
      { id: 'gk', name: 'George Kittle', position: 'TE', injury: 'Ribs' },
      { id: 'nb', name: 'Nick Bosa', position: 'DE', injury: 'Ankle' }
    ],
    kickoffIso: '2026-11-15T21:25:00Z',
    nowMs: friMs
  });
  assert.equal(wireMap.get('tw')?.fri, 'FP');
  assert.equal(wireMap.get('gk')?.fri, 'FP');
  assert.equal(wireMap.get('nb')?.fri, 'DNP');

  // Official NFL Reserve/Injured & Reserve/PUP activation
  const irAct = analyzeIrReturnTransactions(
    [
      {
        description: 'Activated RB Christian McCaffrey from Reserve/Injured.',
        date: '2026-11-10T18:00:00Z'
      }
    ],
    { seasonYear: 2026, teamRoster: [{ id: 'cmc', name: 'Christian McCaffrey', position: 'RB' }] }
  );
  assert.equal(irAct.usedTotalIrDesignations, 1, `Reserve/Injured activation must count 1 IR designation: ${JSON.stringify(irAct)}`);
  assert.equal(irAct.irReturnHistory?.[0]?.status, 'activated');
});

test('G2: Breaking/News/Link/Gamecast red-team — bilateral #trade, singular year-ago, interrogative, waiver wire, surname words, muffed punt & blocked FG TD', () => {
  const nowMs = Date.now();
  const freshIso = new Date(nowMs - 15 * 60_000).toISOString();
  setActiveTeamConfig(getTeamByAbbr('SF'));

  // Bilateral trade with hashtags
  const biTrade = {
    type: 'tweet',
    title: '#Colts trading DT DeForest Buckner to the #49ers for a 2027 4th-round pick.',
    publishedAt: freshIso
  };
  assert.equal(isOpposingTeamOnlyInjuryOrRosterStory(biTrade, getTeamByAbbr('SF')), false);
  assert.equal(classifyBreakingItem(biTrade, nowMs).isBreaking, true);

  // Present-tense & gerund roster move is BREAKING, while interrogative & singular year-ago are NOT
  const corrItem = {
    type: 'tweet',
    title: '49ers sign DL Kevin Givens to the active roster after placing DT C.J. West (knee) on IR.',
    publishedAt: freshIso
  };
  assert.equal(classifyBreakingItem(corrItem, nowMs).isBreaking, true);
  assert.equal(classifyBreakingItem({ type: 'tweet', title: 'Did the 49ers just place Ricky Pearsall on IR?', publishedAt: freshIso }, nowMs).isBreaking, false);
  assert.equal(classifyBreakingItem({ type: 'tweet', title: 'One year ago today: 49ers traded for Christian McCaffrey', publishedAt: freshIso }, nowMs).isBreaking, false);

  // Numbered list preservation in extractFirstLeadSentence
  const listLead = extractFirstLeadSentence('QB EPA/play leaders since Week 8:\n\n1. Brock Purdy\n2. Dak Prescott\n3. Patrick Mahomes');
  assert.ok(listLead.includes('1. Brock Purdy') && listLead.includes('2. Dak Prescott'), `Numbered list truncated prematurely: ${listLead}`);

  // Real NFL waiver wire claim is NOT fantasy filler; common lowercase surname words are NOT players
  assert.equal(isCommercialFantasyOrBettingFiller('49ers claim CB Samuel Womack off NFL waiver wire from Colts', ''), false);
  assert.equal(isCommercialFantasyOrBettingFiller('Week 14 Fantasy Waiver Wire Pickups & Start/Sit', ''), true);
  assert.equal(hasSafeStandaloneSurnameMatch('49ers practice in green jerseys in the NFC West', 'Green', 'Renardo Green'), false);
  assert.equal(hasSafeStandaloneSurnameMatch('49ers practice in green jerseys in the NFC West', 'West', 'C.J. West'), false);
  assert.equal(hasSafeStandaloneSurnameMatch('CB Renardo Green limited with ankle injury', 'Green', 'Renardo Green'), true);

  // Gamecast: blocked FG return TD, muffed punt recovered by kicking team, own-team fumble recovery
  const gc = parseEspnSummaryToGamecast(
    {
      header: {
        competitions: [
          {
            id: '401800777',
            status: { period: 4, displayClock: '02:00', type: { state: 'in', shortDetail: '4th - 2:00' } },
            competitors: [
              { id: '1', homeAway: 'home', team: { abbreviation: 'SF', displayName: '49ers', shortDisplayName: '49ers' }, score: '20' },
              { id: '2', homeAway: 'away', team: { abbreviation: 'SEA', displayName: 'Seahawks', shortDisplayName: 'Seahawks' }, score: '17' }
            ]
          }
        ]
      },
      drives: {
        previous: [
          {
            id: 'd1',
            team: { abbreviation: 'SF' },
            plays: [
              {
                id: 'p1',
                period: { number: 4 },
                clock: { displayValue: '04:00' },
                start: { down: 4, distance: 5, yardsToEndzone: 34, possessionText: 'SEA 34' },
                end: { down: 1, distance: 10, yardsToEndzone: 100, possessionText: 'SF 0' },
                statYardage: 0,
                text: 'J.Moody 52 yard field goal is BLOCKED (D.Witherspoon), Center-T.Pepper, Holder-M.Wishnowsky, RECOVERED by SEA-T.Woolen at SEA 38. T.Woolen for 62 yards, TOUCHDOWN.'
              },
              {
                id: 'p2',
                period: { number: 4 },
                clock: { displayValue: '03:00' },
                start: { down: 4, distance: 8, yardsToEndzone: 66, possessionText: 'SF 34' },
                end: { down: 1, distance: 10, yardsToEndzone: 18, possessionText: 'SEA 18' },
                statYardage: 0,
                text: 'M.Wishnowsky punts 48 yards to SEA 18, Center-T.Pepper. J.Smith-Njigba MUFFS catch, RECOVERED by SF-G.Odum at SEA 18.'
              },
              {
                id: 'p3',
                period: { number: 4 },
                clock: { displayValue: '02:30' },
                start: { down: 1, distance: 10, yardsToEndzone: 18, possessionText: 'SEA 18' },
                end: { down: 2, distance: 12, yardsToEndzone: 20, possessionText: 'SEA 20' },
                statYardage: -2,
                text: 'C.McCaffrey up the middle to SEA 20 for -2 yards. FUMBLES, RECOVERED by SF-T.Williams at SEA 20.'
              }
            ]
          }
        ]
      }
    },
    { activeTeam: getTeamByAbbr('SF') }
  );
  const gPlays = (gc?.drivesChrono || []).flatMap(d => d.plays || []);
  const gp = id => gPlays.find(x => x.id === id);
  assert.equal(gp('p1')?.isScoring, true);
  assert.equal(gp('p1')?.isTouchdown, true);
  assert.equal(gp('p1')?.isTurnover, true);
  assert.equal(gp('p1')?.headline, 'Blocked 52-yd FG Return TD');
  assert.equal(gp('p2')?.isTurnover, true, 'Muffed punt recovered by kicking team SF MUST be turnover');
  assert.equal(gp('p3')?.isTurnover, false, 'Own-team fumble recovered by SF MUST NOT be turnover');
});

test('G3: Trade initials (A.J. Brown), ESPN Panel L.A. Rams, Worker RT filter, semicolon record repair & TTS currency/ranges', () => {
  assert.equal(normalizePositionBucket('edge rusher'), 'EDGE');
  assert.equal(normalizePositionBucket('offensive tackle'), 'OT');
  assert.equal(normalizePositionBucket('inside linebacker'), 'LB');

  const tr = parseTradeSentenceForTeam(
    'Acquired WR A.J. Brown and a 2027 5th-round pick from the Philadelphia Eagles in exchange for a 2027 1st-round pick.',
    getTeamByAbbr('SF'),
    '2026-10-28',
    'https://www.49ers.com/team/transactions'
  );
  assert.equal(tr?.player, 'A.J. Brown', 'A.J. initials must never be rejected by article-word guard');
  assert.equal(tr?.partnerAbbr, 'PHI');

  const espnLar = parseEspnPanelArticle(
    { headline: 'NFL Power Rankings Week 2', url: 'https://www.espn.com/nfl/story/_/id/41000001/nfl-power-rankings-week-2' },
    '<h2>1. <a href="https://www.espn.com/nfl/team/_/name/lar">L.A. Rams</a> (1-0)</h2><p><strong>Last week:</strong> 2</p><p>Won in O.T.</p>',
    'LAR'
  );
  assert.equal(espnLar?.rank, 1, 'ESPN Panel abbreviated "L.A. Rams" heading must parse rank 1');

  const synHtml = `<script type="application/json" id="__NEXT_DATA__">${JSON.stringify({
    props: {
      pageProps: {
        timeline: {
          entries: [
            {
              type: 'tweet',
              content: {
                tweet: {
                  id_str: '1900000000000000011',
                  created_at: new Date().toUTCString(),
                  full_text: '49ers practice update: Brock Purdy is a full participant today.',
                  user: { screen_name: 'MaioccoNBCS', name: 'Matt Maiocco' }
                }
              }
            },
            {
              type: 'tweet',
              content: {
                tweet: {
                  id_str: '1900000000000000012',
                  created_at: new Date().toUTCString(),
                  full_text: 'RT @Someone: Retweet must be skipped',
                  retweeted_status: { id_str: '1899999999' },
                  user: { screen_name: 'MaioccoNBCS', name: 'Matt Maiocco' }
                }
              }
            }
          ]
        }
      }
    }
  })}</script>`;
  const synParsed = parseOfficialXSyndicationTimelineHtml(synHtml, { handle: 'MaioccoNBCS', team: getTeamByAbbr('SF') });
  assert.equal(synParsed.length, 1, 'Worker X syndication parser must skip retweets');

  // Semicolon-separated hypothetical must NOT suppress record repair in preceding clause
  const rep = repairHallucinatedTeamRecordsInText(
    'After a 10-7 Rams loss, the 49ers visit the 2-10 Giants; he could start 10-12 games.',
    {
      meta: { teamAbbr: 'SF', teamRecord: '8-5' },
      seasonal: {
        playoffPicture: {
          simulatorInputs: {
            conferenceTeams: [
              { abbr: 'SF', wins: 8, losses: 5, ties: 0 },
              { abbr: 'LAR', wins: 9, losses: 4, ties: 0 },
              { abbr: 'NYG', wins: 4, losses: 9, ties: 0 }
            ]
          }
        }
      }
    }
  );
  assert.ok(rep.includes('10-7 Rams loss') && rep.includes('4-9 Giants'), `Unexpected record repair: ${rep}`);

  // TTS: no literal '$' on "$35 million", natural "10 to 12 games"
  const spoken = humanizeNflTextForTts('Cap space is $35 million and he could start 10-12 games.');
  assert.ok(!/\$/.test(spoken) && /35 million dollars/i.test(spoken), `Unexpected currency TTS: ${spoken}`);
  assert.ok(/10 to 12 games/i.test(spoken), `Unexpected range TTS: ${spoken}`);
});

test('G4: Stribling Week 15 reproduction & deep health/status text-parsing hardening (all 32 teams)', () => {
  setActiveTeamConfig(getTeamByAbbr('SF'));

  // 1. Exact Stribling screenshot quotes + all prospective/negated/typo 21-day window phrasing
  const striblingTypoQuote =
    "Kyle Shanahan said rookie WR De'Zhaun Stribling remains on track to se his practice window opened next week ahead of the KC game.";
  const striblingCleanQuote =
    "San Francisco head coach Kyle Shanahan reiterated Tuesday that Stribling (ankle) remains on track to be designated for return from injured reserve in Week 16.";
  const prospectiveWindowCases = [
    striblingTypoQuote,
    striblingCleanQuote,
    "Kyle Shanahan said rookie WR De'Zhaun Stribling remains on track to see his practice window opened next week ahead of the KC game.",
    'Stribling is on track to get his practice window opened next week.',
    'Stribling is close to seeing his practice window opened.',
    'Stribling hopes to have his practice window opened in Week 16.',
    "Stribling's 21-day practice window will be opened next week.",
    "The 49ers have not opened Stribling's practice window yet.",
    "Stribling's 21-day practice window is not open yet.",
    "Stribling's practice window remains closed.",
    "Has Stribling's 21-day practice window opened?",
    'When his practice window opens, Stribling will have 21 days to be activated.',
    'The 49ers are targeting Week 16 to open Stribling’s practice window.'
  ];
  for (const s of prospectiveWindowCases) {
    assert.equal(
      hasConfirmedOpen21DayIrWindowSignal(s, { currentWeek: 15 }),
      false,
      `Must NOT treat prospective/negated/interrogative IR window text as open: "${s}"`
    );
  }
  assert.equal(
    hasExpectedPracticeReturnSignal(striblingTypoQuote, 15),
    false,
    'Future-week "next week" window opening must NOT trigger current-week EXPECTED_PRACTICE_RETURN'
  );
  assert.equal(
    hasExpectedPracticeReturnSignal("Shanahan plans to open Stribling's practice window in Week 16.", 15),
    false,
    'Week 16 window plan during Week 15 must NOT trigger Week 15 EXPECTED_PRACTICE_RETURN'
  );
  assert.equal(
    hasExpectedPracticeReturnSignal("Shanahan plans to open Stribling's practice window this week.", 16),
    true,
    'Current-week window plan MUST still trigger EXPECTED_PRACTICE_RETURN'
  );
  assert.equal(
    hasConfirmedOpen21DayIrWindowSignal("Stribling's 21-day practice window is now open.", { currentWeek: 16 }),
    true
  );
  assert.equal(
    hasConfirmedOpen21DayIrWindowSignal(
      "49ers opened WR De'Zhaun Stribling's 21-day practice window Wednesday, targeting a Week 16 return.",
      { currentWeek: 15 }
    ),
    true
  );
  assert.equal(hasWindowDefinitelyNotOpeningSignal("Stribling's practice window remains closed this week."), true);
  assert.equal(
    hasWindowDefinitelyNotOpeningSignal('The 49ers are unlikely to open his practice window this week.'),
    true
  );

  // Full end-to-end reconcileRosterAndHealthWithNews reproduction for Week 15 Stribling (SF) & non-SF (KC)
  for (const abbr of ['SF', 'KC']) {
    setActiveTeamConfig(getTeamByAbbr(abbr));
    const isSf = abbr === 'SF';
    const playerName = isSf ? "De'Zhaun Stribling" : 'Rashee Rice';
    const newsBody1 = isSf
      ? striblingCleanQuote
      : 'Kansas City head coach Andy Reid reiterated Tuesday that Rice (knee) remains on track to be designated for return from injured reserve in Week 16.';
    const newsBody2 = isSf
      ? striblingTypoQuote
      : 'Andy Reid said WR Rashee Rice remains on track to se his practice window opened next week ahead of the SF game.';
    const nowMs = Date.parse('2026-12-15T22:30:00Z');
    const mockApp = {
      meta: { seasonYear: 2026, currentWeek: 15, teamAbbr: abbr },
      roster: {
        players: [
          {
            id: isSf ? '4710714' : '4428331',
            name: playerName,
            position: 'WR',
            jersey: 7,
            rosterBucket: 'ir',
            health: {
              status: 'Injured Reserve',
              injuryType: 'Ankle (Surgery)',
              isSeasonEnding: false,
              isPracticeWindowOpen: false,
              isPracticeWindowExpected: false,
              isOnPracticeReport: false,
              placedBeforeWeek: 5,
              earliestEligibleWeek: 10,
              projectedReturnWeek: 'Est. Week 16 (Dec 27)',
              wed: '-',
              thu: '-',
              fri: '-',
              playProbabilityPct: 0,
              playBadgeLabel: '0% • IR',
              shortComment: newsBody1,
              longComment: newsBody2,
              irBeatNote:
                "Stribling has missed 10 straight games, but at least there's now a clearer picture of a potential return."
            }
          }
        ]
      },
      health: { week: 15, byeWeek: 8, practiceReport: [], irAndReserveTracker: [] },
      scheduleMatchup: {
        upcomingMatchup: {
          week: 15,
          oppAbbr: isSf ? 'TEN' : 'CLE',
          oppName: isSf ? 'Titans' : 'Browns',
          kickoffIso: '2026-12-20T21:25:00Z'
        },
        schedule: [
          { week: 14, completed: true, dateIso: '2026-12-13T21:25:00Z', opponent: { abbr: 'LAR', name: 'Rams' } },
          { week: 15, completed: false, dateIso: '2026-12-20T21:25:00Z', opponent: { abbr: isSf ? 'TEN' : 'CLE' } },
          { week: 16, completed: false, dateIso: '2026-12-27T21:25:00Z', opponent: { abbr: isSf ? 'KC' : 'SF' } }
        ]
      },
      news: {
        rawStream: [
          {
            id: 'tx_1',
            type: 'article',
            author: 'Jennifer Lee Chan',
            trustTier: 1,
            wireSource: 'espn_player_wire',
            publishedAt: '2026-12-15T22:05:00Z',
            title: newsBody1,
            fullText: `${newsBody1} ${newsBody2}`
          }
        ]
      }
    };
    reconcileRosterAndHealthWithNews(mockApp, { nowMs });
    const p = mockApp.roster.players[0];
    assert.equal(p.health.isPracticeWindowOpen, false, `${abbr}: ${playerName} must NOT have practice window open`);
    assert.equal(p.health.isPracticeWindowExpected, false, `${abbr}: Week 16 target must NOT mark Week 15 expected`);
    assert.equal(p.health.isOnPracticeReport, false, `${abbr}: ${playerName} must NOT appear on Week 15 Injury Report`);
    assert.equal(p.health.playProbabilityPct, 0, `${abbr}: ${playerName} must remain 0%`);
    assert.equal(p.health.playBadgeLabel, '0% • IR', `${abbr}: ${playerName} badge must remain 0% • IR`);
    assert.equal(p.health.projectedReturnWeek, 'Est. Week 16 (Dec 27)', `${abbr}: projectedReturnWeek must stay Week 16`);
  }
  setActiveTeamConfig(getTeamByAbbr('SF'));

  // Direct computePlayerPlayProbability guard (previously bypassed via raw regex on line 4923)
  const directIrProb = computePlayerPlayProbability({
    name: "De'Zhaun Stribling",
    position: 'WR',
    rosterBucket: 'ir',
    gameStatus: 'Injured Reserve',
    injuryType: 'Ankle (Surgery)',
    currentWeek: 15,
    beatNote:
      'Stribling remains on track to be designated to return from injured reserve in Week 16 and is on track to be activated in Week 16.'
  });
  assert.equal(directIrProb.probabilityPct, 0, 'Direct IR play prob must stay 0% for prospective "to be designated to return from IR"');
  assert.equal(directIrProb.badgeLabel, '0% • IR');

  // 2. Confirmed IR activation guard (never flip IR -> Active 53 on prospective/future activation text)
  const prospectiveActivations = [
    'Stribling is on track to be activated from injured reserve in Week 16.',
    'Stribling is slated to be activated from injured reserve next week.',
    'Stribling will be activated from injured reserve next week.',
    'Stribling needs to be activated from IR by Saturday.',
    'Stribling has yet to be activated from injured reserve.',
    'Before being activated from injured reserve, he must pass a physical.',
    'Will Stribling be activated from injured reserve?'
  ];
  for (const s of prospectiveActivations) {
    assert.equal(hasConfirmedActivatedFromIrSignal(s, { currentWeek: 15 }), false, `Must reject prospective activation: "${s}"`);
  }
  assert.equal(
    hasConfirmedActivatedFromIrSignal('The 49ers activated WR Demarcus Robinson from injured reserve Saturday.', { currentWeek: 15 }),
    true
  );
  assert.equal(
    hasConfirmedActivatedFromIrSignal('Demarcus Robinson has been activated off IR.', { currentWeek: 15 }),
    true
  );

  // 3. Diagnostic "ruled out <injury>" & practice-only "will miss <practice>" must NEVER fire game-out ruling
  const nonGameOutCases = [
    'Good news: MRI ruled out a torn ACL for Ricky Pearsall.',
    'X-rays ruled out a fracture for Trent Williams.',
    'Doctors ruled out a concussion for Fred Warner.',
    'Kyle Shanahan said George Kittle will miss Wednesday\'s practice with a rib issue, but expects him to return Thursday.',
    'Brock Purdy will miss today\'s walkthrough for rest.',
    'Jauan Jennings could be ruled out if soreness persists.',
    'Trent Williams avoided being ruled out on Friday.',
    'Will Brock Purdy be ruled out for Sunday?'
  ];
  for (const s of nonGameOutCases) {
    assert.equal(
      hasAffirmativeRuledOutSignal(s, { currentWeek: 15 }),
      false,
      `Diagnostic/practice/conditional text must NOT trigger game-out ruling: "${s}"`
    );
  }
  assert.equal(hasAffirmativeRuledOutSignal('Brock Purdy has been ruled out for Sunday against Tennessee.', { currentWeek: 15 }), true);
  assert.equal(hasAffirmativeRuledOutSignal('Kyle Shanahan ruled Brock Purdy out for Week 15.', { currentWeek: 15 }), true);
  assert.equal(hasAffirmativeRuledOutSignal('Ricky Pearsall will miss Sunday\'s game with a hamstring injury.', { currentWeek: 15 }), true);

  // 4. Prospective / conditional concussion clearance must NEVER fire CLEARED_CONCUSSION_PROTOCOL
  const unClearedConcussion = [
    'Brock Purdy needs to be cleared from the concussion protocol before Sunday.',
    'Brock Purdy could be cleared from the concussion protocol by Saturday.',
    'Purdy is expected to be cleared from the concussion protocol.',
    'If he is cleared from the concussion protocol, Purdy will start.',
    'Purdy remains in the concussion protocol and has not been cleared.',
    'Has Purdy cleared the concussion protocol?'
  ];
  for (const s of unClearedConcussion) {
    assert.equal(hasClearedConcussionProtocolSignal(s), false, `Unconfirmed concussion clearance must return false: "${s}"`);
  }
  assert.equal(hasClearedConcussionProtocolSignal('Brock Purdy cleared the NFL concussion protocol Friday.'), true);

  // 5. Future-week play/activation & upward trend guards
  assert.equal(hasAffirmativePlayOrActivationSignal('Stribling is on track to be activated in Week 16.', 15), false);
  assert.equal(hasAffirmativePlayOrActivationSignal('Purdy is expected to play next week against Kansas City.', 15), false);
  assert.equal(
    hasAffirmativePlayOrActivationSignal("Sam Darnold is on track to play next week against the 49ers following Seattle's bye.", 15),
    true
  );
  assert.equal(hasAffirmativePlayOrActivationSignal('Purdy is expected to play Sunday against Tennessee.', 15), true);
  assert.equal(hasTrendingUpwardSignal('He is not making good progress and is not feeling better.', 15), false);
  assert.equal(hasTrendingUpwardSignal('Optimistic he can return in Week 16.', 15), false);
  assert.equal(hasTrendingDownwardSignal('He practiced Friday without re-aggravating his hamstring and was free of setbacks.'), false);
  assert.equal(hasTrendingDownwardSignal('He avoided re-aggravating his calf and was not downgraded to doubtful.'), false);

  // 6. Negated practice participation in observed return, extractPracticeDaysFromText & wire practice parser
  assert.equal(hasObservedPracticeReturnSignal('Brock Purdy was not a full participant Thursday.'), false);
  assert.equal(hasObservedPracticeReturnSignal('Purdy has yet to be a limited participant this week.'), false);
  const wirePracNeg = extractLivePracticeParticipationFromWire({
    newsItems: [
      {
        id: 'neg_prac_1',
        trustTier: 1,
        publishedAt: '2026-12-17T21:00:00Z',
        fullText: 'Brock Purdy was not a full participant Thursday and was not held out of walkthrough.'
      }
    ],
    rosterPlayers: [{ id: '4361741', name: 'Brock Purdy', position: 'QB', health: {} }],
    kickoffIso: '2026-12-20T21:25:00Z',
    nowMs: Date.parse('2026-12-17T22:00:00Z'),
    currentWeek: 15
  });
  const purdyPrac = wirePracNeg.get('4361741');
  assert.notEqual(purdyPrac?.thu, 'FP', 'Negated "not a full participant" must NOT stamp FP');
  assert.notEqual(purdyPrac?.thu, 'DNP', 'Negated "not held out" must NOT stamp DNP');

  const heuristicDiagDays = extractPracticeDaysFromText({
    statusRaw: 'Questionable',
    shortComment: 'MRI ruled out a torn ACL for Ricky Pearsall.',
    allowHeuristicFill: true
  });
  assert.notEqual(heuristicDiagDays.fri, 'DNP', 'Diagnostic "MRI ruled out a torn ACL" must NOT fill DNP/DNP/DNP');

  // 7. Post-game diagnostic, live in-game, pregame wire & early-week rollover negations
  const unClearedDiag = extractPostGameDiagnosticUpdate('Fred Warner has not cleared the concussion protocol yet.', 'Concussion');
  assert.notEqual(unClearedDiag?.label, 'Cleared Concussion Protocol');
  const noFearDiag = extractPostGameDiagnosticUpdate('There is no fear of a torn ACL for Nick Bosa.', 'Knee');
  assert.ok(!/Feared Torn|Torn ACL/i.test(noFearDiag?.label || ''), `Unexpected diagnostic: ${noFearDiag?.label}`);
  const histAclDiag = extractPostGameDiagnosticUpdate(
    "Returning from last year's torn ACL, Brandon Aiyuk tweaked his ankle Sunday.",
    'Ankle'
  );
  assert.ok(!/Torn ACL/i.test(histAclDiag?.label || ''), `Historical ACL mention must NOT yield Torn ACL: ${histAclDiag?.label}`);
  const maybeSurgDiag = extractPostGameDiagnosticUpdate('Doctors said he could require surgery if swelling persists.', 'Knee');
  assert.notEqual(maybeSurgDiag?.label, 'Surgery Required');
  const notOptDiag = extractPostGameDiagnosticUpdate('Shanahan is not optimistic about his status for next week.', 'Ankle');
  assert.notEqual(notOptDiag?.label, 'Optimistic Outlook');

  const sfRosterMini = [
    { id: '1', name: 'Ricky Pearsall', position: 'WR', jersey: '1' },
    { id: '2', name: 'Brock Purdy', position: 'QB', jersey: '13' }
  ];
  const inGameDiag = extractLiveInGameInjurySignals(
    [
      {
        title: 'Ricky Pearsall was cleared in the tent after doctors ruled out a concussion; he will not return punts tonight.',
        publishedAt: '2026-12-20T22:00:00Z'
      }
    ],
    sfRosterMini,
    { isActive: true, hasKickoffStarted: true, kickoffMs: Date.parse('2026-12-20T21:25:00Z'), nowMs: Date.parse('2026-12-20T22:10:00Z') }
  );
  assert.notEqual(inGameDiag.byKey.get('rickypearsall')?.state, 'out', 'Diagnostic "ruled out a concussion" & "won\'t return punts" must NOT mark Out (In-Game)');

  const wireCond = extractWireGameDaySignals(
    [
      {
        title: 'If Brock Purdy is active today, he could still be on a snap count; MRI ruled out a fracture.',
        publishedAt: '2026-12-20T20:15:00Z'
      }
    ],
    sfRosterMini,
    Date.parse('2026-12-20T21:25:00Z')
  );
  assert.equal(wireCond.activeKeys.has('brockpurdy'), false, 'Conditional "If Purdy is active" must NOT mark Active');
  assert.equal(wireCond.inactiveKeys.has('brockpurdy'), false, 'Diagnostic "MRI ruled out a fracture" must NOT mark Inactive');

  const negFractureRoll = resolveEarlyWeekRolloverInput({
    playerName: 'Brock Purdy',
    rawStatus: 'Questionable',
    injuryType: 'Ankle',
    shortComment: 'X-rays were negative for a broken ankle and he could require surgery only if it worsens.',
    upcomingWeek: 15,
    lastCompletedWeek: 14
  });
  assert.equal(negFractureRoll.effectiveStatus, 'Questionable', 'Negated "broken ankle" & modal "could require surgery" must NOT downgrade to Doubtful');

  const negNewsSig = evaluateCorroboratedNewsInjurySignal({
    playerName: 'Ricky Pearsall',
    playerId: '1',
    rosterBucket: 'active',
    newsItems: [
      {
        id: 'neg_mri',
        trustTier: 1,
        publishedAt: '2026-12-15T20:00:00Z',
        fullText: 'Good news: MRI ruled out a torn ACL for Ricky Pearsall and X-rays were negative for a fracture.'
      }
    ],
    rosterPlayerNames: ['Ricky Pearsall'],
    nowMs: Date.parse('2026-12-15T21:00:00Z'),
    windowStartMs: Date.parse('2026-12-14T01:00:00Z'),
    lastCompletedWeek: 14
  });
  assert.notEqual(negNewsSig.signalType, 'RULED_OUT_WEEK', 'Diagnostic "MRI ruled out a torn ACL" must NEVER trigger RULED_OUT_WEEK');
  assert.equal(negNewsSig.isMultiWeekOrSurgery, false, 'Negated "torn ACL / fracture" must NEVER set isMultiWeekOrSurgery');
});

// --- WORKSTREAM H: Permanent Static Regex Zero-Defect Invariant ---
test('H1: Static regex zero-defect invariant across all src/, scripts/, and worker/ JS/MJS files', () => {
  const dirs = ['src', 'scripts', 'worker'];
  const files = [];
  const walk = d => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (/\.(?:js|mjs)$/.test(ent.name)) files.push(p);
    }
  };
  for (const d of dirs) walk(path.join(ROOT, d));

  const deadStemsRe = /\\b\([^)\n]*\|(?:injur|acquir|waiv|restructur|aggravat|evaluat|speculat|prorat|celebrat)(?:\||\\b|\))/i;
  const badHashBoundaryRe = /\\b#\?/;
  const badNegContractionRe = /\\bn\[['’]\]\?t\\b/;
  const violations = [];

  for (const f of files) {
    const rel = path.relative(ROOT, f);
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (deadStemsRe.test(line)) violations.push(`${rel}:${i + 1} truncated stem inside \\b(...)\\b`);
      if (badHashBoundaryRe.test(line)) violations.push(`${rel}:${i + 1} broken \\b#? boundary before hashtag`);
      if (badNegContractionRe.test(line)) violations.push(`${rel}:${i + 1} broken \\bn['’]?t\\b boundary`);
    }
  }
  assert.deepEqual(violations, [], `Static regex defects found:\n${violations.join('\n')}`);
});

console.log(`\nText-Parsing Hardening QA Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
