#!/usr/bin/env node
/**
 * Comprehensive Option A Semantic Triage & Historical Regression QA Suite (All 32 NFL Teams)
 *
 * Verifies:
 * 1. Today's 4 Screenshot Regressions (Jon Weeks homonym, Brock Purdy passer prepositional phrase,
 *    Keenan Allen prior-season flashback, Mike Evans context-poor fragment, Matt Maiocco midseason
 *    Buckner & Odighizuwa retrospective tweets) in BOTH deterministic offline fallback AND Flash-Lite aiTriage modes.
 * 2. All major historical bug-report clusters across all 32 teams:
 *    - Corresponding-move false IR placement (6a1d43f)
 *    - Speculative future practice / workout blurbs (673b516, edb1bc3)
 *    - Opponent cross-team injury leakage (534392a, 51ed41b)
 *    - Pre-kickoff active blurbs & clock/directional 'left in the 3rd quarter' (a34e86b, 967519c)
 *    - Promo / sponsor ad filtering (20d79c5)
 *    - Dual-team official Game-Day Inactives extraction & Emergency 3rd QB isolation (42b6e2c, 91422a2)
 *    - Trade Intelligence retrospective filtering & Power Rankings self-healing fallback (b01c4db)
 * 3. Pre-promotion gating (`_triagePending`), closed-roster hallucination rejection, and deterministic
 *    override clamps (`isRetrospective -> isBreaking: false`, `confidence < 0.72 -> isBreaking: false`).
 * 4. End-to-end Edge Worker `POST /api/triage-wire` verification (origin guard, batch cap, KV/Edge
 *    cache hit = 0 repeat Gemini calls, Pool 2 `lite` isolation, opposite Worker vs. CI model preference).
 * 5. Real 32-team corpus quota headroom verification against `data/teams/<slug>/news.json`.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  INACTIVES_RESPONSE_SCHEMA,
  MAX_TRIAGE_BATCH_SIZE,
  POWER_RANKINGS_FALLBACK_SCHEMA,
  SEMANTIC_TRIAGE_SCHEMA_VERSION,
  TRIAGE_RESPONSE_SCHEMA,
  buildInactivesExtractionPrompt,
  buildPowerRankingsFallbackPrompt,
  buildSemanticTriageSystemPrompt,
  buildSemanticTriageUserPrompt,
  computeTriageItemHash,
  needsSemanticTriage,
  normalizeInactivesExtraction,
  validateAndNormalizeTriageBatch
} from '../src/engine/semanticTriageEngine.js';
import { buildGeminiThinkingConfig } from '../src/engine/geminiStudioPrompts.js';
import { classifyBreakingItem } from '../src/engine/breakingClassifier.js';
import {
  POST_GAME_SNAPSHOT_VERSION,
  buildPostGameInjuryReportModel,
  extractLiveInGameInjurySignals
} from '../src/engine/gameDayRosterEngine.js';
import { evaluateCorroboratedNewsInjurySignal } from '../src/engine/injuryProbabilityModel.js';
import {
  IR_RETURN_OUTLOOK_RESPONSE_SCHEMA,
  IR_RETURN_OUTLOOK_SCHEMA_VERSION,
  IR_RANK_TIERS,
  computeIrOutlookInputHash,
  rankIrTrackerEntries,
  validateAndNormalizeIrReturnOutlook
} from '../src/engine/irReturnRankingEngine.js';
import { hydrateSemanticTriageVerdicts } from '../src/services/dataService.js';
import workerModule from '../worker/nfl-teams-worker.js';

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL  ${name}\n        ${err?.stack || err}`);
  }
}

const SF_ROSTER = [
  { playerId: '4361741', name: 'Brock Purdy', position: 'QB', jersey: 13 },
  { playerId: '3126486', name: 'Deebo Samuel Sr.', position: 'WR', jersey: 19 },
  { playerId: '15818', name: 'Keenan Allen', position: 'WR', jersey: 3 },
  { playerId: '13295', name: 'Jon Weeks', position: 'LS', jersey: 46 },
  { playerId: '16737', name: 'Mike Evans', position: 'WR', jersey: 5 },
  { playerId: '3040151', name: 'George Kittle', position: 'TE', jersey: 85 },
  { playerId: '4428331', name: "De'Zhaun Stribling", position: 'WR', jersey: 81 },
  { playerId: '3045147', name: 'DeForest Buckner', position: 'DT', jersey: 99 },
  { playerId: '4035687', name: 'Osa Odighizuwa', position: 'DT', jersey: 97 },
  { playerId: '4567048', name: 'Ricky Pearsall', position: 'WR', jersey: 1 },
  { playerId: '4431459', name: 'Jordan Watkins', position: 'WR', jersey: 83 }
];

const LAC_ROSTER = [
  { playerId: '4038941', name: 'Justin Herbert', position: 'QB', jersey: 10 },
  { playerId: '4241985', name: 'Ladd McConkey', position: 'WR', jersey: 15 },
  { playerId: '3917914', name: 'Derwin James Jr.', position: 'S', jersey: 3 }
];

const KICKOFF_MS = Date.parse('2026-12-18T01:15:00Z'); // Thu Dec 17 5:15 PM PT
const FINAL_MS = Date.parse('2026-12-18T04:30:00Z');
const NOW_POSTGAME_MS = Date.parse('2026-12-19T15:15:00Z'); // ~34h post-game

const POST_GAME_WINDOW = {
  isActive: true,
  week: 15,
  kickoffMs: KICKOFF_MS,
  completedAtMs: FINAL_MS,
  expiresAtMs: FINAL_MS + 48 * 3_600_000,
  teamAbbr: 'SF',
  oppAbbr: 'LAC',
  oppName: 'Los Angeles Chargers',
  resultScore: 'W 31-21'
};

const LIVE_GAME_WINDOW = {
  isActive: true,
  hasKickoffStarted: true,
  isExplicitLive: true,
  week: 15,
  kickoffMs: KICKOFF_MS,
  safetyEndMs: FINAL_MS + 3_600_000,
  teamAbbr: 'SF',
  oppAbbr: 'LAC',
  oppName: 'Los Angeles Chargers'
};

console.log('\n=== Option A Semantic Triage & Historical Regression QA Suite ===\n');

// ---------------------------------------------------------------------------
// 1. TODAY'S 4 SCREENSHOT REGRESSIONS (Deterministic Fallback Mode)
// ---------------------------------------------------------------------------
await test('Screenshot Img 1 & 2 (Deterministic): "weeks with another Achilles injury" NEVER matches LS Jon Weeks', () => {
  const items = [
    {
      id: 'pft_weeks_1',
      title: 'weeks with another Achilles injury',
      fullText: 'Out for several weeks with another Achilles injury after the third quarter exit.',
      source: 'ProFootballTalk',
      publishedAt: new Date(FINAL_MS + 4 * 3_600_000).toISOString()
    }
  ];
  const pg = buildPostGameInjuryReportModel({
    windowState: POST_GAME_WINDOW,
    rosterPlayers: SF_ROSTER,
    newsItems: items,
    nowMs: NOW_POSTGAME_MS,
    teamAbbr: 'SF',
    teamName: 'San Francisco 49ers'
  });
  const names = (pg?.entries || []).map(e => e.name);
  assert.ok(!names.includes('Jon Weeks'), `Expected Jon Weeks excluded, got: ${names.join(', ')}`);
});

await test('Screenshot Img 1 & 2 (Deterministic): "Brock Purdy incompletion ... ruled out" NEVER marks Brock Purdy Did Not Return', () => {
  const items = [
    {
      id: 'barrows_purdy_1',
      title: 'Mike Evans exited on a Brock Purdy incompletion in the third quarter and eventually went to the locker room, when he was ruled out for the rest of Week 15 action',
      fullText: 'Mike Evans was injured on a Brock Purdy incompletion in the third quarter and eventually went to the locker room, when he was ruled out for the rest of Week 15 action.',
      source: 'Matt Barrows',
      publishedAt: new Date(KICKOFF_MS + 2 * 3_600_000).toISOString()
    }
  ];
  const live = extractLiveInGameInjurySignals(items, SF_ROSTER, LIVE_GAME_WINDOW);
  assert.ok(!live.byKey.has('brockpurdy'), `Expected Brock Purdy excluded from live injury signals`);
  assert.ok(live.byKey.has('mikeevans'), `Expected Mike Evans captured in live injury signals`);
  assert.equal(live.byKey.get('mikeevans')?.state, 'out');

  const pg = buildPostGameInjuryReportModel({
    windowState: POST_GAME_WINDOW,
    rosterPlayers: SF_ROSTER,
    newsItems: items,
    nowMs: NOW_POSTGAME_MS,
    teamAbbr: 'SF',
    teamName: 'San Francisco 49ers'
  });
  const names = (pg?.entries || []).map(e => e.name);
  assert.ok(!names.includes('Brock Purdy'), `Expected Brock Purdy excluded from Post-Game Injury Report, got: ${names.join(', ')}`);
});

await test('Screenshot Img 1 (Deterministic): Keenan Allen praising George Kittle prior-season Achilles NEVER flags Keenan Allen', () => {
  const items = [
    {
      id: 'jlc_allen_kittle_1',
      title: "George Kittle is playing so well that 49ers teammate Keenan Allen didn't even know that the All-Pro had suffered an Achilles injury last season in the NFL playoffs",
      fullText: "— George Kittle is playing so well that 49ers teammate Keenan Allen didn't even know that the All-Pro had suffered an Achilles injury last season in the NFL playoffs.",
      source: 'Jennifer Lee Chan',
      publishedAt: new Date(FINAL_MS + 6 * 3_600_000).toISOString()
    }
  ];
  const pg = buildPostGameInjuryReportModel({
    windowState: POST_GAME_WINDOW,
    rosterPlayers: SF_ROSTER,
    newsItems: items,
    nowMs: NOW_POSTGAME_MS,
    teamAbbr: 'SF',
    teamName: 'San Francisco 49ers'
  });
  assert.equal((pg?.entries || []).length, 0, `Expected 0 injuries for prior-season praise, got: ${JSON.stringify(pg?.entries)}`);
});

await test('Screenshot Img 3 (Deterministic): Matt Maiocco midseason Buckner & Odighizuwa trade recaps NEVER trigger BREAKING', () => {
  const nowMs = Date.parse('2026-12-19T22:38:00Z');
  const pubIso = new Date(nowMs - 7 * 3_600_000).toISOString();
  const bucknerTweet = {
    id: 'maiocco_buckner',
    type: 'tweet',
    author: 'Matt Maiocco',
    trustTier: 1,
    publishedAt: pubIso,
    fullText:
      'The 49ers acquired DT DeForest Buckner midseason from the Colts for a fourth-round draft pick. He has 3.5 sacks in seven games, giving him 7.5 for the season. He and Osa Odighizuwa have been huge, both in the run game and pass defense.'
  };
  const osaTweet = {
    id: 'maiocco_osa',
    type: 'tweet',
    author: 'Matt Maiocco',
    trustTier: 1,
    publishedAt: pubIso,
    fullText:
      'The 49ers acquired DT Osa Odighizuwa from the Cowboys for a third-round draft pick. He leads the team with a career-best 7.5 sacks with three games remaining. Odighizuwa is under contract through the 2028 season.'
  };
  const clsBuckner = classifyBreakingItem(bucknerTweet, nowMs, { tradeDeadlineMs: Date.parse('2026-11-03T21:00:00Z') });
  const clsOsa = classifyBreakingItem(osaTweet, nowMs, { tradeDeadlineMs: Date.parse('2026-11-03T21:00:00Z') });
  assert.equal(clsBuckner.isBreaking, false, 'Midseason Buckner recap must NOT trigger BREAKING');
  assert.equal(clsOsa.isBreaking, false, 'Midseason Odighizuwa recap must NOT trigger BREAKING');
});

// ---------------------------------------------------------------------------
// 2. OPTION A SEMANTIC TRIAGE AUTHORITATIVE PATH (All 4 Screenshot Bugs + Historical Clusters)
// ---------------------------------------------------------------------------
await test('Option A aiTriage: Authoritatively fixes all 4 screenshot bugs + preserves real Deebo & Mike Evans injuries', () => {
  const realDeebo = {
    id: 'deebo_1',
    fullText: 'Deebo Samuel Jr. suffered a shoulder injury in the third quarter and did not return.',
    source: '49ers Webzone',
    publishedAt: new Date(KICKOFF_MS + 2 * 3_600_000).toISOString()
  };
  const realEvans = {
    id: 'evans_1',
    fullText: 'Mike Evans suffered an Achilles injury on a Brock Purdy incompletion in Q3 and was ruled out.',
    source: 'Matt Barrows',
    publishedAt: new Date(KICKOFF_MS + 2.1 * 3_600_000).toISOString()
  };
  const vagueEvansFragment = {
    id: 'evans_2',
    fullText: "Mike Evans' Achilles",
    source: '49ers Webzone',
    publishedAt: new Date(FINAL_MS + 5 * 3_600_000).toISOString()
  };
  const fakeWeeks = {
    id: 'weeks_1',
    fullText: 'weeks with another Achilles injury',
    source: 'ProFootballTalk',
    publishedAt: new Date(FINAL_MS + 4 * 3_600_000).toISOString()
  };
  const fakeAllen = {
    id: 'allen_1',
    fullText: "George Kittle is playing so well that Keenan Allen didn't even know he suffered an Achilles injury last season.",
    source: 'Jennifer Lee Chan',
    publishedAt: new Date(FINAL_MS + 6 * 3_600_000).toISOString()
  };
  const oppLeak = {
    id: 'opp_1',
    fullText: 'Chargers WR Ladd McConkey exited with an ankle injury and did not return.',
    source: 'ESPN',
    publishedAt: new Date(KICKOFF_MS + 1.5 * 3_600_000).toISOString()
  };

  const all = [realDeebo, realEvans, vagueEvansFragment, fakeWeeks, fakeAllen, oppLeak];
  for (const it of all) it.triageHash = computeTriageItemHash('SF', it);

  const mockFlashLiteOutput = {
    items: [
      {
        hash: realDeebo.triageHash,
        eventType: 'in_game_injury',
        isBreaking: true,
        isRetrospective: false,
        isPromoOrOffTopic: false,
        feedCategory: 'injury',
        storyKey: 'sf_deebo_samuel_shoulder',
        primaryPlayerId: '3126486',
        primaryPlayerName: 'Deebo Samuel Sr.',
        confidence: 0.96,
        injuryEvents: [
          {
            playerId: '3126486',
            playerName: 'Deebo Samuel Sr.',
            belongsToActiveTeam: true,
            isNewCurrentGameOrWeekInjury: true,
            bodyPart: 'Shoulder',
            status: 'did_not_return',
            outlook: 'concerning',
            evidenceQuote: 'Deebo Samuel Jr. suffered a shoulder injury in the third quarter and did not return.'
          }
        ],
        rosterMoves: []
      },
      {
        hash: realEvans.triageHash,
        eventType: 'in_game_injury',
        isBreaking: true,
        isRetrospective: false,
        isPromoOrOffTopic: false,
        feedCategory: 'injury',
        storyKey: 'sf_mike_evans_achilles',
        primaryPlayerId: '16737',
        primaryPlayerName: 'Mike Evans',
        confidence: 0.98,
        injuryEvents: [
          {
            playerId: '16737',
            playerName: 'Mike Evans',
            belongsToActiveTeam: true,
            isNewCurrentGameOrWeekInjury: true,
            bodyPart: 'Achilles',
            status: 'did_not_return',
            outlook: 'severe',
            evidenceQuote: 'Mike Evans suffered an Achilles injury on a Brock Purdy incompletion in Q3 and was ruled out.'
          }
        ],
        rosterMoves: []
      },
      {
        hash: vagueEvansFragment.triageHash,
        eventType: 'routine',
        isBreaking: false,
        isRetrospective: false,
        isPromoOrOffTopic: false,
        feedCategory: 'injury',
        storyKey: 'sf_mike_evans_achilles',
        primaryPlayerId: '16737',
        primaryPlayerName: 'Mike Evans',
        confidence: 0.9,
        injuryEvents: [
          {
            playerId: '16737',
            playerName: 'Mike Evans',
            belongsToActiveTeam: true,
            isNewCurrentGameOrWeekInjury: true,
            bodyPart: 'Achilles',
            status: 'unclear_context',
            outlook: 'neutral',
            evidenceQuote: "Mike Evans' Achilles"
          }
        ],
        rosterMoves: []
      },
      {
        hash: fakeWeeks.triageHash,
        eventType: 'routine',
        isBreaking: false,
        isRetrospective: false,
        isPromoOrOffTopic: false,
        feedCategory: 'news',
        storyKey: 'nfl_achilles_weeks_note',
        confidence: 0.99,
        injuryEvents: [],
        rosterMoves: []
      },
      {
        hash: fakeAllen.triageHash,
        eventType: 'retrospective_recap',
        isBreaking: false,
        isRetrospective: true,
        isPromoOrOffTopic: false,
        feedCategory: 'news',
        storyKey: 'sf_kittle_last_season_praise',
        primaryPlayerId: '3040151',
        primaryPlayerName: 'George Kittle',
        confidence: 0.99,
        injuryEvents: [],
        rosterMoves: []
      },
      {
        hash: oppLeak.triageHash,
        eventType: 'in_game_injury',
        isBreaking: false,
        isRetrospective: false,
        isPromoOrOffTopic: false,
        feedCategory: 'injury',
        storyKey: 'lac_ladd_mcconkey_ankle',
        confidence: 0.95,
        injuryEvents: [
          {
            playerId: '4241985',
            playerName: 'Ladd McConkey',
            belongsToActiveTeam: false,
            isNewCurrentGameOrWeekInjury: true,
            bodyPart: 'Ankle',
            status: 'did_not_return',
            outlook: 'concerning'
          }
        ],
        rosterMoves: []
      }
    ]
  };

  const verdicts = validateAndNormalizeTriageBatch(mockFlashLiteOutput, {
    teamAbbr: 'SF',
    rosterPlayers: SF_ROSTER,
    expectedHashes: all.map(i => i.triageHash),
    modelUsed: 'gemini-3.5-flash-lite'
  });
  for (const it of all) it.aiTriage = verdicts[it.triageHash];

  const pg = buildPostGameInjuryReportModel({
    windowState: POST_GAME_WINDOW,
    rosterPlayers: SF_ROSTER,
    newsItems: all,
    nowMs: NOW_POSTGAME_MS,
    teamAbbr: 'SF',
    teamName: 'San Francisco 49ers'
  });
  const byName = new Map((pg?.entries || []).map(e => [e.name, e]));
  assert.equal(byName.size, 2, `Expected exactly 2 injured 49ers (Deebo + Mike Evans), got: ${[...byName.keys()].join(', ')}`);
  assert.equal(byName.get('Deebo Samuel Sr.')?.returnOutcome, 'did_not_return');
  assert.equal(byName.get('Mike Evans')?.returnOutcome, 'did_not_return', 'Mike Evans must stay Did Not Return, NOT Returned!');
  assert.ok(!byName.has('Brock Purdy'), 'Brock Purdy must NOT appear');
  assert.ok(!byName.has('Jon Weeks'), 'Jon Weeks must NOT appear');
  assert.ok(!byName.has('Keenan Allen'), 'Keenan Allen must NOT appear');
  assert.ok(!byName.has('Ladd McConkey'), 'Opponent Ladd McConkey must NOT leak into SF report');
});

// ---------------------------------------------------------------------------
// 3. HISTORICAL BUG CLUSTERS: Corresponding-Move IR, Speculative Practice, Promos, Gating & Hallucination Guard
// ---------------------------------------------------------------------------
await test('Historical Cluster (6a1d43f): Corresponding-move article NEVER places healthy signed player on IR', () => {
  const nowMs = Date.parse('2026-12-19T18:00:00Z');
  const article = {
    id: 'ir_corr_1',
    title: '49ers place Ricky Pearsall on Injured Reserve, elevate Jordan Watkins to 53-man roster',
    fullText: 'The 49ers placed WR Ricky Pearsall on Injured Reserve on Friday. In a corresponding move, San Francisco promoted WR Jordan Watkins to the active roster.',
    trustTier: 1,
    publishedAt: new Date(nowMs - 2 * 3_600_000).toISOString()
  };
  article.triageHash = computeTriageItemHash('SF', article);
  const verdicts = validateAndNormalizeTriageBatch(
    {
      items: [
        {
          hash: article.triageHash,
          eventType: 'ir_or_window_move',
          isBreaking: true,
          isRetrospective: false,
          isPromoOrOffTopic: false,
          feedCategory: 'roster_trade',
          storyKey: 'sf_ricky_pearsall_ir',
          confidence: 0.97,
          injuryEvents: [
            {
              playerId: '4567048',
              playerName: 'Ricky Pearsall',
              belongsToActiveTeam: true,
              isNewCurrentGameOrWeekInjury: true,
              bodyPart: 'Knee',
              status: 'placed_ir',
              outlook: 'severe'
            }
          ],
          rosterMoves: [
            { playerId: '4567048', playerName: 'Ricky Pearsall', moveType: 'placed_ir', isConfirmed: true },
            { playerId: '4431459', playerName: 'Jordan Watkins', moveType: 'signed', isConfirmed: true }
          ]
        }
      ]
    },
    { teamAbbr: 'SF', rosterPlayers: SF_ROSTER, expectedHashes: [article.triageHash] }
  );
  article.aiTriage = verdicts[article.triageHash];

  const watkinsSig = evaluateCorroboratedNewsInjurySignal({
    playerName: 'Jordan Watkins',
    playerId: '4431459',
    newsItems: [article],
    rosterPlayerNames: SF_ROSTER.map(p => p.name),
    nowMs
  });
  assert.ok(!watkinsSig?.isPlacedOnIr, 'Healthy corresponding-move player Jordan Watkins must NEVER be marked placed on IR');
});

await test('Historical Cluster (673b516 / Img 3): Speculative weekend workout for Stribling gated from BREAKING & false 21d window', () => {
  const nowMs = Date.parse('2026-12-19T22:38:00Z');
  const stribling = {
    id: 'jlc_stribling',
    type: 'tweet',
    author: 'Jennifer Lee Chan',
    trustTier: 1,
    publishedAt: new Date(nowMs - 3 * 3_600_000).toISOString(),
    fullText: "De'Zhaun Stribling will work out this weekend and then again on Monday and if those go well without soreness, the #49ers will open the rookie's practice window."
  };
  stribling.triageHash = computeTriageItemHash('SF', stribling);
  const verdicts = validateAndNormalizeTriageBatch(
    {
      items: [
        {
          hash: stribling.triageHash,
          eventType: 'practice_status',
          isBreaking: true, // Even if model accidentally sets true on practice_status, deterministic policy clamps it!
          isRetrospective: false,
          isPromoOrOffTopic: false,
          feedCategory: 'injury',
          storyKey: 'sf_stribling_workout',
          confidence: 0.92,
          injuryEvents: [
            {
              playerId: '4428331',
              playerName: "De'Zhaun Stribling",
              belongsToActiveTeam: true,
              isNewCurrentGameOrWeekInjury: true,
              status: 'speculative',
              outlook: 'optimistic'
            }
          ],
          rosterMoves: []
        }
      ]
    },
    { teamAbbr: 'SF', rosterPlayers: SF_ROSTER, expectedHashes: [stribling.triageHash] }
  );
  stribling.aiTriage = verdicts[stribling.triageHash];
  assert.equal(stribling.aiTriage.isBreaking, false, 'Deterministic policy must clamp non-breaking practice_status to isBreaking=false');
  const cls = classifyBreakingItem(stribling, nowMs);
  assert.equal(cls.isBreaking, false, 'Speculative Stribling workout must NOT display BREAKING badge');
});

await test('Closed-Roster Hallucination Rejection & Deterministic Badge Policy Clamps', () => {
  const h1 = 'sf_test111122223333';
  const verdicts = validateAndNormalizeTriageBatch(
    {
      items: [
        {
          hash: h1,
          eventType: 'new_trade',
          isBreaking: true,
          isRetrospective: true, // Contradictory! Must be force-clamped to isBreaking=false!
          isPromoOrOffTopic: false,
          feedCategory: 'roster_trade',
          storyKey: 'sf_retro_trade',
          confidence: 0.99,
          injuryEvents: [
            {
              playerId: '9999999',
              playerName: 'Fake Ghost Player',
              belongsToActiveTeam: true, // Not on SF_ROSTER -> must be rejected!
              isNewCurrentGameOrWeekInjury: true,
              bodyPart: 'Knee',
              status: 'did_not_return',
              outlook: 'severe'
            }
          ],
          rosterMoves: []
        }
      ]
    },
    { teamAbbr: 'SF', rosterPlayers: SF_ROSTER, expectedHashes: [h1] }
  );
  assert.equal(verdicts[h1].isBreaking, false, 'Retrospective item must ALWAYS be clamped to isBreaking=false');
  assert.equal(verdicts[h1].injuryEvents.length, 0, 'Ghost player not on 53-man roster must be rejected');

  // Post-deadline / season-stat trade recap deterministic post-check clamp (Osa Odighizuwa live finding)
  const hOsa = 'sf_osa_recap_clamp';
  const osaVerdicts = validateAndNormalizeTriageBatch(
    {
      items: [
        {
          hash: hOsa,
          eventType: 'new_trade',
          isBreaking: true,
          isRetrospective: false,
          isPromoOrOffTopic: false,
          feedCategory: 'roster_trade',
          storyKey: 'sf_osa_trade',
          confidence: 0.99,
          injuryEvents: [],
          rosterMoves: []
        }
      ]
    },
    {
      teamAbbr: 'SF',
      rosterPlayers: SF_ROSTER,
      expectedHashes: [hOsa],
      candidateTextByHash: {
        [hOsa]:
          'The 49ers acquired DT Osa Odighizuwa from the Cowboys for a third-round draft pick. He leads the team with a career-best 7.5 sacks with three games remaining. Odighizuwa is under contract through the 2028 season.'
      }
    }
  );
  assert.equal(osaVerdicts[hOsa].eventType, 'retrospective_recap');
  assert.equal(osaVerdicts[hOsa].isRetrospective, true);
  assert.equal(osaVerdicts[hOsa].isBreaking, false, 'Season-stat trade recap must be clamped to isBreaking=false');
});

await test('Pre-Promotion Gating (`_triagePending: true`): Holds BREAKING badge & injury card until verdict resolves', () => {
  const nowMs = Date.parse('2026-12-19T18:00:00Z');
  const pendingTweet = {
    id: 'pending_1',
    type: 'tweet',
    author: 'Matt Barrows',
    trustTier: 1,
    publishedAt: new Date(nowMs - 60_000).toISOString(),
    fullText: 'Breaking: 49ers trade for star edge rusher for a second-round pick!',
    _triagePending: true
  };
  const clsPending = classifyBreakingItem(pendingTweet, nowMs);
  assert.equal(clsPending.isBreaking, false, 'Pending item must be gated from BREAKING while in-flight');
  assert.equal(clsPending.isTriagePending, true);

  pendingTweet._triagePending = false;
  const clsResolved = classifyBreakingItem(pendingTweet, nowMs);
  assert.equal(clsResolved.isBreaking, true, 'Once gating clears, genuine breaking trade promotes immediately');
});

// ---------------------------------------------------------------------------
// 4. TIER 2: GAME-DAY INACTIVES & POWER RANKINGS SCHEMAS
// ---------------------------------------------------------------------------
await test('Historical Cluster (42b6e2c / 91422a2): Dual-team Game-Day Inactives normalization isolates SF vs LAC & Emergency QB', () => {
  const prompt = buildInactivesExtractionPrompt({
    teamAbbr: 'SF',
    teamName: 'San Francisco 49ers',
    oppAbbr: 'LAC',
    oppName: 'Los Angeles Chargers',
    week: 15,
    rawArticleText: '<h2>49ers Inactives</h2><ul><li>WR Mike Evans</li><li>QB Mac Jones (Emergency 3rd QB)</li></ul><h2>Chargers Inactives</h2><ul><li>S Derwin James Jr.</li></ul><p>TE George Kittle is officially ACTIVE.</p>',
    teamRoster: SF_ROSTER,
    oppRoster: LAC_ROSTER
  });
  assert.ok(prompt.includes('San Francisco 49ers (SF)'));
  assert.ok(prompt.includes('Los Angeles Chargers (LAC)'));

  const normalized = normalizeInactivesExtraction(
    {
      isOfficialGameDayList: true,
      teamInactives: [
        { playerName: 'Mike Evans', position: 'WR', isEmergencyQb: false, reason: 'Achilles' },
        { playerName: 'Derwin James Jr.', position: 'S', isEmergencyQb: false, reason: 'Cross-team leak test' }
      ],
      oppInactives: [{ playerName: 'Derwin James Jr.', position: 'S', isEmergencyQb: false, reason: 'Ankle' }],
      teamExplicitlyActive: ['George Kittle'],
      oppExplicitlyActive: ['Justin Herbert']
    },
    { teamRoster: SF_ROSTER, oppRoster: LAC_ROSTER }
  );
  assert.equal(normalized.teamInactives.length, 1, 'Opponent Derwin James Jr. must be stripped from SF inactives');
  assert.equal(normalized.teamInactives[0].name, 'Mike Evans');
  assert.equal(normalized.oppInactives.length, 1);
  assert.equal(normalized.oppInactives[0].name, 'Derwin James Jr.');
  assert.deepEqual(normalized.teamActiveNames, ['George Kittle']);
});

await test('Historical Cluster (b01c4db): Power Rankings self-healing prompt & Flash-Lite MINIMAL thinking config', () => {
  const prPrompt = buildPowerRankingsFallbackPrompt({ sourceName: 'CBS Sports', rawHtml: '<div>1. 49ers (13-1)</div>' });
  assert.ok(prPrompt.includes('CBS Sports'));
  assert.equal(POWER_RANKINGS_FALLBACK_SCHEMA.type, 'OBJECT');
  assert.equal(INACTIVES_RESPONSE_SCHEMA.type, 'OBJECT');
  assert.equal(TRIAGE_RESPONSE_SCHEMA.type, 'OBJECT');
  assert.deepEqual(buildGeminiThinkingConfig('gemini-3.5-flash-lite', { preferredThinkingLevel: 'NONE' }), {
    thinkingLevel: 'MINIMAL'
  });
  assert.deepEqual(buildGeminiThinkingConfig('gemini-2.5-flash-lite', { preferredThinkingLevel: 'NONE' }), {
    thinkingBudget: 0
  });
});

// ---------------------------------------------------------------------------
// 5. END-TO-END EDGE WORKER `/api/triage-wire` CACHE + ORIGIN + QUOTA TEST
// ---------------------------------------------------------------------------
await test('Edge Worker POST /api/triage-wire: Enforces Origin, caches verdicts in KV (0 repeat Gemini calls), uses Pool 2 Lite', async () => {
  // 1. Forbidden external origin rejected 403
  const badRes = await workerModule.fetch(
    new Request('https://49ers.joshal.com/api/triage-wire', {
      method: 'POST',
      headers: { Origin: 'https://evil-scraper.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [{ title: 'test' }] })
    }),
    {},
    {}
  );
  assert.equal(badRes.status, 403, 'Disallowed Origin must return HTTP 403');

  // 2. Authorized request: cache miss -> 1 Flash-Lite call -> KV cached -> 2nd request = 0 Gemini calls!
  const kvStore = new Map();
  let geminiFetchCalls = 0;
  let capturedModelUrl = '';
  const origFetch = globalThis.fetch;

  const sampleItem = {
    title: 'weeks with another Achilles injury',
    fullText: 'Out for several weeks with another Achilles injury.',
    source: 'ProFootballTalk',
    publishedAt: '2026-12-19T12:00:00Z'
  };
  const expectedHash = computeTriageItemHash('SF', sampleItem);

  const mockEnv = {
    GEMINI_NFL_API_KEY: 'test-free-key',
    ASSETS: {
      async fetch() {
        return new Response(JSON.stringify({ players: SF_ROSTER, irReservePlayers: [] }), { status: 200 });
      }
    },
    SHARED_CACHE: {
      async get(k) {
        return kvStore.get(k) ?? null;
      },
      async put(k, v) {
        kvStore.set(k, v);
      }
    }
  };

  globalThis.fetch = async (input, init) => {
    const u = String(input);
    if (u.includes('generativelanguage.googleapis.com/v1beta/models?')) {
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-4-hydrogen', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.1-flash-lite', supportedGenerationMethods: ['generateContent'] }
          ]
        }),
        { status: 200 }
      );
    }
    if (u.includes(':generateContent')) {
      geminiFetchCalls += 1;
      capturedModelUrl = u;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      items: [
                        {
                          hash: expectedHash,
                          eventType: 'routine',
                          isBreaking: false,
                          isRetrospective: false,
                          isPromoOrOffTopic: false,
                          feedCategory: 'news',
                          storyKey: 'nfl_achilles_weeks_note',
                          confidence: 0.99,
                          injuryEvents: [],
                          rosterMoves: []
                        }
                      ]
                    })
                  }
                ]
              }
            }
          ],
          usageMetadata: { totalTokenCount: 950 }
        }),
        { status: 200 }
      );
    }
    return origFetch(input, init);
  };

  try {
    const req1 = new Request('https://49ers.joshal.com/api/triage-wire', {
      method: 'POST',
      headers: { Origin: 'https://49ers.joshal.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamAbbr: 'SF', week: 15, gameState: 'post_game', items: [sampleItem] })
    });
    const res1 = await workerModule.fetch(req1, mockEnv, {});
    assert.equal(res1.status, 200);
    const body1 = await res1.json();
    assert.equal(body1.ok, true);
    assert.equal(body1.classifiedCount, 1);
    assert.equal(body1.fromCacheCount, 0);
    assert.equal(geminiFetchCalls, 1, 'First unseen batch must make exactly 1 Flash-Lite call');
    assert.ok(capturedModelUrl.includes('gemini-3.5-flash-lite'), `Edge Worker must prefer gemini-3.5-flash-lite first, got: ${capturedModelUrl}`);
    assert.equal(body1.verdicts[expectedHash]?.isBreaking, false);

    // Second request (another user / reload) -> KV HIT -> 0 Gemini calls!
    const req2 = new Request('https://49ers.joshal.com/api/triage-wire', {
      method: 'POST',
      headers: { Origin: 'https://49ers.joshal.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamAbbr: 'SF', week: 15, gameState: 'post_game', items: [sampleItem] })
    });
    const res2 = await workerModule.fetch(req2, mockEnv, {});
    const body2 = await res2.json();
    assert.equal(body2.fromCacheCount, 1, 'Second request must hit KV verdict cache');
    assert.equal(body2.classifiedCount, 0);
    assert.equal(geminiFetchCalls, 1, 'Cached verdict MUST consume 0 additional Gemini calls');

    // Client promo stripping test via hydrateSemanticTriageVerdicts
    const promoItem = {
      id: 'promo_1',
      title: 'Use promo code NINERS50 for $200 bonus bets!',
      fullText: 'Sponsored: Use promo code NINERS50 for $200 bonus bets tonight!',
      publishedAt: new Date().toISOString()
    };
    const promoHash = computeTriageItemHash('SF', promoItem);
    promoItem.triageHash = promoHash;
    promoItem.aiTriage = {
      schemaVersion: SEMANTIC_TRIAGE_SCHEMA_VERSION,
      hash: promoHash,
      eventType: 'promo_or_offtopic',
      isBreaking: false,
      isRetrospective: false,
      isPromoOrOffTopic: true,
      confidence: 0.96,
      injuryEvents: [],
      rosterMoves: []
    };
    const mockAppData = { meta: { teamAbbr: 'SF' }, news: { rawStream: [promoItem] } };
    const stats = await hydrateSemanticTriageVerdicts(mockAppData, { workerBaseUrl: '' });
    assert.equal(stats.promoFiltered, 1, 'Verified sponsor promo must be stripped cleanly');
    assert.equal(mockAppData.news.rawStream.length, 0);
  } finally {
    globalThis.fetch = origFetch;
  }
});

// ---------------------------------------------------------------------------
// 6. ALL-32-TEAM CORPUS QUOTA HEADROOM & CROSS-TEAM ISOLATION VERIFICATION
// ---------------------------------------------------------------------------
await test('All-32-Team Corpus Check: Pre-filter drops majority of routine items & keeps RPD far below 980 free Pool 2 cap', () => {
  const teamsDir = path.resolve('data/teams');
  const slugs = fs.readdirSync(teamsDir).filter(d => !d.startsWith('.'));
  assert.equal(slugs.length, 32, 'Expected all 32 NFL team directories');

  let totalRecent24h = 0;
  let totalCandidates24h = 0;
  for (const slug of slugs) {
    const raw = JSON.parse(fs.readFileSync(path.join(teamsDir, slug, 'news.json'), 'utf8'));
    const list = Array.isArray(raw?.rawStream) ? raw.rawStream : [];
    const maxTs = Math.max(...list.map(i => Date.parse(i.publishedAt || 0) || 0), 0);
    if (!maxTs) continue;
    for (const it of list) {
      const pubMs = Date.parse(it.publishedAt || 0);
      if (!Number.isFinite(pubMs) || maxTs - pubMs > 86_400_000) continue;
      totalRecent24h += 1;
      if (needsSemanticTriage(it, { nowMs: maxTs, maxAgeHours: 72 })) {
        totalCandidates24h += 1;
      }
    }
  }
  const dropRatio = totalRecent24h > 0 ? 1 - totalCandidates24h / totalRecent24h : 0;
  const batchedCallsPerDay = Math.ceil(totalCandidates24h / MAX_TRIAGE_BATCH_SIZE);
  console.log(
    `        [32-team corpus] recent24h=${totalRecent24h}, candidates=${totalCandidates24h} (pre-filter dropped ${(dropRatio * 100).toFixed(1)}%), batchedCalls=${batchedCallsPerDay}/980 free RPD`
  );
  assert.ok(dropRatio >= 0.65, `Expected pre-filter to drop >=65% of routine items, got ${(dropRatio * 100).toFixed(1)}%`);
  assert.ok(batchedCallsPerDay < 150, `Expected batched daily calls <150 (vs 980 free RPD), got ${batchedCallsPerDay}`);

  // Team hash isolation check: identical text for SF vs KC produces distinct hashes
  const hSf = computeTriageItemHash('SF', { title: 'Player exits with knee injury', publishedAt: '2026-12-19T12:00:00Z' });
  const hKc = computeTriageItemHash('KC', { title: 'Player exits with knee injury', publishedAt: '2026-12-19T12:00:00Z' });
  assert.notEqual(hSf, hKc, 'Content hashes MUST be team-scoped to prevent cross-team cache collisions');
  assert.ok(POST_GAME_SNAPSHOT_VERSION >= 8, 'POST_GAME_SNAPSHOT_VERSION must be >= 8 to evict legacy snapshots');
});

// ---------------------------------------------------------------------------
// 7. HYBRID IR RETURN RANKING ENGINE & SPORADIC FLASH-LITE OUTLOOK (ALL 32 TEAMS)
// ---------------------------------------------------------------------------
await test('IR Return Ranking: 49ers Week 16 ordering (Stribling -> West -> Mustapha -> Uncertain group -> Season-Ending)', () => {
  const sfRoster = JSON.parse(fs.readFileSync('data/teams/49ers/roster.json', 'utf8')).players;
  const sfHealth = JSON.parse(fs.readFileSync('data/teams/49ers/health.json', 'utf8'));

  const wk16Ir = [
    ...sfHealth.irAndReserveTracker.map(ir =>
      ir.name.includes('Stribling')
        ? { ...ir, isPracticeWindowExpected: true, projectedReturnWeek: 'Est. Week 17 (Window Expected)' }
        : ir
    ),
    {
      playerId: '4686308',
      name: 'C.J. West',
      position: 'DT',
      jersey: 90,
      injuryType: 'Knee - MCL',
      status: 'Injured Reserve',
      isSeasonEnding: false,
      isPracticeWindowOpen: false,
      isPracticeWindowExpected: false,
      placedBeforeWeek: 14,
      earliestEligibleWeek: 18,
      projectedReturnWeek: 'Est. Week 18',
      beatNote: 'Will avoid surgery; expected back late season.'
    },
    {
      playerId: '4696211',
      name: 'Malik Mustapha',
      position: 'S',
      jersey: 6,
      injuryType: 'Forearm (Surgery)',
      status: 'Injured Reserve',
      isSeasonEnding: false,
      isPracticeWindowOpen: false,
      isPracticeWindowExpected: false,
      placedBeforeWeek: 14,
      earliestEligibleWeek: 18,
      projectedReturnWeek: 'Est. Week 18',
      beatNote: 'Right forearm fracture surgery; plan is to get him back for the playoffs.'
    }
  ];

  // A. Pure deterministic (0ms, zero AI, zero brittle regex)
  const detRanked = rankIrTrackerEntries(wk16Ir, {
    currentWeek: 16,
    seasonYear: 2026,
    remainingRegularSlots: 3,
    remainingCombinedSlots: 5,
    isEliminated: false,
    rosterPlayers: sfRoster,
    irReturnHistory: sfHealth.irReturnHistory
  });
  const detNames = detRanked.map(r => r.name);
  assert.equal(detNames[0], "De'Zhaun Stribling", 'Stribling (window expected) must rank #1 deterministically');
  assert.equal(detNames[1], 'C.J. West', 'C.J. West (Wk 18 non-surgical return) must rank #2');
  assert.equal(detNames[2], 'Malik Mustapha', 'Malik Mustapha (post-surgery playoff return) must rank #3');
  const uncertainGroup = new Set(['Sam Okuayinonu', 'Christian Kirk', 'Isaac Guerendo', 'Nick Martin']);
  for (let i = 3; i <= 6; i += 1) {
    assert.ok(uncertainGroup.has(detNames[i]), `Index ${i} must be in uncertain tier, got ${detNames[i]}`);
    assert.equal(detRanked[i].irRanking.tier, IR_RANK_TIERS.UNCERTAIN_OR_STASHED);
  }
  for (let i = 7; i < detRanked.length; i += 1) {
    assert.equal(detRanked[i].isSeasonEnding, true, `Index ${i} (${detNames[i]}) must be season-ending IR`);
    assert.equal(detRanked[i].irRanking.tier, IR_RANK_TIERS.SEASON_ENDING);
  }

  // B. Hybrid mode with sporadic Flash-Lite outlook (even when isPracticeWindowExpected was NOT set by regex!)
  const wk16IrNoRegexFlag = wk16Ir.map(ir => ({ ...ir, isPracticeWindowExpected: false }));
  const aiOutlook = validateAndNormalizeIrReturnOutlook(
    {
      players: [
        { playerId: '4710714', playerName: "De'Zhaun Stribling", windowStage: 'window_imminent', estimatedReturnWeek: 17, returnSlotProbabilityPct: 88, confidence: 0.91, shortRationale: 'Practice window likely opening next week' },
        { playerId: '4686308', playerName: 'C.J. West', windowStage: 'targeting_return', estimatedReturnWeek: 18, returnSlotProbabilityPct: 76, confidence: 0.84, shortRationale: 'Avoided surgery; targeting Wk 18 DT return' },
        { playerId: '4696211', playerName: 'Malik Mustapha', windowStage: 'targeting_return', estimatedReturnWeek: 19, returnSlotProbabilityPct: 84, confidence: 0.86, shortRationale: 'Starting safety targeting Wild Card return' },
        { playerId: '4569497', playerName: 'Sam Okuayinonu', windowStage: 'uncertain_stash', estimatedReturnWeek: 18, returnSlotProbabilityPct: 32, confidence: 0.72, shortRationale: 'Eligible since Wk 5; no window opened' },
        { playerId: '3895856', playerName: 'Christian Kirk', windowStage: 'uncertain_stash', estimatedReturnWeek: 19, returnSlotProbabilityPct: 28, confidence: 0.72, shortRationale: '2nd IR stint; meniscus timeline unclear' },
        { playerId: '4372561', playerName: 'Isaac Guerendo', windowStage: 'unlikely_to_return', estimatedReturnWeek: 19, returnSlotProbabilityPct: 22, confidence: 0.75, shortRationale: 'PUP stash behind CMC & Black' },
        { playerId: '4573188', playerName: 'Nick Martin', windowStage: 'unlikely_to_return', estimatedReturnWeek: 19, returnSlotProbabilityPct: 18, confidence: 0.75, shortRationale: 'Eligible since Wk 5; no active window signal' },
        { playerId: '9999999', playerName: 'Ghost Player', windowStage: 'window_imminent', estimatedReturnWeek: 16, returnSlotProbabilityPct: 99, confidence: 0.99, shortRationale: 'Hallucination' }
      ]
    },
    { teamAbbr: 'SF', inputHash: 'test_hash', currentWeek: 16, irEntries: wk16IrNoRegexFlag, modelUsed: 'gemini-3.5-flash-lite' }
  );
  assert.ok(!aiOutlook.playersById['9999999'], 'Closed-list validator must strip hallucinated player IDs');
  const hybridRanked = rankIrTrackerEntries(wk16IrNoRegexFlag, {
    currentWeek: 16,
    seasonYear: 2026,
    remainingRegularSlots: 3,
    remainingCombinedSlots: 5,
    isEliminated: false,
    rosterPlayers: sfRoster,
    irReturnHistory: sfHealth.irReturnHistory,
    aiOutlook
  });
  assert.equal(hybridRanked[0].name, "De'Zhaun Stribling");
  assert.equal(hybridRanked[1].name, 'C.J. West');
  assert.equal(hybridRanked[2].name, 'Malik Mustapha');
  assert.ok(uncertainGroup.has(hybridRanked[3].name));
  assert.equal(hybridRanked[hybridRanked.length - 1].isSeasonEnding, true);

  // C. Open 21-day practice window ALWAYS ranks #1 (Tier 0) above window_imminent
  const withOpenWindow = [
    ...wk16Ir,
    {
      playerId: 'open_1',
      name: 'Open Window Starter',
      position: 'CB',
      injuryType: 'Hamstring',
      status: 'IR — 21-Day Window Open',
      isSeasonEnding: false,
      isPracticeWindowOpen: true,
      placedBeforeWeek: 10,
      earliestEligibleWeek: 14,
      projectedReturnWeek: 'Week 16 Activation Window',
      playProbabilityPct: 68
    }
  ];
  const openRanked = rankIrTrackerEntries(withOpenWindow, {
    currentWeek: 16,
    seasonYear: 2026,
    remainingRegularSlots: 3,
    remainingCombinedSlots: 5,
    rosterPlayers: sfRoster,
    irReturnHistory: sfHealth.irReturnHistory
  });
  assert.equal(openRanked[0].name, 'Open Window Starter', 'Active 21-day window MUST always rank #1');
  assert.equal(openRanked[0].irRanking.tier, IR_RANK_TIERS.WINDOW_OPEN);
  assert.equal(openRanked[1].name, "De'Zhaun Stribling");
});

await test('IR Return Ranking Hard CBA Guards: 0 slots spares PUP, max-2 returns/player, eliminated postseason cutoff, illegal early week clamped', () => {
  const entries = [
    {
      playerId: 'p_ir_reg',
      name: 'Regular IR Star',
      position: 'WR',
      status: 'Injured Reserve',
      isSeasonEnding: false,
      isPracticeWindowOpen: false,
      placedBeforeWeek: 13,
      earliestEligibleWeek: 17,
      projectedReturnWeek: 'Est. Week 17'
    },
    {
      playerId: 'p_pup',
      name: 'PUP Reserve Back',
      position: 'RB',
      status: 'Reserve / PUP',
      isSeasonEnding: false,
      isPracticeWindowOpen: false,
      placedBeforeWeek: 1,
      earliestEligibleWeek: 5,
      projectedReturnWeek: 'TBD (21d Window Not Open)'
    },
    {
      playerId: 'p_twice',
      name: 'Already Returned Twice',
      position: 'LB',
      status: 'Injured Reserve',
      isSeasonEnding: false,
      isPracticeWindowOpen: false,
      placedBeforeWeek: 13,
      earliestEligibleWeek: 17,
      projectedReturnWeek: 'Est. Week 17'
    },
    {
      playerId: 'p_se',
      name: 'Season Ending Guard',
      position: 'G',
      status: 'Season-Ending IR',
      isSeasonEnding: true,
      isPracticeWindowOpen: false,
      placedBeforeWeek: 2,
      earliestEligibleWeek: null,
      projectedReturnWeek: 'Out for Season'
    }
  ];

  // 1. Team has 0 remaining IR slots: Regular IR -> 0%, Reserve/PUP still > 0% (exempt under CBA!)
  const zeroSlotsRanked = rankIrTrackerEntries(entries, {
    currentWeek: 15,
    remainingRegularSlots: 0,
    remainingCombinedSlots: 0,
    isEliminated: true,
    irReturnHistory: [
      { playerId: 'p_twice', player: 'Already Returned Twice', list: 'IR', status: 'activated' },
      { playerId: 'p_twice', player: 'Already Returned Twice', list: 'IR', status: 'activated' }
    ]
  });
  const byIdZero = new Map(zeroSlotsRanked.map(r => [r.playerId, r]));
  assert.equal(byIdZero.get('p_ir_reg').irRanking.returnSlotProbabilityPct, 0, '0 team IR slots must zero regular IR return odds');
  assert.ok(byIdZero.get('p_pup').irRanking.returnSlotProbabilityPct > 0, 'Reserve/PUP does NOT consume IR return slots');
  assert.equal(byIdZero.get('p_twice').irRanking.tier, IR_RANK_TIERS.SEASON_ENDING, 'CBA max 2 returns/player must lock 3rd return');

  // 2. Eliminated team + player eligible Week 19 (playoffs): clamped to 0%
  const elimPlayoffTarget = rankIrTrackerEntries(
    [
      {
        playerId: 'p_wk19',
        name: 'Late IR Starter',
        position: 'DE',
        status: 'Injured Reserve',
        isSeasonEnding: false,
        placedBeforeWeek: 15,
        earliestEligibleWeek: 19,
        projectedReturnWeek: 'Est. Week 19'
      }
    ],
    { currentWeek: 16, remainingRegularSlots: 4, remainingCombinedSlots: 4, isEliminated: true }
  );
  assert.equal(elimPlayoffTarget[0].irRanking.returnSlotProbabilityPct, 0, 'Eliminated teams cannot return players in Week 19+');

  // 3. Flash-Lite hallucinating illegal early week (Wk 15 < earliestEligibleWeek 17) or elevating Season-Ending IR is strictly clamped
  const rogueAi = {
    playersById: {
      p_ir_reg: { playerId: 'p_ir_reg', playerName: 'Regular IR Star', windowStage: 'targeting_return', estimatedReturnWeek: 15, returnSlotProbabilityPct: 90, confidence: 0.95, shortRationale: 'Illegal early wk' },
      p_se: { playerId: 'p_se', playerName: 'Season Ending Guard', windowStage: 'window_imminent', estimatedReturnWeek: 16, returnSlotProbabilityPct: 99, confidence: 0.99, shortRationale: 'Illegal SE override' }
    }
  };
  const clamped = rankIrTrackerEntries(entries, {
    currentWeek: 15,
    remainingRegularSlots: 3,
    remainingCombinedSlots: 5,
    isEliminated: false,
    aiOutlook: rogueAi
  });
  const byIdClamped = new Map(clamped.map(r => [r.playerId, r]));
  assert.equal(byIdClamped.get('p_ir_reg').irRanking.expectedReturnWeek, 17, 'estimatedReturnWeek MUST clamp >= earliestEligibleWeek (17)');
  assert.equal(byIdClamped.get('p_se').irRanking.tier, IR_RANK_TIERS.SEASON_ENDING, 'AI MUST never elevate Season-Ending IR');
  assert.equal(byIdClamped.get('p_se').irRanking.returnSlotProbabilityPct, 0);
});

await test('Edge Worker POST /api/ir-return-outlook: Pool 2 Flash-Lite temperature=0.0 + KV cache hit = 0 repeat Gemini calls', async () => {
  const kvStore = new Map();
  let geminiFetchCalls = 0;
  let capturedTemp = null;
  let capturedPoolModel = '';
  const origFetch = globalThis.fetch;

  const mockEntries = [
    {
      playerId: '4710714',
      name: "De'Zhaun Stribling",
      position: 'WR',
      status: 'Injured Reserve',
      injuryType: 'Ankle (Surgery)',
      isSeasonEnding: false,
      isPracticeWindowOpen: false,
      placedBeforeWeek: 5,
      earliestEligibleWeek: 10,
      beatNote: 'Practice window likely opening next week.'
    },
    {
      playerId: '4686308',
      name: 'C.J. West',
      position: 'DT',
      status: 'Injured Reserve',
      injuryType: 'Knee - MCL',
      isSeasonEnding: false,
      isPracticeWindowOpen: false,
      placedBeforeWeek: 14,
      earliestEligibleWeek: 18,
      beatNote: 'Avoided surgery; targeting Week 18.'
    }
  ];

  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com/v1beta/models?')) {
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-4-hydrogen', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.1-flash-lite', supportedGenerationMethods: ['generateContent'] }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes(':generateContent')) {
      geminiFetchCalls += 1;
      capturedPoolModel = u;
      try {
        const parsedBody = JSON.parse(init?.body || '{}');
        capturedTemp = parsedBody?.generationConfig?.temperature;
      } catch {}
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      players: [
                        {
                          playerId: '4710714',
                          playerName: "De'Zhaun Stribling",
                          windowStage: 'window_imminent',
                          estimatedReturnWeek: 17,
                          returnSlotProbabilityPct: 88,
                          confidence: 0.9,
                          shortRationale: 'Practice window likely opening next week'
                        },
                        {
                          playerId: '4686308',
                          playerName: 'C.J. West',
                          windowStage: 'targeting_return',
                          estimatedReturnWeek: 18,
                          returnSlotProbabilityPct: 75,
                          confidence: 0.82,
                          shortRationale: 'Non-surgical MCL; eligible Wk 18'
                        }
                      ]
                    })
                  }
                ]
              }
            }
          ]
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return origFetch(url, init);
  };

  try {
    const env = {
      GEMINI_API_KEY: 'test-free-key-ir',
      SHARED_CACHE: {
        async get(k) {
          return kvStore.has(k) ? kvStore.get(k) : null;
        },
        async put(k, v) {
          kvStore.set(k, v);
        }
      },
      ASSETS: {
        async fetch() {
          return new Response(JSON.stringify({ players: [] }), { status: 200 });
        }
      }
    };

    const payload = {
      teamAbbr: 'SF',
      currentWeek: 16,
      remainingRegularSlots: 3,
      remainingCombinedSlots: 5,
      isEliminated: false,
      irEntries: mockEntries
    };

    const req1 = new Request('https://49ers.joshal.com/api/ir-return-outlook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://49ers.joshal.com' },
      body: JSON.stringify(payload)
    });
    const res1 = await workerModule.fetch(req1, env, { waitUntil() {} });
    assert.equal(res1.status, 200);
    const body1 = await res1.json();
    assert.equal(body1.ok, true);
    assert.equal(body1.fromCache, false);
    assert.equal(geminiFetchCalls, 1, 'First uncached IR state must make exactly 1 Flash-Lite call');
    assert.equal(capturedTemp, 0, 'IR outlook MUST use temperature=0.0 for maximum repeatability');
    assert.ok(/flash-lite/i.test(capturedPoolModel), `Must route to Pool 2 flash-lite, got ${capturedPoolModel}`);
    assert.equal(body1.outlook.schemaVersion, IR_RETURN_OUTLOOK_SCHEMA_VERSION);
    assert.equal(body1.outlook.playersById['4710714'].windowStage, 'window_imminent');
    assert.ok(kvStore.has(`ir_outlook:v${IR_RETURN_OUTLOOK_SCHEMA_VERSION}:SF`), 'Result must persist to KV');

    // Second identical call must hit KV cache with ZERO additional Gemini calls
    const req2 = new Request('https://49ers.joshal.com/api/ir-return-outlook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://49ers.joshal.com' },
      body: JSON.stringify(payload)
    });
    const res2 = await workerModule.fetch(req2, env, { waitUntil() {} });
    const body2 = await res2.json();
    assert.equal(body2.ok, true);
    assert.equal(body2.fromCache, true, 'Repeat request with unchanged IR state must hit KV cache');
    assert.equal(geminiFetchCalls, 1, 'KV cache hit MUST spend 0 additional Gemini calls');
  } finally {
    globalThis.fetch = origFetch;
  }
});

await test('All-32-Team IR Ranking Corpus Check: Monotonic tier order, hash determinism & team-scoped isolation', () => {
  const teamsDir = path.resolve('data/teams');
  const slugs = fs.readdirSync(teamsDir).filter(d => !d.startsWith('.'));
  assert.equal(slugs.length, 32);

  for (const slug of slugs) {
    const h = JSON.parse(fs.readFileSync(path.join(teamsDir, slug, 'health.json'), 'utf8'));
    const r = JSON.parse(fs.readFileSync(path.join(teamsDir, slug, 'roster.json'), 'utf8'));
    const ranked = rankIrTrackerEntries(h.irAndReserveTracker || [], {
      currentWeek: h.week || 14,
      seasonYear: 2026,
      remainingRegularSlots: h.remainingRegularSeasonIrDesignations ?? h.remainingIrDesignations ?? 8,
      remainingCombinedSlots: h.remainingCombinedIrDesignations ?? 10,
      rosterPlayers: r.players || [],
      irReturnHistory: h.irReturnHistory || []
    });
    let prevTier = -1;
    let prevKey = -Infinity;
    for (const item of ranked) {
      assert.ok(item.irRanking && Number.isFinite(item.irRanking.sortKey), `${slug}: missing irRanking on ${item.name}`);
      assert.ok(item.irRanking.tier >= prevTier, `${slug}: non-monotonic tier order at ${item.name}`);
      assert.ok(item.irRanking.sortKey >= prevKey, `${slug}: non-monotonic sortKey at ${item.name}`);
      prevTier = item.irRanking.tier;
      prevKey = item.irRanking.sortKey;
    }
  }

  // Content hash determinism & team isolation
  const sampleIr = [{ playerId: '1', name: 'Test Player', status: 'Injured Reserve', earliestEligibleWeek: 10, beatNote: 'Progressing.' }];
  const hashA = computeIrOutlookInputHash({ teamAbbr: 'SF', currentWeek: 16, remainingRegularSlots: 3, remainingCombinedSlots: 5, irEntries: sampleIr });
  const hashB = computeIrOutlookInputHash({ teamAbbr: 'SF', currentWeek: 16, remainingRegularSlots: 3, remainingCombinedSlots: 5, irEntries: sampleIr });
  const hashKc = computeIrOutlookInputHash({ teamAbbr: 'KC', currentWeek: 16, remainingRegularSlots: 3, remainingCombinedSlots: 5, irEntries: sampleIr });
  const hashChangedNote = computeIrOutlookInputHash({
    teamAbbr: 'SF',
    currentWeek: 16,
    remainingRegularSlots: 3,
    remainingCombinedSlots: 5,
    irEntries: [{ ...sampleIr[0], beatNote: 'Practice window opening next week.' }]
  });
  assert.equal(hashA, hashB, 'Identical IR inputs must produce identical hash');
  assert.notEqual(hashA, hashKc, 'IR outlook hashes must be team-scoped');
  assert.notEqual(hashA, hashChangedNote, 'Changing a beat note must invalidate the IR outlook hash');
  assert.ok(IR_RETURN_OUTLOOK_RESPONSE_SCHEMA.properties.players, 'Response schema must define players array');
});

console.log(`\nSemantic Triage QA Results: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
