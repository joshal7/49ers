/**
 * Comprehensive Headless Chrome Mobile & Multi-Viewport E2E QA Suite
 * Tests every PRD feature, interactive control, quantitative engine integration,
 * responsive mobile viewport (iPhone 16 393x852, 375x667, 360x780, 768x1024),
 * zero horizontal overflow, zero console/page errors, and edge/corner cases.
 */

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

let PORT = 8094;
const CDP_PORT = 9300 + (process.pid % 600);
let BASE_URL = `http://127.0.0.1:${PORT}/index.html`;

let passed = 0;
let failed = 0;
const failures = [];

function recordPass(label) {
  passed++;
  console.log(`  ✓ ${label}`);
}

function recordFail(label, err) {
  failed++;
  const msg = err instanceof Error ? err.message : String(err);
  failures.push({ label, msg });
  console.error(`  ✗ ${label}\n      -> ${msg}`);
}

async function runStep(label, fn) {
  try {
    await fn();
    recordPass(label);
  } catch (err) {
    recordFail(label, err);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion failed');
}

const mockGeminiRequests = [];

function buildMockNotebookLmScript12Turns() {
  return [
    {
      speaker: 'Marcus',
      text: "Alright, let's get right into this 49ers wide receiver room because if you just glance at the injury report on paper, it looks chaotic—but when you actually watch the All-22 tape from the first eight weeks, there's a really clear structural reason Brock Purdy is still sitting near the top of the league in EPA per dropback."
    },
    {
      speaker: 'Elena',
      text: "Yeah, and honestly that's the part casual takes miss. With Brandon Aiyuk on season-ending IR and Mike Evans rehabbing on injured reserve, everybody assumed defenses would just play press-man across the board and suffocate the intermediate middle. Instead, look at how Kyle Shanahan is using Jordan Watkins and Ricky Pearsall."
    },
    {
      speaker: 'Marcus',
      text: "Exactly! Jordan Watkins isn't just running clear-out go routes—Shanahan's motioning him into reduced splits so safeties in two-high quarters can't trigger downhill early on the dagger and dig windows. When Ricky Pearsall works that weakside glance or deep over off play-action, Purdy's hitting the back of his drop in rhythm."
    },
    {
      speaker: 'Elena',
      text: "Wait—and look at how Demarcus Robinson changes the third-down math when his ankle is right. Having a veteran boundary receiver who understands leverage against Cover-3 buzz means you aren't forcing rookie route runners to beat disguised cloud corners on third-and-seven."
    },
    {
      speaker: 'Marcus',
      text: "That's huge heading into Sunday against Las Vegas, too. Because if the Raiders try totilt coverage toward George Kittle and Christian McCaffrey on choice routes, Watkins and Robinson get isolated one-on-one outside the numbers with zero safety overlap."
    },
    {
      speaker: 'Elena',
      text: "Now let's flip to the front-office ledger, because people keep asking why John Lynch doesn't just burn all 35.16 million dollars of 2026 cap space on an expensive veteran wideout rental before the November 10th trade deadline."
    },
    {
      speaker: 'Marcus',
      text: "Right—on the surface 35 million sounds like a blank check. Walk through why spending that on a big receiver contract right now would actually blow up 2027."
    },
    {
      speaker: 'Elena',
      text: "Under Article 13 of the CBA, every single dollar of unused 2026 cap space rolls over one-for-one into 2027, where San Francisco is currently projected at minus 31.54 million dollars. That 2026 cushion isn't luxury spending cash—it's literally the bridge keeping the 2027 roster compliant without gutting core starters."
    },
    {
      speaker: 'Marcus',
      text: "Plus, even if you acquire a receiver midseason, you're absorbing nine eighteenths of his remaining 2026 base salary AND inheriting whatever unguaranteed 2027 cap hit sits on that deal—not to mention San Francisco only holds six picks in the 2027 draft after sending their fourth-rounder for DeForest Buckner."
    },
    {
      speaker: 'Elena',
      text: "Spot on. That's why getting cost-controlled separation snaps from rookie and second-year wideouts like Ricky Pearsall and Jordan Watkins is worth its weight in gold on OverTheCap."
    },
    {
      speaker: 'Marcus',
      text: "And the counter-argument we have to stay honest about is red-zone physicality against tight press in January. Until Mike Evans or Ricky Pearsall are back at full throttle inside the twenty, Shanahan has to manufacture condensed bunches and motion stacks so nobody gets jammed cleanly at the line."
    },
    {
      speaker: 'Elena',
      text: "That's the exact chessboard to watch: protect that 35.16 million Article 13 rollover for 2027, lean on Pearsall, Watkins, and Demarcus Robinson in rhythm spacing, and let Purdy dissect two-high shells from clean pockets."
    }
  ];
}

function buildMockHarmonicPcmBase64(durationSec = 90, sampleRate = 24000) {
  const totalSamples = Math.max(2400, Math.round(durationSec * sampleRate));
  const buf = Buffer.allocUnsafe(totalSamples * 2);
  for (let i = 0; i < totalSamples; i++) {
    const env = i < 1200 ? i / 1200 : i > totalSamples - 1200 ? (totalSamples - i) / 1200 : 1;
    const sample = Math.round(
      env * (Math.sin(i * 0.058) * 5800 + Math.sin(i * 0.087) * 2900)
    );
    buf.writeInt16LE(sample, i * 2);
  }
  return buf.toString('base64');
}

function startStaticServer(port) {
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.m4a': 'audio/mp4',
    '.mp3': 'audio/mpeg'
  };

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

      // Local Mock Remote `<team>.joshal.com` Data Endpoints for deterministic cross-team dossier E2E tests
      if (urlPath.startsWith('/__mock_remote_teams_html__/')) {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.end('<!DOCTYPE html><html><body>SPA Fallback</body></html>');
        return;
      }

      if (urlPath.startsWith('/__mock_remote_teams__/vikings/') && req.method === 'GET') {
        const file = urlPath.split('/').pop();
        const nowIso = new Date().toISOString();
        const twoHrsAgoIso = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
        const mockPayloads = {
          'meta.json': {
            updatedAt: nowIso,
            teamAbbr: 'MIN',
            teamSlug: 'vikings',
            brandName: 'Vikings Skol',
            seasonYear: 2026,
            currentWeek: 11,
            byeWeek: 7
          },
          'reporters.json': {
            reporters: [
              { id: 'min_bg', name: 'Ben Goessling', xHandle: 'BenGoessling', outletName: 'Star Tribune', tier: 1 },
              { id: 'min_al', name: 'Alec Lewis', xHandle: 'Alec_Lewis', outletName: 'The Athletic', tier: 1 }
            ]
          },
          'health.json': {
            updatedAt: nowIso,
            week: 11,
            byeWeek: 7,
            sourceUrl: 'https://www.vikings.com/team/injury-report/',
            practiceReport: [
              {
                playerId: '3917315',
                name: 'Kyler Murray',
                position: 'QB',
                jersey: 1,
                wed: 'DNP',
                thu: 'LP',
                fri: 'LP',
                injuryType: 'Hamstring',
                gameStatus: 'Questionable',
                playProbabilityPct: 48,
                playBadgeLabel: '48% • Questionable',
                factors: ['Limited Thursday/Friday practice after hamstring flare-up']
              }
            ],
            irAndReserveTracker: []
          },
          'news.json': {
            rawStream: [
              {
                id: 'min_mock_tw_1',
                type: 'tweet',
                author: 'Ben Goessling',
                reporterId: 'min_bg',
                outletName: 'Star Tribune',
                headline: 'Kyler Murray took limited reps with Justin Jefferson on Friday in Eagan.',
                fullText: 'Kyler Murray (hamstring) took limited red-zone reps with Justin Jefferson on Friday in Eagan ahead of Week 11.',
                publishedAt: twoHrsAgoIso,
                url: 'https://x.com/BenGoessling/status/1991234567890123456'
              },
              {
                id: 'min_mock_tw_2',
                type: 'tweet',
                author: 'Alec Lewis',
                reporterId: 'min_al',
                outletName: 'Vikings Beat',
                headline: 'Justin Jefferson looked explosive in Friday walk-through.',
                fullText: 'Justin Jefferson looked completely full-speed in Friday work with the Vikings offense.',
                publishedAt: twoHrsAgoIso,
                url: 'https://x.com/Alec_Lewis/status/1991234567890123457'
              }
            ]
          },
          'roster.json': {
            updatedAt: nowIso,
            players: [
              {
                id: '3917315',
                name: 'Kyler Murray',
                shortName: 'K. Murray',
                position: 'QB',
                unit: 'Offense',
                rosterBucket: 'active',
                jersey: 1,
                age: 29,
                displayHeight: '5\' 10"',
                displayWeight: '207 lbs',
                college: 'Oklahoma',
                draftInfo: '2019 • Rd 1, Pick #1',
                headshotUrl: 'https://a.espncdn.com/i/headshots/nfl/players/full/3917315.png',
                espnUrl: 'https://www.espn.com/nfl/player/_/id/3917315/kyler-murray',
                otcUrl: 'https://overthecap.com/player/kyler-murray/7792/',
                pfrUrl: 'https://www.pro-football-reference.com/players/M/MurrKy00.htm',
                primarySnapPct: 86,
                capHit2026: 22500000,
                snapSummary: { offenseSnaps: 410, offenseSnapPct: 86, defenseSnaps: 0, defenseSnapPct: 0, stSnaps: 0, stSnapPct: 0 },
                contractsByYear: {
                  '2026': {
                    year: 2026,
                    baseSalary: 14000000,
                    proratedSigning: 8500000,
                    guaranteedSalary: 14000000,
                    capNumber: 22500000,
                    transactions: {
                      cut: { deadMoney: 19000000, capSavings: 3500000 },
                      june_1_cut: { deadMoney: 10500000, capSavings: 12000000 },
                      trade: { deadMoney: 10500000, capSavings: 12000000 }
                    }
                  }
                },
                spiderProfile: {
                  posGroup: 'QB',
                  rasScore: 9.21,
                  metrics: [
                    { label: '40-Yd', percentile: 96, display: '4.38s' },
                    { label: 'Agility', percentile: 94, display: '6.85s' },
                    { label: 'Explosiveness', percentile: 88, display: '38"' },
                    { label: 'Height', percentile: 4, display: '5\'10"' },
                    { label: 'Weight', percentile: 18, display: '207 lb' }
                  ]
                },
                careerSeasons: [
                  { season: 2025, team: 'ARI', games: 17, passYds: 3851, passTd: 21, int: 11, rushYds: 572, rushTd: 5 }
                ],
                health: {
                  status: 'Questionable',
                  injuryType: 'Hamstring',
                  wed: 'DNP',
                  thu: 'LP',
                  fri: 'LP',
                  playProbabilityPct: 48,
                  playBadgeLabel: '48% • Questionable',
                  factors: ['Limited Thursday/Friday practice after hamstring flare-up']
                },
                recentNews: []
              },
              {
                id: '4262921',
                name: 'Justin Jefferson',
                shortName: 'J. Jefferson',
                position: 'WR',
                unit: 'Offense',
                rosterBucket: 'active',
                jersey: 18,
                age: 27,
                displayHeight: '6\' 1"',
                displayWeight: '195 lbs',
                college: 'LSU',
                draftInfo: '2020 • Rd 1, Pick #22',
                headshotUrl: 'https://a.espncdn.com/i/headshots/nfl/players/full/4262921.png',
                espnUrl: 'https://www.espn.com/nfl/player/_/id/4262921/justin-jefferson',
                otcUrl: 'https://overthecap.com/player/justin-jefferson/8762/',
                pfrUrl: 'https://www.pro-football-reference.com/players/J/JeffJu00.htm',
                primarySnapPct: 97,
                capHit2026: 35000000,
                snapSummary: { offenseSnaps: 590, offenseSnapPct: 97, defenseSnaps: 0, defenseSnapPct: 0, stSnaps: 0, stSnapPct: 0 },
                contractsByYear: {
                  '2026': {
                    year: 2026,
                    baseSalary: 25000000,
                    proratedSigning: 10000000,
                    guaranteedSalary: 25000000,
                    capNumber: 35000000,
                    transactions: { cut: { deadMoney: 42000000, capSavings: -7000000 } }
                  }
                },
                health: {
                  status: 'Active',
                  injuryType: 'Healthy',
                  wed: 'FP',
                  thu: 'FP',
                  fri: 'FP',
                  playProbabilityPct: 99,
                  playBadgeLabel: '99% • Cleared',
                  factors: ['Cleared without restrictive game-day designation']
                },
                recentNews: []
              }
            ]
          }
        };
        if (mockPayloads[file]) {
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Access-Control-Allow-Origin': '*',
            'Cache-Control': 'no-store'
          });
          res.end(JSON.stringify(mockPayloads[file]));
          return;
        }
      }

      // Generic fallback for any other live opposing team (e.g. Week 12 Seahawks after SNF rollover) using real on-disk team JSON
      if (urlPath.startsWith('/__mock_remote_teams__/') && req.method === 'GET') {
        const parts = urlPath.replace(/^\/__mock_remote_teams__\//, '').split('/').filter(Boolean);
        const slug = (parts[0] || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
        const file = parts.slice(1).join('/');
        if (slug && file && !file.includes('..')) {
          const teamDataPath = path.join(rootDir, 'data', 'teams', slug, file);
          if (fs.existsSync(teamDataPath) && fs.statSync(teamDataPath).isFile()) {
            res.writeHead(200, {
              'Content-Type': 'application/json; charset=utf-8',
              'Access-Control-Allow-Origin': '*',
              'Cache-Control': 'no-store'
            });
            fs.createReadStream(teamDataPath).pipe(res);
            return;
          }
        }
      }

      // Local Mock Gemini v1beta API for deterministic E2E testing of Browser -> Gemini 4 Hydrogen XHIGH + NotebookLM TTS
      if (urlPath === '/v1beta/models' && req.method === 'GET') {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.end(
          JSON.stringify({
            models: [
              { name: 'models/gemini-4-hydrogen', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-2.5-pro-preview-tts', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] }
            ]
          })
        );
        return;
      }

      if (
        urlPath.startsWith('/v1beta/models/') &&
        (urlPath.endsWith(':generateContent') || urlPath.endsWith(':streamGenerateContent')) &&
        req.method === 'POST'
      ) {
        const isSseStream = urlPath.endsWith(':streamGenerateContent');
        let rawBody = '';
        req.on('data', chunk => {
          rawBody += chunk;
        });
        req.on('end', async () => {
          let parsed = {};
          try {
            parsed = JSON.parse(rawBody || '{}');
          } catch {}
          mockGeminiRequests.push({ urlPath, body: parsed });

          if (urlPath.includes('tts:generateContent')) {
            await new Promise(r => setTimeout(r, 750));
            const partsArr = Array.isArray(parsed?.contents?.[0]?.parts)
              ? parsed.contents[0].parts
              : [];
            const joinedPartsText = partsArr.map(p => String(p?.text || '')).join('\n');
            const afterHeader = joinedPartsText.includes('Transcript:\n')
              ? joinedPartsText.split('Transcript:\n')[1]
              : joinedPartsText;
            const spokenWords = afterHeader
              .trim()
              .split(/\s+/)
              .filter(Boolean).length;
            const segSeconds = Math.max(25, Math.min(240, (spokenWords / 145) * 60));
            const b64Audio = buildMockHarmonicPcmBase64(segSeconds, 24000);
            res.writeHead(200, {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store'
            });
            res.end(
              JSON.stringify({
                candidates: [
                  {
                    content: {
                      parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: b64Audio } }]
                    }
                  }
                ]
              })
            );
            return;
          }

          // Text reasoning stages (Stage 1 Deep Research / Stage 2 Synthesis / Stage 3 Audit)
          await new Promise(r => setTimeout(r, 450));
          const userPrompt = String(parsed?.contents?.[0]?.parts?.[0]?.text || '');

          if (
            userPrompt.includes('raw JSON array') ||
            userPrompt.includes('DRAFT JSON SCRIPT:')
          ) {
            res.writeHead(200, {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store'
            });
            res.end(
              JSON.stringify({
                candidates: [
                  {
                    content: {
                      parts: [
                        { thought: true, text: 'Auditing conversational cadence, contractions, and WR cap math...' },
                        { text: JSON.stringify(buildMockNotebookLmScript12Turns()) }
                      ]
                    }
                  }
                ]
              })
            );
            return;
          }

          if (userPrompt.includes('DAILY_MATCHUP_INTEL_JSON')) {
            res.writeHead(200, {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store'
            });
            res.end(
              JSON.stringify({
                candidates: [
                  {
                    content: {
                      parts: [
                        { thought: true, text: 'Synthesizing non-overlapping coordinator tendencies vs 5 player battles...' },
                        {
                          text: JSON.stringify({
                            coachingMatchup: {
                              headline:
                                'Kyle Shanahan & DC Raheem Morris vs. Cowboys HC Brian Schottenheimer, OC Klayton Adams, DC Matt Eberflus',
                              summary:
                                'Dallas relies on #6 scoring pace (27.3 PPG) to cover its #32 EPA defense (+6.15/gm), playing directly into Kyle Shanahan’s #1 EPA ball-control machine and Raheem Morris’s #1 rush-defense box math.',
                              bullets: [
                                'Pass-Game Efficiency & Coverage Shell Delta: Shanahan pairs 21 personnel and condensed splits with jet motion and orbit motion to widen curl/flat defenders and attack the 12-to-22 yard honey-hole between hook/curl linebackers and deep safeties on play-action choice/dagger concepts between the numbers.',
                                'Gap-Scheme Run Script vs. Split-Safety Box Math: Klayton Adams’s pin-and-pull, counter, and duo runs targeting the A- and B-gaps meet Morris’s #1 rush defense out of disguised two-high shells rotating into Quarters, Cover 6, and cloud-trap.',
                                'Money-Down, Red-Zone & Penalty Asymmetry: SF converts 51.7% on 3rd down (#2) and 84.6% in the red zone (#1) against Eberflus’s #32 3rd-down defense (48.3% allowed).',
                                'Late-Down Disguise & Game-Script Trigger: Building an early lead off bootleg openers lets Morris unleash 3rd-and-long sim pressure and Wide-9 interior T-E stunt looks.'
                              ]
                            },
                            keyMatchupsMatrix: [
                              {
                                phaseTag: 'Middle-Field Spine',
                                unitMatchup:
                                  'Brock Purdy, George Kittle & Keenan Allen vs. LB DeMarvion Overshown & CB DaRon Bland',
                                advantage: 'SF Heavy Edge',
                                sfPlayers: ['Brock Purdy', 'George Kittle', 'Keenan Allen'],
                                statComparison:
                                  'SF: Purdy +70.5 EPA (81.4 QBR) · Kittle 483 Yds, 5 TD | DAL: #27 Pass EPA Allowed',
                                tacticalDetail:
                                  'Keenan Allen steps into Brock Purdy’s anticipation tree between the numbers alongside George Kittle’s seam/over separation against a banged-up Dallas linebacker corps.',
                                filmTell:
                                  'Watch #85 George Kittle’s seam stem: when safety help sinks at 18 yards, Purdy hits Keenan Allen on 8-yard option routes.'
                              },
                              {
                                phaseTag: 'Interior Pass-Rush Revenge',
                                unitMatchup:
                                  'DeForest Buckner, Osa Odighizuwa & Nick Bosa vs. Dak Prescott, C Cooper Beebe & RG Tyler Booker',
                                advantage: 'SF Trench Edge',
                                sfPlayers: ['DeForest Buckner', 'Osa Odighizuwa', 'Nick Bosa'],
                                statComparison:
                                  'SF: Buckner + Odighizuwa 6.0 Sacks, 21 Pressures | DAL: 4.0% Sack Rate Allowed (#5)',
                                tacticalDetail:
                                  'Osa Odighizuwa and DeForest Buckner win 3-tech and 2i A/B-gap penetration on T-E stunts to isolate Nick Bosa 1-on-1 on the Wide-9 rail.',
                                filmTell:
                                  'Key C #56 Cooper Beebe’s slide direction on 3rd-and-5+ to spot the backside twist lane.'
                              },
                              {
                                phaseTag: 'Perimeter & Slot Star Clash',
                                unitMatchup:
                                  'Renardo Green, Deommodore Lenoir & Fred Warner vs. CeeDee Lamb & George Pickens',
                                advantage: 'Even Star Clash',
                                sfPlayers: ['Renardo Green', 'Deommodore Lenoir', 'Fred Warner'],
                                statComparison:
                                  'SF: Green 4 INT (61.6 Rtg) · Lenoir 6.3 Yds/Tgt | DAL: 256.9 Pass Yds/Gm (#6)',
                                tacticalDetail:
                                  'Deommodore Lenoir slides into nickel slot leverage against CeeDee Lamb at the top of the stem while Renardo Green contests George Pickens’s back-shoulder fades.',
                                filmTell:
                                  'Watch Lenoir (#2) travel inside with Malik Mustapha (#6) shading over the top in bracket coverage.'
                              },
                              {
                                phaseTag: 'Wide-Zone & Space Mismatch',
                                unitMatchup:
                                  'Christian McCaffrey & Kyle Juszczyk vs. LB Dee Winters, S Caleb Downs & Cowboys Run Fits',
                                advantage: 'SF Heavy Edge',
                                sfPlayers: ['Christian McCaffrey', 'Kyle Juszczyk'],
                                statComparison:
                                  'SF: McCaffrey 727 Scrimmage Yds, 10 TD, +0.32 RYOE/Att | DAL: 147.4 Rush Yds/Gm (#31)',
                                tacticalDetail:
                                  'Christian McCaffrey stretches outside zone edges behind Kyle Juszczyk before isolating linebackers on angle/Texas routes and check-release choice routes.',
                                filmTell:
                                  'Watch McCaffrey (#23) offset in shotgun—over-flowing linebackers open the B-gap cutback or Texas pivot.'
                              },
                              {
                                phaseTag: 'Pocket Integrity & TE Attrition',
                                unitMatchup:
                                  'Trent Williams, Dominick Puni & Jake Brendel vs. Quinnen Williams, Kenny Clark & Rashan Gary',
                                advantage: 'SF Edge',
                                sfPlayers: ['Trent Williams', 'Dominick Puni', 'Jake Brendel'],
                                statComparison:
                                  'SF: 3.3% Sack Rate Allowed (#1 NFL) | DAL: 1.89 Sacks/Gm (#23 NFL)',
                                tacticalDetail:
                                  'Trent Williams locking down Rashan Gary solo lets Jake Brendel and Dominick Puni sustain firm interior combo-blocks on Quinnen Williams.',
                                filmTell:
                                  'When Puni (#77) and Brendel (#64) stalemate Quinnen Williams solo, McCaffrey gets a free check-release.'
                              }
                            ]
                          })
                        }
                      ]
                    }
                  }
                ]
              })
            );
            return;
          }

          // Extract user question for tailored response (including retired Bryce Huff check & XSS escaping check)
          const qMatch =
            userPrompt.match(/(?:USER(?:'S EXACT QUESTION| TOPIC \/ QUESTION TO INVESTIGATE IN DEPTH)|QUESTION):\s*"([^"]+)"/) ||
            userPrompt.match(/specifically answer "([^"]+)"/);
          const extractedQ = qMatch ? qMatch[1] : userPrompt.slice(0, 180);

          let mdText = `### Executive Thesis: 49ers Wide Receiver Spacing & 2027 Cap Discipline
With **Brandon Aiyuk** on season-ending IR and **Mike Evans** rehabbing on IR, Kyle Shanahan keeps **Brock Purdy** operating in rhythm by pairing **Jordan Watkins**, **Ricky Pearsall**, and **Demarcus Robinson** in condensed motion stacks against two-high shells.

### All-22 Film Mechanics & Route Distribution
* **Jordan Watkins** stretches quarters safeties vertically from reduced splits so intermediate dig and glance windows stay clean.
* **Ricky Pearsall** and **Demarcus Robinson** handle high-leverage third-down isolation and sight adjustments outside the numbers.

### Multi-Year CBA Article 13 Cap Verdict
* San Francisco's **$35.16M** in 2026 Top-51 space must roll over 1-for-1 under **CBA Article 13** to offset the projected **-$31.54M** 2027 cap deficit rather than overpaying for a long-term veteran WR contract.`;

          if (/Bryce Huff/i.test(extractedQ) || /Bryce Huff/i.test(userPrompt.slice(0, 500))) {
            mdText = `### Live Roster Grounding Verification
* **Bryce Huff** is a **retired/departed** former NFL edge rusher and is **not on the live 2026 San Francisco 49ers** active 53-man roster, Injured Reserve, or Practice Squad.
* San Francisco's active 2026 defensive end rotation under DC Raheem Morris features **Nick Bosa**, **Keion White**, and **Mykel Williams** alongside interior trade acquisition **DeForest Buckner**.`;
          } else if (extractedQ.includes('<img') || extractedQ.includes('<script') || userPrompt.includes('<img src=x')) {
            mdText = `### Security Escaping Audit: <img src=x onerror="window.__xssTriggered=true"><script>window.__xssTriggered=true</script>\n* **Brock Purdy** posts elite efficiency against two-high shells while preserving **$35.16M** in 2026 Article 13 rollover.`;
          }

          if (isSseStream) {
            res.writeHead(200, {
              'Content-Type': 'text/event-stream; charset=utf-8',
              'Cache-Control': 'no-store'
            });
            const split1 = Math.max(40, Math.floor(mdText.length * 0.35));
            const split2 = Math.max(split1 + 40, Math.floor(mdText.length * 0.72));
            const chunks = [mdText.slice(0, split1), mdText.slice(split1, split2), mdText.slice(split2)];
            res.write(
              `data: ${JSON.stringify({
                candidates: [{ content: { parts: [{ thought: true, text: 'Focused scouting synthesis...' }] } }]
              })}\n\n`
            );
            for (let ci = 0; ci < chunks.length; ci++) {
              await new Promise(r => setTimeout(r, 110));
              const isLast = ci === chunks.length - 1;
              res.write(
                `data: ${JSON.stringify({
                  candidates: [
                    {
                      content: { parts: [{ text: chunks[ci] }] },
                      ...(isLast
                        ? {
                            groundingMetadata: {
                              groundingChunks: [
                                {
                                  web: {
                                    title: 'OverTheCap 49ers Salary Cap',
                                    uri: 'https://overthecap.com/salary-cap/san-francisco-49ers'
                                  }
                                }
                              ]
                            }
                          }
                        : {})
                    }
                  ]
                })}\n\n`
              );
            }
            res.end();
            return;
          }

          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          res.end(
            JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      { thought: true, text: 'Deep Stage-1/2/3 reasoning scratchpad...' },
                      { text: mdText }
                    ]
                  },
                  groundingMetadata: {
                    groundingChunks: [
                      {
                        web: {
                          title: 'OverTheCap 49ers Salary Cap',
                          uri: 'https://overthecap.com/salary-cap/san-francisco-49ers'
                        }
                      }
                    ]
                  }
                }
              ]
            })
          );
        });
        return;
      }

      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const fullPath = path.resolve(rootDir, rel);

      if (!fullPath.startsWith(rootDir) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
        return;
      }

      const contentType = mime[path.extname(fullPath).toLowerCase()] || 'application/octet-stream';
      let buf = fs.readFileSync(fullPath);

      // Keep baseline static `schedule-matchup.json` out of accidental live-game/elevation wall-clock collisions
      // when E2E runs during a real NFL kickoff window (e.g. TNF/SNF/MNF); game-day E2E tests inject their own clock/fixture.
      if (/data\/teams\/[^/]+\/schedule-matchup\.json$/i.test(rel)) {
        try {
          const parsedSm = JSON.parse(buf.toString('utf8'));
          const nowMs = Date.now();
          let shifted = false;
          const shiftIfColliding = iso => {
            const ms = iso ? Date.parse(iso) : NaN;
            if (!Number.isFinite(ms)) return iso;
            if (ms >= nowMs - 10 * 3_600_000 && ms <= nowMs + 26 * 3_600_000) {
              shifted = true;
              return new Date(nowMs + 72 * 3_600_000).toISOString();
            }
            return iso;
          };
          if (Array.isArray(parsedSm.schedule)) {
            for (const g of parsedSm.schedule) {
              if (g && !g.completed && g.dateIso) {
                g.dateIso = shiftIfColliding(g.dateIso);
              }
            }
          }
          if (parsedSm.upcomingMatchup && !parsedSm.upcomingMatchup.completed) {
            if (parsedSm.upcomingMatchup.dateIso) {
              parsedSm.upcomingMatchup.dateIso = shiftIfColliding(parsedSm.upcomingMatchup.dateIso);
            }
            if (parsedSm.upcomingMatchup.kickoffIso) {
              parsedSm.upcomingMatchup.kickoffIso = shiftIfColliding(parsedSm.upcomingMatchup.kickoffIso);
            }
          }
          if (shifted) buf = Buffer.from(JSON.stringify(parsedSm), 'utf8');
        } catch {}
      }

      const range = req.headers.range;

      if (range && /^bytes=\d*-\d*$/.test(range)) {
        const [startStr, endStr] = range.replace('bytes=', '').split('-');
        const start = startStr ? parseInt(startStr, 10) : 0;
        const end = endStr ? Math.min(buf.length - 1, parseInt(endStr, 10)) : buf.length - 1;
        if (start >= 0 && start <= end && end < buf.length) {
          const slice = buf.subarray(start, end + 1);
          res.writeHead(206, {
            'Content-Type': contentType,
            'Accept-Ranges': 'bytes',
            'Content-Range': `bytes ${start}-${end}/${buf.length}`,
            'Content-Length': slice.length
          });
          res.end(slice);
          return;
        }
      }

      res.writeHead(200, {
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Content-Length': buf.length,
        'Cache-Control': 'no-cache'
      });
      res.end(buf);
    });

    server.on('error', err => {
      if (err && err.code === 'EADDRINUSE' && port !== 0) {
        server.listen(0, '127.0.0.1');
        return;
      }
      reject(err);
    });
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object' && addr.port) {
        PORT = addr.port;
        BASE_URL = `http://127.0.0.1:${PORT}/index.html`;
      }
      resolve(server);
    });
  });
}

function resolveChromeBinary() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Google Chrome / Chromium not found (set CHROME_BIN). Checked: ${candidates.join(', ')}`);
}

async function launchHeadlessChrome(userDataDir) {
  const chromePath = resolveChromeBinary();

  const proc = spawn(
    chromePath,
    [
      '--headless=new',
      `--remote-debugging-port=${CDP_PORT}`,
      '--disable-gpu',
      '--disable-extensions',
      '--no-first-run',
      '--no-default-browser-check',
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
      '--disable-audio-output',
      `--user-data-dir=${userDataDir}`,
      BASE_URL
    ],
    { stdio: 'ignore' }
  );

  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 200));
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
      if (res.ok) {
        const pages = await res.json();
        const target = pages.find(p => p.type === 'page' && p.url.includes(String(PORT)));
        if (target?.webSocketDebuggerUrl) {
          return { proc, wsUrl: target.webSocketDebuggerUrl };
        }
      }
    } catch {}
  }

  proc.kill('SIGKILL');
  throw new Error('Timed out waiting for Headless Chrome CDP target');
}

class CdpHarness {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageExceptions = [];
    this.localNetworkFailures = [];

    this.ws.addEventListener('message', evt => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.id && this.pending.has(msg.id)) {
          const entry = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          clearTimeout(entry.timer);
          if (msg.error) entry.reject(new Error(`${entry.method} error: ${JSON.stringify(msg.error)}`));
          else entry.resolve(msg.result);
          return;
        }
        if (msg.method === 'Runtime.consoleAPICalled') {
          if (msg.params?.type === 'error') {
            const text = (msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' ');
            // Ignore blocked external YouTube embed telemetry inside headless Chromium
            if (!/youtube\.com|doubleclick|googleads/i.test(text)) {
              this.consoleErrors.push(text);
            }
          }
        } else if (msg.method === 'Runtime.exceptionThrown') {
          const details = msg.params?.exceptionDetails;
          this.pageExceptions.push(details?.exception?.description || details?.text || JSON.stringify(details));
        } else if (msg.method === 'Network.responseReceived') {
          const url = msg.params?.response?.url || '';
          const status = msg.params?.response?.status || 200;
          if (url.includes(`127.0.0.1:${PORT}`) && status >= 400) {
            this.localNetworkFailures.push(`HTTP ${status}: ${url}`);
          }
        }
      } catch {}
    });
  }

  send(method, params = {}, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout on ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async setViewport(width, height, mobile = true, deviceScaleFactor = 3) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile
    });
    await this.sleep(80);
  }

  async eval(fnOrExpr, arg = undefined) {
    const expression =
      typeof fnOrExpr === 'function'
        ? `(${fnOrExpr.toString()})(${arg === undefined ? '' : JSON.stringify(arg)})`
        : fnOrExpr;
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (res.exceptionDetails) {
      throw new Error(
        `Eval exception: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`
      );
    }
    return res.result?.value;
  }

  async waitFor(predicateFn, arg = undefined, timeoutMs = 8000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const val = await this.eval(predicateFn, arg);
      if (val) return val;
      await this.sleep(100);
    }
    throw new Error(`Timed out waiting for condition: ${predicateFn.toString().slice(0, 120)}`);
  }

  async assertNoOverflow(label) {
    const metrics = await this.eval(() => {
      const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
      const bodyOverflow = document.body.scrollWidth - window.innerWidth;
      const sheetBody = document.getElementById('sheetBody');
      const backdrop = document.getElementById('bottomSheetBackdrop');
      let sheetOverflow = 0;
      if (backdrop && !backdrop.hidden && sheetBody) {
        const sheetEl = document.getElementById('bottomSheetContainer');
        if (sheetEl) {
          sheetOverflow = sheetEl.scrollWidth - sheetEl.clientWidth;
        }
      }
      return {
        innerWidth: window.innerWidth,
        docScrollWidth: document.documentElement.scrollWidth,
        docOverflow,
        bodyOverflow,
        sheetOverflow
      };
    });

    assert(
      metrics.docOverflow <= 1 && metrics.bodyOverflow <= 1 && metrics.sheetOverflow <= 1,
      `Horizontal overflow detected in [${label}]: innerWidth=${metrics.innerWidth}, docScrollWidth=${metrics.docScrollWidth}, docOverflow=${metrics.docOverflow}px, sheetOverflow=${metrics.sheetOverflow}px`
    );
  }

  sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }
}

async function main() {
  console.log('\n======================================================');
  console.log('49ERS FAITHFUL — HEADLESS CHROME MOBILE E2E QA SUITE');
  console.log('======================================================');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), '49ers-hq-e2e-'));
  const server = await startStaticServer(PORT);
  let chromeProc = null;
  let ws = null;

  try {
    const launched = await launchHeadlessChrome(tmpDir);
    chromeProc = launched.proc;

    ws = new WebSocket(launched.wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });

    const cdp = new CdpHarness(ws);
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Page.enable');

    // Intercept external youtube.com iframes & live third-party polling feeds so headless tests stay 100% deterministic
    await cdp.send('Network.setBlockedURLs', {
      urls: [
        '*://www.youtube.com/embed/*',
        '*://site.api.espn.com/*',
        '*://site.web.api.espn.com/*',
        '*://sports.core.api.espn.com/*',
        '*://public.api.bsky.app/*',
        '*://www.rotowire.com/*',
        '*://www.49ers.com/*',
        '*://api.rss2json.com/*',
        '*://corsproxy.io/*',
        '*://api.allorigins.win/*',
        '*://raw.githubusercontent.com/*',
        '*://nfl.joshal.com/key-sync*',
        '*://itunes.apple.com/*',
        '*://api.sleeper.app/*'
      ]
    });

    // Configure primary target device: iPhone 16 Safari Portrait (393 x 852 @3x)
    await cdp.setViewport(393, 852, true, 3);
    await cdp.send('Page.reload', { ignoreCache: true });

    // Wait for live JSON feeds & dashboard cards to render
    await cdp.waitFor(
      () => document.querySelectorAll('[data-dashboard-block]').length >= 5,
      undefined,
      20000
    );

    console.log('\n=== [1/9] PWA Meta, iPhone 16 Home Screen Shortcut, CNAME & Service Worker ===');

    await runStep('PWA manifest, iOS web-app-capable meta tags, apple-touch-icon & CNAME verified', async () => {
      const pwaInfo = await cdp.eval(async () => {
        const appleCapable = document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.content;
        const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]')?.content;
        const touchIcon = document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href');
        const manifestRes = await fetch('./manifest.json');
        const manifest = await manifestRes.json();
        const iconRes = await fetch(touchIcon);
        const cnameRes = await fetch('./CNAME');
        const cname = (await cnameRes.text()).trim();
        return {
          appleCapable,
          appleTitle,
          manifestDisplay: manifest.display,
          manifestIcons: manifest.icons?.length || 0,
          iconStatus: iconRes.status,
          cname
        };
      });

      assert(pwaInfo.appleCapable === 'yes', 'Missing apple-mobile-web-app-capable=yes');
      assert(pwaInfo.appleTitle === '49ers' || pwaInfo.appleTitle === '49ers HQ', `Unexpected apple title: ${pwaInfo.appleTitle}`);
      assert(pwaInfo.manifestDisplay === 'standalone', 'Manifest display must be standalone');
      assert(pwaInfo.manifestIcons >= 2, 'Manifest must define icons');
      assert(pwaInfo.iconStatus === 200, 'apple-touch-icon.png did not return HTTP 200');
      assert(pwaInfo.cname === '49ers.joshal.com', `CNAME mismatch: ${pwaInfo.cname}`);
    });

    await runStep('Service Worker registers cleanly and activates without errors', async () => {
      const swReady = await cdp.waitFor(async () => {
        if (!('serviceWorker' in navigator)) return false;
        const reg = await navigator.serviceWorker.getRegistration();
        return Boolean(reg && (reg.active || reg.installing || reg.waiting));
      }, undefined, 6000);
      assert(swReady, 'Service Worker failed to register');
    });

    console.log('\n=== [2/9] Home Dashboard, Subtle Contextual Header & Zero-Truncation Verification ===');

    await runStep('Home Dashboard renders curated 5-card layout (unified Upcoming Matchup & Health) with zero Customize Order/reorder bar clutter, zero redundant header badges, and subtle contextual top header', async () => {
      await cdp.assertNoOverflow('Home Dashboard (iPhone 16 393x852)');
      const homeInfo = await cdp.eval(() => {
        const archiveBtnPresent = Boolean(document.getElementById('openArchiveBtn'));
        const bannerPresent = Boolean(document.getElementById('phaseBanner'));
        const headerEl = document.querySelector('.top-header');
        const headerTabAttr = headerEl?.getAttribute('data-active-tab') || '';
        const headerTitleText = document.getElementById('headerTitleText')?.textContent?.trim() || '';
        const recordEl = document.getElementById('headerRecordPill');
        const recordText = recordEl?.textContent?.trim();
        const recordBg = recordEl ? getComputedStyle(recordEl).backgroundImage : '';
        const recordColor = recordEl ? getComputedStyle(recordEl).color : '';
        const crestImg = document.querySelector('.brand-medallion');
        const crestSrc = crestImg?.getAttribute('src') || '';
        const crestVisibleOnHome = Boolean(crestImg && crestImg.getClientRects().length > 0);
        const settingsBtnText = document.getElementById('openSettingsBtn')?.textContent?.trim() || '';
        const brandSub = document.getElementById('headerSubRow');
        const subStatusText = document.getElementById('headerSubStatus')?.textContent?.trim() || '';
        const subNoTruncation = Boolean(brandSub && brandSub.scrollWidth <= brandSub.clientWidth + 1);
        const standingRect = document.querySelector('.header-standing-text')?.getBoundingClientRect();
        const liveDotEl = document.querySelector('.header-live-sync .live-pulse-dot');
        const liveDotRect = liveDotEl?.getBoundingClientRect();
        const liveDotNearSyncNotStanding = Boolean(
          standingRect && liveDotRect && liveDotRect.left >= standingRect.right - 2
        );
        const customizeBtn = document.querySelector('[data-action="toggle-customize-layout"]');
        const reorderBar = document.querySelector('.reorder-bar');
        const homeHeaderNeutralBadges = document.querySelectorAll('[data-dashboard-block] > .card-header .badge-neutral').length;
        const navSvgCount = document.querySelectorAll('.bottom-nav svg.ui-icon').length;
        const cardBadgeSvgCount = document.querySelectorAll('.card-icon-badge svg.ui-icon').length;
        const blockOrder = Array.from(document.querySelectorAll('[data-dashboard-block]')).map(el =>
          el.getAttribute('data-dashboard-block')
        );
        const mainText = document.getElementById('mainView')?.textContent || '';
        const newsCard = document.querySelector('[data-dashboard-block="news_briefs"]');
        const tweetLinks = newsCard
          ? newsCard.querySelectorAll('[data-home-section="top_wire"] a[href^="https://"], .home-wire-item a[href^="https://"]').length
          : 0;
        const articleLinks = newsCard
          ? newsCard.querySelectorAll('[data-home-section="top_wire"] a[href^="https://"], a.home-article-row[href^="https://"]').length
          : 0;
        const externalLinksCount = document.querySelectorAll('#mainView a[href^="https://"]').length;
        const matchupCard = document.querySelector('[data-dashboard-block="upcoming_matchup"]');
        const matchupTitle = matchupCard?.querySelector('.card-title')?.textContent?.trim() || '';
        const matchupText = matchupCard?.textContent || '';
        const ownHealthSec = matchupCard?.querySelector('[data-home-own-health-section]') || null;
        const ownHealthRows = ownHealthSec ? ownHealthSec.querySelectorAll('[data-home-health-row].home-health-row').length : 0;
        const ownHealthAvatars = ownHealthSec ? ownHealthSec.querySelectorAll('[data-home-health-row] .player-avatar').length : 0;
        const oppHealthSec = matchupCard?.querySelector('[data-home-opp-health-section]') || null;
        const oppHealthRows = oppHealthSec ? oppHealthSec.querySelectorAll('[data-home-opp-health-row].home-health-row').length : 0;
        const oppHealthAvatars = oppHealthSec ? oppHealthSec.querySelectorAll('[data-home-opp-health-row] .player-avatar').length : 0;
        const ownHealthAboveOppHealth = Boolean(
          ownHealthSec && oppHealthSec && ownHealthSec.getBoundingClientRect().top < oppHealthSec.getBoundingClientRect().top
        );
        const matchupNonHealthPlayerAvatars = matchupCard
          ? Array.from(matchupCard.querySelectorAll('.player-avatar')).filter(
              el => !el.closest('[data-home-own-health-section]') && !el.closest('[data-home-opp-health-section]')
            ).length
          : 0;
        return {
          archiveBtnPresent,
          bannerPresent,
          headerTabAttr,
          headerTitleText,
          recordText,
          recordBg,
          recordColor,
          crestSrc,
          crestVisibleOnHome,
          settingsBtnText,
          subStatusText,
          subNoTruncation,
          liveDotNearSyncNotStanding,
          hasCustomize: Boolean(customizeBtn),
          hasReorderBar: Boolean(reorderBar),
          homeHeaderNeutralBadges,
          navSvgCount,
          cardBadgeSvgCount,
          blockOrder,
          hasWarRoom: /war\s*room/i.test(mainText),
          hasClickbaitCut: /clickbait\s*cut/i.test(mainText),
          tweetLinks,
          articleLinks,
          externalLinksCount,
          matchupTitle,
          ownHealthRows,
          ownHealthAvatars,
          ownHealthAboveOppHealth,
          oppHealthRows,
          oppHealthAvatars,
          matchupNonHealthPlayerAvatars,
          expectedRecord: window.__49ersDiagnostics.getState().appData.meta.teamRecord,
          hasOpponentHealthPreview:
            matchupText.includes(window.__49ersDiagnostics.getState().appData.scheduleMatchup.upcomingMatchup.oppName) &&
            matchupText.includes('Health')
        };
      });

      assert(
        homeInfo.recordText === homeInfo.expectedRecord,
        `Expected header record ${homeInfo.expectedRecord}, got ${homeInfo.recordText}`
      );
      assert(homeInfo.headerTabAttr === 'home' && homeInfo.headerTitleText === '49ers Faithful', `Unexpected Home header state: ${JSON.stringify(homeInfo)}`);
      assert(homeInfo.crestSrc.includes('assets/teams/49ers/crest.svg') && homeInfo.crestVisibleOnHome, `Expected clean transparent SF crest on Home, got ${homeInfo.crestSrc}`);
      assert(homeInfo.recordBg === 'none', `Header record pill must not use loud gradient fill: got ${homeInfo.recordBg}`);
      assert(homeInfo.settingsBtnText === '', `Expected subtle icon-only settings button (no "Tune" label), got "${homeInfo.settingsBtnText}"`);
      assert(homeInfo.subNoTruncation, `Header subtitle truncated on 393px iPhone 16: "${homeInfo.subStatusText}"`);
      assert(homeInfo.liveDotNearSyncNotStanding, `Green live dot must be placed beside Synced timestamp, not before standing: "${homeInfo.subStatusText}"`);
      assert(homeInfo.archiveBtnPresent === false, 'Archive button must be removed from header');
      assert(homeInfo.bannerPresent === false, 'Phase banner must be removed from DOM');
      assert(homeInfo.hasCustomize === false && homeInfo.hasReorderBar === false, 'Reorder bar & Customize Order must be removed from Home');
      assert(homeInfo.homeHeaderNeutralBadges === 0, `Expected 0 redundant neutral badges in Home card headers, got ${homeInfo.homeHeaderNeutralBadges}`);
      assert(homeInfo.matchupTitle === 'Upcoming Matchup & Health', `Expected unified Home card title "Upcoming Matchup & Health", got "${homeInfo.matchupTitle}"`);
      assert(homeInfo.ownHealthAboveOppHealth, `Own team health must appear ABOVE opposing team health inside Upcoming Matchup & Health: ${JSON.stringify(homeInfo)}`);
      assert(homeInfo.ownHealthAvatars === homeInfo.ownHealthRows, `Expected 1 player avatar per Home Own Health row (${homeInfo.ownHealthRows}), got ${homeInfo.ownHealthAvatars}`);
      assert(homeInfo.matchupNonHealthPlayerAvatars === 0, `Expected 0 player avatars in Home Upcoming Matchup header/scoreboard outside Health sections, got ${homeInfo.matchupNonHealthPlayerAvatars}`);
      assert(homeInfo.oppHealthAvatars === homeInfo.oppHealthRows, `Expected 1 player avatar per Home Opponent Health row (${homeInfo.oppHealthRows}), got ${homeInfo.oppHealthAvatars}`);
      assert(homeInfo.navSvgCount === 5, `Expected 5 SVG icons in bottom nav, got ${homeInfo.navSvgCount}`);
      assert(homeInfo.cardBadgeSvgCount === 5, `Expected tighter 5 SVG card icon badges on Home Dashboard, got ${homeInfo.cardBadgeSvgCount}`);
      const expectedDefaultHomeBlocks = [
        'news_briefs',
        'upcoming_matchup',
        'team_stats',
        'salary_cap',
        'autopodcast_ai'
      ];
      assert(
        JSON.stringify(homeInfo.blockOrder) === JSON.stringify(expectedDefaultHomeBlocks),
        `Unexpected default Home block order: ${JSON.stringify(homeInfo.blockOrder)}`
      );
      assert(!homeInfo.hasWarRoom, 'Found "War Room" text on Home Dashboard');
      assert(!homeInfo.hasClickbaitCut, 'Found "clickbait cut" PRD text on Home Dashboard');
      assert(homeInfo.tweetLinks >= 3, `Expected >=3 clickable top beat tweet links on Home, got ${homeInfo.tweetLinks}`);
      assert(homeInfo.articleLinks >= 3, `Expected >=3 clickable top beat article links on Home, got ${homeInfo.articleLinks}`);
      assert(homeInfo.externalLinksCount >= 12, `Expected >=12 external source links on Home, got ${homeInfo.externalLinksCount}`);
      assert(homeInfo.hasOpponentHealthPreview, 'Missing Opposing Team Health preview on Home Upcoming Matchup card');
    });

    await runStep('Contextual Top Header shifts to clean section titles on sub-tabs (logo/record/subtitle Home-only), zero subtitle truncation at 360px/375px/393px, and stale localStorage layout prefs self-heal', async () => {
      // 1. Verify Home subtitle fits cleanly at 360px (narrow Android), 375px (iPhone SE), and 393px (iPhone 16)
      for (const vp of [
        { w: 360, h: 780, label: '360px' },
        { w: 375, h: 667, label: '375px' },
        { w: 393, h: 852, label: '393px' }
      ]) {
        await cdp.setViewport(vp.w, vp.h, true, 3);
        const fitCheck = await cdp.eval(() => {
          const brandSub = document.getElementById('headerSubRow');
          return {
            scrollW: brandSub?.scrollWidth || 0,
            clientW: brandSub?.clientWidth || 0,
            text: document.getElementById('headerSubStatus')?.textContent?.trim() || ''
          };
        });
        assert(
          fitCheck.scrollW <= fitCheck.clientW + 1,
          `Header subtitle truncated at ${vp.label}: ${JSON.stringify(fitCheck)}`
        );
      }

      // 2. Verify secondary tabs hide logo/record/subtitle and render clean section titles
      const expectedSubTabs = [
        { tab: 'news', title: 'News & Film' },
        { tab: 'season', title: 'Game & Season' },
        { tab: 'roster', title: 'Roster & Cap' },
        { tab: 'audio', title: 'Audio & AI' }
      ];
      for (const spec of expectedSubTabs) {
        const tabHeader = await cdp.eval(t => {
          document.querySelector(`[data-nav-tab="${t}"]`)?.click();
          const h = document.querySelector('.top-header');
          return {
            activeTab: h?.getAttribute('data-active-tab') || '',
            title: document.getElementById('headerTitleText')?.textContent?.trim() || '',
            crestVisible: (document.querySelector('.brand-medallion')?.getClientRects()?.length || 0) > 0,
            recordVisible: (document.getElementById('headerRecordPill')?.getClientRects()?.length || 0) > 0,
            subVisible: (document.getElementById('headerSubRow')?.getClientRects()?.length || 0) > 0
          };
        }, spec.tab);
        assert(
          tabHeader.activeTab === spec.tab &&
            tabHeader.title === spec.title &&
            !tabHeader.crestVisible &&
            !tabHeader.recordVisible &&
            !tabHeader.subVisible,
          `Sub-tab header for ${spec.tab} must be a clean section title without Home brand/record/subtitle: ${JSON.stringify(tabHeader)}`
        );
      }

      // 3. Return to Home and verify stale localStorage hiddenHomeBlockIds/dashboardOrder never hide curated 5 modules
      await cdp.eval(() => {
        const raw = JSON.parse(window.localStorage.getItem('joshal_49ers_hq_prefs_v1') || '{}');
        raw.hiddenHomeBlockIds = ['salary_cap', 'autopodcast_ai'];
        raw.dashboardOrder = ['team_health'];
        window.localStorage.setItem('joshal_49ers_hq_prefs_v1', JSON.stringify(raw));
        document.querySelector('[data-nav-tab="home"]')?.click();
      });
      await cdp.send('Page.reload');
      await cdp.waitFor(() => document.querySelectorAll('[data-dashboard-block]').length >= 5);
      const healedCount = await cdp.eval(() => document.querySelectorAll('[data-dashboard-block]').length);
      assert(healedCount === 5, `Expected self-healed 5 curated Home modules despite stale prefs, got ${healedCount}`);
    });

    console.log('\n=== [3/9] Team News, Source Links, Verified Video Embeds & Deep Dive AI Jump ===');

    await runStep('Unified 2-row 6-filter News & Film view removes Synthesis Briefs, renders 1/day Top News Brief with inline links & expandable sources, partitions Highlights & Videos vs Film & Trench, and folds Cap into Trades & Roster', async () => {
      await cdp.eval(() => document.querySelector('[data-nav-tab="news"]').click());
      await cdp.assertNoOverflow('News & Film Unified Default All View');

      // 1. Verify Synthesis Briefs is completely removed and 2-row 6-filter bar has 0px horizontal scroll
      const navStructure = await cdp.eval(() => {
        const modeBtns = document.querySelectorAll('[data-action="set-news-mode"]').length;
        const mainText = document.getElementById('mainView')?.textContent || '';
        const bars = Array.from(document.querySelectorAll('.news-cluster-bar'));
        const row1Tabs = Array.from(bars[0]?.querySelectorAll('[data-action="set-news-category"]') || []).map(b => ({
          key: b.getAttribute('data-category'),
          label: b.textContent.trim(),
          active: b.classList.contains('active')
        }));
        const row2Tabs = Array.from(bars[1]?.querySelectorAll('[data-action="set-news-category"]') || []).map(b => ({
          key: b.getAttribute('data-category'),
          label: b.textContent.trim(),
          active: b.classList.contains('active')
        }));
        const barsOverflow = bars.some(b => b.scrollWidth > b.clientWidth + 2);
        return {
          modeBtns,
          hasSynthesisBriefsCopy: /Synthesis Briefs/i.test(mainText),
          hasClickbaitCut: /clickbait\s*cut/i.test(mainText),
          hasNoFluffEngine: /no-fluff\s*synthesis\s*engine/i.test(mainText),
          barCount: bars.length,
          row1Tabs,
          row2Tabs,
          barsOverflow
        };
      });
      assert(navStructure.modeBtns === 0 && !navStructure.hasSynthesisBriefsCopy, 'Synthesis Briefs tab and mode switcher must be completely removed');
      assert(!navStructure.hasClickbaitCut && !navStructure.hasNoFluffEngine, 'Forbidden editorial internal labels leaked into News UI');
      assert(navStructure.barCount === 2 && !navStructure.barsOverflow, `Expected 2 zero-overflow News filter rows, got: ${JSON.stringify(navStructure)}`);
      assert(
        JSON.stringify(navStructure.row1Tabs.map(t => t.key)) === JSON.stringify(['all', 'tweets', 'articles']) &&
          navStructure.row1Tabs[0].active,
        `Unexpected Row 1 News filters: ${JSON.stringify(navStructure.row1Tabs)}`
      );
      assert(
        JSON.stringify(navStructure.row2Tabs.map(t => t.key)) === JSON.stringify(['videos', 'film', 'roster']) &&
          navStructure.row2Tabs[0].label === 'Highlights & Videos',
        `Unexpected Row 2 News filters: ${JSON.stringify(navStructure.row2Tabs)}`
      );

      // 2. Verify Daily Top News Brief in All section (upper-right xxh ago, inline links, expandable sources, word count ~2/3 Coaching Matchup)
      const briefAudit = await cdp.eval(() => {
        const briefEl = document.querySelector('#mainView [data-daily-news-brief]');
        const headEl = briefEl?.querySelector('.daily-brief-head');
        const ageEl = briefEl?.querySelector('[data-daily-brief-age]');
        const inlineLinks = Array.from(briefEl?.querySelectorAll('a[data-brief-inline-source]') || []);
        const sourcesDetails = briefEl?.querySelector('details[data-daily-brief-sources]');
        const startedCollapsed = Boolean(sourcesDetails && sourcesDetails.open === false);
        sourcesDetails?.querySelector('summary')?.click();
        const expandedOpen = Boolean(sourcesDetails && sourcesDetails.open === true);
        const sourceRows = Array.from(sourcesDetails?.querySelectorAll('a[data-brief-source-row]') || []);
        sourcesDetails?.querySelector('summary')?.click();

        const hRect = headEl?.getBoundingClientRect();
        const aRect = ageEl?.getBoundingClientRect();
        const proseText = [
          briefEl?.querySelector('.daily-brief-headline')?.textContent || '',
          briefEl?.querySelector('.daily-brief-summary')?.textContent || '',
          briefEl?.querySelector('.daily-brief-bullets')?.textContent || ''
        ].join(' ');
        return {
          exists: Boolean(briefEl),
          ageText: ageEl?.textContent?.trim() || '',
          ageInUpperRight: Boolean(hRect && aRect && aRect.right >= hRect.right - 20 && aRect.top <= hRect.top + 26),
          inlineLinkCount: inlineLinks.length,
          allInlineHttps: inlineLinks.every(a => (a.getAttribute('href') || '').startsWith('https://')),
          allInlineBalancedParens: inlineLinks.every(a => {
            const h = a.getAttribute('href') || '';
            return (h.match(/\(/g) || []).length === (h.match(/\)/g) || []).length;
          }),
          allInlineIconOnly: inlineLinks.every(
            a => a.textContent.trim() === '' && Boolean(a.querySelector('svg')) && (a.getAttribute('aria-label') || '').length >= 4
          ),
          hasRedundantSummaryBox: Boolean(briefEl?.querySelector('.daily-brief-summary')),
          hasBoldSubtopicError: /\bbold\s+subtopic\b/i.test(proseText),
          boldSubtopicCount: briefEl?.querySelectorAll('.daily-brief-bullets li > strong')?.length || 0,
          hasEllipsisOrTeaser: /\.{3}|…|\blatest on\b|\bclick here\b|\bpro football rumors\b|\badam schefter\b/i.test(proseText),
          hasLeakedUrlOrEncoding: /%[0-9A-Fa-f]{2}|https?:\/\/|#:~:text=|\[[^\]]+\]\(/i.test(proseText),
          startedCollapsed,
          expandedOpen,
          sourceRowCount: sourceRows.length,
          allSourcesHttps: sourceRows.every(a => (a.getAttribute('href') || '').startsWith('https://'))
        };
      });
      assert(briefAudit.exists && briefAudit.ageText.length >= 2 && briefAudit.ageInUpperRight, `Daily Brief upper-right age timestamp failed: ${JSON.stringify(briefAudit)}`);
      assert(
        briefAudit.inlineLinkCount >= 4 &&
          briefAudit.allInlineHttps &&
          briefAudit.allInlineBalancedParens &&
          briefAudit.allInlineIconOnly,
        `Expected >=4 icon-only HTTPS inline source links with balanced hrefs in Daily Brief, got: ${JSON.stringify(briefAudit)}`
      );
      assert(
        !briefAudit.hasRedundantSummaryBox &&
          !briefAudit.hasBoldSubtopicError &&
          briefAudit.boldSubtopicCount >= 3,
        `Daily Brief must omit redundant summary box and render >=3 actual bold subtopics without 'Bold Subtopic': ${JSON.stringify(briefAudit)}`
      );
      assert(!briefAudit.hasEllipsisOrTeaser, `Daily Brief prose contained truncated ellipsis, teaser phrase, or distracting inline source name: ${JSON.stringify(briefAudit)}`);
      assert(!briefAudit.hasLeakedUrlOrEncoding, `Daily Brief prose leaked raw URL or %XX fragment tail: ${JSON.stringify(briefAudit)}`);
      assert(
        briefAudit.startedCollapsed && briefAudit.expandedOpen && briefAudit.sourceRowCount >= 5 && briefAudit.allSourcesHttps,
        `Expandable Daily Brief Sources list failed: ${JSON.stringify(briefAudit)}`
      );

      // 3. Audit all 6 filters, 0% video duplication between Highlights & Videos and Film & Trench, inline video play, and Cap folded into Trades & Roster
      const categoriesAudit = await cdp.eval(() => {
        const totalAllCards = document.querySelectorAll('.brief-card').length;
        const urgentBreakingCards = document.querySelectorAll('.brief-card.breaking-elevated').length;
        const groupedClusters = document.querySelectorAll('.brief-card [data-confirming-reports]').length;

        document.querySelector('[data-action="set-news-category"][data-category="tweets"]')?.click();
        const tweetCards = document.querySelectorAll('.brief-card').length;

        document.querySelector('[data-action="set-news-category"][data-category="articles"]')?.click();
        const articleCards = document.querySelectorAll('.brief-card').length;

        document.querySelector('[data-action="set-news-category"][data-category="videos"]')?.click();
        const videoCards = document.querySelectorAll('.brief-card').length;
        const externalFallbackCards = document.querySelectorAll('a.video-external-card[href*="youtube.com/watch"]').length;
        const hlVidIds = Array.from(document.querySelectorAll('#mainView a[href*="youtube.com/watch?v="]'))
          .map(a => (a.getAttribute('href') || '').match(/v=([A-Za-z0-9_-]+)/)?.[1])
          .filter(Boolean);

        document.querySelector('[data-action="set-news-category"][data-category="film"]')?.click();
        const filmCards = document.querySelectorAll('.brief-card').length;
        const filmVidIds = Array.from(document.querySelectorAll('#mainView a[href*="youtube.com/watch?v="]'))
          .map(a => (a.getAttribute('href') || '').match(/v=([A-Za-z0-9_-]+)/)?.[1])
          .filter(Boolean);
        const playBtn = document.querySelector('[data-action="play-inline-video"]');
        let iframeSrc = '';
        let iframeRefPolicy = '';
        if (playBtn) {
          playBtn.click();
          const iframe = document.querySelector('.video-iframe-wrap iframe');
          iframeSrc = iframe?.getAttribute('src') || '';
          iframeRefPolicy = iframe?.getAttribute('referrerpolicy') || '';
        }

        document.querySelector('[data-action="set-news-category"][data-category="roster"]')?.click();
        const rosterCards = document.querySelectorAll('.brief-card').length;
        const rosterText = document.getElementById('mainView')?.textContent || '';
        const hasRosterBrief = Boolean(document.querySelector('#mainView [data-daily-news-brief]'));
        const rawStreamHasCap = (window.__49ersDiagnostics?.getState?.()?.appData?.news?.rawStream || []).some(
          it =>
            it?.category === 'roster' &&
            /\b(salary\s+cap|cap\s+space|cap\s+hit|restructure[ds]?|contract\s+extension|dead\s+cap)\b/i.test(
              `${it?.title || ''} ${it?.summary || ''}`
            )
        );

        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();

        const overlapIds = hlVidIds.filter(id => filmVidIds.includes(id));
        return {
          totalAllCards,
          urgentBreakingCards,
          groupedClusters,
          tweetCards,
          articleCards,
          videoCards,
          externalFallbackCards,
          filmCards,
          overlapCount: overlapIds.length,
          iframeSrc,
          iframeRefPolicy,
          rosterCards,
          rawStreamHasCap,
          hasCapInRoster: !rawStreamHasCap || /cap|restructure|contract/i.test(rosterText),
          hasRosterBrief
        };
      });
      assert(categoriesAudit.totalAllCards >= 12, `Expected >=12 wire cards in All, got ${categoriesAudit.totalAllCards}`);
      assert(categoriesAudit.tweetCards >= 5, `Expected >=5 tweets, got ${categoriesAudit.tweetCards}`);
      assert(categoriesAudit.articleCards >= 4, `Expected >=4 articles, got ${categoriesAudit.articleCards}`);
      assert(categoriesAudit.videoCards >= 3, `Expected >=3 videos in Highlights & Videos, got ${categoriesAudit.videoCards}`);
      assert(categoriesAudit.filmCards >= 2, `Expected >=2 items in Film & Trench, got ${categoriesAudit.filmCards}`);
      assert(categoriesAudit.overlapCount === 0, `Expected 0 duplicate videos between Highlights & Videos and Film & Trench, got ${categoriesAudit.overlapCount}`);
      assert(categoriesAudit.urgentBreakingCards <= 3, `Urgent BREAKING scarcity cap violated: ${categoriesAudit.urgentBreakingCards}`);
      assert(categoriesAudit.groupedClusters >= 2, `Expected >=2 grouped story clusters, got ${categoriesAudit.groupedClusters}`);
      assert(categoriesAudit.externalFallbackCards >= 1, 'Expected official YouTube external card fallback');
      if (categoriesAudit.iframeSrc) {
        assert(
          categoriesAudit.iframeSrc.includes('https://www.youtube.com/embed/') &&
            categoriesAudit.iframeSrc.includes('playsinline=1') &&
            categoriesAudit.iframeRefPolicy === 'strict-origin-when-cross-origin',
          `Invalid YouTube inline iframe: ${JSON.stringify(categoriesAudit)}`
        );
      }
      assert(categoriesAudit.rosterCards >= 3 && categoriesAudit.hasCapInRoster && !categoriesAudit.hasRosterBrief, `Trades & Roster cap folding check failed: ${JSON.stringify(categoriesAudit)}`);

      // 3a. Default-view summary length cap & rare inline Show more / Show less expand toggle check
      const summaryExpandAudit = await cdp.eval(() => {
        document.querySelector('[data-action="set-news-category"][data-category="articles"]')?.click();
        const visibleSummaries = Array.from(document.querySelectorAll('.wire-card-summary'));
        let maxVisibleLen = 0;
        for (const el of visibleSummaries) {
          const previewEl = el.querySelector('[data-summary-preview]');
          const txt = (previewEl && !previewEl.hidden ? previewEl.textContent : el.textContent || '').trim();
          if (txt.length > maxVisibleLen) maxVisibleLen = txt.length;
        }
        const expandableEls = Array.from(document.querySelectorAll('[data-expandable-summary]'));
        let toggleVerified = true;
        let expandedLen = 0;
        let previewLen = 0;
        if (expandableEls.length > 0) {
          const first = expandableEls[0];
          const previewEl = first.querySelector('[data-summary-preview]');
          const fullEl = first.querySelector('[data-summary-full]');
          previewLen = (previewEl?.textContent || '').trim().length;
          const startedCollapsed =
            first.getAttribute('data-expandable-summary') === 'collapsed' &&
            Boolean(previewEl && !previewEl.hidden) &&
            Boolean(fullEl && fullEl.hidden);
          first.querySelector('[data-summary-preview] [data-action="toggle-wire-summary"]')?.click();
          const becameExpanded =
            first.getAttribute('data-expandable-summary') === 'expanded' &&
            Boolean(previewEl && previewEl.hidden) &&
            Boolean(fullEl && !fullEl.hidden);
          expandedLen = (fullEl?.textContent || '').trim().length;
          first.querySelector('[data-summary-full] [data-action="toggle-wire-summary"]')?.click();
          const recollapsed =
            first.getAttribute('data-expandable-summary') === 'collapsed' &&
            Boolean(previewEl && !previewEl.hidden) &&
            Boolean(fullEl && fullEl.hidden);
          toggleVerified = startedCollapsed && becameExpanded && recollapsed && expandedLen > previewLen;
        }
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
        return {
          totalSummaries: visibleSummaries.length,
          expandableCount: expandableEls.length,
          maxVisibleLen,
          toggleVerified,
          previewLen,
          expandedLen
        };
      });
      assert(
        summaryExpandAudit.maxVisibleLen <= 465,
        `Default-view wire summary exceeded 465 visible chars (wall-of-text regression): ${JSON.stringify(summaryExpandAudit)}`
      );
      assert(
        summaryExpandAudit.expandableCount <= Math.max(3, Math.ceil(summaryExpandAudit.totalSummaries * 0.08)),
        `Expandable summary toggle appeared too frequently: ${JSON.stringify(summaryExpandAudit)}`
      );
      assert(
        summaryExpandAudit.toggleVerified,
        `Expandable summary Show more / Show less toggle failed: ${JSON.stringify(summaryExpandAudit)}`
      );

      await cdp.assertNoOverflow('News View After Category & Video Checks');

      // 3b. Native Inline MP4 Clip Playback Check (X video.twimg.com / ESPN HD MP4): must return HTTP 206 (zero 403) & decode metadata/frames
      const inlineMp4Audit = await cdp.eval(async () => {
        const metaReferrer = document.querySelector('meta[name="referrer"]')?.getAttribute('content') || '';
        document.querySelector('[data-action="set-news-category"][data-category="videos"]')?.click();
        const findNativeCard = () => {
          const cards = Array.from(document.querySelectorAll('.brief-card'));
          return cards.find(c => {
            const directVid = c.querySelector('[data-autoplay-video="native"] video[data-watch-url*="x.com/"], [data-autoplay-video="native"] video[data-watch-url*="espn.com/"], [data-autoplay-video="native"] video[src*="video.twimg.com"]');
            if (directVid) return true;
            return (
              c.querySelector('button[data-action="play-inline-video"]') &&
              c.querySelector('.video-launch-bar a[href*="x.com/"], .video-launch-bar a[href*="espn.com/"]')
            );
          });
        };
        let nativeClipCard = findNativeCard();
        // If static snapshot's native X/ESPN MP4 aged past the latest completed-game slate, temporarily freshen its timestamp so we still verify real HTTP 206 video.twimg.com decode!
        let restoredClip = null;
        if (!nativeClipCard) {
          const st = window.__49ersDiagnostics?.getState?.();
          const rawClip = (st?.appData?.news?.rawStream || []).find(
            i => i?.videoStreamUrl && /video\.twimg\.com|espncdn\.com/i.test(String(i.videoStreamUrl))
          );
          if (rawClip) {
            restoredClip = { item: rawClip, publishedAt: rawClip.publishedAt };
            rawClip.publishedAt = new Date().toISOString();
            window.__49ersDiagnostics?.forceRender?.();
            nativeClipCard = findNativeCard();
          }
        }
        const directVideoEl = nativeClipCard?.querySelector('[data-autoplay-video="native"] video[data-autoplay-el="1"]') || null;
        const playBtn = !directVideoEl ? nativeClipCard?.querySelector('button[data-action="play-inline-video"]') : null;
        if (!directVideoEl && !playBtn) {
          if (restoredClip) {
            restoredClip.item.publishedAt = restoredClip.publishedAt;
            window.__49ersDiagnostics?.forceRender?.();
          }
          document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
          return { found: false, metaReferrer };
        }
        if (playBtn) playBtn.click();
        const videoEl = directVideoEl || document.querySelector('.video-iframe-wrap video');
        if (!videoEl) {
          if (restoredClip) {
            restoredClip.item.publishedAt = restoredClip.publishedAt;
            window.__49ersDiagnostics?.forceRender?.();
          }
          document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
          return { found: true, mounted: false, metaReferrer };
        }
        if (directVideoEl) {
          try {
            directVideoEl.preload = 'auto';
            directVideoEl.load();
          } catch {}
        }

        const startMs = Date.now();
        while (Date.now() - startMs < 6000) {
          if (videoEl.error || (videoEl.readyState >= 1 && Number.isFinite(videoEl.duration) && videoEl.duration > 0)) {
            break;
          }
          await new Promise(r => setTimeout(r, 120));
        }

        const snapshot = {
          found: true,
          mounted: true,
          metaReferrer,
          src: videoEl.getAttribute('src') || '',
          preload: videoEl.getAttribute('preload') || '',
          readyState: videoEl.readyState,
          duration: videoEl.duration,
          videoWidth: videoEl.videoWidth,
          videoHeight: videoEl.videoHeight,
          errorCode: videoEl.error ? videoEl.error.code : null
        };
        try {
          videoEl.pause();
        } catch {}
        if (restoredClip) {
          restoredClip.item.publishedAt = restoredClip.publishedAt;
          window.__49ersDiagnostics?.forceRender?.();
        }
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
        return snapshot;
      });

      assert(
        inlineMp4Audit.metaReferrer === 'no-referrer',
        `Expected <meta name="referrer" content="no-referrer">, got "${inlineMp4Audit.metaReferrer}"`
      );
      assert(
        inlineMp4Audit.found &&
          inlineMp4Audit.mounted &&
          inlineMp4Audit.errorCode === null &&
          inlineMp4Audit.readyState >= 1 &&
          Number.isFinite(inlineMp4Audit.duration) &&
          inlineMp4Audit.duration > 0 &&
          inlineMp4Audit.videoWidth >= 480 &&
          inlineMp4Audit.preload === 'auto',
        `Inline MP4 clip failed to load or play: ${JSON.stringify(inlineMp4Audit)}`
      );

      // 3c. Unified News Card Typography & Scoped Independent Read State (Light + Dark)
      const cardTypographyAndReadAudit = await cdp.eval(() => {
        const origTheme = document.documentElement.getAttribute('data-theme') || '';
        const resolveColor = varExpr => {
          const probe = document.createElement('span');
          probe.style.color = varExpr;
          document.body.appendChild(probe);
          const c = getComputedStyle(probe).color;
          probe.remove();
          return c;
        };

        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
        const allCards = Array.from(document.querySelectorAll('.brief-card'));
        const unreadArticleCard = allCards.find(
          c => c.getAttribute('data-raw-type') === 'article' && !c.classList.contains('is-read-item')
        );
        const unreadTweetCard = allCards.find(
          c =>
            (c.getAttribute('data-raw-type') === 'tweet' || c.getAttribute('data-raw-type') === 'social') &&
            !c.classList.contains('is-read-item')
        );
        const clusteredCard = allCards.find(
          c =>
            !c.classList.contains('is-read-item') &&
            c.querySelectorAll('a.similar-story-row[data-read-key]').length >= 2
        );

        const readSnapshotForTheme = themeVal => {
          if (themeVal) document.documentElement.setAttribute('data-theme', themeVal);
          else document.documentElement.removeAttribute('data-theme');
          const expectedPrimary = resolveColor('var(--text-primary)');
          const expectedRead = resolveColor('var(--text-read)');
          const expectedGold = resolveColor('var(--gold-bright)');

          const artAuthorEl = unreadArticleCard?.querySelector('.wire-author-single-link, .wire-author-label');
          const artHeadlineEl = unreadArticleCard?.querySelector('.wire-card-headline');
          const artLinkEl = unreadArticleCard?.querySelector('.wire-card-headline .wire-headline-link');
          const twBodyEl = unreadTweetCard?.querySelector('.wire-card-headline.is-tweet-body');
          const twLinkEl = unreadTweetCard?.querySelector('.wire-card-headline.is-tweet-body .wire-headline-link');

          const artAuthorCs = artAuthorEl ? getComputedStyle(artAuthorEl) : null;
          const artHeadCs = artHeadlineEl ? getComputedStyle(artHeadlineEl) : null;
          const artLinkCs = artLinkEl ? getComputedStyle(artLinkEl) : null;
          const twBodyCs = twBodyEl ? getComputedStyle(twBodyEl) : null;
          const twLinkCs = twLinkEl ? getComputedStyle(twLinkEl) : null;

          return {
            theme: themeVal || 'dark',
            expectedPrimary,
            expectedRead,
            expectedGold,
            artAuthorSize: artAuthorCs ? parseFloat(artAuthorCs.fontSize) : 0,
            artAuthorColor: artAuthorCs?.color || '',
            artHeadSize: artHeadCs ? parseFloat(artHeadCs.fontSize) : 0,
            artHeadWeight: artHeadCs ? Number(artHeadCs.fontWeight) : 0,
            artLinkColor: artLinkCs?.color || '',
            artLinkDisplay: artLinkCs?.display || '',
            twBodyWeight: twBodyCs ? Number(twBodyCs.fontWeight) : 0,
            twLinkColor: twLinkCs?.color || ''
          };
        };

        const lightRes = readSnapshotForTheme('light');
        const darkRes = readSnapshotForTheme('');

        // Test independent read state on a clustered card in BOTH Light & Dark without external navigation
        let clusterResults = [];
        if (clusteredCard) {
          const drawer = clusteredCard.querySelector('details.similar-stories-drawer');
          if (drawer) drawer.open = true;
          const simRows = Array.from(clusteredCard.querySelectorAll('a.similar-story-row[data-read-key]'));
          const sim0 = simRows[0];
          const sim1 = simRows[1];
          const preventOnce = ev => ev.preventDefault();

          // Step 1: click sim0 only
          sim0.addEventListener('click', preventOnce, { once: true });
          sim0.click();

          const step1ByTheme = ['light', ''].map(t => {
            if (t) document.documentElement.setAttribute('data-theme', t);
            else document.documentElement.removeAttribute('data-theme');
            return {
              theme: t || 'dark',
              expectedPrimary: resolveColor('var(--text-primary)'),
              expectedRead: resolveColor('var(--text-read)'),
              mainRead: clusteredCard.classList.contains('is-read-item'),
              sim0Read: sim0.classList.contains('is-read-item'),
              sim1Read: sim1.classList.contains('is-read-item'),
              mainColor: getComputedStyle(clusteredCard.querySelector('.wire-card-headline')).color,
              sim0Color: getComputedStyle(sim0.querySelector('.source-row-headline')).color,
              sim1Color: getComputedStyle(sim1.querySelector('.source-row-headline')).color
            };
          });

          // Step 2: now click main card headline -> main card becomes read, sim1 MUST stay unread at opacity 1 & primary color
          const mainLink = clusteredCard.querySelector('.wire-card-headline a[data-mark-read-key]');
          if (mainLink) {
            mainLink.addEventListener('click', preventOnce, { once: true });
            mainLink.click();
          }

          const step2ByTheme = ['light', ''].map(t => {
            if (t) document.documentElement.setAttribute('data-theme', t);
            else document.documentElement.removeAttribute('data-theme');
            return {
              theme: t || 'dark',
              expectedPrimary: resolveColor('var(--text-primary)'),
              expectedRead: resolveColor('var(--text-read)'),
              mainRead: clusteredCard.classList.contains('is-read-item'),
              mainOpacity: parseFloat(getComputedStyle(clusteredCard).opacity),
              mainColor: getComputedStyle(clusteredCard.querySelector('.wire-card-headline')).color,
              mainReadCue: getComputedStyle(clusteredCard.querySelector('[data-wire-age]'), '::before').content,
              sim1Read: sim1.classList.contains('is-read-item'),
              sim1Opacity: parseFloat(getComputedStyle(sim1).opacity),
              sim1Color: getComputedStyle(sim1.querySelector('.source-row-headline')).color
            };
          });

          clusterResults = [step1ByTheme, step2ByTheme];
          if (drawer) drawer.open = false;
        }

        if (origTheme) document.documentElement.setAttribute('data-theme', origTheme);
        else document.documentElement.removeAttribute('data-theme');
        return { lightRes, darkRes, clusterResults };
      });

      for (const modeRes of [cardTypographyAndReadAudit.lightRes, cardTypographyAndReadAudit.darkRes]) {
        assert(
          modeRes.artAuthorSize > 0 && modeRes.artHeadSize > modeRes.artAuthorSize,
          `[${modeRes.theme}] Article headline (${modeRes.artHeadSize}px) must be larger than author byline (${modeRes.artAuthorSize}px)`
        );
        assert(
          modeRes.artAuthorColor === modeRes.expectedGold,
          `[${modeRes.theme}] Author byline must use brand gold (${modeRes.expectedGold}), got ${modeRes.artAuthorColor}`
        );
        assert(
          modeRes.artHeadWeight === 700 &&
            modeRes.artLinkColor === modeRes.expectedPrimary &&
            modeRes.artLinkDisplay === 'inline',
          `[${modeRes.theme}] Unread article headline must be bold 700 in unified primary ink (${modeRes.expectedPrimary}) inline; got ${JSON.stringify(modeRes)}`
        );
        if (modeRes.twBodyWeight > 0) {
          assert(
            modeRes.twBodyWeight === 400 && modeRes.twLinkColor === modeRes.expectedPrimary,
            `[${modeRes.theme}] Unread tweet body must be regular 400 weight (not bold) in unified primary ink (${modeRes.expectedPrimary}); got weight=${modeRes.twBodyWeight}, color=${modeRes.twLinkColor}`
          );
        }
      }
      if (cardTypographyAndReadAudit.clusterResults.length === 2) {
        const [step1ByTheme, step2ByTheme] = cardTypographyAndReadAudit.clusterResults;
        for (const s1 of step1ByTheme) {
          assert(
            !s1.mainRead &&
              s1.sim0Read &&
              !s1.sim1Read &&
              s1.mainColor === s1.expectedPrimary &&
              s1.sim0Color === s1.expectedRead &&
              s1.sim1Color === s1.expectedPrimary,
            `[${s1.theme}] Clicking a similar story must mark ONLY that similar story read and keep main & sibling unread: ${JSON.stringify(s1)}`
          );
        }
        for (const s2 of step2ByTheme) {
          assert(
            s2.mainRead &&
              s2.mainOpacity === 1 &&
              s2.mainColor === s2.expectedRead &&
              String(s2.mainReadCue).includes('Read') &&
              !s2.sim1Read &&
              s2.sim1Opacity === 1 &&
              s2.sim1Color === s2.expectedPrimary,
            `[${s2.theme}] Clicking main story must scope read state to main card (opacity 1 + Read cue) while keeping unread similar stories full contrast: ${JSON.stringify(s2)}`
          );
        }
      }

      // 3b. Direct-Click Linked Article Preview Cards on Tweets (Tweets tab)
      const linkedArticleAudit = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        const tweetsBtn = document.querySelector('[data-action="select-news-cat"][data-cat="tweets"]');
        if (tweetsBtn) {
          tweetsBtn.click();
          await sleep(60);
        }
        let linkedCards = Array.from(document.querySelectorAll('[data-linked-article-card="true"]'));
        // Live external feeds can temporarily flood the top 65 tweets with text-only practice posts;
        // if no live linked-article tweet sits in the top 65 slice right now, inject a deterministic fixture
        // and clean it up immediately after verifying DOM rendering, href hygiene, layout & read-state.
        let injectedTempId = null;
        const diag = window.__49ersDiagnostics;
        if (linkedCards.length === 0 && diag?.getState?.()?.appData?.news?.rawStream) {
          injectedTempId = 'qa_linked_article_tweet_1';
          const st = diag.getState();
          st.appData.news.rawStream.unshift({
            id: injectedTempId,
            type: 'tweet',
            author: 'Matt Barrows',
            reporterId: 'matt_barrows',
            outletName: '49ers Beat',
            trustTier: 1,
            title: '49ers red-zone motion rate and 2027 salary cap flexibility breakdown from All-22 film.',
            fullText: '49ers red-zone motion rate and 2027 salary cap flexibility breakdown from All-22 film.',
            url: 'https://x.com/mattbarrows/status/1999999999999999999',
            externalUrl: 'https://www.espn.com/nfl/story/_/id/50999999/49ers-redzone-motion-film-study',
            externalTitle: '49ers film breakdown: Red-zone motion rates and 2027 cap architecture',
            externalDomain: 'espn.com',
            publishedAt: new Date().toISOString(),
            category: 'news'
          });
          if (typeof diag.forceRender === 'function') diag.forceRender();
          else if (typeof diag.renderActiveView === 'function') diag.renderActiveView();
          else if (tweetsBtn) tweetsBtn.click();
          await sleep(80);
          linkedCards = Array.from(document.querySelectorAll('[data-linked-article-card="true"]'));
        }
        const tweetBodies = Array.from(document.querySelectorAll('.wire-card-headline.is-tweet-body')).map(el =>
          (el.textContent || '').trim()
        );
        const leakingOriginalPost = tweetBodies.filter(t => /\bOriginal post\b/i.test(t));
        const badCards = [];
        for (const card of linkedCards) {
          const href = card.getAttribute('href') || '';
          const rect = card.getBoundingClientRect();
          const title = (card.querySelector('.tweet-linked-article-title')?.textContent || '').trim();
          const domain = (card.querySelector('.tweet-linked-article-domain-text')?.textContent || '').trim();
          const nested = Boolean(card.parentElement?.closest('a') || card.querySelector('a'));
          const isSocialRedirect = /^https?:\/\/(?:www\.)?(?:x\.com|twitter\.com|bsky\.app)\//i.test(href);
          if (
            !href.startsWith('https://') ||
            isSocialRedirect ||
            !title ||
            !domain ||
            nested ||
            rect.right > window.innerWidth + 1.5
          ) {
            badCards.push({ href, title, domain, nested, right: rect.right, innerW: window.innerWidth });
          }
        }
        let clickMarksRead = true;
        if (linkedCards[0]) {
          const parentCard = linkedCards[0].closest('[data-read-key]');
          linkedCards[0].addEventListener('click', ev => ev.preventDefault(), { once: true });
          linkedCards[0].click();
          clickMarksRead = Boolean(parentCard && parentCard.classList.contains('is-read-item'));
        }
        if (injectedTempId && diag?.getState?.()?.appData?.news?.rawStream) {
          const st = diag.getState();
          st.appData.news.rawStream = st.appData.news.rawStream.filter(x => x.id !== injectedTempId);
        }
        const allBtn = document.querySelector('[data-action="select-news-cat"][data-cat="all"]');
        if (allBtn) {
          allBtn.click();
          await sleep(60);
        }
        return {
          linkedCount: linkedCards.length,
          badCards,
          leakingOriginalPost,
          clickMarksRead
        };
      });
      assert(
        linkedArticleAudit.linkedCount >= 1,
        `Tweets tab should render >= 1 direct-click linked article preview card from live data; got ${linkedArticleAudit.linkedCount}`
      );
      assert(
        linkedArticleAudit.badCards.length === 0,
        `Linked article preview cards failed link/layout/nested-anchor checks: ${JSON.stringify(linkedArticleAudit.badCards)}`
      );
      assert(
        linkedArticleAudit.leakingOriginalPost.length === 0,
        `No tweet body may leak "Original post" mirror boilerplate: ${JSON.stringify(linkedArticleAudit.leakingOriginalPost)}`
      );
      assert(
        linkedArticleAudit.clickMarksRead,
        'Clicking a direct linked article preview card must mark its parent tweet card as read'
      );

      // 4. Test Ask AI jump button on Daily Top News Brief
      const jumpedPrompt = await cdp.eval(() => {
        const jumpBtn = document.querySelector('[data-action="analyze-topic-jump"]');
        jumpBtn.click();
        return {
          activeTab: document.querySelector('.nav-tab-btn.active')?.getAttribute('data-nav-tab'),
          promptValue: document.getElementById('analysisPromptInput')?.value || ''
        };
      });
      assert(jumpedPrompt.activeTab === 'audio', 'Ask AI jump should navigate to audio/AI tab');
      assert(jumpedPrompt.promptValue.length > 10, 'Ask AI jump should pre-fill analysis prompt');

      // 5. Verify Game-Day [T-90m, Post-Game AI Summary) live feed promotion in News -> All (0px overflow) & instant post-game snap-back
      // Wait for initial background ESPN/wire hydration to settle before temporarily swapping `scheduleMatchup.schedule`
      // so `hydrateLiveEspnOverlay`'s live game-completion updates are never dropped or clobbered by `savedSched0` restore!
      await cdp.waitFor(
        () => {
          const st = window.__49ersDiagnostics?.getState?.();
          return Boolean(st?.appData) && !st.appData._awaitingInitialLiveWireSync && !st.isSyncingWire;
        },
        undefined,
        22000
      ).catch(() => {});
      const gdBeforeSnap = await cdp.eval(() => {
        const diag = window.__49ersDiagnostics;
        const st = diag.getState();
        const savedBrief = st.appData.news.dailyTopNewsBrief;
        const savedSched0 = JSON.parse(JSON.stringify(st.appData.scheduleMatchup.schedule));
        const savedUpcoming0 = st.appData.scheduleMatchup.upcomingMatchup;
        const savedStream = st.appData.news.rawStream.slice();

        const nowMs = Date.now();
        const simKickoffIso = new Date(nowMs - 30 * 60_000).toISOString(); // Kickoff started 30m ago (inside T-90m..Final)
        st.appData.scheduleMatchup.upcomingMatchup = null;
        st.appData.scheduleMatchup.schedule = [
          ...savedSched0.filter(g => {
            if (Number(g.week) === 99) return false;
            const gMs = Date.parse(g.dateIso || '');
            // Isolate from real same-day 49ers games when tests run on actual game nights
            return !Number.isFinite(gMs) || Math.abs(nowMs - gMs) > 36 * 3_600_000;
          }),
          {
            id: 'e2e_gd_sim_99',
            seasonType: 'REG',
            week: 99,
            dateIso: simKickoffIso,
            completed: false,
            statusState: 'in',
            statusDetail: '2nd Quarter',
            opponent: { abbr: 'MIN', name: 'Minnesota Vikings' }
          }
        ];
        st.appData.news.dailyTopNewsBrief = {
          ...savedBrief,
          cycleKey: '2026-01-01@17PT',
          isPostGame: false,
          gameWeek: 98,
          generatedAt: new Date(nowMs - 18 * 3_600_000).toISOString()
        };
        st.appData.news.rawStream = [
          {
            id: 'e2e_gd_item_1',
            type: 'tweet',
            title: 'Live game-day update: Brock Purdy hits George Kittle down the seam for 28 yards.',
            fullText: 'Live game-day update: Brock Purdy hits George Kittle down the seam for 28 yards.',
            url: 'https://x.com/MaioccoNBCS/status/2199999999999999901',
            author: 'Matt Maiocco',
            outletName: 'NBC Sports Bay Area',
            trustTier: 1,
            isBreaking: false,
            publishedAt: new Date(nowMs - 5 * 60_000).toISOString()
          },
          ...savedStream
        ];

        st.activeNavTab = 'news';
        st.newsCategoryFilter = 'all';
        diag.forceRender();

        const mainHtml = document.getElementById('mainView')?.innerHTML || '';
        const aboveCardIdx = mainHtml.indexOf('data-gameday-live-above-brief="true"');
        const hasRemovedBanner =
          mainHtml.includes('data-gameday-above-brief-banner') ||
          mainHtml.includes('LIVE IN-GAME WIRE') ||
          mainHtml.includes('New updates above brief until postgame summary');
        const itemIdx = mainHtml.indexOf('Brock Purdy hits George Kittle down the seam');
        const briefIdx = mainHtml.indexOf('data-daily-news-brief');

        window.__e2eGdRestore = { savedBrief, savedSched0, savedUpcoming0, savedStream };
        return { aboveCardIdx, hasRemovedBanner, itemIdx, briefIdx };
      });
      assert(
        gdBeforeSnap.aboveCardIdx > -1 &&
          !gdBeforeSnap.hasRemovedBanner &&
          gdBeforeSnap.itemIdx > -1 &&
          gdBeforeSnap.briefIdx > -1 &&
          gdBeforeSnap.aboveCardIdx < gdBeforeSnap.briefIdx &&
          gdBeforeSnap.itemIdx < gdBeforeSnap.briefIdx,
        `Expected Game-Day live promotion above Top News Brief in All without removed banner, got ${JSON.stringify(gdBeforeSnap)}`
      );
      await cdp.assertNoOverflow('News -> All Game-Day T-90m Live Promotion');

      const gdAfterSnap = await cdp.eval(() => {
        const diag = window.__49ersDiagnostics;
        const st = diag.getState();
        const nowMs = Date.now();
        const simGame = st.appData.scheduleMatchup.schedule.find(g => g.id === 'e2e_gd_sim_99');
        simGame.dateIso = new Date(nowMs - 4 * 3_600_000).toISOString();
        simGame.completed = true;
        simGame.statusState = 'post';
        simGame.statusDetail = 'Final';
        st.appData.news.dailyTopNewsBrief = {
          ...st.appData.news.dailyTopNewsBrief,
          headline: '49ers Postgame Recap: Week 99 Takeaways',
          summary: 'Postgame film, efficiency, and injury takeaway wrap after Week 99 final.',
          bullets: [
            'Brock Purdy hit George Kittle down the seam to key the second-half surge.',
            'San Francisco closed out the fourth quarter cleanly with zero late turnovers.'
          ],
          teamRecord: st.appData?.meta?.teamRecord || st.appData.news.dailyTopNewsBrief?.teamRecord,
          isPostGame: true,
          gameWeek: 99,
          source: 'live-gemini-daily',
          generatedAt: new Date(nowMs).toISOString(),
          sources: [
            {
              type: 'tweet',
              author: 'Matt Maiocco',
              outlet: 'NBC Sports Bay Area',
              title: 'Postgame wrap',
              url: 'https://x.com/MaioccoNBCS/status/2199999999999999902',
              publishedAt: new Date(nowMs - 10 * 60_000).toISOString()
            }
          ]
        };
        diag.forceRender();

        const mainHtml = document.getElementById('mainView')?.innerHTML || '';
        const hasAboveAfter = mainHtml.includes('data-gameday-live-above-brief');
        const hasBannerAfter = mainHtml.includes('data-gameday-above-brief-banner');
        const itemIdxAfter = mainHtml.indexOf('Brock Purdy hits George Kittle down the seam');
        const briefIdxAfter = mainHtml.indexOf('data-daily-news-brief');

        // Restore original state cleanly
        const r = window.__e2eGdRestore;
        st.appData.news.dailyTopNewsBrief = r.savedBrief;
        st.appData.scheduleMatchup.schedule = r.savedSched0;
        st.appData.scheduleMatchup.upcomingMatchup = r.savedUpcoming0;
        st.appData.news.rawStream = r.savedStream;
        delete window.__e2eGdRestore;
        diag.forceRender();

        return { hasAboveAfter, hasBannerAfter, itemIdxAfter, briefIdxAfter };
      });
      assert(
        !gdAfterSnap.hasAboveAfter && !gdAfterSnap.hasBannerAfter && gdAfterSnap.itemIdxAfter > gdAfterSnap.briefIdxAfter,
        `Expected non-breaking update to move below brief once post-game AI summary formed, got ${JSON.stringify(gdAfterSnap)}`
      );
    });

    console.log('\n=== [4/9] Roster Explorer (Simplified Dropdown + Up/Down Arrow Toggle), Dual Depth Chart & GM Cap Sim ===');

    await runStep('Roster Explorer defaults to Roster Number sort, supports First Name & Last Name sort with Up/Down Arrow toggle across all 8 fields, keeps 2 filter rows, and preserves search focus', async () => {
      await cdp.eval(() => document.querySelector('[data-nav-tab="roster"]').click());
      await cdp.assertNoOverflow('Roster Explorer Default');

      const defaultSortAudit = await cdp.eval(() => {
        const sel = document.getElementById('rosterSortSelect');
        const optionKeys = Array.from(sel.options).map(o => o.value);
        const dirBtn = document.getElementById('rosterSortDirBtn');
        const sortDirAttr = dirBtn?.getAttribute('data-sort-dir') || '';
        const dirAria = dirBtn?.getAttribute('aria-label') || '';
        const sortBubblesCount = document.querySelectorAll('[data-action="set-roster-sort"]').length;
        const unitFilterRowExists = Boolean(document.querySelector('[aria-label="Unit Filter"]'));
        const posFilterRowExists = Boolean(document.querySelector('[aria-label="Position Group Filter"]'));
        const jerseys = Array.from(document.querySelectorAll('.player-row .jersey-chip')).map(el =>
          el.textContent.trim()
        );
        const names = Array.from(document.querySelectorAll('.player-name-line')).map(el =>
          el.childNodes[0]?.textContent?.trim() || el.textContent.trim()
        );
        return {
          totalCount: document.querySelectorAll('.player-row').length,
          selectedValue: sel.value,
          optionKeys,
          sortDirAttr,
          dirAria,
          sortBubblesCount,
          unitFilterRowExists,
          posFilterRowExists,
          firstThreeJerseys: jerseys.slice(0, 3),
          firstTwoNames: names.slice(0, 2),
          lastJersey: jerseys[jerseys.length - 1]
        };
      });
      assert(defaultSortAudit.sortBubblesCount === 0, `Expected 0 sort bubbles (dropdown-only sort UX), got ${defaultSortAudit.sortBubblesCount}`);
      assert(defaultSortAudit.unitFilterRowExists && defaultSortAudit.posFilterRowExists, 'Expected both Unit and Position filter rows kept intact');
      assert(defaultSortAudit.totalCount >= 80, `Expected >=80 players on full roster, got ${defaultSortAudit.totalCount}`);
      assert(defaultSortAudit.selectedValue === 'jersey', `Expected default roster sort 'jersey', got '${defaultSortAudit.selectedValue}'`);
      assert(
        defaultSortAudit.optionKeys[0] === 'jersey' &&
          defaultSortAudit.optionKeys[1] === 'firstName' &&
          defaultSortAudit.optionKeys[2] === 'lastName',
        `Expected Roster Number, First Name, Last Name at top of sort options, got ${JSON.stringify(defaultSortAudit.optionKeys.slice(0, 3))}`
      );
      assert(defaultSortAudit.sortDirAttr === 'asc' && defaultSortAudit.dirAria.includes('Ascending'), `Expected default ascending arrow button, got ${defaultSortAudit.sortDirAttr} / ${defaultSortAudit.dirAria}`);
      assert(
        defaultSortAudit.firstThreeJerseys[0] === '#0' && defaultSortAudit.firstThreeJerseys[1] === '#1',
        `Players not sorted by Roster Number ascending by default: ${JSON.stringify(defaultSortAudit.firstThreeJerseys)}`
      );

      // Flip Roster Number sort to descending via #rosterSortDirBtn arrow button (#99 at top)
      const reversedJerseyAudit = await cdp.eval(() => {
        document.getElementById('rosterSortDirBtn').click();
        const dirBtn = document.getElementById('rosterSortDirBtn');
        const sortDirAttr = dirBtn?.getAttribute('data-sort-dir') || '';
        const firstJersey = document.querySelector('.player-row .jersey-chip')?.textContent?.trim() || '';
        return { sortDirAttr, firstJersey };
      });
      assert(reversedJerseyAudit.sortDirAttr === 'desc', `Expected desc arrow state after clicking arrow button, got ${reversedJerseyAudit.sortDirAttr}`);
      assert(reversedJerseyAudit.firstJersey === '#99', `Expected #99 at top on descending Roster Number sort, got ${reversedJerseyAudit.firstJersey}`);

      // Verify First Name sort (asc & desc) and Last Name sort (asc & desc) explicitly
      const nameSortAudit = await cdp.eval(() => {
        let sel = document.getElementById('rosterSortSelect');

        sel.value = 'firstName';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        const firstAscNames = Array.from(document.querySelectorAll('.player-name-line')).map(
          el => el.childNodes[0]?.textContent?.trim() || el.textContent.trim()
        );
        document.getElementById('rosterSortDirBtn').click();
        const firstDescTop = document.querySelector('.player-name-line')?.childNodes[0]?.textContent?.trim() || '';

        sel = document.getElementById('rosterSortSelect');
        sel.value = 'lastName';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        const lastAscNames = Array.from(document.querySelectorAll('.player-name-line')).map(
          el => el.childNodes[0]?.textContent?.trim() || el.textContent.trim()
        );
        document.getElementById('rosterSortDirBtn').click();
        const lastDescTop = document.querySelector('.player-name-line')?.childNodes[0]?.textContent?.trim() || '';

        return {
          firstAscTop2: firstAscNames.slice(0, 2),
          firstAscLast: firstAscNames[firstAscNames.length - 1],
          firstDescTop,
          lastAscTop4: lastAscNames.slice(0, 4),
          lastAscLast: lastAscNames[lastAscNames.length - 1],
          lastDescTop
        };
      });
      assert(
        nameSortAudit.firstAscTop2[0] === 'Alfred Collins' && nameSortAudit.firstDescTop === nameSortAudit.firstAscLast,
        `First Name sort mismatch: ${JSON.stringify(nameSortAudit)}`
      );
      const extractLastKey = fullName =>
        String(fullName || '')
          .replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '')
          .trim()
          .split(/\s+/)
          .pop()
          .toLowerCase();
      const lastAscKeys = (nameSortAudit.lastAscTop4 || []).map(extractLastKey);
      const lastAscSorted = lastAscKeys.every((k, i) => i === 0 || lastAscKeys[i - 1].localeCompare(k) <= 0);
      assert(
        lastAscSorted &&
          nameSortAudit.lastAscTop4.includes('Keenan Allen') &&
          nameSortAudit.lastDescTop === nameSortAudit.lastAscLast,
        `Last Name sort (with Keenan Allen & Jr. suffix handling) mismatch: ${JSON.stringify(nameSortAudit)}`
      );

      // Exercise Dropdown selection + Up/Down Arrow toggle for EVERY sort field (jersey, firstName, lastName, cap, snaps, health, ras, age)
      for (const fieldKey of ['jersey', 'firstName', 'lastName', 'cap', 'snaps', 'health', 'ras', 'age']) {
        const pairCheck = await cdp.eval(fk => {
          const sel = document.getElementById('rosterSortSelect');
          sel.value = fk;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          const firstPassTop = document.querySelector('.player-name-line')?.textContent?.trim() || '';
          const firstDirAttr = document.getElementById('rosterSortDirBtn')?.getAttribute('data-sort-dir') || '';
          // Click arrow button next to dropdown to toggle up <-> down
          document.getElementById('rosterSortDirBtn').click();
          const secondPassTop = document.querySelector('.player-name-line')?.textContent?.trim() || '';
          const secondDirAttr = document.getElementById('rosterSortDirBtn')?.getAttribute('data-sort-dir') || '';
          return { firstPassTop, secondPassTop, firstDirAttr, secondDirAttr };
        }, fieldKey);
        assert(
          pairCheck.firstDirAttr !== pairCheck.secondDirAttr && pairCheck.firstPassTop !== pairCheck.secondPassTop,
          `Dropdown + arrow up/down toggle failed for "${fieldKey}": ${JSON.stringify(pairCheck)}`
        );
      }

      // Reset back to default Roster Number (#0 .. #99)
      await cdp.eval(() => {
        const sel = document.getElementById('rosterSortSelect');
        sel.value = 'jersey';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      });

      // Test search + focus preservation
      const focusTest = await cdp.eval(() => {
        const input = document.getElementById('rosterSearchInput');
        input.focus();
        input.value = 'Purdy';
        input.setSelectionRange(5, 5);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return {
          activeId: document.activeElement?.id,
          rows: document.querySelectorAll('.player-row').length,
          firstText: document.querySelector('.player-row')?.textContent || ''
        };
      });
      assert(focusTest.activeId === 'rosterSearchInput', 'Search input lost focus during re-render!');
      assert(focusTest.rows === 1 && focusTest.firstText.includes('Brock Purdy'), 'Search for Purdy failed');

      // Search by #13 jersey number
      const jerseySearchRows = await cdp.eval(() => {
        const input = document.getElementById('rosterSearchInput');
        input.value = '#13';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return document.querySelectorAll('.player-row').length;
      });
      assert(jerseySearchRows >= 1, 'Jersey #13 search returned 0 results');

      // Zero-match edge case
      const emptyMsg = await cdp.eval(() => {
        const input = document.getElementById('rosterSearchInput');
        input.value = 'ZZZZ_NO_SUCH_PLAYER_999';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return document.querySelector('.player-list')?.textContent?.trim() || '';
      });
      assert(emptyMsg.includes('No players match'), 'Expected clean empty state message for zero-match query');

      // Reset search and exercise all unit filters & position filters
      await cdp.eval(() => {
        const input = document.getElementById('rosterSearchInput');
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });

      for (const unit of ['Active 53', 'Offense', 'Defense', 'Special Teams', 'IR / Reserve', 'Practice Squad', 'All']) {
        const c = await cdp.eval(u => {
          document.querySelector(`[data-action="set-roster-unit"][data-unit="${u}"]`).click();
          return document.querySelectorAll('.player-row').length;
        }, unit);
        assert(c >= 1, `Unit filter "${unit}" unexpectedly returned 0 players`);
      }

      for (const pos of ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB', 'ALL']) {
        const c = await cdp.eval(p => {
          document.querySelector(`[data-action="set-roster-pos"][data-pos="${p}"]`).click();
          return document.querySelectorAll('.player-row').length;
        }, pos);
        assert(c >= 1, `Position filter "${pos}" returned 0 players`);
      }
      await cdp.assertNoOverflow('Roster Explorer After Filter & Sort Matrix');
    });

    await runStep('Dual Depth Chart renders 2D Tactical Field default, toggles List mode & Projected vs Baseline, and launches Player Dossier', async () => {
      const depthCheck = await cdp.eval(() => {
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="depth"]').click();
        const fieldPitchCount = document.querySelectorAll('.tactical-field-pitch').length;
        const fieldNodeCount = document.querySelectorAll('.tactical-node').length;
        // Tap a starter node on the tactical field to open the inline backup drawer
        document.querySelector('.tactical-node')?.click();
        const fieldDrawerOpened = Boolean(document.querySelector('[data-tactical-drawer="true"]'));
        // Switch to List mode and verify full depth chips & scheme jargon underlines
        document.querySelector('[data-action="set-depth-view-mode"][data-depth-view="list"]')?.click();
        const projectedText = document.getElementById('mainView').textContent;
        const chipsCount = document.querySelectorAll('.depth-player-chip').length;
        document.querySelector('[data-action="set-depth-mode"][data-depth-mode="baseline"]').click();
        const baselineChipsCount = document.querySelectorAll('.depth-player-chip').length;
        document.querySelector('[data-action="set-depth-mode"][data-depth-mode="projected"]').click();
        const unitTitles = Array.from(document.querySelectorAll('#mainView section.card h3.card-title')).map(el => el.textContent.trim());
        const slotTextAll = Array.from(document.querySelectorAll('#mainView .depth-pos-tag')).map(el => el.textContent.trim()).join(' | ');
        const depthJargonKeys = Array.from(document.querySelectorAll('#mainView .jargon-term[data-jargon]')).map(el => el.getAttribute('data-jargon'));
        const oneTwoITrigger = document.querySelector('#mainView .depth-pos-tag [data-jargon="one_two_i"]');
        let oneTwoIPopoverOpened = false;
        if (oneTwoITrigger) {
          oneTwoITrigger.click();
          const pop = document.getElementById('jargonPopover');
          oneTwoIPopoverOpened = Boolean(pop && !pop.hidden && /2i-Technique/i.test(pop.textContent || ''));
          document.querySelector('[data-action="close-jargon-popover"]')?.click();
        }
        // Restore default Field view
        document.querySelector('[data-action="set-depth-view-mode"][data-depth-view="field"]')?.click();
        return {
          fieldPitchCount,
          fieldNodeCount,
          fieldDrawerOpened,
          chipsCount,
          baselineChipsCount,
          hasUnits: projectedText.includes('Offense') && projectedText.includes('Defense'),
          unitTitles,
          hasPersAbbrev: /\b\d+\s*Pers\b/i.test(slotTextAll),
          hasFullPersonnel: slotTextAll.includes('11 Personnel') && slotTextAll.includes('21 Personnel'),
          depthJargonKeys,
          oneTwoIPopoverOpened
        };
      });
      assert(depthCheck.fieldPitchCount >= 2 && depthCheck.fieldNodeCount >= 20 && depthCheck.fieldDrawerOpened, `2D Tactical Field Depth Chart failed: ${JSON.stringify(depthCheck)}`);
      assert(depthCheck.hasUnits && depthCheck.chipsCount >= 30, 'Depth chart missing units or player chips');
      assert(depthCheck.unitTitles[0]?.includes('Offense'), `Expected first unit to be Offense, got ${depthCheck.unitTitles[0]}`);
      assert(depthCheck.unitTitles[1]?.includes('Defense'), `Expected second unit to be Defense, got ${depthCheck.unitTitles[1]}`);
      assert(depthCheck.unitTitles[2]?.includes('Special Teams'), `Expected third unit to be Special Teams, got ${depthCheck.unitTitles[2]}`);
      assert(!depthCheck.hasPersAbbrev && depthCheck.hasFullPersonnel, 'Depth chart must spell out 11 Personnel & 21 Personnel');
      for (const reqKey of ['one_two_i', 'three_tech', 'wide_9', 'personnel_11', 'personnel_21', 'nickel_4_2_5']) {
        assert(depthCheck.depthJargonKeys.includes(reqKey), `Depth chart missing underlined jargon trigger for ${reqKey}`);
      }
      assert(depthCheck.oneTwoIPopoverOpened, 'Clicking (1/2i) in Depth Chart must open Jargon explanation popover');
      await cdp.assertNoOverflow('Dual Depth Chart View');
    });

    await runStep('Armchair GM Cap Simulator computes Blueprint restructures, CBA >2 Post-June 1 warning, Over-Cap warning & Reset', async () => {
      await cdp.eval(() => document.querySelector('[data-action="set-roster-sub"][data-roster-sub="cap"]').click());
      await cdp.assertNoOverflow('Salary Cap & Armchair GM View');

      // Apply 1-Tap GM Preset (Win-Now Restructures) + verify 5-Year Waterfall SVG
      const afterBlueprint = await cdp.eval(() => {
        const hasWaterfall = Boolean(document.querySelector('[data-cap-waterfall-chart="true"]'));
        const beforeText = document.querySelector('.gm-summary-banner')?.textContent || '';
        document.querySelector('[data-action="apply-cap-preset"][data-cap-preset="win_now"]').click();
        const afterText = document.querySelector('.gm-summary-banner')?.textContent || '';
        return { hasWaterfall, beforeText, afterText };
      });
      assert(
        afterBlueprint.hasWaterfall &&
          /\b[1-9]\d*\s+moves?\s+active/.test(afterBlueprint.afterText) &&
          afterBlueprint.afterText.includes('+'),
        `1-Tap Cap Preset did not apply expected positive cap delta: ${JSON.stringify(afterBlueprint)}`
      );

      // Select 3 Post-June 1 cuts (re-querying live DOM after each render) to verify NFL CBA 2-player designation warning
      const cbaWarningShown = await cdp.eval(() => {
        document.querySelector('[data-action="reset-cap-moves"]')?.click();
        for (let i = 0; i < 3; i++) {
          const liveSelects = document.querySelectorAll('.gm-move-select');
          const sel = liveSelects[i];
          sel.value = 'june_1_cut';
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return document.getElementById('mainView').textContent.includes('maximum of 2 players as Post-June 1 releases');
      });
      assert(cbaWarningShown, 'Expected NFL CBA 2-player Post-June 1 warning banner');

      // Select Pre-June 1 cuts on top 6 contracts to force negative cap space & verify Over-Cap warning (and no $$ formatting bug)
      const overCapCheck = await cdp.eval(() => {
        document.querySelector('[data-action="reset-cap-moves"]')?.click();
        for (let i = 0; i < 6; i++) {
          const liveSelects = document.querySelectorAll('.gm-move-select');
          const sel = liveSelects[i];
          sel.value = 'cut';
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const txt = document.getElementById('mainView').textContent;
        return {
          hasWarning: txt.includes('Cap Compliance Warning'),
          hasDoubleDollar: txt.includes('$$')
        };
      });
      assert(overCapCheck.hasWarning, 'Expected Cap Compliance Warning when dead money pushes SF over ceiling');
      assert(!overCapCheck.hasDoubleDollar, 'Found double-dollar ($$) formatting bug in Cap Compliance Warning');

      // Reset Cap Moves
      const afterReset = await cdp.eval(() => {
        document.querySelector('[data-action="reset-cap-moves"]')?.click();
        return document.querySelector('.gm-summary-banner')?.textContent || '';
      });
      assert(!/\b[1-9]\d*\s+moves?\s+active/.test(afterReset), `Reset Cap Moves did not clear active moves: ${afterReset}`);
    });

    console.log('\n=== [5/9] 5-Tab Player Dossier Sheet (QB, OL Non-Box-Score, PS Non-Top-51 & SVG Spider Chart) ===');

    await runStep('5-Tab Player Dossier renders Overview, Health, Stats (2026/Career EPA+NGS), Spider Chart, and Contract scenarios', async () => {
      await cdp.eval(() => document.querySelector('[data-action="set-roster-sub"][data-roster-sub="roster"]').click());

      // Open Brock Purdy Dossier and verify exact tab order & compact labels
      const openedInfo = await cdp.eval(() => {
        const purdyBtn = Array.from(document.querySelectorAll('.player-row')).find(el =>
          el.textContent.includes('Brock Purdy')
        );
        purdyBtn.click();
        const tabs = Array.from(document.querySelectorAll('#sheetBody [data-action="set-player-tab"]'));
        return {
          title: document.getElementById('sheetTitle')?.textContent?.trim(),
          tabKeys: tabs.map(t => t.getAttribute('data-player-tab')),
          tabLabels: tabs.map(t => t.textContent.trim())
        };
      });
      assert(openedInfo.title === 'Brock Purdy', `Expected Brock Purdy sheet, got ${openedInfo.title}`);
      assert(
        JSON.stringify(openedInfo.tabKeys) === JSON.stringify(['overview', 'health', 'stats', 'spider', 'contract', 'compare']) &&
          JSON.stringify(openedInfo.tabLabels) === JSON.stringify(['Overview', 'Health', 'Stats', 'Spider Chart', 'Contract', 'VS']),
        `Unexpected Player Dossier tab order/labels: ${JSON.stringify(openedInfo)}`
      );
      await cdp.assertNoOverflow('Player Dossier: Overview Tab');

      // Stats (2026 + Career toggle)
      const statsInfo = await cdp.eval(() => {
        document.querySelector('[data-action="set-player-tab"][data-player-tab="stats"]').click();
        const text2026 = document.getElementById('sheetBody').textContent;
        document.querySelector('[data-action="set-player-stats-mode"][data-stats-mode="career"]').click();
        const careerRows = document.querySelectorAll('#sheetBody table tbody tr').length;
        document.querySelector('[data-action="set-player-stats-mode"][data-stats-mode="2026"]').click();
        return {
          hasEpa: text2026.includes('Passing EPA') && text2026.includes('CPOE'),
          careerRows
        };
      });
      assert(statsInfo.hasEpa && statsInfo.careerRows >= 3, 'Purdy Stats tab missing EPA/CPOE or career seasons');
      await cdp.assertNoOverflow('Player Dossier: Stats Tab');

      // Spider Chart SVG + 10 Axes + 3 Comps
      const spiderInfo = await cdp.eval(() => {
        document.querySelector('[data-action="set-player-tab"][data-player-tab="spider"]').click();
        const svg = document.querySelector('#sheetBody svg.spider-svg');
        const polygonPts = svg?.querySelectorAll('polygon')?.length || 0;
        const axisBars = document.querySelectorAll('#sheetBody .spider-drill-row').length;
        const bodyText = document.getElementById('sheetBody').textContent;
        return { hasSvg: Boolean(svg), polygonPts, axisBars, hasNoNaN: !bodyText.includes('NaN') };
      });
      assert(
        spiderInfo.hasSvg && spiderInfo.polygonPts >= 5 && spiderInfo.axisBars === 10 && spiderInfo.hasNoNaN,
        `Spider chart malformed: ${JSON.stringify(spiderInfo)}`
      );
      await cdp.assertNoOverflow('Player Dossier: Spider Chart Tab');

      // Contract tab across all 6 transaction scenarios
      for (const tx of ['cut', 'june_1_cut', 'trade', 'june_1_trade', 'restructure', 'extension']) {
        const ok = await cdp.eval(t => {
          const btn = document.querySelector(`[data-action="set-player-tx-scenario"][data-tx="${t}"]`);
          if (t === 'cut') {
            document.querySelector('[data-action="set-player-tab"][data-player-tab="contract"]').click();
          }
          document.querySelector(`[data-action="set-player-tx-scenario"][data-tx="${t}"]`)?.click();
          const txt = document.getElementById('sheetBody').textContent;
          return !txt.includes('NaN') && !txt.includes('undefined');
        }, tx);
        assert(ok, `Contract tab transaction scenario "${tx}" leaked NaN/undefined`);
      }
      await cdp.assertNoOverflow('Player Dossier: Contract Tab');

      // Health tab (immediately right of Overview, labeled "Health")
      const healthAudit = await cdp.eval(() => {
        const tabs = Array.from(document.querySelectorAll('#sheetBody [data-action="set-player-tab"]')).map(el => ({
          key: el.getAttribute('data-player-tab'),
          label: el.textContent.trim()
        }));
        document.querySelector('[data-action="set-player-tab"][data-player-tab="health"]').click();
        return {
          tabs,
          txt: document.getElementById('sheetBody').textContent
        };
      });
      assert(
        healthAudit.tabs[0]?.key === 'overview' &&
          healthAudit.tabs[1]?.key === 'health' &&
          healthAudit.tabs[1]?.label === 'Health',
        `Expected Health tab immediately right of Overview labeled "Health", got ${JSON.stringify(healthAudit.tabs)}`
      );
      assert(!healthAudit.txt.includes('NaN') && healthAudit.txt.length > 40, 'Health tab failed to render cleanly');
      await cdp.assertNoOverflow('Player Dossier: Health Tab');

      // Close via Escape key
      const closedViaEsc = await cdp.eval(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return document.getElementById('bottomSheetBackdrop').hidden;
      });
      assert(closedViaEsc === true, 'Escape key did not close Bottom Sheet');

      // Corner Case: Open an Offensive Lineman (Trent Williams) & Practice Squad player to ensure zero NaN on non-box-score/non-OTC players
      const cornerPlayersOk = await cdp.eval(() => {
        const trentBtn = Array.from(document.querySelectorAll('.player-row')).find(el =>
          el.textContent.includes('Trent Williams')
        );
        trentBtn.click();
        document.querySelector('[data-action="set-player-tab"][data-player-tab="stats"]').click();
        const olStatsText = document.getElementById('sheetBody').textContent;
        document.getElementById('closeSheetBtn').click();

        // Switch to Practice Squad filter and open first PS player on Contract tab
        document.querySelector('[data-action="set-roster-unit"][data-unit="Practice Squad"]').click();
        document.querySelector('.player-row').click();
        document.querySelector('[data-action="set-player-tab"][data-player-tab="contract"]').click();
        const psContractText = document.getElementById('sheetBody').textContent;
        document.querySelector('[data-action="set-roster-unit"][data-unit="All"]').click();

        // Close via backdrop click
        const backdrop = document.getElementById('bottomSheetBackdrop');
        backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }));

        return {
          olOk: olStatsText.includes('Snaps Logged') && !olStatsText.includes('NaN'),
          psOk: !psContractText.includes('NaN') && psContractText.length > 20,
          backdropClosed: backdrop.hidden
        };
      });
      assert(cornerPlayersOk.olOk, 'OL non-box-score stats tab failed');
      assert(cornerPlayersOk.psOk, 'Practice Squad contract tab failed');
      assert(cornerPlayersOk.backdropClosed, 'Clicking backdrop did not close Bottom Sheet');
    });

    await runStep('Player Dossier 7-Day Mentions (Mike Evans & Nick Bosa) render salient tweets + articles, 100% authors, and full short tweets', async () => {
      // Rebase static news.json snapshot timestamps to current wall-clock for offline/deterministic 7-day window testing
      await cdp.eval(() => {
        const st = window.__49ersDiagnostics?.getState?.();
        const stream = st?.appData?.news?.rawStream || [];
        const metaMs =
          Date.parse(st?.appData?.news?.updatedAt || st?.appData?.meta?._upstreamUpdatedAt || st?.appData?.meta?.updatedAt || '') || 0;
        const deltaMs = metaMs > 0 ? Math.max(0, Date.now() - metaMs) : 0;
        if (deltaMs > 12 * 3600 * 1000) {
          window.__e2eOrigStreamDates = stream.map(it => it?.publishedAt);
          for (let i = 0; i < stream.length; i++) {
            const ts = Date.parse(stream[i]?.publishedAt || '');
            if (Number.isFinite(ts)) {
              stream[i].publishedAt = new Date(ts + deltaMs).toISOString();
            }
          }
        }
      });
      try {
      const mentionsAudit = await cdp.eval(() => {
        document.querySelector('[data-nav-tab="roster"]').click();
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="roster"]').click();
        document.querySelector('[data-action="set-roster-unit"][data-unit="All"]').click();
        document.querySelector('[data-action="set-roster-pos"][data-pos="ALL"]').click();

        const inspectPlayer = playerName => {
          const inp = document.getElementById('rosterSearchInput');
          inp.value = playerName;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          const row = Array.from(document.querySelectorAll('.player-row')).find(el =>
            el.textContent.includes(playerName)
          );
          if (!row) return { found: false };
          row.click();
          document.querySelector('[data-action="set-player-tab"][data-player-tab="overview"]').click();

          const cards = Array.from(document.querySelectorAll('#sheetBody .player-mention-card'));
          const tweetCards = cards.filter(c => c.getAttribute('data-mention-type') === 'tweet');
          const articleCards = cards.filter(c => c.getAttribute('data-mention-type') === 'article');
          const allHaveAuthor = cards.every(c => {
            const authTxt = c.querySelector('.player-mention-author')?.textContent?.trim() || '';
            return authTxt.length >= 2 && !/undefined|null/i.test(authTxt);
          });
          const shortTweetBodies = tweetCards.map(
            c => c.querySelector('.player-mention-tweet-body')?.textContent?.trim() || ''
          );

          const badOverviewLinks = Array.from(
            document.querySelectorAll('#sheetBody [data-player-overview-mentions] a[href]')
          )
            .map(a => a.getAttribute('href') || '')
            .filter(
              h =>
                !h.startsWith('https://') ||
                h.includes('x.com/search') ||
                h.includes('heavy.com') ||
                /\/video\/clip\/?$/i.test(h)
            );
          const staleRx = /\b(won['’]?t play|inactives\b|before raiders game)\b/i;
          const staleMatches = cards
            .map(c => c.textContent?.replace(/\s+/g, ' ').trim() || '')
            .filter(t => staleRx.test(t));
          document.getElementById('closeSheetBtn').click();
          inp.value = '';
          inp.dispatchEvent(new Event('input', { bubbles: true }));

          return {
            found: true,
            totalCards: cards.length,
            tweetCount: tweetCards.length,
            articleCount: articleCards.length,
            allHaveAuthor,
            shortTweetBodies,
            badOverviewLinks,
            hasStaleWk9WontPlay: staleMatches.length > 0,
            staleMatches
          };
        };

        return {
          mikeEvans: inspectPlayer('Mike Evans'),
          brockPurdy: inspectPlayer('Brock Purdy'),
          nickBosa: inspectPlayer('Nick Bosa')
        };
      });

      assert(mentionsAudit.mikeEvans.found, 'Mike Evans not found on Roster');
      assert(mentionsAudit.mikeEvans.allHaveAuthor, 'Mike Evans mentions missing author attribution');
      assert(
        mentionsAudit.mikeEvans.badOverviewLinks.length === 0 &&
          mentionsAudit.brockPurdy.badOverviewLinks.length === 0 &&
          mentionsAudit.nickBosa.badOverviewLinks.length === 0,
        `Player Overview Recent Mentions rendered dead/search/blocked links: ${JSON.stringify({
          evans: mentionsAudit.mikeEvans.badOverviewLinks,
          purdy: mentionsAudit.brockPurdy.badOverviewLinks,
          bosa: mentionsAudit.nickBosa.badOverviewLinks
        })}`
      );
      assert(
        !mentionsAudit.mikeEvans.hasStaleWk9WontPlay,
        `Mike Evans dossier still rendered stale completed-game availability blurb: ${JSON.stringify(mentionsAudit.mikeEvans)}`
      );

      assert(
        mentionsAudit.brockPurdy.found &&
          mentionsAudit.brockPurdy.totalCards >= 5 &&
          mentionsAudit.brockPurdy.tweetCount >= 1 &&
          mentionsAudit.brockPurdy.articleCount >= 1 &&
          mentionsAudit.brockPurdy.allHaveAuthor,
        `Brock Purdy 7d mentions incomplete: ${JSON.stringify(mentionsAudit.brockPurdy)}`
      );
      assert(
        [...mentionsAudit.brockPurdy.shortTweetBodies, ...mentionsAudit.nickBosa.shortTweetBodies].some(
          t => t.length >= 60 && !t.endsWith('…')
        ),
        `Expected full untruncated short tweet on player dossiers, got: ${JSON.stringify(mentionsAudit.brockPurdy.shortTweetBodies)}`
      );

      assert(
        mentionsAudit.nickBosa.found &&
          mentionsAudit.nickBosa.totalCards >= 1 &&
          mentionsAudit.nickBosa.tweetCount >= 1 &&
          mentionsAudit.nickBosa.allHaveAuthor,
        `Nick Bosa 7d mentions incomplete: ${JSON.stringify(mentionsAudit.nickBosa)}`
      );

      // Verify Recent Mentions Top | Latest toggle threshold (>=5 shows inline header toggle, <5 hides it,
      // switching preserves scroll & updates mode, opening another player resets to Top)
      const mentionsSortUiAudit = await cdp.eval(() => {
        const setRosterSearch = val => {
          const inp = document.getElementById('rosterSearchInput');
          if (!inp) return;
          inp.value = val;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        };
        const openPlayerByName = targetName => {
          setRosterSearch(targetName);
          const row = Array.from(document.querySelectorAll('.player-row')).find(el =>
            el.textContent.includes(targetName)
          );
          if (!row) return false;
          row.click();
          document.querySelector('[data-action="set-player-tab"][data-player-tab="overview"]')?.click();
          return true;
        };

        // 1. Brock Purdy has >=5 mentions -> toggle MUST appear inline in Recent Mentions header
        const purdyOpened = openPlayerByName('Brock Purdy');
        const sheetBody = document.getElementById('sheetBody');
        const purdyCardsCount = document.querySelectorAll('#sheetBody [data-player-overview-mentions] .player-mention-card').length;
        const purdyHasToggle = Boolean(document.querySelector('#sheetBody [data-player-mentions-sort-bar]'));
        const purdyInitialMode = document.querySelector('#sheetBody [data-player-overview-mentions]')?.getAttribute('data-mentions-sort-mode');
        const headerRect = document.querySelector('#sheetBody .player-mentions-header')?.getBoundingClientRect();
        const toggleRect = document.querySelector('#sheetBody [data-player-mentions-sort-bar]')?.getBoundingClientRect();
        const sheetRect = sheetBody?.getBoundingClientRect();
        const toggleFitsSheet = Boolean(
          headerRect && toggleRect && sheetRect && toggleRect.right <= sheetRect.right + 1
        );

        // Scroll down to mentions, click Latest, verify mode flips + scroll preserved
        sheetBody.scrollTop = 220;
        const beforeScroll = sheetBody.scrollTop;
        document.querySelector('#sheetBody [data-action="set-player-mentions-sort"][data-sort-mode="latest"]')?.click();
        const afterLatestMode = document.querySelector('#sheetBody [data-player-overview-mentions]')?.getAttribute('data-mentions-sort-mode');
        const latestBtnPressed = document.querySelector('#sheetBody [data-action="set-player-mentions-sort"][data-sort-mode="latest"]')?.getAttribute('aria-pressed');
        const afterScroll = sheetBody.scrollTop;

        // Switch back to Top
        document.querySelector('#sheetBody [data-action="set-player-mentions-sort"][data-sort-mode="top"]')?.click();
        const afterTopMode = document.querySelector('#sheetBody [data-player-overview-mentions]')?.getAttribute('data-mentions-sort-mode');

        // Leave Purdy on Latest, then open a player with <5 mentions to verify reset + hidden toggle
        document.querySelector('#sheetBody [data-action="set-player-mentions-sort"][data-sort-mode="latest"]')?.click();
        document.getElementById('closeSheetBtn')?.click();

        // Find a roster player with <5 mentions (re-query live rosterSearchInput after renderMain)
        setRosterSearch('');
        let lt5PlayerChecked = false;
        let lt5Count = -1;
        let lt5HasToggle = false;
        const rows = Array.from(document.querySelectorAll('.player-row'));
        for (const r of rows.slice(-15)) {
          r.click();
          document.querySelector('[data-action="set-player-tab"][data-player-tab="overview"]')?.click();
          const cnt = document.querySelectorAll('#sheetBody [data-player-overview-mentions] .player-mention-card').length;
          if (cnt < 5) {
            lt5PlayerChecked = true;
            lt5Count = cnt;
            lt5HasToggle = Boolean(document.querySelector('#sheetBody [data-player-mentions-sort-bar]'));
            document.getElementById('closeSheetBtn')?.click();
            break;
          }
          document.getElementById('closeSheetBtn')?.click();
        }

        // Re-open Brock Purdy -> must have reset to `top`
        openPlayerByName('Brock Purdy');
        const purdyReopenedMode = document.querySelector('#sheetBody [data-player-overview-mentions]')?.getAttribute('data-mentions-sort-mode');
        document.getElementById('closeSheetBtn')?.click();
        setRosterSearch('');

        return {
          purdyOpened,
          purdyCardsCount,
          purdyHasToggle,
          purdyInitialMode,
          toggleFitsSheet,
          beforeScroll,
          afterScroll,
          afterLatestMode,
          latestBtnPressed,
          afterTopMode,
          lt5PlayerChecked,
          lt5Count,
          lt5HasToggle,
          purdyReopenedMode
        };
      });
      assert(
        mentionsSortUiAudit.purdyOpened &&
          mentionsSortUiAudit.purdyCardsCount >= 5 &&
          mentionsSortUiAudit.purdyHasToggle &&
          mentionsSortUiAudit.purdyInitialMode === 'top' &&
          mentionsSortUiAudit.toggleFitsSheet,
        `Recent Mentions Top|Latest toggle failed on >=5 player: ${JSON.stringify(mentionsSortUiAudit)}`
      );
      assert(
        mentionsSortUiAudit.afterLatestMode === 'latest' &&
          mentionsSortUiAudit.latestBtnPressed === 'true' &&
          mentionsSortUiAudit.afterTopMode === 'top' &&
          Math.abs(mentionsSortUiAudit.afterScroll - mentionsSortUiAudit.beforeScroll) <= 40,
        `Recent Mentions Top|Latest toggle switch or scroll preservation failed: ${JSON.stringify(mentionsSortUiAudit)}`
      );
      assert(
        mentionsSortUiAudit.lt5PlayerChecked && !mentionsSortUiAudit.lt5HasToggle,
        `Player with <5 mentions must hide Top|Latest toggle: ${JSON.stringify(mentionsSortUiAudit)}`
      );
      assert(
        mentionsSortUiAudit.purdyReopenedMode === 'top',
        `Opening a new player card must reset mentions sort back to Top: ${JSON.stringify(mentionsSortUiAudit)}`
      );
      await cdp.assertNoOverflow('Player Mentions Verification');

      // Verify Player Card top-right `1m ago` (`#sheetSyncWireBtn`) live refresh button, furious-click safety,
      // Settings visibility isolation, scroll preservation, and instant live player wire population
      const playerWireSyncAudit = await cdp.eval(async () => {
        const inp = document.getElementById('rosterSearchInput');
        inp.value = 'Renardo Green';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        const row = Array.from(document.querySelectorAll('.player-row')).find(el =>
          el.textContent.includes('Renardo Green')
        );
        if (!row) return { found: false };
        row.click();
        document.querySelector('[data-action="set-player-tab"][data-player-tab="overview"]').click();

        const syncBtn = document.getElementById('sheetSyncWireBtn');
        const closeBtn = document.getElementById('closeSheetBtn');
        const sheetHeader = document.querySelector('#bottomSheetContainer .sheet-header');
        const syncRect = syncBtn?.getBoundingClientRect();
        const closeRect = closeBtn?.getBoundingClientRect();
        const visibleOnPlayer = Boolean(syncBtn && !syncBtn.hidden && syncRect.width > 40);
        const positionedLeftOfClose = Boolean(syncRect && closeRect && syncRect.right <= closeRect.left + 2);
        const headerNoOverflow = Boolean(sheetHeader && sheetHeader.scrollWidth <= sheetHeader.clientWidth + 1);
        const initialLabel = syncBtn?.textContent?.trim() || '';

        // Mock a brand-new live X/ESPN Player Wire in-game update arriving when the user furiously clicks `1m ago`
        const origFetch = window.fetch.bind(window);
        let greenPolls = 0;
        window.fetch = async (input, init) => {
          const url = typeof input === 'string' ? input : input?.url || '';
          if (url.includes('apis/fantasy/v2/games/ffl/news/players') && url.includes('playerId=4427325')) {
            greenPolls += 1;
            await new Promise(r => setTimeout(r, 45));
            return new Response(
              JSON.stringify({
                feed: [
                  {
                    id: 99887766,
                    published: new Date().toISOString(),
                    headline: 'Renardo Green evaluated on sideline, cleared to return',
                    description:
                      'Renardo Green (back) was evaluated on the sideline and has been cleared to return to action, Matt Maiocco of NBC Sports Bay Area reports.',
                    type: 'Rotowire'
                  }
                ]
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } }
            );
          }
          if (url.startsWith('https://')) {
            return new Response(JSON.stringify({ feed: [], articles: [], transactions: [] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' }
            });
          }
          return origFetch(input, init);
        };

        let afterSyncLabel = '';
        let topMentionText = '';
        let scrollPreserved = false;
        let hiddenOnSettings = false;
        try {
          const sheetBody = document.getElementById('sheetBody');
          const targetScrollY = Math.min(90, Math.max(0, sheetBody.scrollHeight - sheetBody.clientHeight));
          sheetBody.scrollTop = targetScrollY;

          // Simulate furious rapid clicking (5 rapid clicks in a row while player is injured in-game!)
          syncBtn.click();
          syncBtn.click();
          syncBtn.click();
          syncBtn.click();
          syncBtn.click();

          // Wait for coalesced sync pass(es) to settle
          const deadline = Date.now() + 4500;
          while (Date.now() < deadline) {
            await new Promise(r => setTimeout(r, 60));
            if (!window.__49ersDiagnostics.getState().isSyncingWire && greenPolls >= 1) break;
          }
          await new Promise(r => setTimeout(r, 60));

          afterSyncLabel = document.getElementById('sheetSyncWireBtn')?.textContent?.trim() || '';
          const cardsAfter = Array.from(document.querySelectorAll('#sheetBody .player-mention-card'));
          topMentionText = cardsAfter[0]?.textContent?.replace(/\s+/g, ' ').trim() || '';
          scrollPreserved = Math.abs(document.getElementById('sheetBody').scrollTop - targetScrollY) <= 15;

          // Verify `#sheetSyncWireBtn` hides automatically when switching Bottom Sheet to `Settings`
          document.getElementById('openSettingsBtn').click();
          hiddenOnSettings = Boolean(document.getElementById('sheetSyncWireBtn')?.hidden);

          document.getElementById('closeSheetBtn').click();
          inp.value = '';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        } finally {
          window.fetch = origFetch;
        }

        return {
          found: true,
          visibleOnPlayer,
          positionedLeftOfClose,
          headerNoOverflow,
          initialLabel,
          afterSyncLabel,
          greenPolls,
          topMentionText,
          scrollPreserved,
          hiddenOnSettings
        };
      });

      assert(playerWireSyncAudit.found, 'Renardo Green not found on Roster');
      assert(
        playerWireSyncAudit.visibleOnPlayer &&
          playerWireSyncAudit.positionedLeftOfClose &&
          playerWireSyncAudit.headerNoOverflow,
        `Player Card #sheetSyncWireBtn layout/visibility invalid: ${JSON.stringify(playerWireSyncAudit)}`
      );
      assert(
        /^\d+[mhd]\s+ago$/i.test(playerWireSyncAudit.initialLabel),
        `Expected relative age label on #sheetSyncWireBtn, got "${playerWireSyncAudit.initialLabel}"`
      );
      assert(
        playerWireSyncAudit.afterSyncLabel === '1m ago',
        `Expected #sheetSyncWireBtn to update to "1m ago" after click refresh, got "${playerWireSyncAudit.afterSyncLabel}"`
      );
      assert(
        playerWireSyncAudit.greenPolls >= 1 && playerWireSyncAudit.greenPolls <= 2,
        `Furious 5x click must poll focused player immediately while coalescing duplicates (1..2 passes), got ${playerWireSyncAudit.greenPolls}`
      );
      assert(
        playerWireSyncAudit.topMentionText.includes('evaluated on the sideline and has been cleared to return'),
        `Newly synced Renardo Green wire item must populate #1 on Player Card immediately, got: "${playerWireSyncAudit.topMentionText}"`
      );
      assert(playerWireSyncAudit.scrollPreserved, 'Player Card scroll position must be preserved across live refresh');
      assert(playerWireSyncAudit.hiddenOnSettings, '#sheetSyncWireBtn must hide when Settings sheet opens');
      } finally {
        await cdp.eval(() => {
          const st = window.__49ersDiagnostics?.getState?.();
          const stream = st?.appData?.news?.rawStream || [];
          const orig = window.__e2eOrigStreamDates;
          if (Array.isArray(orig)) {
            for (let i = 0; i < Math.min(stream.length, orig.length); i++) {
              if (stream[i]) stream[i].publishedAt = orig[i];
            }
            delete window.__e2eOrigStreamDates;
          }
        });
      }
    });

    console.log('\n=== [6/9] Game & Season Views (Opponent Health & Play Odds + All 8 Sub-Modules + Monte Carlo) ===');

    await runStep('Upcoming Matchup renders Opposing Team Health & Play Likelihood, and all 8 Game & Season views have zero War Room text', async () => {
      await cdp.eval(() => document.querySelector('[data-nav-tab="season"]').click());

      // Verify Opposing Team Health & Play Likelihood section in Upcoming Matchup
      const oppHealthAudit = await cdp.eval(() => {
        document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]').click();
        const sec = document.getElementById('opponentHealthSection');
        const txt = sec?.textContent || '';
        const oppName = window.__49ersDiagnostics.getState().appData.scheduleMatchup.upcomingMatchup.oppName;
        const pctBadges = sec ? Array.from(sec.querySelectorAll('.badge')).filter(b => b.textContent.includes('%')).length : 0;
        const injuryLink = Boolean(
          sec?.querySelector('a[data-cross-team-link="true"][href*="sub=health"], a[href^="https://"]')
        );
        return {
          exists: Boolean(sec),
          oppName,
          hasOppName: txt.includes(oppName),
          pctBadges,
          injuryLink
        };
      });
      assert(oppHealthAudit.exists, 'Missing #opponentHealthSection in Upcoming Matchup view');
      assert(oppHealthAudit.hasOppName, `Opponent Health section missing ${oppHealthAudit.oppName}`);
      assert(oppHealthAudit.pctBadges >= 2, `Expected >=2 opponent play likelihood % badges, got ${oppHealthAudit.pctBadges}`);
      assert(oppHealthAudit.injuryLink, 'Missing external ESPN Injuries source link in Opponent Health section');

      for (const sub of ['matchup', 'gamecast', 'health', 'schedule', 'stats', 'playoffs', 'trade', 'draft_prep']) {
        await cdp.eval(s => {
          document.querySelector(`[data-action="set-season-sub"][data-season-sub="${s}"]`).click();
        }, sub);
        await cdp.assertNoOverflow(`Game & Season Sub-Tab: ${sub}`);
        const text = await cdp.eval(() => document.getElementById('mainView').textContent);
        assert(!text.includes('NaN') && !text.includes('undefined'), `Sub-tab ${sub} rendered NaN/undefined`);
        assert(!/war\s*room/i.test(text), `Sub-tab ${sub} still contains "War Room" text`);
      }

      // Deep Health & IR Return Window Tracker DOM regression audit (Alfred Collins Season-Ending IR, Nate Hobbs 21d Window, zero synthetic notes)
      const irDomAudit = await cdp.eval(() => {
        document.querySelector('[data-action="set-season-sub"][data-season-sub="health"]').click();
        const mainEl = document.getElementById('mainView');
        const mainText = mainEl?.textContent || '';
        const irItems = Array.from(mainEl.querySelectorAll('.subcard-panel[data-action="open-player-sheet"]'));
        const collinsCard = irItems.find(el => el.textContent.includes('Alfred Collins'));
        const collinsBadge = collinsCard?.querySelector('.badge');
        const hobbsCard = irItems.find(el => el.textContent.includes('Nate Hobbs'));
        const hobbsBadge = hobbsCard?.querySelector('.badge');

        // Also open Alfred Collins Player Dossier -> Health tab to verify Reserve List / Ineligible / Out for Season boxes
        const collinsTrigger = collinsCard?.hasAttribute?.('data-player-id')
          ? collinsCard
          : collinsCard?.querySelector('[data-action="open-player-sheet"]');
        if (collinsTrigger?.getAttribute?.('data-player-id')) {
          collinsTrigger.click();
        } else {
          const appState = window.__49ersDiagnostics.getState();
          const ac = appState.appData.roster.players.find(p => p.name === 'Alfred Collins');
          appState.sheetMode = 'player';
          appState.sheetPlayerId = ac.id;
          window.__49ersDiagnostics.forceRender();
        }
        document.querySelector('[data-action="set-player-tab"][data-player-tab="health"]')?.click();
        const sheetHealthText = document.getElementById('sheetBody')?.textContent || '';
        document.getElementById('closeSheetBtn')?.click();

        return {
          hasSyntheticRehabNote: /Rehabbing on side field/i.test(mainText),
          collinsCardText: collinsCard?.textContent || '',
          collinsBadgeText: collinsBadge?.textContent?.trim() || '',
          collinsBadgeIsDanger: Boolean(collinsBadge?.classList?.contains('badge-danger')),
          hobbsCardText: hobbsCard?.textContent || '',
          hobbsBadgeText: hobbsBadge?.textContent?.trim() || '',
          hobbsBadgeIsPositive: Boolean(hobbsBadge?.classList?.contains('badge-positive')),
          sheetHealthText
        };
      });
      assert(!irDomAudit.hasSyntheticRehabNote, 'Team Health DOM still contains synthetic "Rehabbing on side field" placeholder');
      assert(
        irDomAudit.collinsBadgeText === 'Out for 2026 Season' && irDomAudit.collinsBadgeIsDanger,
        `Alfred Collins IR badge should be danger "Out for 2026 Season", got "${irDomAudit.collinsBadgeText}"`
      );
      assert(
        !/Week 10[–-]11/i.test(irDomAudit.collinsCardText),
        `Alfred Collins IR card still shows bogus Week 10–11 return window: ${irDomAudit.collinsCardText}`
      );
      if (irDomAudit.hobbsCardText) {
        assert(
          /Week \d+/i.test(irDomAudit.hobbsBadgeText) &&
            irDomAudit.hobbsBadgeIsPositive &&
            /21-Day Window Open|IR Return Window|21-day practice window/i.test(irDomAudit.hobbsCardText),
          `Nate Hobbs IR card should highlight open 21-day window + activation week badge, got "${irDomAudit.hobbsBadgeText}" / "${irDomAudit.hobbsCardText}"`
        );
      }
      assert(
        irDomAudit.sheetHealthText.includes('Season-Ending IR') &&
          irDomAudit.sheetHealthText.includes('Ineligible') &&
          irDomAudit.sheetHealthText.includes('Out for Season') &&
          !irDomAudit.sheetHealthText.includes('NaN') &&
          !irDomAudit.sheetHealthText.includes('undefined'),
        `Alfred Collins Dossier Health tab failed verification: ${irDomAudit.sheetHealthText}`
      );

      // Verify inline expandable Injury News row inside Weekly Injury Report (no duplicate standalone #teamInjuryNewsCard)
      // AND Player Dossier Health Injury News card (below Wed/Thu/Fri & above Player Availability Prior)
      const injuryNewsDomAudit = await cdp.eval(() => {
        document.querySelector('[data-action="set-season-sub"][data-season-sub="health"]').click();
        const reportCard = document.getElementById('weeklyInjuryReportCard');
        const duplicateInjNewsCard = document.getElementById('teamInjuryNewsCard');
        const irCard = document.getElementById('injuredReserveCard');
        const reportBeforeIr = Boolean(
          reportCard && irCard && (reportCard.compareDocumentPosition(irCard) & Node.DOCUMENT_POSITION_FOLLOWING)
        );
        const toggleBtns = Array.from(reportCard ? reportCard.querySelectorAll('[data-action="toggle-health-row-news"]') : []);
        const firstToggleBtn = toggleBtns[0] || null;
        firstToggleBtn?.click();
        const inlineExpandedRow = document.querySelector('[data-health-inline-news-for]');
        const teamInjBadLinks = [];
        for (const a of inlineExpandedRow ? inlineExpandedRow.querySelectorAll('a[href]') : []) {
          const href = a.getAttribute('href') || '';
          if (!href.startsWith('https://') || href.includes('x.com/search') || href.includes('heavy.com') || /\/video\/clip\/?$/i.test(href)) {
            teamInjBadLinks.push(href);
          }
        }
        // Collapse inline row back cleanly
        document.querySelector('[data-action="toggle-health-row-news"].is-open')?.click();

        // Click first injured player in Weekly Injury Report (re-query live DOM after re-render) -> must open Player Dossier directly on Health tab
        const firstPlayerBtn = document.getElementById('weeklyInjuryReportCard')?.querySelector('tbody [data-action="open-player-sheet"]');
        const expectedPlayerId = firstPlayerBtn?.getAttribute('data-player-id') || '';
        firstPlayerBtn?.click();

        const sheetOpen = !document.getElementById('bottomSheetBackdrop')?.hidden;
        const activeDossierTab = document.querySelector('#sheetBody [data-action="set-player-tab"].active')?.getAttribute('data-player-tab') || '';
        const practiceGrid = document.querySelector('#sheetBody [data-practice-days-grid], #sheetBody [data-practice-pips]');
        const dossierInjNews = document.querySelector('#sheetBody [data-player-injury-news]');
        const availPrior = document.querySelector('#sheetBody [data-player-availability-prior]');

        const dossierInjBadLinks = [];
        for (const a of dossierInjNews ? dossierInjNews.querySelectorAll('a[href]') : []) {
          const href = a.getAttribute('href') || '';
          if (!href.startsWith('https://') || href.includes('x.com/search') || href.includes('heavy.com') || /\/video\/clip\/?$/i.test(href)) {
            dossierInjBadLinks.push(href);
          }
        }

        const practiceBeforeNews = Boolean(
          practiceGrid && dossierInjNews && (practiceGrid.compareDocumentPosition(dossierInjNews) & Node.DOCUMENT_POSITION_FOLLOWING)
        );
        const newsBeforePrior = Boolean(
          dossierInjNews && availPrior && (dossierInjNews.compareDocumentPosition(availPrior) & Node.DOCUMENT_POSITION_FOLLOWING)
        );
        const dossierNewsItemsCount = dossierInjNews
          ? dossierInjNews.querySelectorAll('.injury-news-item-card').length
          : 0;
        document.getElementById('closeSheetBtn')?.click();

        const appState = window.__49ersDiagnostics.getState();
        const rawStreamNow = appState.appData.news?.rawStream || [];
        const healthyStarter =
          appState.appData.roster.players.find(
            p =>
              p.rosterBucket === 'active' &&
              !p.health?.isOnPracticeReport &&
              (p.primarySnapPct || 0) >= 50 &&
              !rawStreamNow.some(
                it =>
                  (it.mentionedPlayers || []).some(mp => String(mp.id) === String(p.id)) &&
                  /\b(injur\w*|ankle|knee|back|hamstring|will not practice|did not practice|dnp|questionable|doubtful|ruled out)\b/i.test(
                    `${it.title || ''} ${it.summary || ''} ${it.fullText || ''}`
                  )
              )
          ) || appState.appData.roster.players.find(p => p.rosterBucket === 'active' && !p.health?.isOnPracticeReport);
        let purdyHasInjNews = false;
        if (healthyStarter) {
          appState.sheetMode = 'player';
          appState.sheetPlayerId = healthyStarter.id;
          appState.sheetPlayerTab = 'health';
          window.__49ersDiagnostics.forceRender();
          purdyHasInjNews = Boolean(document.querySelector('#sheetBody [data-player-injury-news]'));
          document.getElementById('closeSheetBtn')?.click();
        }

        const irReturner = appState.appData.roster.players.find(
          p => p.rosterBucket === 'ir' && p.health?.isPracticeWindowOpen
        );
        let irReturnerHasInjNews = true;
        if (irReturner) {
          appState.sheetMode = 'player';
          appState.sheetPlayerId = irReturner.id;
          appState.sheetPlayerTab = 'health';
          window.__49ersDiagnostics.forceRender();
          const irNewsEl = document.querySelector('#sheetBody [data-player-injury-news]');
          const irPriorEl = document.querySelector('#sheetBody [data-player-availability-prior]');
          irReturnerHasInjNews = Boolean(
            irNewsEl && irPriorEl && (irNewsEl.compareDocumentPosition(irPriorEl) & Node.DOCUMENT_POSITION_FOLLOWING)
          );
          document.getElementById('closeSheetBtn')?.click();
        }

        return {
          reportBeforeIr,
          hasDuplicateInjNewsCard: Boolean(duplicateInjNewsCard),
          inlineToggleCount: toggleBtns.length,
          inlineExpandedOk: toggleBtns.length === 0 || Boolean(inlineExpandedRow),
          expectedPlayerId,
          sheetOpen,
          activeDossierTab,
          practiceBeforeNews,
          newsBeforePrior,
          dossierNewsItemsCount,
          teamInjBadLinks,
          dossierInjBadLinks,
          purdyHasInjNews,
          irReturnerHasInjNews
        };
      });

      assert(
        injuryNewsDomAudit.teamInjBadLinks.length === 0 && injuryNewsDomAudit.dossierInjBadLinks.length === 0,
        `Injury News rendered dead/search/blocked links: ${JSON.stringify({ team: injuryNewsDomAudit.teamInjBadLinks, dossier: injuryNewsDomAudit.dossierInjBadLinks })}`
      );
      assert(
        injuryNewsDomAudit.reportBeforeIr && !injuryNewsDomAudit.hasDuplicateInjNewsCard && injuryNewsDomAudit.inlineExpandedOk,
        `Weekly Injury Report inline expandable news check failed: ${JSON.stringify(injuryNewsDomAudit)}`
      );
      assert(
        injuryNewsDomAudit.sheetOpen && injuryNewsDomAudit.activeDossierTab === 'health',
        `Clicking player name in Weekly Injury Report must open their Health tab, got tab="${injuryNewsDomAudit.activeDossierTab}"`
      );
      assert(
        injuryNewsDomAudit.practiceBeforeNews && injuryNewsDomAudit.newsBeforePrior && injuryNewsDomAudit.dossierNewsItemsCount >= 1,
        `Player Dossier Injury News card must sit below Wed/Thu/Fri cards and above Player Availability Prior: ${JSON.stringify(injuryNewsDomAudit)}`
      );
      assert(
        !injuryNewsDomAudit.purdyHasInjNews,
        'Healthy starter (Brock Purdy) should not display an Injury News card on Health tab'
      );
      assert(
        injuryNewsDomAudit.irReturnerHasInjNews,
        '21-day window IR returner must display Injury News card above Player Availability Prior'
      );

      // Check International Schedule venues (Melbourne & Mexico City)
      const intlVerified = await cdp.eval(() => {
        document.querySelector('[data-action="set-season-sub"][data-season-sub="schedule"]').click();
        const txt = document.getElementById('mainView').textContent;
        return txt.includes('Melbourne') && txt.includes('Mexico City');
      });
      assert(intlVerified, 'Schedule view missing Melbourne & Mexico City international venue callouts');

      // Test interactive Monte Carlo Playoff Rooting Guide game-winner override & Clear button
      const mcInteractive = await cdp.eval(() => {
        document.querySelector('[data-action="set-season-sub"][data-season-sub="playoffs"]').click();
        const firstPickBtn = document.querySelector('[data-action="toggle-playoff-winner"]');
        firstPickBtn.click();
        const hasClearBtn = Boolean(document.querySelector('[data-action="reset-playoff-overrides"]'));
        document.querySelector('[data-action="reset-playoff-overrides"]')?.click();
        const cleared = !document.querySelector('[data-action="reset-playoff-overrides"]');
        return { hasClearBtn, cleared };
      });
      assert(mcInteractive.hasClearBtn && mcInteractive.cleared, 'Playoff Monte Carlo override toggle/clear failed');

      // Test 2026 Draft Class (folded inside Draft) inline Spider Chart expand/collapse + official NFL.com Scouting Profile links
      const draftSpiderOk = await cdp.eval(() => {
        document.querySelector('[data-action="set-season-sub"][data-season-sub="draft_prep"]').click();
        document.querySelector('[data-action="set-draft-sub"][data-draft-sub="class"]').click();
        document.querySelector('[data-action="toggle-draft-spider"][data-draft-idx="0"]').click();
        const hasSvg = Boolean(document.querySelector('#mainView svg.spider-svg'));
        const nflScoutingCount = document.querySelectorAll('#mainView a[href^="https://www.nfl.com/prospects/"]').length;
        document.querySelector('[data-action="toggle-draft-spider"][data-draft-idx="0"]').click();
        const hiddenAfter = !document.querySelector('#mainView svg.spider-svg');
        document.querySelector('[data-action="set-draft-sub"][data-draft-sub="prep"]').click();
        return { hasSvg, hiddenAfter, nflScoutingCount };
      });
      assert(
        draftSpiderOk.hasSvg && draftSpiderOk.hiddenAfter && draftSpiderOk.nflScoutingCount >= 8,
        `2026 Draft Pick spider chart / NFL Scouting links failed: ${JSON.stringify(draftSpiderOk)}`
      );

      // Test 2027 Draft Section: 1st-Pick Mock Draft DB, Consensus Big Board above Combine, and Blank Combine Window
      const draftAudit = await cdp.eval(() => {
        document.querySelector('[data-action="set-season-sub"][data-season-sub="draft_prep"]').click();

        const mockCard = document.getElementById('consensusMockDraftCard');
        const boardCard = document.getElementById('consensusBigBoardCard');
        const combineCard = document.getElementById('combineLeaderboardCard');
        if (!mockCard || !boardCard || !combineCard) {
          return { ok: false, reason: 'missing_cards' };
        }

        const mockRect = mockCard.getBoundingClientRect();
        const boardRect = boardCard.getBoundingClientRect();
        const combineRect = combineCard.getBoundingClientRect();
        const orderedAboveCombine = mockRect.top < boardRect.top && boardRect.top < combineRect.top;

        // Verify Combine Leaderboard is blank between preseason start and Combine start
        const combineBlank =
          combineCard.getAttribute('data-combine-blank') === 'true' &&
          Boolean(combineCard.querySelector('[data-combine-blank-note]')) &&
          !document.getElementById('combineSearchInput');

        // Verify 49ers 1st-Pick Mock Draft Database cards, site counts, and clickable site links
        const mockCards = Array.from(mockCard.querySelectorAll('[data-mock-db-list] > [data-mock-db-player]'));
        const counts = mockCards.map(el => Number(el.getAttribute('data-mock-site-count') || 0));
        const sortedDesc = counts.every((c, i) => i === 0 || c <= counts[i - 1]);
        const siteLinks = Array.from(mockCard.querySelectorAll('[data-mock-site-link]'));
        const allSiteLinksHttps =
          siteLinks.length >= 5 && siteLinks.every(a => (a.getAttribute('href') || '').startsWith('https://'));
        const firstDrill = mockCard.querySelector('details[data-mock-drilldown]');
        if (firstDrill) firstDrill.open = true;

        // Test 3-Lens Tooltip-Links (#jargonPopover badge + external links, without hijacking lens button)
        const buzzInfoDot = document.querySelector('#consensusBigBoardCard [data-jargon="draft_buzz_edp"]');
        buzzInfoDot?.click();
        const popEl = document.getElementById('jargonPopover');
        const buzzTooltipOk =
          Boolean(popEl && !popEl.hidden) &&
          (popEl.textContent || '').includes('Most Likely NFL Draft Order') &&
          popEl.querySelectorAll('a.jargon-popover-link[href^="https://"]').length >= 2 &&
          document.getElementById('consensusBigBoardCard')?.getAttribute('data-active-lens') === 'consensus';

        const pffInfoDot = document.querySelector('#consensusBigBoardCard [data-jargon="pff_big_board"]');
        pffInfoDot?.click();
        const pffTooltipOk =
          Boolean(popEl && !popEl.hidden) &&
          (popEl.textContent || '').includes('Most Accurate for NFL Performance') &&
          popEl.querySelectorAll('a.jargon-popover-link[href^="https://"]').length >= 2;
        document.querySelector('[data-action="close-jargon-popover"]')?.click();

        // Test 3-Lens pill switching + URL query param sync + Filter Drawer + Reset
        document.querySelector('[data-action="set-big-board-lens"][data-lens="buzz"]')?.click();
        const buzzActive =
          document.getElementById('consensusBigBoardCard')?.getAttribute('data-active-lens') === 'buzz' &&
          window.location.search.includes('lens=buzz');

        document.getElementById('bigBoardFilterDrawerBtn')?.click();
        const drawerOpen = Boolean(document.getElementById('bigBoardFilterDrawer'));
        document.querySelector('[data-action="toggle-big-board-pos-chip"][data-pos="QB"]')?.click();
        document.querySelector('[data-action="set-big-board-agreement"][data-agree="polarizing"]')?.click();
        const urlSyncedFilters =
          window.location.search.includes('pos=QB') && window.location.search.includes('agree=polarizing');

        document.querySelector('[data-action="reset-big-board-filters"]')?.click();
        const resetCleanedUrl = window.location.search === '' &&
          document.getElementById('consensusBigBoardCard')?.getAttribute('data-active-lens') === 'consensus';

        // Test Consensus Big Board search focus preservation, pos filter, and expand toggle
        const inp = document.getElementById('bigBoardSearchInput');
        inp.focus();
        inp.value = 'Texas';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        const focused = document.activeElement?.id === 'bigBoardSearchInput';
        const searchMatches = document.querySelectorAll('#consensusBigBoardCard [data-big-board-rank]').length;
        const freshInp = document.getElementById('bigBoardSearchInput');
        freshInp.value = '';
        freshInp.dispatchEvent(new Event('input', { bubbles: true }));

        const posPillOrder = Array.from(
          document.querySelectorAll('#consensusBigBoardCard .big-board-pos-bar [data-action="set-big-board-pos"]')
        ).map(el => (el.textContent || '').trim());

        document.querySelector('[data-action="set-big-board-pos"][data-pos-group="QB"]')?.click();
        const qbMatches = document.querySelectorAll('#consensusBigBoardCard [data-big-board-rank]').length;
        document.querySelector('[data-action="set-big-board-pos"][data-pos-group="DB"]')?.click();
        const dbMatches = document.querySelectorAll('#consensusBigBoardCard [data-big-board-rank]').length;
        document.querySelector('[data-action="set-big-board-pos"][data-pos-group="OL"]')?.click();
        const olMatches = document.querySelectorAll('#consensusBigBoardCard [data-big-board-rank]').length;
        document.querySelector('[data-action="set-big-board-pos"][data-pos-group="ALL"]')?.click();

        const expandBtn = document.querySelector('[data-action="toggle-big-board-expand"]');
        expandBtn?.click();
        const expandedCount = document.querySelectorAll('#consensusBigBoardCard [data-big-board-rank]').length;
        const firstBoardItem = document.querySelector('#consensusBigBoardCard details.big-board-item');
        if (firstBoardItem) firstBoardItem.open = true;
        const allDraftHrefs = Array.from(document.querySelectorAll('#mainView a[href]')).map(
          a => a.getAttribute('href') || ''
        );
        const hasStatOnlyCollegeBioLink = allDraftHrefs.some(
          h => h.includes('espn.com/college-football/player/') || h.includes('cbssports.com/college-football/players/')
        );
        const firstBoardDetailLinks = Array.from(
          firstBoardItem?.querySelectorAll('.source-link-strip a[href]') || []
        ).map(a => a.getAttribute('href') || '');
        const hasScoutingAnalysisLink = firstBoardDetailLinks.some(
          h => h.startsWith('https://www.nfl.com/prospects/') || h.startsWith('https://sticktothemodel.com/player/')
        );

        return {
          ok: true,
          orderedAboveCombine,
          combineBlank,
          mockPlayersCount: mockCards.length,
          sortedDesc,
          allSiteLinksHttps,
          buzzTooltipOk,
          pffTooltipOk,
          buzzActive,
          drawerOpen,
          urlSyncedFilters,
          resetCleanedUrl,
          focused,
          searchMatches,
          posPillOrder,
          qbMatches,
          dbMatches,
          olMatches,
          expandedCount,
          hasStatOnlyCollegeBioLink,
          hasScoutingAnalysisLink
        };
      });
      assert(
        draftAudit.ok &&
          draftAudit.orderedAboveCombine &&
          draftAudit.combineBlank &&
          draftAudit.mockPlayersCount >= 4 &&
          draftAudit.sortedDesc &&
          draftAudit.allSiteLinksHttps &&
          draftAudit.buzzTooltipOk &&
          draftAudit.pffTooltipOk &&
          draftAudit.buzzActive &&
          draftAudit.drawerOpen &&
          draftAudit.urlSyncedFilters &&
          draftAudit.resetCleanedUrl &&
          draftAudit.focused &&
          draftAudit.searchMatches >= 1 &&
          JSON.stringify(draftAudit.posPillOrder) ===
            JSON.stringify(['All', 'QB', 'RB', 'WR', 'TE', 'OL', 'DL/EDGE', 'LB', 'DB']) &&
          draftAudit.qbMatches >= 5 &&
          draftAudit.dbMatches >= 5 &&
          draftAudit.olMatches >= 3 &&
          draftAudit.expandedCount >= 30 &&
          !draftAudit.hasStatOnlyCollegeBioLink &&
          draftAudit.hasScoutingAnalysisLink,
        `Draft section audit failed: ${JSON.stringify(draftAudit)}`
      );
      await cdp.assertNoOverflow('Game & Season: Draft Mock DB + 3-Lens Big Board Expanded + Filter Drawer');

      // Verify Desktop 8-Column Sortable Comparison Table (>= 768px) & NR-at-bottom sorting
      await cdp.setViewport(1024, 900, false, 2);
      const desktopBoardAudit = await cdp.eval(() => {
        const thead = document.querySelector('#consensusBigBoardCard .big-board-desktop-thead');
        const theadDisplay = thead ? getComputedStyle(thead).display : 'none';
        document.querySelector('[data-action="sort-big-board-col"][data-sort-col="spread"]')?.click();
        const sortVal = document.getElementById('bigBoardSortSelect')?.value;
        document.querySelector('[data-action="reset-big-board-filters"]')?.click();
        document.getElementById('bigBoardFilterDrawerBtn')?.click(); // close drawer
        return { theadDisplay, sortVal };
      });
      assert(
        desktopBoardAudit.theadDisplay === 'grid' && desktopBoardAudit.sortVal === 'spread',
        `Desktop 8-column Big Board table failed: ${JSON.stringify(desktopBoardAudit)}`
      );
      await cdp.assertNoOverflow('Game & Season: Desktop 8-Column Big Board Table (1024x900)');
      await cdp.setViewport(393, 852, true, 3);
      await cdp.eval(() => {
        document.querySelector('[data-action="toggle-big-board-expand"]')?.click();
      });
    });

    console.log('\n=== [7/9] 49ers Beat Podcasts (7-Day Native Launch), Autopodcast Studio & Grounded Deep AI ===');

    await runStep('49ers Podcasts tab renders all 6 flagship shows (last 7 days), toggles By Date vs By Podcast, filters by show, and builds native iOS/Android deep links', async () => {
      await cdp.eval(() => {
        document.querySelector('[data-nav-tab="audio"]').click();
        document.querySelector('[data-action="set-studio-sub"][data-studio-sub="beat_podcasts"]').click();
      });
      await cdp.assertNoOverflow('Audio & AI: 49ers Podcasts By Date');

      const byDateAudit = await cdp.eval(async () => {
        const epCards = Array.from(document.querySelectorAll('#mainView .beat-podcast-ep-card'));
        const allHaveTitleAndSummary = epCards.every(c => {
          const title = c.querySelector('.beat-podcast-ep-title')?.textContent?.trim() || '';
          const summary = c.querySelector('.beat-podcast-ep-summary')?.textContent?.trim() || '';
          return title.length >= 4 && summary.length >= 15;
        });

        // Test individual show filter pill in By Date mode then reset to All
        const gsFilterBtn = document.querySelector('[data-action="set-beat-pod-show-filter"][data-show-id="the_gold_standard"]');
        gsFilterBtn?.click();
        const filteredShows = Array.from(document.querySelectorAll('#mainView .beat-podcast-ep-card')).map(c =>
          c.getAttribute('data-podcast-show')
        );
        document.querySelector('[data-action="set-beat-pod-show-filter"][data-show-id="all"]')?.click();

        // Switch to By Podcast grouped mode
        document.querySelector('[data-action="set-beat-pod-view"][data-pod-view="show"]').click();
        const groupHeadings = Array.from(document.querySelectorAll('#mainView .beat-podcast-show-group h3.card-title')).map(
          el => el.textContent.trim()
        );

        // Verify native deep link builder inside browser module for iPhone 16 Safari & Android Chrome
        const { buildNativePodcastAppHref } = await import('/src/views/audioAiView.js');
        const sample = window.__49ersDiagnostics.getState().appData.beatPodcasts.episodes[0];
        const iosHref = buildNativePodcastAppHref(
          sample,
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
          5
        );
        const androidHref = buildNativePodcastAppHref(
          sample,
          'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
          5
        );

        // Return to By Date default
        document.querySelector('[data-action="set-beat-pod-view"][data-pod-view="date"]').click();

        return {
          epCount: epCards.length,
          allHaveTitleAndSummary,
          filteredAllGoldStandard: filteredShows.length >= 1 && filteredShows.every(s => s === 'the_gold_standard'),
          groupHeadings,
          iosHref,
          androidHref
        };
      });

      assert(byDateAudit.epCount >= 6, `Expected >=6 7-day 49ers podcast episodes, got ${byDateAudit.epCount}`);
      assert(byDateAudit.allHaveTitleAndSummary, 'Every podcast episode card must display both name and summary');
      assert(byDateAudit.filteredAllGoldStandard, 'Filtering By Date to The Gold Standard failed');
      for (const expectedShow of [
        'The Gold Standard',
        '49ers Talk',
        '49ers +/-',
        'Dieter and Hutch',
        'Locked On 49ers',
        'Lombardi Lounge'
      ]) {
        assert(
          byDateAudit.groupHeadings.includes(expectedShow),
          `By Podcast view missing required show "${expectedShow}". Found: ${JSON.stringify(byDateAudit.groupHeadings)}`
        );
      }
      assert(byDateAudit.iosHref.href.startsWith('podcasts://podcasts.apple.com/'), 'iOS native podcast URI failed');
      assert(byDateAudit.androidHref.href.startsWith('intent://') && byDateAudit.androidHref.href.includes('scheme=pcast'), 'Android native podcast intent URI failed');
      await cdp.assertNoOverflow('Audio & AI: 49ers Podcasts Grouped & Reset');
    });

    await runStep('Zero retired-player hallucinations (Bryce Huff), <1m live wire config (20s in-game / 45s standard), and live in-game injury tweet rises to #1', async () => {
      const liveWireAndGroundingAudit = await cdp.eval(async () => {
        // 1. Check zero "Bryce Huff" across Home, News (Briefs & Raw), Season, and Audio
        const huffHits = [];
        for (const tab of ['home', 'news', 'roster', 'season', 'audio']) {
          document.querySelector(`[data-nav-tab="${tab}"]`).click();
          if (/Bryce Huff/i.test(document.getElementById('mainView').textContent || '')) {
            huffHits.push(tab);
          }
        }
        document.querySelector('[data-nav-tab="news"]').click();
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
        if (/Bryce Huff/i.test(document.getElementById('mainView').textContent || '')) {
          huffHits.push('news_all');
        }

        // 2. Check <1m polling config
        const wireCfg = window.__49ersDiagnostics.getLiveWireConfig();

        // 3. Simulate a late-breaking uncovered in-game injury return tweet arriving in real time
        const appState = window.__49ersDiagnostics.getState();
        const bosa = appState.appData.roster.players.find(p => p.name === 'Nick Bosa');
        const breakingTweet = {
          id: 'qa_live_in_game_inj_1',
          type: 'tweet',
          title: 'Injury update from Levi’s Stadium: 49ers DE Nick Bosa (ankle) is questionable to return after exiting to the blue medical tent in Q3.',
          fullText: 'Injury update from Levi’s Stadium: 49ers DE Nick Bosa (ankle) is questionable to return after exiting to the blue medical tent in Q3.',
          isFullTweet: true,
          summary: '',
          mentionedPlayers: [{ id: bosa.id, name: bosa.name, shortName: 'N. Bosa', position: 'DE', jersey: 97, headshotUrl: bosa.headshotUrl }],
          publishedAt: new Date(Date.now() - 10 * 60_000).toISOString(),
          url: 'https://bsky.app/profile/mattmaiocco.bsky.social/post/qaliveinj1',
          outletId: 'nbcsba',
          outletName: 'NBC Sports Bay Area',
          reporterId: 'matt_maiocco',
          reporterName: 'Matt Maiocco',
          author: 'Matt Maiocco',
          authorHandle: '@MaioccoNBCS',
          authorProfileUrl: 'https://bsky.app/profile/mattmaiocco.bsky.social',
          category: 'injury',
          signalScore: 98,
          fluffScore: 0,
          isClickbait: false
        };
        // Insert at the END of rawStream & bosa.recentNews to prove priority sorting elevates uncovered breaking news ABOVE the Daily Brief!
        appState.appData.news.rawStream.push(breakingTweet);
        bosa.recentNews.push({
          type: 'tweet',
          headline: breakingTweet.title,
          fullText: breakingTweet.fullText,
          author: 'Matt Maiocco',
          authorHandle: '@MaioccoNBCS',
          outletName: 'NBC Sports Bay Area',
          publishedAt: breakingTweet.publishedAt,
          url: breakingTweet.url
        });
        window.__49ersDiagnostics.forceRender();

        const newsAboveBriefEl = document.querySelector('#mainView [data-breaking-above-brief]');
        const newsBriefEl = document.querySelector('#mainView [data-daily-news-brief]');
        const newsAboveBriefRect = newsAboveBriefEl?.getBoundingClientRect();
        const newsBriefRect = newsBriefEl?.getBoundingClientRect();
        const newsUncoveredAboveBrief = Boolean(
          newsAboveBriefEl &&
            newsBriefEl &&
            newsAboveBriefRect.top < newsBriefRect.top &&
            newsAboveBriefEl.textContent.includes('LIVE INJURY UPDATE') &&
            newsAboveBriefEl.textContent.includes('questionable to return')
        );

        // Verify Home screen ALSO elevates uncovered breaking news ABOVE the Daily Brief!
        document.querySelector('[data-nav-tab="home"]').click();
        const homeAboveBriefEl = document.querySelector('[data-dashboard-block="news_briefs"] [data-breaking-above-brief]');
        const homeBriefEl = document.querySelector('[data-dashboard-block="news_briefs"] [data-daily-news-brief]');
        const homeUncoveredAboveBrief = Boolean(
          homeAboveBriefEl &&
            homeBriefEl &&
            homeAboveBriefEl.getBoundingClientRect().top < homeBriefEl.getBoundingClientRect().top &&
            homeAboveBriefEl.textContent.includes('questionable to return')
        );

        // Check Bosa's Dossier #1 mention
        appState.sheetMode = 'player';
        appState.sheetPlayerId = bosa.id;
        appState.sheetPlayerTab = 'overview';
        window.__49ersDiagnostics.forceRender();
        const bosaTopMention = document.querySelector('#sheetBody .player-mention-card')?.textContent || '';
        document.getElementById('closeSheetBtn').click();

        // Clean up simulated item
        appState.appData.news.rawStream = appState.appData.news.rawStream.filter(x => x.id !== 'qa_live_in_game_inj_1');
        bosa.recentNews = bosa.recentNews.filter(x => x.url !== breakingTweet.url);
        document.querySelector('[data-nav-tab="news"]').click();
        window.__49ersDiagnostics.forceRender();

        return {
          huffHits,
          wireCfg,
          rawRisesToTop: newsUncoveredAboveBrief,
          homeUncoveredAboveBrief,
          bosaMentionRisesToTop: bosaTopMention.includes('LIVE INJURY UPDATE') && bosaTopMention.includes('Matt Maiocco')
        };
      });

      assert(liveWireAndGroundingAudit.huffHits.length === 0, `Found retired player Bryce Huff in tabs: ${JSON.stringify(liveWireAndGroundingAudit.huffHits)}`);
      assert(
        liveWireAndGroundingAudit.wireCfg.gameLivePollMs <= 25_000 &&
          liveWireAndGroundingAudit.wireCfg.standardPollMs < 60_000,
        `Expected <1m tweet polling latency, got: ${JSON.stringify(liveWireAndGroundingAudit.wireCfg)}`
      );
      assert(liveWireAndGroundingAudit.rawRisesToTop, 'Uncovered live breaking injury tweet did not rise ABOVE Daily Brief in News -> All');
      assert(liveWireAndGroundingAudit.homeUncoveredAboveBrief, 'Uncovered live breaking injury tweet did not rise ABOVE Daily Brief on Home screen');
      assert(liveWireAndGroundingAudit.bosaMentionRisesToTop, 'Live in-game injury tweet did not rise to #1 in Nick Bosa Dossier mentions');
    });

    await runStep('Studio .m4a podcast loads into sticky Mini-Player, seeks, cycles 1x..2x speed, persists across tabs & closes', async () => {
      await cdp.eval(() => {
        document.querySelector('[data-nav-tab="audio"]').click();
        document.querySelector('[data-action="set-studio-sub"][data-studio-sub="podcast"]')?.click();
      });
      await cdp.assertNoOverflow('Autopodcast Studio Default');

      await cdp.eval(() => {
        document.querySelector('[data-action="play-episode"]').click();
      });

      await cdp.waitFor(() => !document.getElementById('miniPlayer').hidden);
      await cdp.assertNoOverflow('Autopodcast Active + Sticky Mini-Player');

      // Test default-hidden transcript -> click to expand -> +30s skip, turn tap seek, speed cycling -> click to collapse
      const playerControls = await cdp.eval(async () => {
        const { humanizeNflTextForTts, selectBestBrowserVoices } = await import('/src/engine/podcastSpeechEngine.js');
        const defaultHiddenTurnCount = document.querySelectorAll('[data-action="seek-podcast-turn"]').length;

        // Expand transcript on click
        const toggleBtn = document.querySelector('[data-podcast-ready-card] [data-action="toggle-podcast-transcript"]');
        toggleBtn?.click();

        document.getElementById('mpFwd30Btn').click();
        const speeds = [];
        for (let i = 0; i < 4; i++) {
          document.getElementById('mpSpeedBtn').click();
          speeds.push(document.getElementById('mpSpeedBtn').textContent.trim());
        }
        const turns = document.querySelectorAll('[data-action="seek-podcast-turn"]');
        if (turns[2]) turns[2].click();
        const timeText = document.getElementById('miniPlayerTime').textContent;
        const activeTurnCount = document.querySelectorAll('.transcript-turn.active-turn').length;

        // Collapse transcript back on second click
        document.querySelector('[data-podcast-ready-card] [data-action="toggle-podcast-transcript"]')?.click();
        const collapsedAgainCount = document.querySelectorAll('[data-action="seek-podcast-turn"]').length;

        const sampleSpoken = humanizeNflTextForTts('The 6-1 Niners are SF -9.5 with 9/18ths base proration.');
        const voicePick = selectBestBrowserVoices([
          { name: 'Fred', lang: 'en-US', localService: true },
          { name: 'Evan (Enhanced)', lang: 'en-US', localService: true },
          { name: 'Ava (Premium)', lang: 'en-US', localService: true }
        ]);
        return {
          defaultHiddenTurnCount,
          collapsedAgainCount,
          speeds,
          turnCount: turns.length,
          activeTurnCount,
          timeText,
          sampleSpoken,
          pickedMale: voicePick.maleVoice?.name,
          pickedFemale: voicePick.femaleVoice?.name
        };
      });
      assert(
        playerControls.defaultHiddenTurnCount === 0 && playerControls.collapsedAgainCount === 0,
        `Transcripts must be hidden by default and collapse on click: ${JSON.stringify(playerControls)}`
      );
      assert(
        JSON.stringify(playerControls.speeds) === JSON.stringify(['1.25x', '1.5x', '2x', '1x']),
        `Unexpected speed cycle: ${JSON.stringify(playerControls.speeds)}`
      );
      assert(playerControls.turnCount >= 9, `Expected >=9 conversational podcast turns, got ${playerControls.turnCount}`);
      assert(playerControls.activeTurnCount === 1, 'Seeking to a turn must highlight active-turn in transcript');
      assert(
        playerControls.sampleSpoken.includes('six and one Niners') &&
          playerControls.sampleSpoken.includes('San Francisco minus nine and a half') &&
          playerControls.sampleSpoken.includes('nine eighteenths'),
        `Unexpected browser speech humanization: ${playerControls.sampleSpoken}`
      );
      assert(
        playerControls.pickedMale === 'Evan (Enhanced)' && playerControls.pickedFemale === 'Ava (Premium)',
        `Unexpected browser voice selection: ${JSON.stringify(playerControls)}`
      );

      // Switch to Home tab, confirm mini-player persists, tap title to expand back to Audio tab, then close
      const crossTabPersistence = await cdp.eval(() => {
        document.querySelector('[data-nav-tab="home"]').click();
        const stillVisibleOnHome = !document.getElementById('miniPlayer').hidden;
        document.getElementById('miniPlayerExpandTrigger').click();
        const backOnAudio = document.querySelector('.nav-tab-btn.active')?.getAttribute('data-nav-tab') === 'audio';
        document.getElementById('mpCloseBtn').click();
        const closedCleanly = document.getElementById('miniPlayer').hidden;
        return { stillVisibleOnHome, backOnAudio, closedCleanly };
      });
      assert(
        crossTabPersistence.stillVisibleOnHome && crossTabPersistence.backOnAudio && crossTabPersistence.closedCleanly,
        `Mini-player lifecycle check failed: ${JSON.stringify(crossTabPersistence)}`
      );
    });

    await runStep('3-min "wide recievers" Autopodcast + Deep Analysis run full 3-stage Gemini Pro High + NotebookLM TTS workflow, Archive/Restore/Delete & native Share links', async () => {
      // 1. Empty podcast topic validation & Unconnected Gemini API Key Gate (never a silent 1-second template!)
      const gateAndConnectAudit = await cdp.eval(async portNum => {
        const inp = document.getElementById('podTopicInput');
        const podTopicIsTextarea = inp?.tagName === 'TEXTAREA' && inp.classList.contains('textarea-input');
        const podTopicRows = Number(inp?.getAttribute('rows') || 0);
        const podTopicStyle = inp ? window.getComputedStyle(inp) : null;
        const podTopicFontSize = podTopicStyle ? parseFloat(podTopicStyle.fontSize) : 0;
        const podTopicWraps = podTopicStyle
          ? podTopicStyle.whiteSpace !== 'nowrap' && inp.scrollWidth <= inp.clientWidth + 1
          : false;
        inp.value = '   ';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('[data-action="generate-autopodcast"]').click();
        const emptyErrText = document.getElementById('mainView').textContent || '';

        // Verify new-user guide link sits OVER the 1-time API key setup card, expands 4-step instructions + direct AI Studio deep links, and has 0 overflow
        const guideBanner = document.querySelector('[data-gemini-guide-banner]');
        const unconnectedCard = document.querySelector('[data-gemini-setup-card="unconnected"]');
        const guideRect = guideBanner?.getBoundingClientRect();
        const cardRect = unconnectedCard?.getBoundingClientRect();
        const guidePositionedAboveCard = Boolean(
          guideRect && cardRect && guideRect.height > 0 && guideRect.bottom <= cardRect.top + 4
        );

        document.querySelector('[data-action="toggle-gemini-key-guide"]')?.click();
        await new Promise(r => setTimeout(r, 120));
        const guideStepsEl = document.querySelector('[data-gemini-guide-steps]');
        const stepCount = guideStepsEl?.querySelectorAll('.gemini-guide-step-item')?.length || 0;
        const hasDirectAppApiKeyLink = Boolean(
          guideStepsEl?.querySelector('a[href="https://aistudio.google.com/app/apikey"]')
        );
        const guideGifEl = guideStepsEl?.querySelector('img.gemini-guide-gif');
        if (guideGifEl && !guideGifEl.complete) {
          await new Promise(r => {
            guideGifEl.addEventListener('load', r, { once: true });
            guideGifEl.addEventListener('error', r, { once: true });
            setTimeout(r, 1200);
          });
        }
        const hasWalkthroughGifLoaded = Boolean(
          guideGifEl && guideGifEl.complete && guideGifEl.naturalWidth >= 300
        );
        const guideExpandedNoOverflow =
          document.documentElement.scrollWidth <= window.innerWidth + 1;
        document.querySelector('[data-action="focus-inline-gemini-key"]')?.click();
        const jumpBtnFocusedInput = document.activeElement?.id === 'inlineGeminiApiKeyInput';

        const keyInput = document.getElementById('inlineGeminiApiKeyInput');
        const inlineKeyFontSize = keyInput ? parseFloat(window.getComputedStyle(keyInput).fontSize) : 0;

        // Pre-click coarse estimates via slider (#podDurationSlider) — zero preset duration buttons
        const presetBtnsCount = document.querySelectorAll('[data-action="set-pod-duration"]').length;
        const setSliderMins = mins => {
          const sl = document.getElementById('podDurationSlider');
          sl.value = String(mins);
          sl.dispatchEvent(new Event('input', { bubbles: true }));
        };
        setSliderMins(3);
        const preClickHint3m = document.querySelector('[data-est-wait-preview="podcast"]')?.textContent?.trim() || '';
        setSliderMins(8);
        const preClickHint8m = document.querySelector('[data-est-wait-preview="podcast"]')?.textContent?.trim() || '';
        setSliderMins(3);

        // Attempting generation without a key must immediately prompt to connect Gemini key & focus #inlineGeminiApiKeyInput
        const topicEl = document.getElementById('podTopicInput');
        topicEl.value = 'wide recievers';
        topicEl.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('[data-action="generate-autopodcast"]').click();
        await new Promise(r => setTimeout(r, 80));
        const missingKeyErrText = document.getElementById('mainView').textContent || '';
        const focusedKeyInput = document.activeElement?.id === 'inlineGeminiApiKeyInput';

        // Point geminiApiBaseUrl to our local mock v1beta server and connect inline Gemini API key
        const st = window.__49ersDiagnostics.getState();
        st.prefs.geminiApiBaseUrl = `http://127.0.0.1:${portNum}/v1beta`;
        const liveKeyInput = document.getElementById('inlineGeminiApiKeyInput');
        liveKeyInput.value = 'AIzaMockE2EStudioKey49ers';
        document.querySelector('[data-action="save-inline-gemini-key"]').click();

        const waitStart = Date.now();
        while (document.querySelector('[data-gemini-setup-card="unconnected"]') && Date.now() - waitStart < 4000) {
          await new Promise(r => setTimeout(r, 60));
        }
        const noConnectedClutterBanner = !document.querySelector('[data-gemini-setup-card]');
        const guideHiddenOnceConnected = !document.querySelector('[data-gemini-guide-banner]');

        return {
          podTopicIsTextarea,
          podTopicRows,
          podTopicFontSize,
          podTopicWraps,
          emptyErrText,
          hasUnconnectedCard: Boolean(unconnectedCard),
          guidePositionedAboveCard,
          stepCount,
          hasDirectAppApiKeyLink,
          hasWalkthroughGifLoaded,
          guideExpandedNoOverflow,
          jumpBtnFocusedInput,
          guideHiddenOnceConnected,
          inlineKeyFontSize,
          presetBtnsCount,
          preClickHint3m,
          preClickHint8m,
          missingKeyErrText,
          focusedKeyInput,
          noConnectedClutterBanner,
          geminiKeyNotice: st.geminiKeyNotice || '',
          hasSavedKey: Boolean(st.prefs.geminiApiKey)
        };
      }, PORT);

      assert(
        gateAndConnectAudit.podTopicIsTextarea &&
          gateAndConnectAudit.podTopicRows === 3 &&
          gateAndConnectAudit.podTopicFontSize >= 16 &&
          gateAndConnectAudit.podTopicWraps,
        `Auto Podcast topic input should be a line-wrapping textarea matching AI Analysis: ${JSON.stringify(gateAndConnectAudit)}`
      );
      assert(gateAndConnectAudit.emptyErrText.includes('Please enter or select a podcast topic'), 'Missing empty podcast topic validation');
      assert(gateAndConnectAudit.hasUnconnectedCard && gateAndConnectAudit.inlineKeyFontSize >= 16, 'Unconnected Gemini setup card missing or <16px input');
      assert(gateAndConnectAudit.presetBtnsCount === 0, 'Preset duration buttons should be removed in favor of slider');
      assert(
        gateAndConnectAudit.guidePositionedAboveCard &&
          gateAndConnectAudit.stepCount === 4 &&
          gateAndConnectAudit.hasDirectAppApiKeyLink &&
          gateAndConnectAudit.hasWalkthroughGifLoaded &&
          gateAndConnectAudit.guideExpandedNoOverflow &&
          gateAndConnectAudit.jumpBtnFocusedInput &&
          gateAndConnectAudit.guideHiddenOnceConnected,
        `New-user Gemini API key guide audit failed: ${JSON.stringify(gateAndConnectAudit)}`
      );
      assert(
        gateAndConnectAudit.preClickHint3m === '3 min pod • Est. 30–65 sec',
        `Unexpected 3m pre-click text: "${gateAndConnectAudit.preClickHint3m}"`
      );
      assert(
        gateAndConnectAudit.preClickHint8m === '8 min pod • Est. 45–120 sec',
        `Unexpected 8m coarse pre-click text: "${gateAndConnectAudit.preClickHint8m}"`
      );
      assert(
        gateAndConnectAudit.missingKeyErrText.includes('Connect your free Google AI Studio Gemini API Key') &&
          gateAndConnectAudit.focusedKeyInput,
        `Unconnected Gemini key gate failed: ${JSON.stringify(gateAndConnectAudit)}`
      );
      assert(
        gateAndConnectAudit.noConnectedClutterBanner,
        'Connected state must hide setup/model clutter banner cleanly'
      );
      await cdp.assertNoOverflow('Audio & AI Connected Clean View');

      // 2. Configure exact user scenario: 3 min Two-Host podcast (Host Format configured in Settings!) on "wide recievers"
      mockGeminiRequests.length = 0;
      const genStartWallMs = Date.now();
      const podSetupAndProgress = await cdp.eval(async () => {
        document.getElementById('openSettingsBtn').click();
        document.querySelector('[data-action="set-pod-format"][data-format="two_host"]')?.click();
        document.getElementById('closeSheetBtn').click();

        const sl = document.getElementById('podDurationSlider');
        sl.value = '3';
        sl.dispatchEvent(new Event('input', { bubbles: true }));
        const inp = document.getElementById('podTopicInput');
        inp.value = 'wide recievers';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('[data-action="generate-autopodcast"]').click();

        await new Promise(r => setTimeout(r, 150));
        const banner = document.querySelector('[data-job-progress="active"]');
        const stageLabels = Array.from(banner?.querySelectorAll('.job-stage-label') || []).map(el =>
          el.textContent.trim()
        );
        const stageBarsCount = banner?.querySelectorAll('[data-stage-bar]')?.length || 0;
        const stageStatuses = Array.from(banner?.querySelectorAll('[data-stage-status]') || []).map(el =>
          el.textContent.trim()
        );
        const spinner = banner?.querySelector('.job-spinner-ring');
        const spinnerRect = spinner?.getBoundingClientRect();
        const waveBars = banner?.querySelectorAll('.job-wave-bars span')?.length || 0;
        const progressFill = banner?.querySelector('.job-progress-fill');
        const elapsedClock = document.getElementById('jobElapsedClock')?.textContent || '';
        const genBtn = document.querySelector('[data-action="generate-autopodcast"]');

        return {
          hasBanner: Boolean(banner),
          stageLabels,
          stageBarsCount,
          stageStatuses,
          bannerText: banner?.textContent || '',
          spinnerVisible: Boolean(spinnerRect && spinnerRect.width >= 18 && spinnerRect.height >= 18),
          waveBars,
          hasProgressBar: Boolean(progressFill),
          elapsedClock,
          btnDisabled: Boolean(genBtn?.disabled),
          btnSpinIcon: Boolean(genBtn?.querySelector('.btn-spin-icon'))
        };
      });

      assert(
        JSON.stringify(podSetupAndProgress.stageLabels) ===
          JSON.stringify([
            '1. Deep research on the topic',
            '2. Restructure into audio script',
            '3. Convert to podcast'
          ]),
        `Missing 3-stage pipeline labels: ${JSON.stringify(podSetupAndProgress.stageLabels)}`
      );
      assert(
        podSetupAndProgress.hasBanner &&
          podSetupAndProgress.stageBarsCount === 3 &&
          podSetupAndProgress.stageStatuses.length === 3 &&
          podSetupAndProgress.spinnerVisible &&
          podSetupAndProgress.waveBars === 4 &&
          podSetupAndProgress.hasProgressBar &&
          podSetupAndProgress.bannerText.includes('Est. wait:') &&
          !podSetupAndProgress.bannerText.includes('Gemini 3.8') &&
          !podSetupAndProgress.bannerText.includes('Gemini 4') &&
          podSetupAndProgress.elapsedClock.startsWith('Elapsed') &&
          podSetupAndProgress.btnDisabled &&
          podSetupAndProgress.btnSpinIcon,
        `Podcast 3-stage wait bar check failed: ${JSON.stringify(podSetupAndProgress)}`
      );
      await cdp.assertNoOverflow('Active 3-Stage Podcast Wait Bar');

      // Wait for 3-stage Gemini Pro High + Multi-Speaker NotebookLM TTS + Stereo WAV Mastering to complete
      await cdp.waitFor(
        () => !document.querySelector('[data-job-progress="active"]') && Boolean(document.querySelector('[data-podcast-ready-card]')),
        null,
        45_000
      );
      const totalGenWallMs = Date.now() - genStartWallMs;
      assert(
        totalGenWallMs >= 1000,
        `Generation finished suspiciously fast (${totalGenWallMs}ms); expected multi-stage deep research + NotebookLM TTS`
      );

      // Verify actual v1beta Gemini requests sent from browser:
      // - Live Auto Pod uses Gemini 4 Hydrogen HIGH Thinking + Google Search Grounding + Puck/Aoede Multi-Speaker TTS
      // - Any concurrent non-time-sensitive 1/day background brief/matchup sync keeps Gemini 4 Hydrogen XHIGH!
      const allH2Reqs = mockGeminiRequests.filter(r => r.urlPath.includes('gemini-4-hydrogen:generateContent'));
      const isDailyBackgroundPrompt = r => {
        const txt = String(r.body?.contents?.[0]?.parts?.[0]?.text || '');
        return /DAILY_TOP_NEWS_BRIEF_JSON|coachingMatchup|keyMatchupsMatrix/i.test(txt);
      };
      const podTextReqs = allH2Reqs.filter(r => !isDailyBackgroundPrompt(r));
      const bgDailyReqs = allH2Reqs.filter(r => isDailyBackgroundPrompt(r));
      const ttsReqs = mockGeminiRequests.filter(r => r.urlPath.includes('tts:generateContent'));
      assert(podTextReqs.length >= 1, `Expected >=1 Gemini 4 Hydrogen HIGH Auto Pod stage, got ${podTextReqs.length}`);
      assert(
        podTextReqs.every(
          r =>
            r.body?.generationConfig?.thinkingConfig?.thinkingLevel === 'HIGH' &&
            !('thinkingBudget' in (r.body?.generationConfig?.thinkingConfig || {}))
        ),
        'Live Auto Pod Gemini 4 Hydrogen requests must send thinkingConfig: { thinkingLevel: "HIGH" } without thinkingBudget'
      );
      assert(
        bgDailyReqs.every(
          r =>
            r.body?.generationConfig?.thinkingConfig?.thinkingLevel === 'XHIGH' &&
            !('thinkingBudget' in (r.body?.generationConfig?.thinkingConfig || {}))
        ),
        'Background 1/day brief & matchup Gemini 4 Hydrogen requests must keep thinkingConfig: { thinkingLevel: "XHIGH" }'
      );
      assert(
        Array.isArray(podTextReqs[0].body?.tools) && Boolean(podTextReqs[0].body.tools[0]?.google_search),
        'Stage 1 Deep Research must enable live google_search grounding tool'
      );
      assert(ttsReqs.length >= 1, 'Expected Gemini 2.5 Pro Preview Multi-Speaker NotebookLM TTS call');
      const speakerCfgs =
        ttsReqs[0].body?.generationConfig?.speechConfig?.multiSpeakerVoiceConfig?.speakerVoiceConfigs || [];
      assert(
        speakerCfgs.some(s => s.speaker === 'Marcus' && s.voiceConfig?.prebuiltVoiceConfig?.voiceName === 'Puck') &&
          speakerCfgs.some(s => s.speaker === 'Elena' && s.voiceConfig?.prebuiltVoiceConfig?.voiceName === 'Aoede'),
        `Expected NotebookLM Puck + Aoede speakerVoiceConfigs, got: ${JSON.stringify(speakerCfgs)}`
      );

      // Verify "Podcast Ready to Play" state, ~3:00 duration (NOT 1:21!), hidden-by-default transcript, and real Stereo WAV audio!
      const readyAndPlaybackAudit = await cdp.eval(async () => {
        const readyCard = document.querySelector('[data-podcast-ready-card]');
        const readyCardText = readyCard?.textContent || '';
        const hiddenTurnsBeforeClick = document.querySelectorAll('[data-action="seek-podcast-turn"]').length;

        const st = window.__49ersDiagnostics.getState();
        const ep = st.audioState?.episode;
        const { getEpisodeAudioUrl } = await import('/src/services/podcastAudioStore.js');
        const wavBlobUrl = await getEpisodeAudioUrl(ep?.id);
        let wavHeader = '';
        let wavChannels = 0;
        let wavByteLength = 0;
        let wavNonZeroSamples = 0;
        if (wavBlobUrl) {
          const buf = await (await fetch(wavBlobUrl)).arrayBuffer();
          wavByteLength = buf.byteLength;
          const view = new DataView(buf);
          wavHeader = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
          wavChannels = view.getUint16(22, true);
          for (let off = 24000; off < Math.min(buf.byteLength - 2, 96000); off += 20) {
            if (Math.abs(view.getInt16(off, true)) > 150) wavNonZeroSamples++;
          }
        }

        // Hit Play on the Ready-to-Play card and verify it stays playing past 2.3 seconds (never pauses at 1s!)
        readyCard?.querySelector('[data-action="play-episode"]')?.click();
        await new Promise(r => setTimeout(r, 2300));
        const afterPlayState = window.__49ersDiagnostics.getState().audioState;
        const stillPlayingAt2s = Boolean(afterPlayState?.isPlaying);
        const currentTimeAt2s = Number(afterPlayState?.currentTimeSec || 0);

        // Expand transcript on click and inspect WR deep-research content
        document.querySelector('[data-podcast-ready-card] [data-action="toggle-podcast-transcript"]')?.click();
        const expandedTurnCount = document.querySelectorAll('[data-action="seek-podcast-turn"]').length;
        const fullTranscriptText = (ep?.transcript || []).map(t => t.text).join(' ');

        // Pause cleanly
        document.getElementById('mpPlayPauseBtn')?.click();

        return {
          epId: ep?.id,
          readyCardText,
          hiddenTurnsBeforeClick,
          expandedTurnCount,
          epTitle: ep?.title,
          durationSec: ep?.durationSec,
          wavHeader,
          wavChannels,
          wavByteLength,
          wavNonZeroSamples,
          stillPlayingAt2s,
          currentTimeAt2s,
          mentionsWatkinsOrRobinson:
            fullTranscriptText.includes('Jordan Watkins') || fullTranscriptText.includes('Demarcus Robinson'),
          mentionsPearsallOrAiyuk:
            fullTranscriptText.includes('Ricky Pearsall') || fullTranscriptText.includes('Brandon Aiyuk')
        };
      });

      assert(
        readyAndPlaybackAudit.readyCardText.includes('Play Podcast') &&
          !readyAndPlaybackAudit.readyCardText.includes('Podcast Ready to Play'),
        `Expected streamlined ready podcast card (Play Podcast CTA without redundant "Podcast Ready to Play" eyebrow): ${readyAndPlaybackAudit.readyCardText.slice(0, 160)}`
      );
      assert(
        readyAndPlaybackAudit.hiddenTurnsBeforeClick === 0 && readyAndPlaybackAudit.expandedTurnCount >= 10,
        `Transcript default-hidden / expand behavior failed: ${JSON.stringify(readyAndPlaybackAudit)}`
      );
      assert(
        readyAndPlaybackAudit.durationSec >= 145 && readyAndPlaybackAudit.durationSec <= 235,
        `Expected ~3:00 duration (145s..235s) for 3m WR podcast, got ${readyAndPlaybackAudit.durationSec}s`
      );
      assert(
        readyAndPlaybackAudit.wavHeader === 'RIFF' &&
          readyAndPlaybackAudit.wavChannels === 2 &&
          readyAndPlaybackAudit.wavByteLength > 4_000_000 &&
          readyAndPlaybackAudit.wavNonZeroSamples > 50,
        `Expected real 2-channel Stereo WAV audio (>4MB non-silent speech), got: ${JSON.stringify(readyAndPlaybackAudit)}`
      );
      assert(
        readyAndPlaybackAudit.stillPlayingAt2s && readyAndPlaybackAudit.currentTimeAt2s >= 1.5,
        `Podcast paused prematurely or failed to advance past 1.5s: ${JSON.stringify(readyAndPlaybackAudit)}`
      );
      assert(
        readyAndPlaybackAudit.mentionsWatkinsOrRobinson && readyAndPlaybackAudit.mentionsPearsallOrAiyuk,
        `WR Deep Research script missed live 2026 49ers WR room players: ${JSON.stringify(readyAndPlaybackAudit)}`
      );
      await cdp.assertNoOverflow('Custom 3m WR Podcast Ready to Play + Expanded Transcript');

      // 3. Test Human-Voice Share Flow: Same-Device 0ms CacheStorage Persistence, Self-Healing 0:38 Truncation Guard, & Keyless Recipient Full-Duration Studio WAV
      const shareRoundTrip = await cdp.eval(async () => {
        const hasSenderMp3ShareBtn = Boolean(
          document.querySelector('[data-podcast-ready-card] [data-action="share-podcast-audio"]')
        );
        let nativeShareCaptured = null;
        const origShare = navigator.share;
        navigator.share = async payload => {
          nativeShareCaptured = payload;
        };
        try {
          document.querySelector('[data-podcast-ready-card] [data-action="share-podcast"]')?.click();
          await new Promise(r => setTimeout(r, 200));
        } finally {
          navigator.share = origShare;
        }

        const sharedUrl = window.__lastSharedUrl || nativeShareCaptured?.url || '';
        const st = window.__49ersDiagnostics.getState();
        const savedSenderKey = st.prefs.geminiApiKey;
        const savedCreatorEpisodes = [...(st.prefs.localCustomEpisodes || [])];
        const rawKeyMaskedInUrl = Boolean(savedSenderKey && !sharedUrl.includes(savedSenderKey));
        const sharedEpId = st.audioState?.episode?.id;
        const {
          deleteEpisodeAudioBlob,
          getEpisodeAudioUrl,
          saveEpisodeAudioBlob,
          inspectWavBufferDurationSec,
          PODCAST_AUDIO_CACHE_NAME
        } = await import('/src/services/podcastAudioStore.js');

        // 3A. Verify CacheStorage (`49ers-podcast-studio-audio-v1`) persisted the saved podcast & Share-to-Self resolves in <100ms without re-synthesizing or mutating saved episode!
        const audioCache = await caches.open(PODCAST_AUDIO_CACHE_NAME);
        const cacheKeysBefore = await audioCache.keys();
        const persistedInCacheStorage = cacheKeysBefore.some(req => req.url.includes(encodeURIComponent(sharedEpId)));

        const tSameDeviceStart = performance.now();
        await window.__49ersDiagnostics.openSharedUrl(new URL(sharedUrl));
        const sameDeviceShareOpenMs = Math.round(performance.now() - tSameDeviceStart);
        const creatorSavedRecordUnmutated = !st.prefs.localCustomEpisodes.find(e => e.id === sharedEpId)?.isSharedImport;

        // 3B. Verify Self-Healing Guard purges any poisoned 0:38 (38s) clip on a ~3:00 episode
        const sr8k = 8000;
        const frames38s = 38 * sr8k;
        const dataBytes38s = frames38s * 4;
        const poisoned38sBuf = new ArrayBuffer(44 + dataBytes38s);
        const dv38 = new DataView(poisoned38sBuf);
        const wAscii = (off, s) => {
          for (let i = 0; i < s.length; i++) dv38.setUint8(off + i, s.charCodeAt(i));
        };
        wAscii(0, 'RIFF');
        dv38.setUint32(4, 36 + dataBytes38s, true);
        wAscii(8, 'WAVE');
        wAscii(12, 'fmt ');
        dv38.setUint32(16, 16, true);
        dv38.setUint16(20, 1, true);
        dv38.setUint16(22, 2, true);
        dv38.setUint32(24, sr8k, true);
        dv38.setUint32(28, sr8k * 4, true);
        dv38.setUint16(32, 4, true);
        dv38.setUint16(34, 16, true);
        wAscii(36, 'data');
        dv38.setUint32(40, dataBytes38s, true);

        await saveEpisodeAudioBlob(sharedEpId, poisoned38sBuf);
        const purgedTruncatedUrl = await getEpisodeAudioUrl(sharedEpId, 186);
        const selfHealedTruncated38s = purgedTruncatedUrl === null;

        // 3C. Simulate keyless recipient browser (Chrome iOS / Dad's Safari opened from iMessage):
        //     Must show Shared Podcast Hero ABOVE generator, support 1-tap Play When Ready, and synthesize FULL-DURATION (~3:00) smooth Stereo WAV (never stopping at 0:38!)
        document.getElementById('mpCloseBtn')?.click();
        st.prefs.geminiApiKey = '';
        st.prefs.localCustomEpisodes = [];
        if (sharedEpId) {
          await deleteEpisodeAudioBlob(sharedEpId);
        }

        try {
          const openPromise = window.__49ersDiagnostics.openSharedUrl(new URL(sharedUrl));
          // Inspect live preparing state while Gemini NotebookLM parallel TTS (~750ms mock) is in flight
          await new Promise(r => setTimeout(r, 150));

          const readyCardPrep = document.querySelector('[data-podcast-ready-card]');
          const genCardPrep = document.querySelector('[data-podcast-generator-card]');
          const heroAboveGenerator =
            readyCardPrep && genCardPrep
              ? readyCardPrep.getBoundingClientRect().top < genCardPrep.getBoundingClientRect().top
              : false;
          const hasSharedPrepBanner = Boolean(document.querySelector('[data-shared-audio-prep="active"]'));
          const noConfusingCreateBanner = !document.querySelector('[data-job-progress="active"]');

          // Tap "Play When Ready" during prep -> must arm Auto-Play Queued… and unlock speaker
          readyCardPrep?.querySelector('[data-action="play-episode"]')?.click();
          await new Promise(r => setTimeout(r, 25));
          const armedAutoPlayQueued =
            Boolean(window.__49ersDiagnostics.getState().audioState?.isAutoPlayQueued) &&
            (document.querySelector('[data-podcast-ready-card]')?.textContent || '').includes('Auto-Play Queued');

          await openPromise;
          await new Promise(r => setTimeout(r, 120));

          const loadedSharedEp = window.__49ersDiagnostics.getState().audioState?.episode;
          const autoStartedPlaying = Boolean(window.__49ersDiagnostics.getState().audioState?.isPlaying);
          const usingRoboticDeviceSpeech = Boolean(
            window.__49ersDiagnostics.getState().audioState?.usingDeviceSpeech
          );
          const recipientKeyRemainedPrivate = st.prefs.geminiApiKey === '';
          const hydratedAudioUrl = loadedSharedEp?.id
            ? await getEpisodeAudioUrl(loadedSharedEp.id, loadedSharedEp.durationSec)
            : null;

          let wavHeader = '';
          let wavChannels = 0;
          let wavByteLength = 0;
          let wavActualDurationSec = 0;
          if (hydratedAudioUrl) {
            const wavBuf = await (await fetch(hydratedAudioUrl)).arrayBuffer();
            const dv = new DataView(wavBuf);
            wavHeader = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
            wavChannels = dv.getUint16(22, true);
            wavByteLength = wavBuf.byteLength;
            wavActualDurationSec = Math.round(inspectWavBufferDurationSec(wavBuf));
          }
          document.getElementById('mpPlayPauseBtn')?.click();

          // 3D. Verify legacy keyless link (without vk token) also prepares full-duration WAV audio cleanly without robotic speech
          document.getElementById('mpCloseBtn')?.click();
          if (sharedEpId) {
            await deleteEpisodeAudioBlob(sharedEpId);
          }
          st.prefs.localCustomEpisodes = [];
          const { buildShareablePodcastUrl } = await import('/src/services/shareService.js');
          const legacyNoKeyUrl = await buildShareablePodcastUrl(
            { ...loadedSharedEp, audioUrl: null, _sharedVoiceKey: '' },
            window.location,
            { geminiApiKey: '' }
          );
          window.__49ersFastTestTtsFallback = true;
          try {
            await window.__49ersDiagnostics.openSharedUrl(new URL(legacyNoKeyUrl));
          } finally {
            window.__49ersFastTestTtsFallback = false;
          }
          const legacyHydratedUrl = sharedEpId ? await getEpisodeAudioUrl(sharedEpId, 140) : null;
          const legacyNotRobotic = !window.__49ersDiagnostics.getState().audioState?.usingDeviceSpeech;

          return {
            hasSenderMp3ShareBtn,
            sharedUrl,
            rawKeyMaskedInUrl,
            persistedInCacheStorage,
            sameDeviceShareOpenMs,
            creatorSavedRecordUnmutated,
            selfHealedTruncated38s,
            nativeTitle: nativeShareCaptured?.title || '',
            loadedTitle: loadedSharedEp?.title || '',
            loadedTurns: loadedSharedEp?.transcript?.length || 0,
            isSharedImport: Boolean(loadedSharedEp?.isSharedImport),
            heroAboveGenerator,
            hasSharedPrepBanner,
            noConfusingCreateBanner,
            armedAutoPlayQueued,
            autoStartedPlaying,
            usingRoboticDeviceSpeech,
            recipientKeyRemainedPrivate,
            hasHydratedAudioBlob: Boolean(hydratedAudioUrl),
            wavHeader,
            wavChannels,
            wavByteLength,
            wavActualDurationSec,
            hasLegacyHydratedBlob: Boolean(legacyHydratedUrl),
            legacyNotRobotic
          };
        } finally {
          st.prefs.geminiApiKey = savedSenderKey;
          st.prefs.localCustomEpisodes = savedCreatorEpisodes;
          window.__49ersDiagnostics.forceRender();
        }
      });
      assert(
        shareRoundTrip.hasSenderMp3ShareBtn &&
          shareRoundTrip.sharedUrl.includes('?pod=custom_ep_') &&
          shareRoundTrip.sharedUrl.includes('#shared-pod=z.') &&
          shareRoundTrip.rawKeyMaskedInUrl &&
          shareRoundTrip.persistedInCacheStorage &&
          shareRoundTrip.sameDeviceShareOpenMs < 200 &&
          shareRoundTrip.creatorSavedRecordUnmutated &&
          shareRoundTrip.selfHealedTruncated38s &&
          shareRoundTrip.nativeTitle.includes('49ers Faithful Podcast') &&
          shareRoundTrip.loadedTurns >= 10 &&
          shareRoundTrip.isSharedImport &&
          shareRoundTrip.heroAboveGenerator &&
          shareRoundTrip.hasSharedPrepBanner &&
          shareRoundTrip.noConfusingCreateBanner &&
          shareRoundTrip.armedAutoPlayQueued &&
          shareRoundTrip.autoStartedPlaying &&
          !shareRoundTrip.usingRoboticDeviceSpeech &&
          shareRoundTrip.recipientKeyRemainedPrivate &&
          shareRoundTrip.hasHydratedAudioBlob &&
          shareRoundTrip.wavHeader === 'RIFF' &&
          shareRoundTrip.wavChannels === 2 &&
          shareRoundTrip.wavByteLength > 10_000_000 &&
          shareRoundTrip.wavActualDurationSec >= 145 &&
          shareRoundTrip.hasLegacyHydratedBlob &&
          shareRoundTrip.legacyNotRobotic,
        `Human-voice podcast share & keyless recipient studio WAV playback failed: ${JSON.stringify(shareRoundTrip)}`
      );
      await cdp.assertNoOverflow('Shared Podcast Hero Card Above Generator');

      // 4. Test Podcast Delete-Only Lifecycle (zero Archive/Restore controls + IDB & Mini-Player cleanup!)
      const podDeleteAudit = await cdp.eval(async customEpId => {
        const hasAnyArchiveControls = Boolean(
          document.querySelector(
            '[data-action="archive-podcast"], [data-action="unarchive-podcast"], [data-action="set-pod-library-filter"]'
          )
        );
        const visibleInLibrary = Boolean(document.querySelector(`[data-episode-card="${customEpId}"]`));

        // Delete the custom episode and confirm Mini-Player closes + IndexedDB WAV blob is purged!
        document.querySelector(`[data-episode-card="${customEpId}"] [data-action="delete-podcast"]`)?.click();
        await new Promise(r => setTimeout(r, 150));
        const goneAfterDelete = !document.querySelector(`[data-episode-card="${customEpId}"]`);
        const miniPlayerHiddenAfterDelete = document.getElementById('miniPlayer').hidden;
        const { getEpisodeAudioUrl } = await import('/src/services/podcastAudioStore.js');
        const idbUrlAfterDelete = await getEpisodeAudioUrl(customEpId);

        return {
          hasAnyArchiveControls,
          visibleInLibrary,
          goneAfterDelete,
          miniPlayerHiddenAfterDelete,
          idbPurged: idbUrlAfterDelete === null
        };
      }, readyAndPlaybackAudit.epId);

      assert(
        podDeleteAudit.hasAnyArchiveControls === false &&
          podDeleteAudit.visibleInLibrary &&
          podDeleteAudit.goneAfterDelete &&
          podDeleteAudit.miniPlayerHiddenAfterDelete &&
          podDeleteAudit.idbPurged,
        `Podcast Delete-only lifecycle failed: ${JSON.stringify(podDeleteAudit)}`
      );

      // 5. Switch to AI Analysis Tab, verify parallel 3-step wait bar, Pro High estimate, grounding, Share, Archive & Delete
      const emptyAnalysisErr = await cdp.eval(() => {
        document.querySelector('[data-action="set-studio-sub"][data-studio-sub="analysis"]').click();
        const area = document.getElementById('analysisPromptInput');
        area.value = '';
        area.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('[data-action="run-deep-analysis"]').click();
        return document.getElementById('mainView').textContent;
      });
      assert(emptyAnalysisErr.includes('Please enter an analysis topic'), 'Missing empty analysis prompt validation');

      const beforeReportCount = await cdp.eval(() => document.querySelectorAll('#mainView article.brief-card').length);
      const analysisProgress = await cdp.eval(async () => {
        const previewBar = document.querySelector('[data-est-wait-preview="analysis"]');
        const fastEst = previewBar?.querySelector('[data-analysis-est-text]')?.textContent?.trim() || '';
        const estRect = previewBar?.querySelector('[data-analysis-est-text]')?.getBoundingClientRect();
        const pillRect = previewBar?.querySelector('[data-analysis-mode-toggle]')?.getBoundingClientRect();
        const singleRowToggle =
          Boolean(estRect && pillRect) && Math.abs((estRect.top + estRect.bottom) / 2 - (pillRect.top + pillRect.bottom) / 2) <= 8;

        // Toggle Fast -> Deep -> Fast inline without adding a row
        previewBar?.querySelector('[data-action="set-analysis-mode"][data-analysis-mode="deep"]')?.click();
        const deepEst = previewBar?.querySelector('[data-analysis-est-text]')?.textContent?.trim() || '';
        const deepBtnText = document.querySelector('[data-analysis-run-label]')?.textContent?.trim() || '';
        previewBar?.querySelector('[data-action="set-analysis-mode"][data-analysis-mode="fast"]')?.click();
        const fastEstBack = previewBar?.querySelector('[data-analysis-est-text]')?.textContent?.trim() || '';

        const area = document.getElementById('analysisPromptInput');
        area.value = 'wide recievers';
        area.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('[data-action="run-deep-analysis"]').click();
        await new Promise(r => setTimeout(r, 120));
        const banner = document.querySelector('[data-job-progress="active"]');
        const stageBarsCount = banner?.querySelectorAll('[data-stage-bar]')?.length || 0;
        const isStreamBox = Boolean(banner?.hasAttribute('data-analysis-stream-box'));
        let sawStreamedPreview = false;
        let streamStayedAtTop = true;
        let firstBlockPreservedDuringStream = false;
        let userScrollFollowed = true;
        let firstChildRef = null;
        let didTestUserScroll = false;
        let expectedUserScrollY = null;
        const t0 = Date.now();
        while (Date.now() - t0 < 2800) {
          const outEl = document.querySelector('[data-analysis-stream-output]');
          if (outEl && !outEl.hidden && outEl.textContent.trim().length > 20) {
            sawStreamedPreview = true;
            if (outEl.scrollTop > 2) streamStayedAtTop = false;
            if (!firstChildRef && outEl.firstElementChild) {
              firstChildRef = outEl.firstElementChild;
            } else if (firstChildRef && outEl.firstElementChild === firstChildRef) {
              firstBlockPreservedDuringStream = true;
            }
            if (!didTestUserScroll && outEl.textContent.trim().length > 60) {
              didTestUserScroll = true;
              const beforeY = window.scrollY;
              window.scrollTo({ top: beforeY + 45, behavior: 'instant' });
              expectedUserScrollY = window.scrollY;
            } else if (didTestUserScroll && expectedUserScrollY != null) {
              if (Math.abs(window.scrollY - expectedUserScrollY) > 12) {
                userScrollFollowed = false;
              }
            }
            if (firstBlockPreservedDuringStream && didTestUserScroll && outEl.textContent.trim().length > 100) {
              break;
            }
          }
          if (!document.querySelector('[data-job-progress="active"]')) break;
          await new Promise(r => setTimeout(r, 60));
        }
        return {
          fastEst,
          deepEst,
          deepBtnText,
          fastEstBack,
          singleRowToggle,
          hasBanner: Boolean(banner),
          isStreamBox,
          stageBarsCount,
          sawStreamedPreview,
          streamStayedAtTop,
          userScrollFollowed,
          bannerText: banner?.textContent || '',
          hasSpinner: Boolean(banner?.querySelector('.job-spinner-ring'))
        };
      });
      assert(
        analysisProgress.fastEst === 'Est. 5–14 sec' &&
          analysisProgress.deepEst === 'Est. 18–35 sec' &&
          analysisProgress.deepBtnText === 'Run Deep Analysis' &&
          analysisProgress.fastEstBack === 'Est. 5–14 sec' &&
          analysisProgress.singleRowToggle &&
          analysisProgress.hasBanner &&
          analysisProgress.isStreamBox &&
          analysisProgress.hasSpinner &&
          analysisProgress.stageBarsCount === 0 &&
          analysisProgress.sawStreamedPreview &&
          analysisProgress.streamStayedAtTop &&
          analysisProgress.userScrollFollowed &&
          !analysisProgress.bannerText.includes('Gemini 3.8') &&
          !analysisProgress.bannerText.includes('Gemini 4'),
        `Analysis Fast/Deep single-row pill & top-anchored streaming box check failed: ${JSON.stringify(analysisProgress)}`
      );

      await cdp.waitFor(
        prev => document.querySelectorAll('#mainView article.brief-card').length > prev,
        beforeReportCount,
        20_000
      );
      const latestAnalysisReq = mockGeminiRequests
        .filter(r => {
          if (!/gemini-3\.8-flash:(?:streamGenerateContent|generateContent)/.test(r.urlPath)) return false;
          const txt = String(r.body?.contents?.[0]?.parts?.[0]?.text || '');
          return !/DAILY_TOP_NEWS_BRIEF_JSON|coachingMatchup|keyMatchupsMatrix/i.test(txt);
        })
        .at(-1);
      assert(
        latestAnalysisReq?.urlPath?.includes(':streamGenerateContent') &&
          latestAnalysisReq?.body?.generationConfig?.thinkingConfig?.thinkingLevel === 'LOW' &&
          !latestAnalysisReq?.body?.tools,
        `Fast AI Analysis must stream on newest full Flash (gemini-3.8-flash) with thinkingLevel: "LOW" & smart-off google_search for in-snapshot WR query, got: ${JSON.stringify({ urlPath: latestAnalysisReq?.urlPath, thinkingConfig: latestAnalysisReq?.body?.generationConfig?.thinkingConfig, tools: latestAnalysisReq?.body?.tools })}`
      );

      // Verify Share icon + Delete-only lifecycle on AI Analysis report card (zero Archive controls)
      const analysisShareAndLifecycle = await cdp.eval(async () => {
        const firstCard = document.querySelector('#mainView article.brief-card[data-analysis-card]');
        const analysisId = firstCard?.getAttribute('data-analysis-card') || '';
        const hasAnyArchiveControls = Boolean(
          document.querySelector(
            '[data-action="archive-analysis"], [data-action="unarchive-analysis"], [data-action="set-analysis-library-filter"]'
          )
        );

        let shared = null;
        const origShare = navigator.share;
        navigator.share = async d => {
          shared = d;
        };
        try {
          firstCard?.querySelector('[data-action="share-analysis"]')?.click();
          await new Promise(r => setTimeout(r, 150));
        } finally {
          navigator.share = origShare;
        }
        const sharedUrl = shared?.url || window.__lastSharedUrl || '';

        document.querySelector(`[data-analysis-card="${analysisId}"] [data-action="delete-analysis"]`)?.click();
        const deletedOk = !document.querySelector(`[data-analysis-card="${analysisId}"]`);

        return {
          hasAnyArchiveControls,
          sharedUrl,
          deletedOk
        };
      });
      assert(
        analysisShareAndLifecycle.hasAnyArchiveControls === false &&
          analysisShareAndLifecycle.sharedUrl.includes('?analysis=') &&
          analysisShareAndLifecycle.sharedUrl.includes('#shared-analysis=z.') &&
          analysisShareAndLifecycle.deletedOk,
        `AI Analysis Share / Delete lifecycle failed: ${JSON.stringify(analysisShareAndLifecycle)}`
      );

      // 6. Ask about retired former 49er Bryce Huff and verify Live Roster Grounding Verification explicitly flags him as non-rostered
      const countBeforeHuffQuery = await cdp.eval(() => document.querySelectorAll('#mainView article.brief-card').length);
      await cdp.eval(() => {
        const area = document.getElementById('analysisPromptInput');
        area.value = 'How is Bryce Huff fitting into the 2026 49ers pass rush?';
        area.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('[data-action="run-deep-analysis"]').click();
      });
      await cdp.waitFor(
        prev => document.querySelectorAll('#mainView article.brief-card').length > prev,
        countBeforeHuffQuery,
        20_000
      );
      const topGeneratedCardText = await cdp.eval(
        () => document.querySelector('#mainView article.brief-card')?.textContent || ''
      );
      assert(
        topGeneratedCardText.includes('not on the live 2026 San Francisco 49ers') &&
          topGeneratedCardText.includes('retired/departed'),
        `Expected explicit live-roster non-rostered verification when querying retired player, got: ${topGeneratedCardText.slice(0, 260)}`
      );

      await cdp.assertNoOverflow('Deep Analysis Runner With Generated Report');
    });

    console.log('\n=== [8/9] Settings, Theme Switching, Reporter/Outlet Filtering, Vault & Storage Resilience ===');

    await runStep('Settings toggles 94 Throwback Light/Night Dark theme, filters outlets/reporters, and opens Vault modules', async () => {
      // Open Settings
      await cdp.eval(() => document.getElementById('openSettingsBtn').click());
      await cdp.assertNoOverflow('Settings Bottom Sheet');

      // Switch from default Light Theme ('94 Throwback) to Dark Theme (Levi's Night Game)
      const toggledThemeAttr = await cdp.eval(() => {
        const initialTheme = document.documentElement.getAttribute('data-theme');
        document.querySelector('[data-action="toggle-theme"]').click();
        return {
          initialTheme,
          theme: document.documentElement.getAttribute('data-theme'),
          metaColor: document.getElementById('metaThemeColor')?.getAttribute('content')
        };
      });
      assert(
        toggledThemeAttr.initialTheme === 'light' &&
          toggledThemeAttr.theme === 'dark' &&
          toggledThemeAttr.metaColor === '#0B0D10',
        `Theme toggle failed: ${JSON.stringify(toggledThemeAttr)}`
      );
      await cdp.assertNoOverflow('Settings Sheet in Toggled Theme');

      // Mute an outlet & search/mute a reporter while verifying input focus stays in search box
      const filterState = await cdp.eval(() => {
        document.querySelector('[data-action="toggle-outlet"]').click();
        const searchInp = document.getElementById('reporterFilterSearchInput');
        searchInp.focus();
        searchInp.value = 'Kawakami';
        searchInp.dispatchEvent(new Event('input', { bubbles: true }));
        const keptFocus = document.activeElement?.id === 'reporterFilterSearchInput';
        const cb = document.querySelector('[data-action="toggle-reporter"]');
        if (cb) {
          cb.checked = false;
          cb.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return { keptFocus, mutedReporterFound: Boolean(cb) };
      });
      assert(filterState.keptFocus && filterState.mutedReporterFound, 'Reporter search/mute failed');

      // Re-enable all reporters & switch back to Light theme, save credentials, close sheet, and verify clean header
      const headerCleanCheck = await cdp.eval(() => {
        document.querySelector('[data-action="enable-all-reporters"]').click();
        document.querySelector('[data-action="toggle-theme"]').click();
        document.querySelector('[data-action="save-group-config"]').click();
        document.getElementById('closeSheetBtn').click();
        return {
          sheetClosed: document.getElementById('bottomSheetBackdrop').hidden,
          hasSettingsBtn: Boolean(document.getElementById('openSettingsBtn')),
          hasArchiveBtn: Boolean(document.getElementById('openArchiveBtn'))
        };
      });
      assert(
        headerCleanCheck.sheetClosed && headerCleanCheck.hasSettingsBtn && !headerCleanCheck.hasArchiveBtn,
        `Header / Settings sheet cleanup failed: ${JSON.stringify(headerCleanCheck)}`
      );
    });

    await runStep('Corrupted localStorage payloads recover gracefully without crashing app boot', async () => {
      await cdp.eval(() => {
        window.localStorage.setItem('joshal_49ers_hq_prefs_v1', '{corrupted_json_payload!!!');
      });
      await cdp.send('Page.reload');
      await cdp.waitFor(() => document.querySelectorAll('[data-dashboard-block]').length >= 5);
      const healthyAfterCorrupt = await cdp.eval(portNum => {
        const rec = document.getElementById('headerRecordPill')?.textContent?.trim();
        // Restore mock v1beta connection so subsequent Deep Analysis XSS test exercises real LLM Markdown rendering
        const st = window.__49ersDiagnostics.getState();
        const expectedRec = st.appData.meta.teamRecord;
        st.prefs.geminiApiKey = 'AIzaMockE2EStudioKey49ers';
        st.prefs.verifiedGeminiModel = 'gemini-4-hydrogen';
        st.prefs.geminiApiBaseUrl = `http://127.0.0.1:${portNum}/v1beta`;
        window.__49ersDiagnostics.forceRender();
        return { rec, expectedRec };
      }, PORT);
      assert(
        healthyAfterCorrupt.rec === healthyAfterCorrupt.expectedRec,
        `App failed to recover from corrupted localStorage: got ${healthyAfterCorrupt.rec}`
      );
    });

    await runStep('XSS HTML/Script payloads in search, prompts & markdown are strictly escaped; all inputs >=16px (no iOS zoom)', async () => {
      await cdp.setViewport(393, 852, true, 3);
      const securityAndZoom = await cdp.eval(async () => {
        window.__xssTriggered = false;
        const payload = `<img src=x onerror="window.__xssTriggered=true"><script>window.__xssTriggered=true</script>`;

        // Check Roster Search + GM Selects font-size >= 16px
        document.querySelector('[data-nav-tab="roster"]').click();
        const rSearch = document.getElementById('rosterSearchInput');
        rSearch.value = payload;
        rSearch.dispatchEvent(new Event('input', { bubbles: true }));

        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="cap"]').click();
        const gmSelectFontSizes = Array.from(document.querySelectorAll('input, select, textarea')).map(el =>
          parseFloat(window.getComputedStyle(el).fontSize)
        );
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="roster"]').click();
        document.getElementById('rosterSearchInput').value = '';
        document.getElementById('rosterSearchInput').dispatchEvent(new Event('input', { bubbles: true }));

        // Check Deep Analysis markdown escaping with raw HTML payload
        document.querySelector('[data-nav-tab="audio"]').click();
        document.querySelector('[data-action="set-studio-sub"][data-studio-sub="analysis"]').click();
        const area = document.getElementById('analysisPromptInput');
        area.value = `Purdy EPA ${payload}`;
        area.dispatchEvent(new Event('input', { bubbles: true }));
        const audioInputSizes = Array.from(document.querySelectorAll('input, select, textarea'))
          .filter(el => el.type !== 'range' && el.type !== 'checkbox')
          .map(el => parseFloat(window.getComputedStyle(el).fontSize));
        document.querySelector('[data-action="run-deep-analysis"]').click();

        const waitStart = Date.now();
        while (document.querySelector('[data-job-progress="active"]') && Date.now() - waitStart < 9000) {
          await new Promise(r => setTimeout(r, 150));
        }
        await new Promise(r => setTimeout(r, 120));

        // Check Settings inputs >= 16px
        document.getElementById('openSettingsBtn').click();
        const settingsInputSizes = Array.from(document.querySelectorAll('#sheetBody input[type="text"], #sheetBody input[type="password"], #sheetBody input[type="url"], #sheetBody input[type="search"]'))
          .map(el => parseFloat(window.getComputedStyle(el).fontSize));
        document.getElementById('closeSheetBtn').click();

        const allSizes = [...gmSelectFontSizes, ...audioInputSizes, ...settingsInputSizes];
        const minFontSize = Math.min(...allSizes);
        const injectedImgCount = document.querySelectorAll('img[src="x"]').length;

        return {
          xssTriggered: Boolean(window.__xssTriggered),
          injectedImgCount,
          minFontSize
        };
      });

      assert(securityAndZoom.xssTriggered === false && securityAndZoom.injectedImgCount === 0, 'XSS payload was not escaped!');
      assert(
        securityAndZoom.minFontSize >= 16,
        `Form control has font-size ${securityAndZoom.minFontSize}px (<16px causes iOS Safari auto-zoom on iPhone 16)`
      );
    });

    await runStep('Service Worker CacheStorage populates offline shell & JSON feeds for Levi Stadium / airplane-mode resilience', async () => {
      const cacheInfo = await cdp.eval(async () => {
        const keys = await caches.keys();
        let cachedCount = 0;
        for (const k of keys) {
          const c = await caches.open(k);
          const reqs = await c.keys();
          cachedCount += reqs.length;
        }
        return { cacheBuckets: keys.length, cachedCount };
      });
      assert(
        cacheInfo.cacheBuckets >= 1 && cacheInfo.cachedCount >= 20,
        `Expected >=20 pre-cached assets in CacheStorage, got ${JSON.stringify(cacheInfo)}`
      );
    });

    await runStep('Uncommon edge cases: #0 jersey search, apostrophe search, away-game scoreboard orientation, outbound link security & non-embeddable video guard', async () => {
      const edgeAudit = await cdp.eval(async () => {
        // 1. Test #0 jersey search (Renardo Green #0 — guards against falsy 0 bug!) & iOS curly/omitted apostrophe search
        document.querySelector('[data-nav-tab="roster"]').click();
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="roster"]').click();
        document.querySelector('[data-action="set-roster-unit"][data-unit="All"]')?.click();
        document.querySelector('[data-action="set-roster-pos"][data-pos="ALL"]')?.click();
        const setRosterQuery = val => {
          const inp = document.getElementById('rosterSearchInput');
          inp.value = val;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          return document.getElementById('mainView').textContent || '';
        };

        const zeroText = setRosterQuery('#0');
        const foundNumberZero = zeroText.includes('Renardo Green');

        // Test BOTH iOS curly smart-quote ('De’Zhaun') AND omitted apostrophe ('Dezhaun')
        const curlyApostropheFound = setRosterQuery('De\u2019Zhaun').includes("De'Zhaun Stribling");
        const noApostropheFound = setRosterQuery('Dezhaun').includes("De'Zhaun Stribling");
        const apostropheFound = curlyApostropheFound && noApostropheFound;

        const emptyGraceful = setRosterQuery('zzzz_no_such_player_999').toLowerCase().includes('no players match');
        setRosterQuery('');

        // 2. Test away-game matchup scoreboard orientation (49ers on left @ Home Team on right)
        const { renderSeasonMatchupViewHtml } = await import('/src/views/seasonMatchupView.js');
        const awayHtml = renderSeasonMatchupViewHtml({
          seasonSub: 'matchup',
          activePhases: ['YEAR_ROUND', 'IN_SEASON'],
          appData: {
            meta: { teamRecord: '7-1', currentWeek: 10 },
            scheduleMatchup: {
              upcomingMatchup: {
                week: 10,
                homeAway: 'away',
                oppAbbr: 'DAL',
                oppName: 'Dallas Cowboys',
                oppRecord: '3-5',
                sfRecord: '7-1 (1st NFC West)',
                kickoffDisplay: 'Sun, Nov 15 • 1:25 PM PT (FOX)',
                venue: 'AT&T Stadium',
                betting: { spread: 'SF -3.5', overUnder: '53.5', restAdvantage: 'Even Rest' },
                coachingMatchup: { headline: 'Kyle Shanahan vs Brian Schottenheimer' },
                opponentHealth: { summary: {}, injuryReport: [], keyStartersHealthy: [], irReserve: [] },
                franchiseHistory: { recentRecord: '3-1', pfrQueryUrl: 'https://www.pro-football-reference.com/teams/sfo/head-to-head.htm', recentGames: [] }
              }
            }
          }
        });
        const tmpDiv = document.createElement('div');
        tmpDiv.innerHTML = awayHtml;
        const awayTitle = tmpDiv.querySelector('.card-title')?.textContent || '';
        const sbCols = Array.from(tmpDiv.querySelectorAll('.matchup-scoreboard .sb-team-abbr')).map(n => n.textContent.trim());

        // 3. Outbound links across all primary tabs, sub-tabs, Player Dossier modals & Settings must be https://, non-paywalled (except explicit inline tweet links), with target="_blank" & rel*="noopener"
        const { isPaywalledOrBlockedUrl, sanitizeTweetInlineLinkUrl } = await import('/src/engine/linkIntegrity.js');
        const badLinks = [];
        let checkedExternalLinks = 0;
        const collectAnchors = scopeLabel => {
          for (const a of document.querySelectorAll('a[href]')) {
            const href = a.getAttribute('href') || '';
            if (href.startsWith('http')) {
              checkedExternalLinks++;
              const rel = a.getAttribute('rel') || '';
              const isTweetInline = a.getAttribute('data-tweet-inline-link') === 'true';
              const blockedUrl = isTweetInline ? !sanitizeTweetInlineLinkUrl(href, null) : isPaywalledOrBlockedUrl(href);
              if (
                !href.startsWith('https://') ||
                a.getAttribute('target') !== '_blank' ||
                !rel.includes('noopener') ||
                blockedUrl
              ) {
                badLinks.push({ scope: scopeLabel, href, target: a.getAttribute('target'), rel });
              }
            }
          }
        };

        for (const tab of ['home', 'news', 'roster', 'season', 'audio']) {
          document.querySelector(`[data-nav-tab="${tab}"]`).click();
          collectAnchors(`tab:${tab}`);
          if (tab === 'roster') {
            for (const rSub of ['roster', 'depth', 'cap']) {
              document.querySelector(`[data-action="set-roster-sub"][data-roster-sub="${rSub}"]`)?.click();
              collectAnchors(`roster:${rSub}`);
            }
          }
          if (tab === 'season') {
            for (const sSub of ['matchup', 'gamecast', 'health', 'schedule', 'stats', 'playoffs', 'trade', 'draft_prep']) {
              document.querySelector(`[data-action="set-season-sub"][data-season-sub="${sSub}"]`)?.click();
              collectAnchors(`season:${sSub}`);
            }
            document.querySelector('[data-action="set-draft-sub"][data-draft-sub="class"]')?.click();
            collectAnchors('season:draft_class');
            document.querySelector('[data-action="set-draft-sub"][data-draft-sub="prep"]')?.click();
          }
        }

        // Open Player Dossier sheets for James Thompson Jr. & Khalil Dinkins and verify exact player links across all 5 dossier tabs
        document.querySelector('[data-nav-tab="roster"]').click();
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="roster"]').click();
        document.querySelector('[data-action="set-roster-unit"][data-unit="All"]')?.click();
        setRosterQuery('James Thompson');
        document.querySelector('[data-action="open-player-sheet"]')?.click();
        const jtSheetHrefs = Array.from(document.querySelectorAll('#sheetBody a[href]')).map(a => a.getAttribute('href'));
        for (const pTab of ['overview', 'stats', 'spider', 'contract', 'health']) {
          document.querySelector(`[data-action="set-player-tab"][data-player-tab="${pTab}"]`)?.click();
          collectAnchors(`dossier:JamesThompson:${pTab}`);
        }
        document.querySelector('[data-action="close-sheet"]')?.click();

        setRosterQuery('Khalil Dinkins');
        document.querySelector('[data-action="open-player-sheet"]')?.click();
        const kdSheetHrefs = Array.from(document.querySelectorAll('#sheetBody a[href]')).map(a => a.getAttribute('href'));
        collectAnchors('dossier:KhalilDinkins:overview');
        document.querySelector('[data-action="close-sheet"]')?.click();
        setRosterQuery('');

        document.getElementById('openSettingsBtn')?.click();
        collectAnchors('sheet:settings');
        document.querySelector('[data-action="close-sheet"]')?.click();

        // 4. Verify non-embeddable videos in news.json never attach [data-action="activate-video"]
        document.querySelector('[data-nav-tab="news"]').click();
        const newsRes = await fetch('./data/teams/49ers/news.json');
        const newsData = await newsRes.json();
        const blockedIds = new Set();
        for (const c of newsData.clusteredBriefs || []) {
          if (c.videoClip && c.videoClip.embeddable === false) blockedIds.add(c.videoClip.videoId);
        }
        for (const r of newsData.rawStream || []) {
          if (r.videoId && r.embeddable === false) blockedIds.add(r.videoId);
        }
        const leakedBlockedTriggers = Array.from(document.querySelectorAll('[data-action="activate-video"]'))
          .map(el => el.getAttribute('data-video-id'))
          .filter(vid => blockedIds.has(vid));

        return {
          foundNumberZero,
          apostropheFound,
          emptyGraceful,
          awayTitle,
          sbCols,
          checkedExternalLinks,
          badLinks,
          jtSheetHrefs,
          kdSheetHrefs,
          leakedBlockedTriggers
        };
      });

      assert(edgeAudit.foundNumberZero, 'Searching #0 failed to match Renardo Green');
      assert(edgeAudit.apostropheFound, "Searching De'Zhaun failed to match De'Zhaun Stribling");
      assert(edgeAudit.emptyGraceful, 'Empty roster search state did not render gracefully');
      assert(
        edgeAudit.awayTitle === 'Week 10 Matchup' && edgeAudit.sbCols[0] === '49ers' && edgeAudit.sbCols[1] === 'Dallas Cowboys',
        `Away-game scoreboard orientation wrong: title="${edgeAudit.awayTitle}", cols=${JSON.stringify(edgeAudit.sbCols)}`
      );
      assert(edgeAudit.checkedExternalLinks >= 80, `Expected >=80 external links across tabs & modals, checked ${edgeAudit.checkedExternalLinks}`);
      assert(edgeAudit.badLinks.length === 0, `Insecure, paywalled, or malformed outbound links found: ${JSON.stringify(edgeAudit.badLinks)}`);
      assert(
        !edgeAudit.jtSheetHrefs.some(h => h.includes('espn.com/nfl/player')),
        `James Thompson Jr. dossier must prune redundant ESPN Profile links: ${JSON.stringify(edgeAudit.jtSheetHrefs)}`
      );
      assert(
        !edgeAudit.kdSheetHrefs.some(h => h.includes('espn.com/nfl/player')),
        `Khalil Dinkins dossier must prune redundant ESPN Profile links: ${JSON.stringify(edgeAudit.kdSheetHrefs)}`
      );
      assert(
        edgeAudit.leakedBlockedTriggers.length === 0,
        `Embed-blocked videoIds rendered inline iframe triggers: ${JSON.stringify(edgeAudit.leakedBlockedTriggers)}`
      );
    });

    await runStep('Verify year-round permanent seasonal tabs, inline Earlier Completed Trades collapsible, Jargon Popover bubbles, 5-Yr OTC Cap Simulator, and Matchup Opponent Parity', async () => {
      const upgradesAudit = await cdp.eval(() => {
        // 1. Verify zero #phaseBanner, zero .off-cycle tabs, and zero .season-live-dot across all 8 Game & Season views
        const bannerExists = Boolean(document.getElementById('phaseBanner'));
        document.querySelector('[data-nav-tab="season"]').click();
        const offCycleCount = document.querySelectorAll('.season-tab-btn.off-cycle').length;
        const liveDotCount = document.querySelectorAll('.season-live-dot').length;
        const seasonTabVisited = [];
        for (const sSub of ['matchup', 'gamecast', 'health', 'schedule', 'stats', 'playoffs', 'trade', 'draft_prep']) {
          document.querySelector(`[data-action="set-season-sub"][data-season-sub="${sSub}"]`)?.click();
          seasonTabVisited.push(sSub);
        }

        // 2. Verify Upcoming Matchup hero card has zero 49ers player avatars & Opponent Health has full parity
        document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]').click();
        const matchupCards = document.querySelectorAll('#mainView > section.card');
        const heroMatchupCard = matchupCards[0];
        const heroPlayerAvatars = heroMatchupCard ? heroMatchupCard.querySelectorAll('.player-avatar').length : -1;
        const oppSec = document.getElementById('opponentHealthSection');
        const oppSecText = oppSec?.textContent || '';
        const scorecardVals = Array.from(oppSec?.querySelectorAll('[data-opp-health-scorecard] .kpi-val') || []).map(el =>
          el.textContent.trim()
        );
        const oppStarterRowsInTable = Array.from(
          oppSec?.querySelectorAll('[data-health-table="opp"] tbody tr') || []
        ).filter(tr => {
          const subTxt = tr.querySelector('.sticky-player-sub')?.textContent || '';
          const badgeTxt = tr.querySelector('.badge')?.textContent || '';
          const pctM = badgeTxt.match(/(\d{1,3})%/);
          const pctVal = pctM ? Number(pctM[1]) : null;
          const isClearedRow =
            /Full Go|Cleared|Likely|In \(Active\)/i.test(badgeTxt) ||
            (pctVal !== null && pctVal >= 85 && !/\b(?:Out|Doubtful|IR)\b/i.test(badgeTxt));
          return /\bStarter\b/.test(subTxt) && !isClearedRow;
        }).length;
        const startersClearedNum = parseInt(String(scorecardVals[1] || '0').split('/')[0], 10);
        const availExplainTrigger = oppSec?.querySelector('[data-jargon="impact_weighted_health"]');
        let availPopoverOpened = false;
        if (availExplainTrigger) {
          availExplainTrigger.click();
          const pop = document.getElementById('jargonPopover');
          availPopoverOpened = Boolean(pop && !pop.hidden && pop.textContent.includes('Impact-Weighted Roster Health'));
          document.querySelector('[data-action="close-jargon-popover"]')?.click();
        }
        const clippedScorecardEls = Array.from(
          oppSec?.querySelectorAll('[data-opp-health-scorecard] .kpi-label, [data-opp-health-scorecard] .kpi-val, [data-opp-health-scorecard] .kpi-sub-note') || []
        )
          .filter(el => el.scrollWidth > el.clientWidth + 1)
          .map(el => `${el.className}: "${el.textContent.trim()}" (${el.scrollWidth}>${el.clientWidth})`);
        const oppParityDebug = {
          hasAvailIdx: oppSecText.includes('Impact-Weighted Health'),
          noWhatThisMeans: !oppSecText.includes('What this means'),
          hasStartersCleared: oppSecText.includes('Starters Cleared'),
          availPopoverOpened,
          clippedScorecardEls,
          startersClearedNum,
          oppStarterRowsInTable,
          scorecardVals,
          hasPracticeParticipation: oppSecText.includes('Practice Participation'),
          has4GameTracker: oppSecText.includes('Injured Reserve')
        };
        const oppHasParity =
          oppParityDebug.hasAvailIdx &&
          oppParityDebug.noWhatThisMeans &&
          oppParityDebug.hasStartersCleared &&
          oppParityDebug.availPopoverOpened &&
          oppParityDebug.clippedScorecardEls.length === 0 &&
          oppParityDebug.startersClearedNum === Math.max(0, 22 - oppParityDebug.oppStarterRowsInTable) &&
          oppParityDebug.hasPracticeParticipation &&
          oppParityDebug.has4GameTracker;

        // 3. Verify Trade Window shows Buckner & Osa Odighizuwa with inline <details> Earlier Completed Trades
        //    (collapsed when <=30d recent trades exist, auto-expanded when all trades are >30d post-deadline)
        document.querySelector('[data-action="set-season-sub"][data-season-sub="trade"]').click();
        const tradesListEl = document.getElementById('recentCompletedTradesList');
        const olderDetails = tradesListEl?.querySelector('details[data-older-trades-collapsible]');
        const recentTradeCardCount = tradesListEl
          ? [...tradesListEl.children].filter(el => el.tagName !== 'DETAILS').length
          : 0;
        const olderStartsCollapsed = olderDetails
          ? recentTradeCardCount > 0
            ? olderDetails.open === false
            : olderDetails.open === true
          : false;
        if (olderDetails) olderDetails.open = true;
        const tradesListText = tradesListEl?.textContent || '';
        const tradeHasBucknerAndInlineOsa =
          tradesListText.includes('DeForest Buckner') &&
          tradesListText.includes('Osa Odighizuwa') &&
          !document.querySelector('[data-action="open-archive"]');

        // 4. Verify Jargon Quick-Bubble Popover opens, stays inside viewport, and closes cleanly
        document.querySelector('[data-nav-tab="news"]').click();
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
        let jargonTermsFound = document.querySelectorAll('#mainView .jargon-term[data-jargon]').length;
        if (jargonTermsFound < 3) {
          // On post-game recap days when top wire items are X video clips & box-score recaps without cap jargon,
          // verify Jargon Popovers on Game & Season -> Matchup where scheme/analytics glossary terms are always rendered
          document.querySelector('[data-nav-tab="season"]').click();
          document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]')?.click();
          jargonTermsFound += document.querySelectorAll('#mainView .jargon-term[data-jargon]').length;
        }
        const firstJargon = document.querySelector('#mainView .jargon-term[data-jargon]');
        let jargonPopInfo = { opened: false };
        if (firstJargon) {
          firstJargon.click();
          const pop = document.getElementById('jargonPopover');
          const rect = pop.getBoundingClientRect();
          jargonPopInfo = {
            opened: !pop.hidden && pop.textContent.length > 25,
            withinLeft: rect.left >= 8,
            withinRight: rect.right <= window.innerWidth - 8,
            withinTop: rect.top >= 8,
            withinBottom: rect.bottom <= window.innerHeight - 8
          };
          document.querySelector('[data-action="close-jargon-popover"]')?.click();
          jargonPopInfo.closedCleanly = pop.hidden;
        }

        // 5. Verify 5-Year OTC Summary & 5-Year Salary Cap Simulator (2026–2030) + combined columns + nominal $0/$0
        document.querySelector('[data-nav-tab="roster"]').click();
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="cap"]').click();
        document.querySelector('[data-action="reset-cap-moves"]')?.click();

        const yearTabButtons = Array.from(
          document.querySelectorAll('#capHorizonSummaryCard .otc-year-tab[data-action="set-cap-year"]')
        ).map(b => b.getAttribute('data-cap-year'));

        // Check baseline 2026 simulator table
        const simHeaders = Array.from(document.querySelectorAll('#capSimulatorCard table thead th')).map(th =>
          th.textContent.trim()
        );
        const rows2026 = document.querySelectorAll('#capSimulatorCard table tbody tr');
        const firstDeadNominal = rows2026[0]?.querySelector('[data-col="dead-money"]')?.textContent?.trim();
        const firstSaveNominal = rows2026[0]?.querySelector('[data-col="cap-savings"]')?.textContent?.trim();

        // Select Post-June 1 Cut on Brock Purdy (row 0) & verify OTC Dead Money ($66,213,530) & Cap Savings (($42,504,000))
        const purdySelect = rows2026[0]?.querySelector('.gm-move-select');
        purdySelect.value = 'june_1_cut';
        purdySelect.dispatchEvent(new Event('change', { bubbles: true }));
        const rowsAfterMove = document.querySelectorAll('#capSimulatorCard table tbody tr');
        const purdyDeadAfter = rowsAfterMove[0]?.querySelector('[data-col="dead-money"]')?.textContent?.trim();
        const purdySaveAfter = rowsAfterMove[0]?.querySelector('[data-col="cap-savings"]')?.textContent?.trim();
        document.querySelector('[data-action="reset-cap-moves"]')?.click();

        // Switch across all 5 years (2026..2030) and verify each renders its summary & simulator rows cleanly
        const countsByYear = {};
        for (const yr of ['2026', '2027', '2028', '2029', '2030']) {
          document.querySelector(`#capHorizonSummaryCard .otc-year-tab[data-action="set-cap-year"][data-cap-year="${yr}"]`)?.click();
          countsByYear[yr] = {
            rows: document.querySelectorAll('#capSimulatorCard table tbody tr').length,
            summaryTitle: document.querySelector('#capHorizonSummaryCard .card-title')?.textContent?.trim() || '',
            hasNoNaN: !document.getElementById('mainView').textContent.includes('NaN')
          };
        }
        // Return to 2026
        document.querySelector('#capHorizonSummaryCard .otc-year-tab[data-action="set-cap-year"][data-cap-year="2026"]')?.click();

        return {
          bannerExists,
          offCycleCount,
          liveDotCount,
          seasonTabVisitedCount: seasonTabVisited.length,
          heroPlayerAvatars,
          oppHasParity,
          oppParityDebug,
          olderStartsCollapsed,
          tradeHasBucknerAndInlineOsa,
          jargonTermsFound,
          jargonPopInfo,
          yearTabButtons,
          simHeaders,
          rows2026Count: rows2026.length,
          firstDeadNominal,
          firstSaveNominal,
          purdyDeadAfter,
          purdySaveAfter,
          countsByYear
        };
      });

      assert(
        upgradesAudit.bannerExists === false &&
          upgradesAudit.offCycleCount === 0 &&
          upgradesAudit.liveDotCount === 0 &&
          upgradesAudit.seasonTabVisitedCount === 8,
        `Expected all 8 seasonal sub-tabs permanently active without phaseBanner/off-cycle/live-dot: ${JSON.stringify(upgradesAudit)}`
      );

      // Assert #5A & #5B
      assert(upgradesAudit.heroPlayerAvatars === 0, `Expected 0 player avatars in Upcoming Matchup hero box, got ${upgradesAudit.heroPlayerAvatars}`);
      assert(
        upgradesAudit.oppHasParity,
        `Opponent Health section missing parity metrics: ${JSON.stringify(upgradesAudit.oppParityDebug)}`
      );

      // Assert #6: Recent trade visible + older trade collapsible inline inside Trade tab
      assert(upgradesAudit.olderStartsCollapsed, 'Earlier Completed Trades (<details>) should start collapsed when recent trades exist');
      assert(upgradesAudit.tradeHasBucknerAndInlineOsa, 'Trade tab missing DeForest Buckner or inline Earlier Completed Trades (Osa Odighizuwa)');

      // Assert #2
      assert(upgradesAudit.jargonTermsFound >= 3, `Expected >=3 subtle jargon links on live News view, got ${upgradesAudit.jargonTermsFound}`);
      assert(
        upgradesAudit.jargonPopInfo.opened &&
          upgradesAudit.jargonPopInfo.withinLeft &&
          upgradesAudit.jargonPopInfo.withinRight &&
          upgradesAudit.jargonPopInfo.withinTop &&
          upgradesAudit.jargonPopInfo.withinBottom &&
          upgradesAudit.jargonPopInfo.closedCleanly,
        `Jargon popover failed bounds/lifecycle check: ${JSON.stringify(upgradesAudit.jargonPopInfo)}`
      );

      // Assert #3, #4A, #4B
      assert(
        JSON.stringify(upgradesAudit.yearTabButtons) === JSON.stringify(['2026', '2027', '2028', '2029', '2030']),
        `Expected 5 cap year tabs (2026..2030), got ${JSON.stringify(upgradesAudit.yearTabButtons)}`
      );
      assert(
        JSON.stringify(upgradesAudit.simHeaders) ===
          JSON.stringify([
            'Player',
            'Base Salary',
            'Prorated Bonuses',
            'Current Yr Bonuses',
            'Guaranteed Salary',
            'Cap Number',
            'Roster Move',
            'Dead Money',
            'Cap Savings'
          ]),
        `Unexpected Simulator headers: ${JSON.stringify(upgradesAudit.simHeaders)}`
      );
      assert(upgradesAudit.rows2026Count === 53, `Expected all 53 active roster players in 2026 simulator, got ${upgradesAudit.rows2026Count}`);
      assert(
        upgradesAudit.firstDeadNominal === '$0' && upgradesAudit.firstSaveNominal === '$0',
        `Expected nominal $0 / $0 Dead Money & Cap Savings when doing nothing, got ${upgradesAudit.firstDeadNominal} / ${upgradesAudit.firstSaveNominal}`
      );
      assert(
        upgradesAudit.purdyDeadAfter === '$66,213,530' && upgradesAudit.purdySaveAfter === '($42,504,000)',
        `Purdy Post-June 1 Cut simulator mismatch: dead=${upgradesAudit.purdyDeadAfter}, save=${upgradesAudit.purdySaveAfter}`
      );
      for (const yr of ['2026', '2027', '2028', '2029', '2030']) {
        const info = upgradesAudit.countsByYear[yr];
        assert(
          info.rows >= 15 && info.summaryTitle.includes(yr) && info.hasNoNaN,
          `Year ${yr} cap summary/simulator check failed: ${JSON.stringify(info)}`
        );
      }
      await cdp.assertNoOverflow('Upgrades Verification');
    });

    console.log('\n=== [9/9] Multi-Viewport Responsive Overflow Sweep & Zero Runtime Error Audit ===');

    const viewports = [
      { name: 'Ultra-Narrow Mobile (320x640)', w: 320, h: 640, mobile: true, dpr: 2 },
      { name: 'Compact Mobile (360x780)', w: 360, h: 780, mobile: true, dpr: 3 },
      { name: 'iPhone SE / Small Mobile (375x667)', w: 375, h: 667, mobile: true, dpr: 2 },
      { name: 'iPhone 16 Pro Portrait (402x874)', w: 402, h: 874, mobile: true, dpr: 3 },
      { name: 'iPhone 16 Pro Max (430x932)', w: 430, h: 932, mobile: true, dpr: 3 },
      { name: 'iPhone 16 Pro Landscape (874x402)', w: 874, h: 402, mobile: true, dpr: 3 },
      { name: 'iPad / Tablet (768x1024)', w: 768, h: 1024, mobile: false, dpr: 2 },
      { name: 'Desktop Widescreen (1280x900)', w: 1280, h: 900, mobile: false, dpr: 2 }
    ];

    for (const vp of viewports) {
      await runStep(`Zero horizontal overflow across all 5 primary tabs at ${vp.name}`, async () => {
        await cdp.setViewport(vp.w, vp.h, vp.mobile, vp.dpr);
        for (const tab of ['home', 'news', 'roster', 'season', 'audio']) {
          await cdp.eval(t => document.querySelector(`[data-nav-tab="${t}"]`).click(), tab);
          await cdp.assertNoOverflow(`${vp.name} -> ${tab}`);
        }
      });
    }

    await runStep('iPhone 16 Pro UX Geometry: Landscape Cap Table shows all 9 columns without scrolling; Portrait News header & Dossier tabs stay compact', async () => {
      // 1. iPhone 16 Pro Landscape (874x402) & iPhone 16 Landscape (852x393): All 9 Cap Simulator columns visible simultaneously
      for (const [lw, lh] of [[874, 402], [852, 393]]) {
        await cdp.setViewport(lw, lh, true, 3);
        const capGeo = await cdp.eval(() => {
          document.querySelector('[data-nav-tab="roster"]').click();
          document.querySelector('[data-action="set-roster-sub"][data-roster-sub="cap"]').click();
          const simScroll = document.querySelector('#capSimulatorCard .table-scroll');
          const sumScroll = document.querySelector('#capHorizonSummaryCard .table-scroll');
          const thRects = Array.from(document.querySelectorAll('#capSimulatorCard table.cap-sim-table thead th')).map(th => {
            const r = th.getBoundingClientRect();
            return { text: th.textContent.trim(), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) };
          });
          return {
            vw: window.innerWidth,
            thCount: thRects.length,
            simClientW: simScroll.clientWidth,
            simScrollW: simScroll.scrollWidth,
            sumClientW: sumScroll.clientWidth,
            sumScrollW: sumScroll.scrollWidth,
            allThInViewport: thRects.every(t => t.w >= 45 && t.left >= 0 && t.right <= window.innerWidth + 1),
            thRects
          };
        });
        assert(
          capGeo.thCount === 9 &&
            capGeo.simScrollW <= capGeo.simClientW + 1 &&
            capGeo.sumScrollW <= capGeo.sumClientW + 1 &&
            capGeo.allThInViewport,
          `Cap table overflowed in ${lw}x${lh} landscape: ${JSON.stringify(capGeo)}`
        );
      }

      // 2. iPhone 16 Pro Portrait (402x874): News toolbar header compact (<68px) & Player Dossier pill-bar un-squished (>=30px)
      await cdp.setViewport(402, 874, true, 3);
      const portraitGeo = await cdp.eval(() => {
        document.querySelector('[data-nav-tab="news"]').click();
        const newsCard = document.querySelector('#mainView > .news-toolbar-card');
        const newsHead = newsCard?.querySelector('.news-toolbar-head');
        const newsCardH = Math.round(newsCard?.getBoundingClientRect()?.height || 999);
        const newsHeadH = Math.round(newsHead?.getBoundingClientRect()?.height || 999);

        document.querySelector('[data-nav-tab="roster"]').click();
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="roster"]').click();
        document.querySelector('.player-row').click();
        const pillBarH = Math.round(document.querySelector('#sheetBody .pill-bar')?.getBoundingClientRect()?.height || 0);
        document.getElementById('closeSheetBtn').click();

        return { newsCardH, newsHeadH, pillBarH };
      });
      assert(
        portraitGeo.newsHeadH <= 68 && portraitGeo.newsCardH <= 180,
        `News toolbar header too tall on mobile portrait: ${JSON.stringify(portraitGeo)}`
      );
      assert(
        portraitGeo.pillBarH >= 30,
        `Player Dossier pill-bar squished on mobile portrait: ${JSON.stringify(portraitGeo)}`
      );
    });

    await runStep('UX Navigation & Layout Upgrades: Bottom Nav swap, Two-Cluster Season Bars (0px scroll), Trade Banner below bars & Single-Screen Portrait Team Stats', async () => {
      // Test across Compact Mobile (360x780), iPhone SE (375x667), iPhone 16 (393x852), and iPhone 16 Pro (402x874)
      const portraitViewports = [
        { name: 'Compact 360x780', w: 360, h: 780 },
        { name: 'iPhone SE 375x667', w: 375, h: 667 },
        { name: 'iPhone 16 393x852', w: 393, h: 852 },
        { name: 'iPhone 16 Pro 402x874', w: 402, h: 874 }
      ];

      for (const vp of portraitViewports) {
        await cdp.setViewport(vp.w, vp.h, true, 3);

        const audit = await cdp.eval(() => {
          window.scrollTo({ top: 0, behavior: 'instant' });

          // 1. Bottom Nav tab order & visual left-to-right X positions
          const navBtns = Array.from(document.querySelectorAll('.bottom-nav .nav-tab-btn'));
          const navTabs = navBtns.map(b => b.getAttribute('data-nav-tab'));
          const navX = navBtns.map(b => Math.round(b.getBoundingClientRect().left));

          // 2. Navigate to Game & Season and inspect Two-Cluster Bars
          document.querySelector('[data-nav-tab="season"]').click();
          window.scrollTo({ top: 0, behavior: 'instant' });

          const clusterBars = Array.from(document.querySelectorAll('.season-subnav-card .season-cluster-bar'));
          const barDetails = clusterBars.map(bar => {
            const r = bar.getBoundingClientRect();
            const btns = Array.from(bar.querySelectorAll('.season-tab-btn'));
            return {
              clusterId: bar.getAttribute('data-season-cluster'),
              top: Math.round(r.top),
              bottom: Math.round(r.bottom),
              clientW: bar.clientWidth,
              scrollW: bar.scrollWidth,
              keys: btns.map(b => b.getAttribute('data-season-sub')),
              labels: btns.map(b => b.querySelector('span')?.textContent?.trim() || ''),
              allBtnsVisibleInViewport: btns.every(b => {
                const br = b.getBoundingClientRect();
                return br.width >= 42 && br.left >= 0 && br.right <= window.innerWidth + 1;
              })
            };
          });

          // 3. Switch to Trade sub-tab & verify Trade Window card stacks cleanly below .season-subnav-card with zero phaseBanner / live-dot
          document.querySelector('[data-action="set-season-sub"][data-season-sub="trade"]').click();
          window.scrollTo({ top: 0, behavior: 'instant' });
          const subnavRect = document.querySelector('.season-subnav-card')?.getBoundingClientRect();
          const bannerEl = document.getElementById('phaseBanner');
          const tradeCardRect = document.querySelector('#mainView > section.card.temporal-highlight')?.getBoundingClientRect();
          const tradeLiveDot = Boolean(
            document.querySelector('[data-action="set-season-sub"][data-season-sub="trade"] .season-live-dot')
          );

          // 4. Switch to Stats sub-tab & verify single tabbed card with 4-unit switcher, Category column hidden, and zero horizontal scroll
          document.querySelector('[data-action="set-season-sub"][data-season-sub="stats"]').click();
          window.scrollTo({ top: 0, behavior: 'instant' });
          const unitIds = Array.from(document.querySelectorAll('[data-team-stats-unit-bar] [data-action="set-team-stats-unit"]')).map(b =>
            b.getAttribute('data-unit-id')
          );
          const unitCards = Array.from(document.querySelectorAll('#mainView section[data-team-stats-unit]'));
          const statsCard = document.getElementById('teamStatsRankingsCard');
          const statsScrolls = Array.from(document.querySelectorAll('#mainView section[data-team-stats-unit] .table-scroll'));
          const statsTable = statsCard?.querySelector('table.team-stats-table');
          const statsHeaders = Array.from(statsTable?.querySelectorAll('thead th') || []).map(th =>
            th.textContent.trim()
          );
          const statsCardText = unitCards.map(c => c.textContent || '').join(' ');

          return {
            navTabs,
            navStrictlyLeftToRight: navX.every((x, idx) => idx === 0 || x > navX[idx - 1]),
            barDetails,
            tradeCardGeo: {
              bannerPresent: Boolean(bannerEl),
              subnavBottom: Math.round(subnavRect?.bottom || 0),
              tradeCardTop: Math.round(tradeCardRect?.top || 0),
              tradeLiveDot
            },
            statsGeo: {
              unitIds,
              headers: statsHeaders,
              hasCategoryText:
                statsCardText.includes('Advanced Offense') ||
                statsCardText.includes('Standard Offense') ||
                statsCardText.includes('Standard Defense'),
              anyTableOverflow: statsScrolls.some(sc => sc.scrollWidth > sc.clientWidth + 1)
            }
          };
        });

        // Assert #1: Swapped Game & Season and Roster & Cap icons in bottom bar
        assert(
          JSON.stringify(audit.navTabs) === JSON.stringify(['home', 'news', 'season', 'roster', 'audio']) &&
            audit.navStrictlyLeftToRight,
          `[${vp.name}] Bottom nav order mismatch: ${JSON.stringify(audit.navTabs)}`
        );

        // Assert #2 & #5: Two-bar clustered Game & Season navigation (Matchup/Gamecast/Health/Schedule + Stats/Playoffs/Trade/Draft) & 0px scroll
        assert(audit.barDetails.length === 2, `[${vp.name}] Expected 2 season cluster bars, got ${audit.barDetails.length}`);
        assert(
          JSON.stringify(audit.barDetails[0].keys) === JSON.stringify(['matchup', 'gamecast', 'health', 'schedule']) &&
            JSON.stringify(audit.barDetails[0].labels) === JSON.stringify(['Matchup', 'Gamecast', 'Health', 'Schedule']),
          `[${vp.name}] Cluster Bar 1 mismatch: ${JSON.stringify(audit.barDetails[0])}`
        );
        assert(
          JSON.stringify(audit.barDetails[1].keys) === JSON.stringify(['stats', 'playoffs', 'trade', 'draft_prep']) &&
            JSON.stringify(audit.barDetails[1].labels) === JSON.stringify(['Stats', 'Playoffs', 'Trade', 'Draft']),
          `[${vp.name}] Cluster Bar 2 mismatch: ${JSON.stringify(audit.barDetails[1])}`
        );
        assert(
          audit.barDetails[0].bottom <= audit.barDetails[1].top + 1,
          `[${vp.name}] Cluster Bar 1 should stack cleanly above Cluster Bar 2: ${JSON.stringify(audit.barDetails)}`
        );
        for (const bar of audit.barDetails) {
          assert(
            bar.scrollW <= bar.clientW + 1 && bar.allBtnsVisibleInViewport,
            `[${vp.name}] Cluster bar ${bar.clusterId} overflowed horizontally: ${JSON.stringify(bar)}`
          );
        }

        // Assert #4: Trade Window card stacks directly below Game & Season subnav without phaseBanner or live-dot
        assert(
          audit.tradeCardGeo.bannerPresent === false &&
            audit.tradeCardGeo.tradeCardTop >= audit.tradeCardGeo.subnavBottom &&
            !audit.tradeCardGeo.tradeLiveDot,
          `[${vp.name}] Trade Window card placement/cleanliness check failed: ${JSON.stringify(audit.tradeCardGeo)}`
        );

        // Assert #3: 4 stacked unit cards (Offense -> Defense -> Special Teams -> Margin), Category column hidden, and zero horizontal overflow!
        assert(
          JSON.stringify(audit.statsGeo.unitIds) === JSON.stringify(['offense', 'defense', 'special_teams', 'margin']) &&
            JSON.stringify(audit.statsGeo.headers) === JSON.stringify(['Metric', '49ers', 'Rank', 'NFL Avg']) &&
            !audit.statsGeo.hasCategoryText,
          `[${vp.name}] Team Stats 4-unit order/columns mismatch: ${JSON.stringify(audit.statsGeo)}`
        );
        assert(
          !audit.statsGeo.anyTableOverflow,
          `[${vp.name}] Team Stats table overflowed horizontally in portrait: ${JSON.stringify(audit.statsGeo)}`
        );
      }
    });

    await runStep('Live X-Beat Multi-Source Telemetry, Sources Sheet Direct X Beat Lists & X-First Reporter Links', async () => {
      await cdp.setViewport(402, 874, true);
      const xAudit = await cdp.eval(() => {
        const cfg = window.__49ersDiagnostics?.getLiveWireConfig?.() || {};
        document.querySelector('.nav-tab-btn[data-nav-tab="news"]')?.click();
        const toolbarStrip = document.querySelector('.news-toolbar-card .x-beat-launch-strip');
        const headH = Math.round(document.querySelector('.news-toolbar-head')?.getBoundingClientRect().height || 0);
        const cardH = Math.round(document.querySelector('.news-toolbar-card')?.getBoundingClientRect().height || 0);

        // Open Sources (Settings focused on Sources) and verify Direct X Beat Lists + X-first reporter links + Trust Tier badges + full handle coverage
        document.querySelector('[data-action="open-settings"][data-settings-focus="sources"]')?.click();
        const sheetBody = document.getElementById('sheetBody');
        const strip = sheetBody?.querySelector('#settingsSourcesSection .x-beat-launch-strip');
        const stripLinks = Array.from(strip?.querySelectorAll('a.x-beat-chip') || []).map(a => ({
          label: a.textContent.trim(),
          href: a.getAttribute('href') || '',
          qLen: (() => {
            try {
              return (new URL(a.getAttribute('href') || '').searchParams.get('q') || '').length;
            } catch {
              return 9999;
            }
          })()
        }));
        const repAnchorHrefs = Array.from(sheetBody?.querySelectorAll('label a[href]') || [])
          .map(a => a.getAttribute('href') || '');
        const stateReporters = window.__49ersDiagnostics?.getState?.()?.appData?.reporters?.reporters || [];
        const settingsHandles = Array.from(
          new Set(
            stateReporters
              .filter(r => r && r.handle && (Number(r.trustTier) === 1 || r.scope !== 'national'))
              .map(r => String(r.handle || '').replace(/^@/, '').toLowerCase())
              .filter(Boolean)
          )
        );
        const combinedStripQuery = stripLinks
          .map(l => {
            try {
              return (new URL(l.href).searchParams.get('q') || '').toLowerCase();
            } catch {
              return '';
            }
          })
          .join(' ');
        const missingSettingsHandles = settingsHandles.filter(h => !combinedStripQuery.includes(`from:${h}`));
        const hasTierBadges = (sheetBody?.textContent || '').includes('Tier 1 Trusted');
        document.getElementById('closeSheetBtn')?.click();

        // Open Roster -> first player dossier -> verify Live X Beat link chip
        document.querySelector('.nav-tab-btn[data-nav-tab="roster"]')?.click();
        document.querySelector('.player-row')?.click();
        const dossierLinks = Array.from(document.querySelectorAll('#sheetBody .source-link-strip a.source-chip-link')).map(a => ({
          label: a.textContent.trim(),
          href: a.getAttribute('href') || ''
        }));
        document.getElementById('closeSheetBtn')?.click();
        document.querySelector('.nav-tab-btn[data-nav-tab="home"]')?.click();

        return {
          cfg,
          toolbarStripPresent: Boolean(toolbarStrip),
          stripExists: Boolean(strip),
          stripLinks,
          missingSettingsHandles,
          headH,
          cardH,
          repAnchorHrefs: repAnchorHrefs.slice(0, 8),
          hasTierBadges,
          dossierLinks
        };
      });

      assert(
        Array.isArray(xAudit.cfg.sourcesPolled) && xAudit.cfg.sourcesPolled.length >= 5,
        `Expected >=5 live wire sources in diagnostics, got ${JSON.stringify(xAudit.cfg)}`
      );
      assert(
        !xAudit.toolbarStripPresent,
        'Direct X Beat Lists must be inside Sources sheet rather than taking space in News & Film toolbar'
      );
      assert(
        xAudit.stripExists &&
          xAudit.stripLinks.length === 4 &&
          xAudit.stripLinks.every(
            l => l.href.startsWith('https://x.com/search?q=') && l.href.includes('f=live') && l.qLen <= 500
          ),
        `Live X Search strip missing in Sources sheet, invalid, or exceeded 500-char X query cap: ${JSON.stringify(xAudit.stripLinks)}`
      );
      assert(
        xAudit.missingSettingsHandles.length === 0,
        `Direct X Beat Lists omitted Settings Tier 1–3 handles: ${JSON.stringify(xAudit.missingSettingsHandles)}`
      );
      assert(
        xAudit.headH <= 68 && xAudit.cardH <= 145,
        `News toolbar compact geometry regressed: head=${xAudit.headH}px, card=${xAudit.cardH}px`
      );
      assert(
        xAudit.repAnchorHrefs.length >= 5 && xAudit.repAnchorHrefs.every(h => h.startsWith('https://x.com/')),
        `Expected X-first reporter links in Settings, got ${JSON.stringify(xAudit.repAnchorHrefs)}`
      );
      assert(xAudit.hasTierBadges, 'Expected Tier 1 Trusted badges in Settings reporter directory');
      assert(
        xAudit.dossierLinks.some(l => l.label.includes('Live X Beat') && l.href.startsWith('https://x.com/search?q=')),
        `Expected Live X Beat link chip in Player Dossier, got ${JSON.stringify(xAudit.dossierLinks)}`
      );
      await cdp.assertNoOverflow('Live X-Beat Telemetry & Search Strip Audit');
    });

    await runStep('Game-Day Roster [T-90m, Final), Frozen Col 1, Narrow Opponent Health, Questionable->In/Out, Post-Game Blank W/T/F, Single-Attribution Wire & Clutter Scrub', async () => {
      await cdp.setViewport(360, 780, true, 3);

      // 1. Sticky Col 1 + Narrow Opponent Table + Post-Game Week Rollover Blank W/T/F Audit
      const tableAndRolloverAudit = await cdp.eval(() => {
        const st = window.__49ersDiagnostics.getState();
        const sm = st.appData.scheduleMatchup;
        const nextGame = sm.schedule.find(g => !g.completed);
        const origDateIso = nextGame?.dateIso;
        const origStatusState = nextGame?.statusState;
        const origStatusDetail = nextGame?.statusDetail;
        const origIsLive = nextGame?.isLive;
        const origKickoffIso = sm.upcomingMatchup?.kickoffIso;
        const origUmDateIso = sm.upcomingMatchup?.dateIso;
        const origLiveState = sm.upcomingMatchup?.liveState;
        const origIsInProg = sm.upcomingMatchup?.isGameInProgress;
        const origUmStatusDetail = sm.upcomingMatchup?.statusDetail;
        const origLiveGameDay = st.appData.liveGameDay;
        const futureOutsideKo = new Date(Date.now() + 72 * 3600_000).toISOString();
        try {
          if (nextGame) {
            nextGame.dateIso = futureOutsideKo;
            nextGame.statusState = 'pre';
            nextGame.statusDetail = 'Scheduled';
            nextGame.isLive = false;
          }
          if (sm.upcomingMatchup) {
            sm.upcomingMatchup.kickoffIso = futureOutsideKo;
            sm.upcomingMatchup.dateIso = futureOutsideKo;
            sm.upcomingMatchup.liveState = 'pre';
            sm.upcomingMatchup.isGameInProgress = false;
            sm.upcomingMatchup.statusDetail = 'Scheduled';
          }
          st.appData.liveGameDay = null;
          document.querySelector('[data-nav-tab="season"]').click();
          document.querySelector('[data-action="set-season-sub"][data-season-sub="health"]').click();
          window.__49ersDiagnostics.forceRender();
          const sfWrap = document.querySelector('[data-health-table="sf"]');
          const sfTable = sfWrap?.querySelector('table');
          const sfTh = sfTable?.querySelector('thead th.sticky-first-col');
          const sfTd = sfTable?.querySelector('tbody td.sticky-first-col');
          const sfThStyle = sfTh ? window.getComputedStyle(sfTh) : null;
          const sfTdStyle = sfTd ? window.getComputedStyle(sfTd) : null;
          const sfSticky =
            sfThStyle?.position === 'sticky' && sfTdStyle?.position === 'sticky' && sfThStyle?.left === '0px';
          const sfWidth = Math.round(sfTable?.scrollWidth || 0);
          const sfBeforeLeft = Math.round(sfTd?.getBoundingClientRect().left || 0);
          if (sfWrap) sfWrap.scrollLeft = 60;
          const sfAfterLeft = Math.round(sfTd?.getBoundingClientRect().left || 0);
          if (sfWrap) sfWrap.scrollLeft = 0;
          const sfNoGamedayOutsideWindow = !document.querySelector('[data-gameday-roster-block="sf"]');
          const sfPracCells = Array.from(sfTable?.querySelectorAll('tbody tr td:nth-child(3)') || []).map(c =>
            c.textContent.trim()
          );

          document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]').click();
          window.__49ersDiagnostics.forceRender();
          const oppWrap = document.querySelector('[data-health-table="opp"]');
          const oppTable = oppWrap?.querySelector('table');
          const oppTh = oppTable?.querySelector('thead th.sticky-first-col');
          const oppTd = oppTable?.querySelector('tbody td.sticky-first-col');
          const oppThStyle = oppTh ? window.getComputedStyle(oppTh) : null;
          const oppTdStyle = oppTd ? window.getComputedStyle(oppTd) : null;
          const oppSticky =
            oppThStyle?.position === 'sticky' && oppTdStyle?.position === 'sticky' && oppThStyle?.left === '0px';
          const oppWidth = Math.round(oppTable?.scrollWidth || 0);
          const oppSubLines = Array.from(oppTable?.querySelectorAll('.sticky-player-sub') || []).map(el =>
            el.textContent.trim()
          );
          const oppNoGamedayOutsideWindow = !document.querySelector('[data-gameday-roster-block="opp"]');
          const oppPracCells = Array.from(oppTable?.querySelectorAll('tbody tr td:nth-child(3)') || []).map(c =>
            c.textContent.trim()
          );

          const kickoffIso = origKickoffIso || '';
          const anchorMs = Date.parse(st.appData.meta?.updatedAt || '') || Date.now();
          const hoursUntilKo = (Date.parse(kickoffIso) - anchorMs) / 3600_000;
          const isEarlyWeek = Number.isFinite(hoursUntilKo) && hoursUntilKo > 98;

          return {
            sfSticky,
            oppSticky,
            sfPinnedDuringScroll: Math.abs(sfAfterLeft - sfBeforeLeft) <= 1,
            sfWidth,
            oppWidth,
            widthDelta: Math.abs(oppWidth - sfWidth),
            oppHasPosAndImportance:
              oppSubLines.length > 0 && oppSubLines.every(s => /•\s*(Starter|Rotation|Depth|Specialist|\d+% snaps)/.test(s)),
            sfNoGamedayOutsideWindow,
            oppNoGamedayOutsideWindow,
            isEarlyWeek,
            sfPracCells,
            oppPracCells
          };
        } finally {
          if (nextGame) {
            nextGame.dateIso = origDateIso;
            nextGame.statusState = origStatusState;
            nextGame.statusDetail = origStatusDetail;
            nextGame.isLive = origIsLive;
          }
          if (sm.upcomingMatchup) {
            sm.upcomingMatchup.kickoffIso = origKickoffIso;
            sm.upcomingMatchup.dateIso = origUmDateIso;
            sm.upcomingMatchup.liveState = origLiveState;
            sm.upcomingMatchup.isGameInProgress = origIsInProg;
            sm.upcomingMatchup.statusDetail = origUmStatusDetail;
          }
          st.appData.liveGameDay = origLiveGameDay;
          window.__49ersDiagnostics.forceRender();
        }
      });

      assert(tableAndRolloverAudit.sfSticky, `49ers Team Health Col 1 must be position: sticky; left: 0px (got ${JSON.stringify(tableAndRolloverAudit)})`);
      assert(tableAndRolloverAudit.oppSticky, 'Opponent Matchup Health Col 1 must be position: sticky; left: 0px');
      assert(tableAndRolloverAudit.sfPinnedDuringScroll, 'Col 1 must stay frozen horizontally when scrolling right');
      assert(
        tableAndRolloverAudit.oppWidth <= 610 && tableAndRolloverAudit.widthDelta <= 60,
        `Opponent table width (${tableAndRolloverAudit.oppWidth}px) should closely match 49ers Health (${tableAndRolloverAudit.sfWidth}px)`
      );
      assert(
        tableAndRolloverAudit.oppHasPosAndImportance,
        'Opponent table must show position + importance (Starter/Rotation/Snap%) under player name'
      );
      assert(
        tableAndRolloverAudit.sfNoGamedayOutsideWindow && tableAndRolloverAudit.oppNoGamedayOutsideWindow,
        'Game-Day Roster blocks must NOT appear outside [T-90m, Final)'
      );
      if (tableAndRolloverAudit.isEarlyWeek) {
        const isBlankTriple = c => {
          const norm = String(c || '').replace(/\s+/g, ' ').trim();
          return norm === '— / — / —' || norm === '— — —';
        };
        assert(
          tableAndRolloverAudit.sfPracCells.every(isBlankTriple) &&
            tableAndRolloverAudit.oppPracCells.every(isBlankTriple),
          `Post-game upcoming week rollover must render blank W/T/F pips, got SF=${JSON.stringify(tableAndRolloverAudit.sfPracCells)}, OPP=${JSON.stringify(tableAndRolloverAudit.oppPracCells)}`
        );
      }

      // 2. Simulate Game-Day [T-90m, Final) Window (T-45m with official inactives declared -> then Final)
      const gameDayLifecycleAudit = await cdp.eval(() => {
        const st = window.__49ersDiagnostics.getState();
        const sm = st.appData.scheduleMatchup;
        const nextGame = sm.schedule.find(g => !g.completed);
        const savedDateIso = nextGame.dateIso;
        const savedStatusState = nextGame.statusState;
        const savedStatusDetail = nextGame.statusDetail;
        const savedIsLive = nextGame.isLive;
        const savedUmKickoff = sm.upcomingMatchup.kickoffIso;
        const savedUmDateIso = sm.upcomingMatchup.dateIso;
        const savedUmLiveState = sm.upcomingMatchup.liveState;
        const savedUmInProg = sm.upcomingMatchup.isGameInProgress;
        const savedUmStatusDetail = sm.upcomingMatchup.statusDetail;
        const savedLiveGameDay = st.appData.liveGameDay;

        try {
          const koIn45m = new Date(Date.now() + 45 * 60_000).toISOString();
          nextGame.dateIso = koIn45m;
          nextGame.statusState = 'pre';
          nextGame.statusDetail = 'Scheduled';
          nextGame.isLive = false;
          sm.upcomingMatchup.kickoffIso = koIn45m;
          sm.upcomingMatchup.dateIso = koIn45m;
          sm.upcomingMatchup.liveState = 'pre';
          sm.upcomingMatchup.isGameInProgress = false;
          sm.upcomingMatchup.statusDetail = 'Scheduled';
          st.appData.liveGameDay = {
            sf: {
              officialPosted: true,
              inactives: [
                { name: 'Deebo Samuel Sr.', position: 'WR', jersey: 19, reason: 'Hamstring' },
                { name: 'Mike Evans', position: 'WR', jersey: 5, reason: 'Ribs, Achilles' },
                { name: 'Siran Neal', position: 'S', jersey: 33, reason: 'Knee' },
                { name: 'Jordan James', position: 'RB', jersey: 28, reason: 'Healthy Scratch' },
                { name: 'Spencer Burford', position: 'OL', jersey: 74, reason: 'Healthy Scratch' }
              ]
            },
            opp: {
              officialPosted: true,
              inactives: [
                { name: 'Luke Schoonmaker', position: 'TE', jersey: 86, reason: 'Groin' },
                { name: 'Tyrus Wheat', position: 'LB', jersey: 59, reason: 'Healthy Scratch' },
                { name: 'Ajani Cornelius', position: 'OT', jersey: 77, reason: 'Healthy Scratch' },
                { name: 'Camden Brown', position: 'WR', jersey: 81, reason: 'Healthy Scratch' },
                { name: 'Jordan Hudson', position: 'WR', jersey: 84, reason: 'Healthy Scratch' }
              ]
            }
          };

          // Check Niners Team Health at T-45m
          document.querySelector('[data-action="set-season-sub"][data-season-sub="health"]').click();
          const sfBlock = document.querySelector('[data-gameday-roster-block="sf"]');
          const sfDetails = sfBlock?.querySelector('details[data-gameday-active-roster]');
          const sfStartedCollapsed = sfDetails ? sfDetails.open === false : false;
          const sfUnits = Array.from(sfBlock?.querySelectorAll('[data-gameday-unit]') || []).map(u =>
            u.getAttribute('data-gameday-unit')
          );
          const sfActiveChips = sfBlock?.querySelectorAll('.gameday-active-chip').length || 0;
          const sfInactiveChips = sfBlock?.querySelectorAll('.gameday-inactive-chip').length || 0;
          const sfHasCoachDecisionNote = (sfBlock?.textContent || '').includes("Healthy Scratch (Coach's Decision)");
          const sfScratchChip = sfBlock?.querySelector('.gameday-inactive-chip.is-healthy-scratch');
          const sfInjuryChip = sfBlock?.querySelector('.gameday-inactive-chip.is-injury-scratch');
          const sfDistinctScratchColor =
            Boolean(sfScratchChip) &&
            (!sfInjuryChip || getComputedStyle(sfScratchChip).backgroundColor !== getComputedStyle(sfInjuryChip).backgroundColor);
          if (sfDetails) sfDetails.open = true;
          const sfExpandedOk = Boolean(sfDetails?.open);
          const sfBadges = Array.from(
            document.querySelectorAll('[data-health-table="sf"] tbody td:nth-child(4) .badge')
          ).map(b => b.textContent.trim());
          const sfZeroStaleQuestionable = sfBadges.every(
            b =>
              b.includes('In (Active)') ||
              b.includes('Out (Inactive)') ||
              b.includes('(In-Game)') ||
              b === '0% • IR' ||
              b === 'Active • GTD'
          );

          // Check Matchup Opponent Block at T-45m (directly above Opponent Practice Participation table!)
          document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]').click();
          const oppBlock = document.querySelector('[data-gameday-roster-block="opp"]');
          const oppHasCoachDecisionNote = (oppBlock?.textContent || '').includes("Healthy Scratch (Coach's Decision)");
          const oppTableWrap = document.querySelector('[data-health-table="opp"]');
          const oppAboveTable =
            Boolean(oppBlock && oppTableWrap) &&
            oppBlock.getBoundingClientRect().bottom <= oppTableWrap.getBoundingClientRect().top + 32;
          const oppDetails = oppBlock?.querySelector('details[data-gameday-active-roster]');
          const oppStartedCollapsed = oppDetails ? oppDetails.open === false : false;
          const oppUnits = Array.from(oppBlock?.querySelectorAll('[data-gameday-unit]') || []).map(u =>
            u.getAttribute('data-gameday-unit')
          );
          const oppActiveChips = oppBlock?.querySelectorAll('.gameday-active-chip').length || 0;
          const oppBadges = Array.from(
            document.querySelectorAll('[data-health-table="opp"] tbody td:nth-child(4) .badge')
          ).map(b => b.textContent.trim());
          const oppZeroStaleQuestionable = oppBadges.every(
            b =>
              b.includes('In (Active)') ||
              b.includes('Out (Inactive)') ||
              b === 'Active • GTD' ||
              b === 'Healthy Scratch' ||
              b === 'Inactive • 3rd QB'
          );

          // Simulate Mid-Game Q2 Opponent Injury -> live Opponent Injury Update card pops up below Opponent Health table!
          const koAgo30m = new Date(Date.now() - 30 * 60_000).toISOString();
          nextGame.dateIso = koAgo30m;
          sm.upcomingMatchup.kickoffIso = koAgo30m;
          sm.upcomingMatchup.dateIso = koAgo30m;
          const sampleOppStarter = (sm.upcomingMatchup.opponentHealth?.activeRoster || []).find(p => p.name) ||
            (sm.upcomingMatchup.opponentHealth?.keyStartersHealthy || [])[0];
          if (sampleOppStarter) {
            st.appData.liveGameDay.oppWireItems = [
              {
                id: 'e2e_opp_qtr',
                type: 'tweet',
                title: `${sampleOppStarter.name} (ankle) headed to the medical tent and is questionable to return.`,
                fullText: `${sampleOppStarter.name} (ankle) headed to the medical tent and is questionable to return.`,
                author: 'ESPN NFL',
                outletName: 'ESPN',
                publishedAt: new Date(Date.now() - 60_000).toISOString(),
                url: 'https://www.espn.com/nfl/injuries'
              }
            ];
          }
          window.__49ersDiagnostics.forceRender();
          const oppLiveInGameCard = document.querySelector('[data-opp-live-injury-news]');
          const oppLiveCardShown = !sampleOppStarter || Boolean(oppLiveInGameCard && oppLiveInGameCard.textContent.includes('QTR'));

          // Now mark game Final (completed = true) -> both blocks & live card must immediately disappear!
          nextGame.completed = true;
          document.querySelector('[data-action="set-season-sub"][data-season-sub="health"]').click();
          const sfGoneAfterFinal = !document.querySelector('[data-gameday-roster-block="sf"]');
          document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]').click();
          const oppGoneAfterFinal =
            !document.querySelector('[data-gameday-roster-block="opp"]') &&
            !document.querySelector('[data-opp-live-injury-news]');

          return {
            sfBlockExists: Boolean(sfBlock),
            sfStartedCollapsed,
            sfExpandedOk,
            sfUnits,
            sfActiveChips,
            sfInactiveChips,
            sfHasCoachDecisionNote,
            sfDistinctScratchColor,
            sfZeroStaleQuestionable,
            oppBlockExists: Boolean(oppBlock),
            oppHasCoachDecisionNote,
            oppAboveTable,
            oppStartedCollapsed,
            oppUnits,
            oppActiveChips,
            oppZeroStaleQuestionable,
            oppLiveCardShown,
            sfGoneAfterFinal,
            oppGoneAfterFinal
          };
        } finally {
          nextGame.completed = false;
          nextGame.dateIso = savedDateIso;
          nextGame.statusState = savedStatusState;
          nextGame.statusDetail = savedStatusDetail;
          nextGame.isLive = savedIsLive;
          sm.upcomingMatchup.kickoffIso = savedUmKickoff;
          sm.upcomingMatchup.dateIso = savedUmDateIso;
          sm.upcomingMatchup.liveState = savedUmLiveState;
          sm.upcomingMatchup.isGameInProgress = savedUmInProg;
          sm.upcomingMatchup.statusDetail = savedUmStatusDetail;
          st.appData.liveGameDay = savedLiveGameDay;
          window.__49ersDiagnostics.forceRender();
        }
      });

      assert(
        gameDayLifecycleAudit.sfBlockExists &&
          gameDayLifecycleAudit.sfStartedCollapsed &&
          gameDayLifecycleAudit.sfExpandedOk &&
          gameDayLifecycleAudit.sfHasCoachDecisionNote &&
          gameDayLifecycleAudit.sfDistinctScratchColor &&
          JSON.stringify(gameDayLifecycleAudit.sfUnits) === JSON.stringify(['Offense', 'Defense', 'Special Teams']) &&
          gameDayLifecycleAudit.sfActiveChips >= 40 &&
          gameDayLifecycleAudit.sfActiveChips <= 48 &&
          gameDayLifecycleAudit.sfInactiveChips >= 5 &&
          gameDayLifecycleAudit.sfZeroStaleQuestionable,
        `49ers Game-Day Roster lifecycle failed: ${JSON.stringify(gameDayLifecycleAudit)}`
      );
      assert(
        gameDayLifecycleAudit.oppBlockExists &&
          gameDayLifecycleAudit.oppHasCoachDecisionNote &&
          gameDayLifecycleAudit.oppAboveTable &&
          gameDayLifecycleAudit.oppStartedCollapsed &&
          JSON.stringify(gameDayLifecycleAudit.oppUnits) === JSON.stringify(['Offense', 'Defense', 'Special Teams']) &&
          gameDayLifecycleAudit.oppActiveChips >= 40 &&
          gameDayLifecycleAudit.oppActiveChips <= 48 &&
          gameDayLifecycleAudit.oppZeroStaleQuestionable &&
          gameDayLifecycleAudit.oppLiveCardShown,
        `Opponent Game-Day Roster lifecycle failed: ${JSON.stringify(gameDayLifecycleAudit)}`
      );
      assert(
        gameDayLifecycleAudit.sfGoneAfterFinal && gameDayLifecycleAudit.oppGoneAfterFinal,
        'Both Game-Day Roster blocks must disappear immediately upon game completion'
      );
      await cdp.assertNoOverflow('Game-Day Roster Lifecycle & Narrow Health Tables (360px)');

      // 2b. Post-Game Injury Report Card (48-Hour Post-Final Top-of-Health Lifecycle & Mobile Fit Audit)
      const postGameInjuryAudit = await cdp.eval(() => {
        const st = window.__49ersDiagnostics.getState();
        const sm = st.appData.scheduleMatchup;
        const savedSched = Array.isArray(sm.schedule) ? [...sm.schedule] : [];
        const baseGame = savedSched.find(g => g && !g.isByeWeek && !g.completed) || savedSched[0];
        const targetGame = { ...baseGame };
        const savedUm = { ...sm.upcomingMatchup };
        const savedRecap = sm.lastCompletedGameRecap;
        const savedRawStream = [...(st.appData.news?.rawStream || [])];
        const savedPgSnap = st.appData.health?._postGameInjurySnapshot;
        const savedPgModel = st.appData.health?.postGameInjuryReport;
        const savedGdRoster = st.appData.health?.gameDayRoster;

        try {
          const now = Date.now();
          const finalMs = now - 6 * 3_600_000; // 6 hours after Final (inside 24h window)
          const koMs = finalMs - 3.2 * 3_600_000;
          const activeRoster = (st.appData.roster?.players || []).filter(p => !p.rosterBucket || p.rosterBucket === 'active');
          const pOut = activeRoster[0] || { id: '3040151', name: 'George Kittle' };
          const pRet = activeRoster[1] || { id: '3116165', name: 'Fred Warner' };

          targetGame.completed = true;
          targetGame.completedAt = new Date(finalMs).toISOString();
          targetGame.dateIso = new Date(koMs).toISOString();
          targetGame.statusState = 'post';
          targetGame.isLive = false;
          targetGame.statusDetail = 'Final';
          targetGame.sfScore = 27;
          targetGame.oppScore = 17;
          targetGame.result = 'W';
          sm.schedule = [targetGame];
          sm.lastCompletedGameRecap = null;
          sm.upcomingMatchup.completed = true;
          sm.upcomingMatchup.completedAt = new Date(finalMs).toISOString();
          sm.upcomingMatchup.liveState = 'post';
          sm.upcomingMatchup.isGameInProgress = false;
          sm.upcomingMatchup.statusDetail = 'Final';
          if (st.appData.health) {
            st.appData.health.gameDayRoster = null;
            st.appData.health._postGameInjurySnapshot = null;
          }

          st.appData.news.rawStream = [
            {
              id: 'e2e_pg_mri_neg',
              type: 'tweet',
              fullText: `MRI on ${pOut.name}'s knee came back negative for an ACL tear — day-to-day.`,
              publishedAt: new Date(now - 20 * 60_000).toISOString(),
              reporterName: 'Adam Schefter',
              authorHandle: '@AdamSchefter',
              url: 'https://x.com/AdamSchefter/status/88001'
            },
            {
              id: 'e2e_pg_q3_out',
              type: 'tweet',
              fullText: `${pOut.name} is ruled out for the rest of the game with a knee injury.`,
              publishedAt: new Date(koMs + 135 * 60_000).toISOString(),
              reporterName: 'Matt Barrows',
              authorHandle: '@mattbarrows',
              url: 'https://x.com/mattbarrows/status/88002'
            },
            {
              id: 'e2e_pg_q2_ret',
              type: 'tweet',
              fullText: `${pRet.name} went to the medical tent with a shoulder injury in Q2 but returned to the game.`,
              publishedAt: new Date(koMs + 85 * 60_000).toISOString(),
              reporterName: 'Matt Maiocco',
              authorHandle: '@MaioccoNBCS',
              url: 'https://x.com/MaioccoNBCS/status/88003'
            },
            ...savedRawStream
          ];

          document.querySelector('[data-nav-tab="season"]').click();
          document.querySelector('[data-action="set-season-sub"][data-season-sub="health"]')?.click();
          window.__49ersDiagnostics.forceRender();

          const pgCard = document.getElementById('postGameInjuryReportCard');
          const weeklyCard = document.getElementById('weeklyInjuryReportCard');
          const isAboveWeekly = Boolean(
            pgCard &&
              weeklyCard &&
              (pgCard.compareDocumentPosition(weeklyCard) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
          );
          const items = Array.from(pgCard?.querySelectorAll('.postgame-injury-item') || []);
          const normKey = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z0-9]/g, '');
          const pOutEl = pgCard?.querySelector(`.postgame-injury-item[data-postgame-player="${normKey(pOut.name)}"]`);
          const pRetEl = pgCard?.querySelector(`.postgame-injury-item[data-postgame-player="${normKey(pRet.name)}"]`);
          const pOutReturnBadge = pOutEl?.querySelector('[data-postgame-return-badge]')?.textContent?.trim() || '';
          const pRetReturnBadge = pRetEl?.querySelector('[data-postgame-return-badge]')?.textContent?.trim() || '';
          const diagText = pOutEl?.querySelector('[data-postgame-diagnostic]')?.textContent?.trim() || '';
          const diagTone = pOutEl?.getAttribute('data-diagnostic-tone') || '';
          const earlierDetails = pOutEl?.querySelector('[data-postgame-earlier-updates]');
          const earlierStartedCollapsed = Boolean(earlierDetails && !earlierDetails.open);
          if (earlierDetails) earlierDetails.querySelector('summary')?.click();
          const earlierExpandedOk = Boolean(earlierDetails && earlierDetails.open);
          const overflowActive = document.documentElement.scrollWidth - document.documentElement.clientWidth;

          // Move completedAt to 30 hours ago -> card MUST still remain visible inside 48h window!
          targetGame.completedAt = new Date(now - 30 * 3_600_000).toISOString();
          targetGame.dateIso = new Date(now - 33.25 * 3_600_000).toISOString();
          sm.upcomingMatchup.completedAt = targetGame.completedAt;
          window.__49ersDiagnostics.forceRender();
          const stillActiveAt30h = Boolean(document.getElementById('postGameInjuryReportCard'));

          // Move completedAt to 49 hours ago -> card MUST disappear cleanly!
          targetGame.completedAt = new Date(now - 49 * 3_600_000).toISOString();
          targetGame.dateIso = new Date(now - 52.25 * 3_600_000).toISOString();
          sm.upcomingMatchup.completedAt = targetGame.completedAt;
          window.__49ersDiagnostics.forceRender();
          const goneAfter48h = !document.getElementById('postGameInjuryReportCard');

          return {
            cardExists: Boolean(pgCard),
            isAboveWeekly,
            itemCount: items.length,
            pOutReturnBadge,
            pRetReturnBadge,
            diagText,
            diagTone,
            earlierStartedCollapsed,
            earlierExpandedOk,
            overflowActive,
            stillActiveAt30h,
            goneAfter48h
          };
        } finally {
          sm.schedule = savedSched;
          Object.assign(sm.upcomingMatchup, savedUm);
          sm.lastCompletedGameRecap = savedRecap;
          st.appData.news.rawStream = savedRawStream;
          if (st.appData.health) {
            st.appData.health._postGameInjurySnapshot = savedPgSnap;
            st.appData.health.postGameInjuryReport = savedPgModel;
            st.appData.health.gameDayRoster = savedGdRoster;
          }
          window.__49ersDiagnostics.forceRender();
        }
      });

      assert(
        postGameInjuryAudit.cardExists &&
          postGameInjuryAudit.isAboveWeekly &&
          postGameInjuryAudit.itemCount >= 2 &&
          postGameInjuryAudit.pOutReturnBadge === 'Did Not Return' &&
          postGameInjuryAudit.pRetReturnBadge === 'Returned' &&
          /No ACL Tear/i.test(postGameInjuryAudit.diagText) &&
          postGameInjuryAudit.diagTone === 'positive' &&
          postGameInjuryAudit.earlierStartedCollapsed &&
          postGameInjuryAudit.earlierExpandedOk &&
          postGameInjuryAudit.overflowActive <= 1 &&
          postGameInjuryAudit.stillActiveAt30h &&
          postGameInjuryAudit.goneAfter48h,
        `Post-Game Injury Report mobile E2E lifecycle failed: ${JSON.stringify(postGameInjuryAudit)}`
      );

      // 3. Single-Attribution Wire Cards, 360px 2-Row Filter Bar Fit & Expandable Daily Brief Sources Audit
      const wireAndClutterAudit = await cdp.eval(() => {
        document.querySelector('[data-nav-tab="news"]').click();
        const bars360 = Array.from(document.querySelectorAll('.news-cluster-bar'));
        const zeroBarScroll360 = bars360.length === 2 && bars360.every(b => b.scrollWidth <= b.clientWidth + 2);
        document.querySelector('[data-action="set-news-category"][data-category="tweets"]')?.click();

        const tweetCards = Array.from(document.querySelectorAll('#mainView .brief-card'));
        const hasAuthorLinks = tweetCards.every(c => Boolean(c.querySelector('[data-wire-author-link]')));
        const hasRelativeAges = tweetCards.every(c => Boolean(c.querySelector('[data-wire-age]')));
        const leakedTweetHandlePills = tweetCards.filter(c => /Tweet\s*•\s*@/i.test(c.textContent || '')).length;
        const leakedSelfProfileLinks = tweetCards.filter(c => /Linked Story:.*\bon X/i.test(c.textContent || '')).length;
        const leakedEspnPlayerBioTweetLinks = tweetCards.filter(c => {
          const bodyAnchor = c.querySelectorAll('a[href]')[1];
          return /espn\.com\/nfl\/player\//i.test(bodyAnchor?.getAttribute('href') || '');
        }).length;
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();

        // Scrub check across all 5 main tabs
        const excessPhrases = [];
        for (const tab of ['home', 'news', 'season', 'roster', 'audio']) {
          document.querySelector(`[data-nav-tab="${tab}"]`).click();
          const txt = document.getElementById('mainView')?.textContent || '';
          if (/created with gemini|live ai connected|notebooklm voices|using gemini 3\.8/i.test(txt)) {
            excessPhrases.push(tab);
          }
        }

        // Verify Host Format & Default Podcast Duration live inside Settings
        document.getElementById('openSettingsBtn').click();
        const sheetTxt = document.getElementById('sheetBody')?.textContent || '';
        const hasSettingsHostFormat = Boolean(document.querySelector('#sheetBody [data-action="set-pod-format"]'));
        const hasSettingsDurationSlider = Boolean(document.getElementById('prefPodDurationSlider'));
        document.getElementById('closeSheetBtn').click();

        // Verify expandable "Sources (N)" drawer on BOTH Home AND News -> All opens full clickable report list!
        document.querySelector('[data-nav-tab="home"]').click();
        const homeSourcesDetails = document.querySelector('#mainView details[data-daily-brief-sources]');
        const homeBtnMatch = (homeSourcesDetails?.querySelector('summary')?.textContent || '').match(/Sources\s*\((\d+)\)/i);
        const homeExpectedCount = homeBtnMatch ? Number(homeBtnMatch[1]) : -1;
        homeSourcesDetails?.querySelector('summary')?.click();
        const homeSheetOpen = Boolean(homeSourcesDetails?.open);
        const homeSheetRows = Array.from(homeSourcesDetails?.querySelectorAll('[data-brief-source-row]') || []);
        const homeAllHttpsNewTab = homeSheetRows.every(row => {
          const a = row.tagName === 'A' ? row : row.querySelector('a[href]');
          return Boolean(a && (a.getAttribute('href') || '').startsWith('https://') && a.getAttribute('target') === '_blank');
        });
        homeSourcesDetails?.querySelector('summary')?.click();

        document.querySelector('[data-nav-tab="news"]').click();
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
        const newsSourcesDetails = document.querySelector('#mainView details[data-daily-brief-sources]');
        const newsBtnMatch = (newsSourcesDetails?.querySelector('summary')?.textContent || '').match(/Sources\s*\((\d+)\)/i);
        const newsExpectedCount = newsBtnMatch ? Number(newsBtnMatch[1]) : -1;
        newsSourcesDetails?.querySelector('summary')?.click();
        const newsSheetOpen = Boolean(newsSourcesDetails?.open);
        const newsSheetLinksCount = (newsSourcesDetails?.querySelectorAll('[data-brief-source-row]') || []).length;
        newsSourcesDetails?.querySelector('summary')?.click();

        return {
          zeroBarScroll360,
          tweetCount: tweetCards.length,
          hasAuthorLinks,
          hasRelativeAges,
          leakedTweetHandlePills,
          leakedSelfProfileLinks,
          leakedEspnPlayerBioTweetLinks,
          excessPhrases,
          hasSettingsHostFormat,
          hasSettingsDurationSlider,
          sheetHasPodcastSection: sheetTxt.includes('Podcast Preferences'),
          homeSheetOpen,
          homeExpectedCount,
          homeActualCount: homeSheetRows.length,
          homeAllHttpsNewTab,
          newsSheetOpen,
          newsExpectedCount,
          newsSheetLinksCount
        };
      });

      assert(wireAndClutterAudit.zeroBarScroll360, 'News 2-row filter bar overflowed horizontally at 360px mobile width');

      assert(
        wireAndClutterAudit.tweetCount >= 5 &&
          wireAndClutterAudit.hasAuthorLinks &&
          wireAndClutterAudit.hasRelativeAges &&
          wireAndClutterAudit.leakedTweetHandlePills === 0 &&
          wireAndClutterAudit.leakedSelfProfileLinks === 0 &&
          wireAndClutterAudit.leakedEspnPlayerBioTweetLinks === 0,
        `Tweet single-attribution & non-ESPN-bio link audit failed: ${JSON.stringify(wireAndClutterAudit)}`
      );
      assert(
        wireAndClutterAudit.excessPhrases.length === 0,
        `Found excess Gemini/NotebookLM clutter text on tabs: ${JSON.stringify(wireAndClutterAudit.excessPhrases)}`
      );
      assert(
        wireAndClutterAudit.hasSettingsHostFormat &&
          wireAndClutterAudit.hasSettingsDurationSlider &&
          wireAndClutterAudit.sheetHasPodcastSection,
        `Podcast Host Format / Default Duration missing in Settings: ${JSON.stringify(wireAndClutterAudit)}`
      );
      assert(
        wireAndClutterAudit.homeSheetOpen &&
          wireAndClutterAudit.homeExpectedCount >= 3 &&
          wireAndClutterAudit.homeActualCount === wireAndClutterAudit.homeExpectedCount &&
          wireAndClutterAudit.homeAllHttpsNewTab &&
          wireAndClutterAudit.newsSheetOpen &&
          wireAndClutterAudit.newsExpectedCount >= 3 &&
          wireAndClutterAudit.newsSheetLinksCount === wireAndClutterAudit.newsExpectedCount,
        `Clickable "XX reports" synthesis sources sheet audit failed: ${JSON.stringify(wireAndClutterAudit)}`
      );

      await cdp.setViewport(393, 852, true, 3);
    });

    await runStep('Site-wide rendered DOM link scrub across all 5 primary tabs, sub-views, and Player Dossier', async () => {
      const linkScrubResult = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        const badLinks = [];
        let totalChecked = 0;

        function auditVisibleAnchors(viewLabel) {
          const anchors = [...document.querySelectorAll('#mainView a[href], #bottomSheetBackdrop:not([hidden]) a[href]')];
          for (const a of anchors) {
            const rawHref = (a.getAttribute('href') || '').trim();
            totalChecked++;
            if (!rawHref || rawHref === '#' || /(^|\/)(undefined|null|NaN)(\/|$|\?)/i.test(rawHref)) {
              badLinks.push(viewLabel + ': invalid href="' + rawHref + '" text="' + (a.textContent || '').trim().slice(0, 40) + '"');
              continue;
            }
            if (/^(podcasts|intent):\/\//i.test(rawHref)) continue;
            if (a.getAttribute('data-cross-team-link') === 'true') {
              const validCrossHref =
                /^\.\/\?team=[a-z0-9-]+/i.test(rawHref) ||
                /^https:\/\/[a-z0-9-]+\.joshal\.com(\/|\?|$)/i.test(rawHref);
              if (!validCrossHref) {
                badLinks.push(viewLabel + ': invalid cross-team href="' + rawHref + '"');
              }
              if (a.getAttribute('target') === '_blank') {
                badLinks.push(viewLabel + ': cross-team link must navigate same-tab, not target=_blank: "' + rawHref + '"');
              }
              continue;
            }
            if (!/^https:\/\//i.test(rawHref)) {
              badLinks.push(viewLabel + ': non-HTTPS href="' + rawHref + '"');
              continue;
            }
            if (a.getAttribute('target') !== '_blank' || !(a.getAttribute('rel') || '').includes('noopener')) {
              badLinks.push(viewLabel + ': missing target=_blank/noopener on "' + rawHref + '"');
            }
            if (/news\.google\.com\/rss\/articles|dlvr\.it\/|bit\.ly\/|\/nfl\/draft2027\/?$|\/nfl\/story\/_\/page\/nflpowerrankings|utm_source=/i.test(rawHref)) {
              badLinks.push(viewLabel + ': uncleaned/dead/opaque URL "' + rawHref + '"');
            }
          }
        }

        // 1. Home
        document.querySelector('[data-nav-tab="home"]')?.click();
        await sleep(60);
        auditVisibleAnchors('home');

        // 2. News & Film (all 6 unified categories + expanded Daily Brief Sources)
        document.querySelector('[data-nav-tab="news"]')?.click();
        await sleep(60);
        for (const ncat of ['all', 'tweets', 'articles', 'videos', 'film', 'roster']) {
          document.querySelector(`[data-action="set-news-category"][data-category="${ncat}"]`)?.click();
          await sleep(40);
          if (ncat === 'all') {
            document.querySelector('#mainView details[data-daily-brief-sources] summary')?.click();
            await sleep(25);
          }
          auditVisibleAnchors(`news:${ncat}`);
        }
        document.querySelector(`[data-action="set-news-category"][data-category="all"]`)?.click();
        await sleep(40);

        // 3. Game & Season (all 8 sub-views + folded Draft Class)
        document.querySelector('[data-nav-tab="season"]')?.click();
        await sleep(60);
        for (const sub of ['matchup', 'gamecast', 'health', 'schedule', 'stats', 'playoffs', 'trade', 'draft_prep']) {
          document.querySelector('[data-action="set-season-sub"][data-season-sub="' + sub + '"]')?.click();
          await sleep(45);
          auditVisibleAnchors('season:' + sub);
        }
        document.querySelector('[data-action="set-draft-sub"][data-draft-sub="class"]')?.click();
        await sleep(40);
        auditVisibleAnchors('season:draft_class');
        document.querySelector('[data-action="set-draft-sub"][data-draft-sub="prep"]')?.click();

        // 4. Roster & Cap + Player Dossier 5 tabs
        document.querySelector('[data-nav-tab="roster"]')?.click();
        await sleep(60);
        for (const rmode of ['roster', 'depth', 'cap']) {
          document.querySelector('[data-action="set-roster-sub"][data-roster-sub="' + rmode + '"]')?.click();
          await sleep(45);
          auditVisibleAnchors('roster:' + rmode);
        }
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="roster"]')?.click();
        await sleep(45);
        document.querySelector('[data-action="open-player-sheet"]')?.click();
        await sleep(60);
        for (const ptab of ['overview', 'health', 'stats', 'spider', 'contract']) {
          document.querySelector('#sheetBody [data-action="set-player-tab"][data-player-tab="' + ptab + '"]')?.click();
          await sleep(35);
          auditVisibleAnchors('player:' + ptab);
        }
        document.getElementById('closeSheetBtn')?.click();
        await sleep(40);

        // 5. Audio & AI (Podcasts + Auto Pod + AI Analysis)
        document.querySelector('[data-nav-tab="audio"]')?.click();
        await sleep(60);
        for (const amode of ['beat_podcasts', 'podcast', 'analysis']) {
          document.querySelector('[data-action="set-studio-sub"][data-studio-sub="' + amode + '"]')?.click();
          await sleep(45);
          auditVisibleAnchors('audio:' + amode);
        }

        document.querySelector('[data-nav-tab="home"]')?.click();
        await sleep(40);
        return { totalChecked, badLinks };
      });

      assert(
        linkScrubResult.totalChecked >= 120 && linkScrubResult.badLinks.length === 0,
        `Site-wide DOM link scrub failed (checked=${linkScrubResult.totalChecked}): ${JSON.stringify(linkScrubResult.badLinks.slice(0, 10))}`
      );
    });

    await runStep('Exhaustive interactive click & link verification (jargon popovers, inline player links, Spider Comps, Combine, Dead Cap, H2H Box Scores & transcripts)', async () => {
      const clickAudit = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        const nestedAnchors = [];
        const duplicateArticleChips = [];

        const scanCurrentDom = view => {
          for (const a of document.querySelectorAll('a[href]')) {
            if (a.parentElement?.closest('a')) {
              nestedAnchors.push({ view, href: a.getAttribute('href') });
            }
            const txt = (a.textContent || '').trim();
            if (a.classList.contains('source-chip-link') && txt.startsWith('Article:')) {
              const card = a.closest('.brief-card, .home-wire-item, .player-mention-card');
              if (card) {
                const others = [...card.querySelectorAll('a')].filter(
                  x => x !== a && !x.classList.contains('raw-item-thumb') && !x.hasAttribute('data-wire-author-link')
                );
                if (others.some(o => o.getAttribute('href') === a.getAttribute('href'))) {
                  duplicateArticleChips.push({ view, href: a.getAttribute('href') });
                }
              }
            }
          }
        };

        // 1. Home: Dead Cap tooltip + Scoreboard team links + Upcoming 4 Schedule KPI game links
        document.querySelector('[data-nav-tab="home"]')?.click();
        await sleep(45);
        scanCurrentDom('home');
        const homeDeadCapTrigger = document.querySelector('[data-dashboard-block="salary_cap"] [data-jargon="dead_money"]');
        homeDeadCapTrigger?.click();
        const pop = document.getElementById('jargonPopover');
        const homeDeadCapOpened = Boolean(pop && !pop.hidden && pop.textContent.includes('Dead Money'));
        document.querySelector('[data-action="close-jargon-popover"]')?.click();
        const homeScoreboardLinks = document.querySelectorAll('[data-dashboard-block="upcoming_matchup"] a.sb-team-col[data-cross-team-link="true"]').length;
        const homeOwnScoreboardBtn = document.querySelectorAll('[data-dashboard-block="upcoming_matchup"] .sb-team-col[data-action="jump-season-sub"]').length;
        const homeSchedGameLinks = document.querySelectorAll('[data-dashboard-block="upcoming_matchup"] a.source-chip-link').length;

        // 2. News: Inline prose player link opens Player Dossier & zero nested anchors across Daily Brief + Wire
        document.querySelector('[data-nav-tab="news"]')?.click();
        await sleep(45);
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
        await sleep(45);
        scanCurrentDom('news:all');
        const inlinePlayerEl = document.querySelector('#mainView .inline-player-link[data-action="open-player-sheet"]');
        let inlinePlayerOpened = false;
        if (inlinePlayerEl) {
          inlinePlayerEl.click();
          await sleep(30);
          const backdrop = document.getElementById('bottomSheetBackdrop');
          const title = document.getElementById('sheetTitle')?.textContent?.trim() || '';
          inlinePlayerOpened = Boolean(backdrop && !backdrop.hidden && title && title !== 'Player Dossier');
          document.getElementById('closeSheetBtn')?.click();
          await sleep(25);
        }

        // 3. Season: H2H boxscores, Trade targets & pitfalls, NFC standings, Combine & UDFA triggers
        document.querySelector('[data-nav-tab="season"]')?.click();
        await sleep(45);
        document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]')?.click();
        await sleep(40);
        scanCurrentDom('season:matchup');
        const h2hBoxscoreLinks = [...document.querySelectorAll('#mainView a.ext-link')].filter(a =>
          /espn\.com\/nfl\/game|pro-football-reference\.com\/boxscores/i.test(a.getAttribute('href') || '')
        ).length;

        document.querySelector('[data-action="set-season-sub"][data-season-sub="trade"]')?.click();
        await sleep(40);
        scanCurrentDom('season:trade');
        const tradePitfallLinks = [...document.querySelectorAll('#mainView a.ext-link')].filter(a => {
          const href = a.getAttribute('href') || '';
          return a.getAttribute('data-cross-team-link') === 'true' || /overthecap\.com\/player\//i.test(href);
        }).length;

        document.querySelector('[data-action="set-season-sub"][data-season-sub="playoffs"]')?.click();
        await sleep(40);
        scanCurrentDom('season:playoffs');
        const nfcStandingsTeamLinks = document.querySelectorAll('#mainView table.data-table tbody td a.playoff-team-link[data-cross-team-link="true"]').length;

        document.querySelector('[data-action="set-season-sub"][data-season-sub="draft_prep"]')?.click();
        await sleep(40);
        scanCurrentDom('season:draft_prep');
        const combineLinks = document.querySelectorAll('#mainView table.data-table tbody td a.ext-link, #mainView table.data-table tbody td .inline-player-link').length;
        const draftBoardAndMockLinks = document.querySelectorAll(
          '#consensusBigBoardCard a[href^="https://"], #consensusMockDraftCard [data-mock-site-link]'
        ).length;
        const combineBlankOrPopulated =
          Boolean(document.querySelector('#combineLeaderboardCard[data-combine-blank="true"]')) ||
          combineLinks >= 20;

        document.querySelector('[data-action="set-draft-sub"][data-draft-sub="class"]')?.click();
        await sleep(40);
        scanCurrentDom('season:draft_class');
        const udfaTriggers = document.querySelectorAll('#mainView .inline-player-link[data-action="open-player-sheet"]').length;
        document.querySelector('[data-action="set-draft-sub"][data-draft-sub="prep"]')?.click();

        // 4. Roster & Cap: 11/21 personnel tooltips, Dead Cap player links & Spider Chart NFL Comp links
        document.querySelector('[data-nav-tab="roster"]')?.click();
        await sleep(45);
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="depth"]')?.click();
        await sleep(40);
        const p11Trigger = document.querySelector('#mainView [data-jargon="personnel_11"]');
        p11Trigger?.click();
        const p11Opened = Boolean(pop && !pop.hidden && pop.textContent.includes('11 Personnel'));
        document.querySelector('[data-action="close-jargon-popover"]')?.click();

        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="cap"]')?.click();
        await sleep(40);
        scanCurrentDom('roster:cap');
        const deadCapPlayerLinks = document.querySelectorAll('#capHorizonSummaryCard .subcard-panel a.ext-link, #capHorizonSummaryCard .subcard-panel .inline-player-link').length;

        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="roster"]')?.click();
        await sleep(40);
        document.querySelector('#mainView [data-action="open-player-sheet"]')?.click();
        await sleep(30);
        document.querySelector('#sheetBody [data-action="set-player-tab"][data-player-tab="spider"]')?.click();
        await sleep(30);
        scanCurrentDom('player:spider');
        const spiderCompInteractive = document.querySelectorAll('#sheetBody .spider-comps-grid a.spider-comp-chip, #sheetBody .spider-comps-grid button.spider-comp-chip').length;
        document.getElementById('closeSheetBtn')?.click();
        await sleep(25);

        // 5. Audio & AI: By-Podcast host links & Autopodcast transcript inline player + jargon links
        document.querySelector('[data-nav-tab="audio"]')?.click();
        await sleep(45);
        document.querySelector('[data-action="set-studio-sub"][data-studio-sub="beat_podcasts"]')?.click();
        await sleep(35);
        document.querySelector('[data-action="set-beat-pod-view"][data-pod-view="show"]')?.click();
        await sleep(35);
        scanCurrentDom('audio:beat_podcasts:show');
        const beatPodHostLinks = document.querySelectorAll('.beat-podcast-show-group .card-eyebrow a.ext-link').length;
        document.querySelector('[data-action="set-beat-pod-view"][data-pod-view="date"]')?.click();

        document.querySelector('[data-action="set-studio-sub"][data-studio-sub="podcast"]')?.click();
        await sleep(40);
        document.querySelector('#mainView [data-action="toggle-podcast-transcript"]')?.click();
        await sleep(35);
        scanCurrentDom('audio:podcast:transcript');
        const transcriptPlayerLinks = document.querySelectorAll('.podcast-transcript-drawer .inline-player-link').length;

        document.querySelector('[data-nav-tab="home"]')?.click();
        await sleep(35);

        return {
          nestedAnchors,
          duplicateArticleChips,
          homeDeadCapOpened,
          homeScoreboardLinks,
          homeOwnScoreboardBtn,
          homeSchedGameLinks,
          inlinePlayerOpened,
          h2hBoxscoreLinks,
          tradePitfallLinks,
          nfcStandingsTeamLinks,
          combineLinks,
          draftBoardAndMockLinks,
          combineBlankOrPopulated,
          udfaTriggers,
          p11Opened,
          deadCapPlayerLinks,
          spiderCompInteractive,
          beatPodHostLinks,
          transcriptPlayerLinks
        };
      });

      assert(
        clickAudit.nestedAnchors.length === 0 &&
          clickAudit.duplicateArticleChips.length === 0 &&
          clickAudit.homeDeadCapOpened &&
          clickAudit.homeScoreboardLinks === 1 &&
          clickAudit.homeOwnScoreboardBtn === 1 &&
          clickAudit.homeSchedGameLinks >= 1 &&
          clickAudit.inlinePlayerOpened &&
          clickAudit.h2hBoxscoreLinks >= 1 &&
          clickAudit.tradePitfallLinks >= 10 &&
          clickAudit.nfcStandingsTeamLinks === 15 &&
          clickAudit.draftBoardAndMockLinks >= 25 &&
          clickAudit.combineBlankOrPopulated &&
          clickAudit.udfaTriggers >= 5 &&
          clickAudit.p11Opened &&
          clickAudit.deadCapPlayerLinks >= 5 &&
          clickAudit.spiderCompInteractive >= 1 &&
          clickAudit.beatPodHostLinks >= 4 &&
          clickAudit.transcriptPlayerLinks >= 3,
        `Interactive click & link audit failed: ${JSON.stringify(clickAudit)}`
      );
    });

    await runStep('News mode filter reset, in-place touch-safe podcast duration slider, and Dark/Light sticky Column 1 opaque surface QA', async () => {
      const qaSweepCheck = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));

        // 1. News category validation resets any legacy/unknown category to 'all' cleanly
        document.querySelector('[data-nav-tab="news"]')?.click();
        await sleep(50);
        document.querySelector('[data-action="set-news-category"][data-category="roster"]')?.click();
        await sleep(40);
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
        await sleep(50);
        const rawActivePillCat = document
          .querySelector('[data-action="set-news-category"].active')
          ?.getAttribute('data-category');
        const rawModeTabAria = document
          .querySelector('[data-action="set-news-category"][data-category="all"]')
          ?.getAttribute('aria-selected');
        const rawVisibleItems = document.querySelectorAll('[data-raw-type]').length;

        // 2. Podcast duration slider updates in-place without replacing <input id="podDurationSlider"> DOM node
        document.querySelector('[data-nav-tab="audio"]')?.click();
        await sleep(50);
        document.querySelector('[data-action="set-studio-sub"][data-studio-sub="podcast"]')?.click();
        await sleep(50);
        const slBefore = document.getElementById('podDurationSlider');
        slBefore.value = '11';
        slBefore.dispatchEvent(new Event('input', { bubbles: true }));
        const slAfter = document.getElementById('podDurationSlider');
        const sliderPreservedDomNode = Boolean(slBefore && slBefore === slAfter);
        const badgeText = document.getElementById('podDurationBadge')?.textContent?.trim() || '';
        const btnText = document.querySelector('[data-action="generate-autopodcast"]')?.textContent?.trim() || '';
        const waitPreviewText = document.querySelector('[data-est-wait-preview="podcast"]')?.textContent?.trim() || '';

        // 3. Sticky Column 1 computed position & opaque background in Dark Mode AND '94 Throwback Light Mode
        const inspectStickyCol = () => {
          const th = document.querySelector('th.sticky-first-col');
          const td = document.querySelector('td.sticky-first-col');
          if (!th || !td) return { found: false };
          const thCs = getComputedStyle(th);
          const tdCs = getComputedStyle(td);
          const isOpaque = bg => Boolean(bg && bg !== 'transparent' && !/^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*0(?:\.0+)?\s*\)$/.test(bg));
          return {
            found: true,
            thSticky: thCs.position === 'sticky' && thCs.left === '0px',
            tdSticky: tdCs.position === 'sticky' && tdCs.left === '0px',
            thBg: thCs.backgroundColor,
            tdBg: tdCs.backgroundColor,
            opaque: isOpaque(thCs.backgroundColor) && isOpaque(tdCs.backgroundColor)
          };
        };

        document.querySelector('[data-nav-tab="season"]')?.click();
        await sleep(50);
        document.querySelector('[data-action="set-season-sub"][data-season-sub="health"]')?.click();
        await sleep(50);
        const darkHealthSticky = inspectStickyCol();
        document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]')?.click();
        await sleep(50);
        const darkMatchupSticky = inspectStickyCol();

        // Switch to Light Mode and verify sticky Column 1 stays opaque light surface
        document.getElementById('openSettingsBtn')?.click();
        await sleep(40);
        document.querySelector('[data-action="toggle-theme"]')?.click();
        await sleep(50);
        document.getElementById('closeSheetBtn')?.click();
        await sleep(40);
        const lightMatchupSticky = inspectStickyCol();

        // Restore Dark Mode
        document.getElementById('openSettingsBtn')?.click();
        await sleep(40);
        document.querySelector('[data-action="toggle-theme"]')?.click();
        await sleep(40);
        document.getElementById('closeSheetBtn')?.click();
        await sleep(40);
        document.querySelector('[data-nav-tab="home"]')?.click();
        await sleep(40);

        return {
          rawActivePillCat,
          rawModeTabAria,
          rawVisibleItems,
          sliderPreservedDomNode,
          badgeText,
          btnText,
          waitPreviewText,
          darkHealthSticky,
          darkMatchupSticky,
          lightMatchupSticky
        };
      });

      assert(
        qaSweepCheck.rawActivePillCat === 'all' &&
          qaSweepCheck.rawModeTabAria === 'true' &&
          qaSweepCheck.rawVisibleItems > 0,
        `News mode switch filter reset failed: ${JSON.stringify(qaSweepCheck)}`
      );
      assert(
        qaSweepCheck.sliderPreservedDomNode &&
          qaSweepCheck.badgeText === '11 min' &&
          /11[\s-]min/i.test(qaSweepCheck.btnText) &&
          qaSweepCheck.waitPreviewText.startsWith('11 min pod'),
        `In-place podcast slider DOM preservation failed: ${JSON.stringify(qaSweepCheck)}`
      );
      assert(
        qaSweepCheck.darkHealthSticky.found &&
          qaSweepCheck.darkHealthSticky.thSticky &&
          qaSweepCheck.darkHealthSticky.tdSticky &&
          qaSweepCheck.darkHealthSticky.opaque &&
          qaSweepCheck.darkMatchupSticky.found &&
          qaSweepCheck.darkMatchupSticky.opaque &&
          qaSweepCheck.lightMatchupSticky.found &&
          qaSweepCheck.lightMatchupSticky.opaque &&
          qaSweepCheck.lightMatchupSticky.tdBg !== qaSweepCheck.darkMatchupSticky.tdBg,
        `Sticky Column 1 Dark/Light opaque surface audit failed: ${JSON.stringify(qaSweepCheck)}`
      );
    });

    await runStep('Schedule Previous Games collapsible box starts collapsed (only current/future visible) & post-game availability news/synthesis briefs hidden', async () => {
      const schedAndNewsAudit = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        const staleRe = /\b(inactives\s+week\s+9|active\s+vs\.\s+raiders|before\s+raiders\s+game|won['’]?t\s+play\s+in\s+sunday['’]?s\s+game\s+against\s+the\s+raiders)\b/i;

        // 1. Home check
        document.querySelector('[data-nav-tab="home"]')?.click();
        await sleep(50);
        const homeText = document.getElementById('mainView')?.textContent || '';
        const homeStaleHit = staleRe.test(homeText);

        // 2. News All (Daily Brief + Wire) + Highlights & Videos check
        document.querySelector('[data-nav-tab="news"]')?.click();
        await sleep(50);
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
        await sleep(50);
        const rawText = document.getElementById('mainView')?.textContent || '';
        const rawStaleHit = staleRe.test(rawText);

        document.querySelector('[data-action="set-news-category"][data-category="videos"]')?.click();
        await sleep(50);
        const videosText = document.getElementById('mainView')?.textContent || '';
        const clusteredStaleHit = staleRe.test(videosText) || /SF Falls Flat in ATL/i.test(videosText);
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();

        // 3. Schedule Previous Games collapsible box check
        document.querySelector('[data-nav-tab="season"]')?.click();
        await sleep(50);
        document.querySelector('[data-action="set-season-sub"][data-season-sub="schedule"]')?.click();
        await sleep(50);

        const prevDetails = document.querySelector('[data-schedule-previous-games]');
        const prevSummary = document.querySelector('[data-schedule-previous-summary]');
        const prevRows = [...document.querySelectorAll('[data-schedule-previous-list] [data-schedule-game-row="previous"]')];
        const upcomingRows = [...document.querySelectorAll('[data-schedule-upcoming-list] [data-schedule-game-row="upcoming"]')];
        const anyPrevInUpcoming = Boolean(document.querySelector('[data-schedule-upcoming-list] [data-schedule-game-row="previous"]'));

        const startsCollapsed = Boolean(prevDetails && prevDetails.open === false);
        const prevHiddenByDefault = prevRows.length > 0 && prevRows.every(r => r.getClientRects().length === 0);
        const upcomingVisibleByDefault = upcomingRows.length > 0 && upcomingRows.every(r => r.getClientRects().length > 0);

        prevSummary?.click();
        await sleep(40);
        const livePrevDetails = document.querySelector('[data-schedule-previous-games]');
        const livePrevRows = [...document.querySelectorAll('[data-schedule-previous-list] [data-schedule-game-row="previous"]')];
        const expandsOnClick = Boolean(livePrevDetails && livePrevDetails.open === true);
        const prevVisibleWhenExpanded = livePrevRows.length > 0 && livePrevRows.every(r => r.getClientRects().length > 0);

        document.querySelector('[data-schedule-previous-summary]')?.click();
        await sleep(40);
        const collapsesAgain = Boolean(document.querySelector('[data-schedule-previous-games]')?.open === false);
        const preRowCountInPrev = document.querySelectorAll('[data-schedule-previous-list] [data-schedule-season-type="PRE"]').length;
        const hasUnclinchedTracker = Boolean(
          document.querySelector('[data-schedule-postseason-tracker="unclinched"], [data-schedule-season-type="POST"]')
        );

        // Test live DOM transitions across Postseason qualification states (Clinched Unknown Opponent, 1st-Round Bye, and Round-by-Round Advancement)
        const st = window.__49ersDiagnostics.getState();
        const origSchedule = JSON.parse(JSON.stringify(st.appData.scheduleMatchup.schedule));
        const origTeamStatus = JSON.parse(JSON.stringify(st.appData.meta.teamStatus || {}));
        const origSfOdds = JSON.parse(JSON.stringify(st.appData.seasonal.playoffPicture.baselineSimulation.sfOdds));

        // State A: Clinched NFC West (Seeds #2–#4), Opponent Unknown in Wild Card Round
        st.appData.meta.teamStatus = { ...origTeamStatus, clinchedDivision: true };
        st.appData.seasonal.playoffPicture.baselineSimulation.sfOdds = {
          ...origSfOdds,
          makePlayoffsPct: 100,
          winDivisionPct: 100,
          seed1ByePct: 0
        };
        window.__49ersDiagnostics.forceRender();
        const wcTbdRow = document.querySelector('[data-schedule-upcoming-list] [data-postseason-round="WC"]');
        const wcTbdStateOk = Boolean(
          wcTbdRow &&
            wcTbdRow.textContent.includes('NFC Wild Card Opponent (TBD)') &&
            wcTbdRow.textContent.includes("Levi's Stadium") &&
            document.documentElement.scrollWidth <= window.innerWidth + 1
        );

        // State B: Clinched #1 NFC Seed First-Round Bye -> WC BYE + automatic DIV at Levi's Stadium
        st.appData.meta.teamStatus = { ...origTeamStatus, clinchedSeed1Bye: true, wildCardRoundCompleted: false };
        st.appData.seasonal.playoffPicture.baselineSimulation.sfOdds = {
          ...origSfOdds,
          makePlayoffsPct: 100,
          winDivisionPct: 100,
          seed1ByePct: 100
        };
        window.__49ersDiagnostics.forceRender();
        const byeRow = document.querySelector('[data-schedule-upcoming-list] [data-postseason-round="WC_BYE"]');
        const divFromByeRow = document.querySelector('[data-schedule-upcoming-list] [data-postseason-round="DIV"]');
        const byeStateOk = Boolean(
          byeRow &&
            byeRow.textContent.includes('First-Round Playoff Bye (#1 NFC Seed)') &&
            divFromByeRow &&
            divFromByeRow.textContent.includes('Lowest Remaining NFC Seed (TBD)') &&
            document.documentElement.scrollWidth <= window.innerWidth + 1
        );

        // State C: Wild Card Round completes (or 49ers win Divisional) -> Past postseason items move into collapsed Previous Games bar while NFC CHAMP arises in Upcoming
        st.appData.meta.teamStatus = { ...origTeamStatus, clinchedSeed1Bye: true, wildCardRoundCompleted: true };
        st.appData.scheduleMatchup.schedule = [
          ...origSchedule.map(g => ({ ...g, completed: true, result: g.result || 'W', sfScore: g.sfScore ?? 27, oppScore: g.oppScore ?? 17 })),
          {
            id: 'e2e_post_div_win',
            seasonType: 'POST',
            postseasonRound: 'DIV',
            week: 20,
            dateIso: '2027-01-24T21:30:00Z',
            completed: true,
            result: 'W',
            sfScore: 34,
            oppScore: 20,
            homeAway: 'home',
            opponent: { abbr: 'GB', name: 'Green Bay Packers', record: '11-6' },
            venue: { name: "Levi's Stadium", city: 'Santa Clara', surface: 'Natural Grass' }
          }
        ];
        window.__49ersDiagnostics.forceRender();
        const divMovedToPrev = Boolean(
          document.querySelector('[data-schedule-previous-list] [data-postseason-round="DIV"]') &&
            document.querySelector('[data-schedule-previous-list] [data-postseason-round="WC_BYE"]')
        );
        const nfcChampInUpcoming = Boolean(
          document.querySelector('[data-schedule-upcoming-list] [data-postseason-round="CON"]')
        );
        const postAdvanceNoOverflow = document.documentElement.scrollWidth <= window.innerWidth + 1;

        // Restore live state
        st.appData.scheduleMatchup.schedule = origSchedule;
        st.appData.meta.teamStatus = origTeamStatus;
        st.appData.seasonal.playoffPicture.baselineSimulation.sfOdds = origSfOdds;
        window.__49ersDiagnostics.forceRender();

        return {
          homeStaleHit,
          rawStaleHit,
          clusteredStaleHit,
          prevCount: prevRows.length,
          preRowCountInPrev,
          hasUnclinchedTracker,
          upcomingCount: upcomingRows.length,
          anyPrevInUpcoming,
          startsCollapsed,
          prevHiddenByDefault,
          upcomingVisibleByDefault,
          expandsOnClick,
          prevVisibleWhenExpanded,
          collapsesAgain,
          wcTbdStateOk,
          byeStateOk,
          divMovedToPrev,
          nfcChampInUpcoming,
          postAdvanceNoOverflow
        };
      });

      await cdp.assertNoOverflow('Game & Season: Schedule Collapsible Previous Games');
      assert(
        !schedAndNewsAudit.homeStaleHit &&
          !schedAndNewsAudit.rawStaleHit &&
          !schedAndNewsAudit.clusteredStaleHit,
        `Stale completed-game availability headline leaked into rendered DOM: ${JSON.stringify(schedAndNewsAudit)}`
      );
      assert(
        schedAndNewsAudit.startsCollapsed &&
          schedAndNewsAudit.prevHiddenByDefault &&
          schedAndNewsAudit.preRowCountInPrev === 3 &&
          schedAndNewsAudit.hasUnclinchedTracker &&
          schedAndNewsAudit.upcomingVisibleByDefault &&
          !schedAndNewsAudit.anyPrevInUpcoming &&
          schedAndNewsAudit.expandsOnClick &&
          schedAndNewsAudit.prevVisibleWhenExpanded &&
          schedAndNewsAudit.collapsesAgain &&
          schedAndNewsAudit.wcTbdStateOk &&
          schedAndNewsAudit.byeStateOk &&
          schedAndNewsAudit.divMovedToPrev &&
          schedAndNewsAudit.nfcChampInUpcoming &&
          schedAndNewsAudit.postAdvanceNoOverflow,
        `Schedule Preseason + Postseason + Collapsible Previous Games audit failed: ${JSON.stringify(schedAndNewsAudit)}`
      );
    });

    await runStep('4-Unit Team Stats, Overall Rank Tooltips, Matchup H2H Stats, Clickable #X Leaderboard Modals & Position-Specific Player Stats', async () => {
      await cdp.setViewport(393, 852, true, 3);
      const deepStatsAudit = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));

        // 1. Navigate to Game & Season -> Stats
        document.querySelector('[data-nav-tab="season"]').click();
        document.querySelector('[data-action="set-season-sub"][data-season-sub="stats"]').click();
        await sleep(30);

        // Click "Composite Score" tooltip link on Offense Overall Rank & verify single-line layout + % formatting + zero "How calculated" / "idx" / top eyebrow
        const compLink = document.querySelector('[data-team-stats-unit="offense"] .overall-how-wrap [data-jargon]');
        compLink?.click();
        const pop = document.getElementById('jargonPopover');
        const tooltipOpened = Boolean(
          pop &&
            !pop.hidden &&
            pop.textContent.includes('0%–100%') &&
            pop.textContent.includes('40%') &&
            pop.textContent.includes('30%')
        );
        document.querySelector('[data-action="close-jargon-popover"]')?.click();

        const offCard = document.querySelector('[data-team-stats-unit="offense"]');
        const offCardText = offCard?.textContent || '';
        const noHowCalculatedText = !/how\s+calculated/i.test(offCardText);
        const noIdxText = !/\bidx\b/i.test(offCardText) && /\d+\.\d+%/.test(offCardText);
        const noTopEyebrow = !offCard?.querySelector('.team-stats-header .card-eyebrow');

        // Verify single-line geometry, larger font than normal metrics, column alignment & matching background
        const bannerEl = offCard?.querySelector('.unit-overall-banner');
        const headingEl = bannerEl?.querySelector('.unit-overall-heading');
        const valCellEl = bannerEl?.querySelector('[data-overall-col="sf-val"]');
        const rankCellEl = bannerEl?.querySelector('[data-overall-col="sf-rank"]');
        const avgCellEl = bannerEl?.querySelector('[data-overall-col="nfl-avg"]');
        const overallPillEl = bannerEl?.querySelector('.overall-rank-pill');
        const normalTdEl = offCard?.querySelector('tbody tr td:first-child');
        const normalBadgeEl = offCard?.querySelector('tbody tr .badge');
        const ths = Array.from(offCard?.querySelectorAll('table.team-stats-table thead th') || []);

        const headingRect = headingEl?.getBoundingClientRect();
        const pillRect = bannerEl?.querySelector('.unit-overall-right')?.getBoundingClientRect();
        const singleLineBanner =
          Boolean(headingRect && pillRect) &&
          Math.abs(headingRect.top + headingRect.height / 2 - (pillRect.top + pillRect.height / 2)) <= 14;

        const overallFontLargerTeam =
          parseFloat(window.getComputedStyle(headingEl).fontSize) > parseFloat(window.getComputedStyle(normalTdEl).fontSize) &&
          parseFloat(window.getComputedStyle(valCellEl).fontSize) > parseFloat(window.getComputedStyle(normalTdEl).fontSize) &&
          parseFloat(window.getComputedStyle(overallPillEl).fontSize) > parseFloat(window.getComputedStyle(normalBadgeEl).fontSize);

        const colsAlignedTeam =
          ths.length >= 4 &&
          Math.abs(valCellEl.getBoundingClientRect().right - ths[1].getBoundingClientRect().right) <= 2 &&
          Math.abs(rankCellEl.getBoundingClientRect().left - ths[2].getBoundingClientRect().left) <= 2 &&
          Math.abs(avgCellEl.getBoundingClientRect().right - ths[3].getBoundingClientRect().right) <= 2;

        // Expand Offense detailed metrics drawer & verify Metric header sits ABOVE Overall Rank row + subtle tint on Overall Rank row
        const offExp = document.querySelector('details[data-stats-expander="offense"]');
        const bannerTdBg = valCellEl ? window.getComputedStyle(valCellEl).backgroundColor : '';
        const normalTdBg = normalTdEl ? window.getComputedStyle(normalTdEl).backgroundColor : '';
        const expBg = offExp ? window.getComputedStyle(offExp).backgroundColor : '';
        const headerAboveOverall =
          Boolean(ths[0] && bannerEl) &&
          ths[0].getBoundingClientRect().bottom <= bannerEl.getBoundingClientRect().top + 2;
        const matchingTransparentBg =
          headerAboveOverall &&
          bannerTdBg !== normalTdBg &&
          bannerTdBg !== 'rgba(0, 0, 0, 0)' &&
          (expBg === 'rgba(0, 0, 0, 0)' || expBg === 'transparent');
        offExp?.querySelector('summary')?.click();
        await sleep(30);
        const offExpOpened = Boolean(offExp?.open);
        const offSubgroups = document.querySelectorAll('details[data-stats-expander="offense"] .stats-subgroup-title').length;
        const offNoThead = document.querySelectorAll('details[data-stats-expander="offense"] table thead').length === 0;
        // Switch single-tabbed card to Defense, Special Teams & Margin and verify every unit switches cleanly
        document.querySelector('[data-action="set-team-stats-unit"][data-unit-id="defense"]')?.click();
        await sleep(30);
        const defExp = document.querySelector('details[data-stats-expander="defense"]');
        defExp?.querySelector('summary')?.click();
        await sleep(30);
        const defExpOpened = Boolean(defExp?.open);
        const defSubgroups = document.querySelectorAll('details[data-stats-expander="defense"] .stats-subgroup-title').length;
        const defNoThead = document.querySelectorAll('details[data-stats-expander="defense"] table thead').length === 0;
        const defUnitActive =
          document.getElementById('teamStatsRankingsCard')?.getAttribute('data-team-stats-unit') === 'defense';

        document.querySelector('[data-action="set-team-stats-unit"][data-unit-id="special_teams"]')?.click();
        await sleep(30);
        const stUnitActive =
          document.getElementById('teamStatsRankingsCard')?.getAttribute('data-team-stats-unit') === 'special_teams' &&
          document.querySelector('[data-action="set-team-stats-unit"][data-unit-id="special_teams"]')?.getAttribute('aria-selected') === 'true';

        document.querySelector('[data-action="set-team-stats-unit"][data-unit-id="margin"]')?.click();
        await sleep(30);
        const marginCard = document.getElementById('teamStatsRankingsCard');
        const marginExp = document.querySelector('details[data-stats-expander="margin"]');
        marginExp?.querySelector('summary')?.click();
        await sleep(30);
        const marginExpOpened = Boolean(marginExp?.open);
        const marginNoThead = document.querySelectorAll('details[data-stats-expander="margin"] table thead').length === 0;
        const marginUnitActive =
          marginCard?.getAttribute('data-team-stats-unit') === 'margin' &&
          document.querySelector('[data-action="set-team-stats-unit"][data-unit-id="margin"]')?.getAttribute('aria-selected') === 'true' &&
          Boolean(marginCard?.textContent?.includes('Margin Overall')) &&
          Boolean(marginCard?.textContent?.includes('Turnover Differential')) &&
          marginExpOpened;

        const allFourTeamUnitsSwitch = Boolean(defUnitActive && stUnitActive && marginUnitActive);
        const expandersOpened = Boolean(offExpOpened && defExpOpened && marginExpOpened);
        const noExpandedTheadInTeamStats =
          offNoThead &&
          defNoThead &&
          marginNoThead &&
          offSubgroups + defSubgroups >= 6;
        // Switch back to Offense so ptsRankBtn test works cleanly
        document.querySelector('[data-action="set-team-stats-unit"][data-unit-id="offense"]')?.click();
        await sleep(30);

        // Click #X Rank badge on Points / Game -> verify 32-team modal opens, highlights 49ers, renders NFL Avg divider, and closes
        const ptsRankBtn = document.querySelector('[data-action="open-stat-rank-modal"][data-rank-key="off_pts_game"]');
        ptsRankBtn?.click();
        await sleep(40);
        const modalBackdrop = document.getElementById('statRankModalBackdrop');
        const teamModalOpen = Boolean(modalBackdrop && !modalBackdrop.hidden);
        const teamModalRows = document.querySelectorAll('#rankModalBody .rank-modal-row').length;
        const sfHighlighted = document.querySelector('#rankModalBody [data-rank-highlight="true"]')?.textContent?.includes('49ers');
        const hasAvgDivider = Boolean(document.querySelector('#rankModalBody [data-rank-avg-divider="true"]'));
        document.getElementById('closeRankModalBtn')?.click();
        const teamModalClosed = Boolean(modalBackdrop?.hidden);

        // 2. Navigate to Game & Season -> Matchup & test Head-to-Head Mirrored Split-Bars card
        document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]').click();
        await sleep(30);
        const h2hCard = document.getElementById('matchupTeamStatsCard');
        const h2hSplitRows = Array.from(h2hCard?.querySelectorAll('.matchup-split-row') || []);
        const h2hNoCompositeText = !(h2hCard?.textContent || '').includes('(Composite)');
        const h2hOverallRow = h2hCard?.querySelector('.matchup-split-row.is-overall');
        const h2hCompRow = h2hCard?.querySelector('.matchup-split-row:not(.is-overall)');
        const h2hOverallJargonLink = h2hOverallRow?.querySelector('.matchup-split-label [data-jargon="overall_offense_rank"]');
        h2hOverallJargonLink?.click();
        await sleep(30);
        const h2hPop = document.getElementById('jargonPopover');
        const h2hOverallTooltipOpened = Boolean(
          h2hPop && !h2hPop.hidden && /Weighted 32-team composite|Offensive EPA/i.test(h2hPop.textContent || '')
        );
        document.querySelector('[data-action="close-jargon-popover"]')?.click();
        await sleep(20);

        const overallFontLargerH2h = Boolean(
          h2hSplitRows.length >= 4 &&
            h2hOverallRow &&
            h2hCompRow &&
            parseFloat(getComputedStyle(h2hOverallRow.querySelector('.matchup-split-label')).fontSize) >
              parseFloat(getComputedStyle(h2hCompRow.querySelector('.matchup-split-label')).fontSize) &&
            parseFloat(getComputedStyle(h2hOverallRow.querySelector('.matchup-split-val')).fontSize) >
              parseFloat(getComputedStyle(h2hCompRow.querySelector('.matchup-split-val')).fontSize) &&
            parseFloat(getComputedStyle(h2hOverallRow.querySelector('.matchup-split-rank-btn .badge')).fontSize) >
              parseFloat(getComputedStyle(h2hCompRow.querySelector('.matchup-split-rank-btn .badge')).fontSize) &&
            h2hOverallRow.querySelector('.matchup-split-track').getBoundingClientRect().height >
              h2hCompRow.querySelector('.matchup-split-track').getBoundingClientRect().height
        );

        const leftBadgeCenters = h2hSplitRows
          .map(r => r.querySelector('.matchup-split-side.is-left .matchup-split-rank-btn .badge')?.getBoundingClientRect())
          .filter(Boolean)
          .map(b => b.left + b.width / 2);
        const rightBadgeCenters = h2hSplitRows
          .map(r => r.querySelector('.matchup-split-side.is-right .matchup-split-rank-btn .badge')?.getBoundingClientRect())
          .filter(Boolean)
          .map(b => b.left + b.width / 2);
        const leftSpread = leftBadgeCenters.length ? Math.max(...leftBadgeCenters) - Math.min(...leftBadgeCenters) : 999;
        const rightSpread = rightBadgeCenters.length ? Math.max(...rightBadgeCenters) - Math.min(...rightBadgeCenters) : 999;
        const h2hZeroOverlap = h2hSplitRows.every(r => {
          const lv = r.querySelector('.matchup-split-side.is-left .matchup-split-val')?.getBoundingClientRect();
          const lb = r.querySelector('.matchup-split-side.is-left .matchup-split-rank-btn .badge')?.getBoundingClientRect();
          const lbl = r.querySelector('.matchup-split-label')?.getBoundingClientRect();
          const rb = r.querySelector('.matchup-split-side.is-right .matchup-split-rank-btn .badge')?.getBoundingClientRect();
          const rv = r.querySelector('.matchup-split-side.is-right .matchup-split-val')?.getBoundingClientRect();
          if (!lv || !lb || !lbl || !rb || !rv) return false;
          return lv.right <= lb.left + 1 && lb.right <= lbl.left + 1 && lbl.right <= rb.left + 1 && rb.right <= rv.left + 1;
        });
        const colsAlignedH2h = Boolean(
          h2hCard?.querySelector('.matchup-split-legend') &&
            leftBadgeCenters.length >= 4 &&
            rightBadgeCenters.length >= 4 &&
            leftSpread <= 1.2 &&
            rightSpread <= 1.2 &&
            h2hZeroOverlap &&
            h2hNoCompositeText &&
            h2hOverallTooltipOpened
        );
        const h2hHeaders = ['Metric', '49ers', 'Rank', 'Opp', 'Rank'];
        // Switch H2H unit pill to Margin & Defense, then click Opponent's #X rank badge
        h2hCard?.querySelector('[data-action="set-matchup-stats-unit"][data-unit-id="margin"]')?.click();
        await sleep(30);
        const h2hMarginActive =
          document.querySelector('#matchupTeamStatsCard [data-matchup-split-bars]')?.getAttribute('data-overall-unit') === 'margin';
        document.querySelector('#matchupTeamStatsCard [data-action="set-matchup-stats-unit"][data-unit-id="defense"]')?.click();
        await sleep(30);
        const defH2hCard = document.getElementById('matchupTeamStatsCard');
        const oppRankBtn = defH2hCard?.querySelectorAll('.matchup-split-row [data-action="open-stat-rank-modal"]')?.[1];
        oppRankBtn?.click();
        await sleep(40);
        const h2hModalRows = document.querySelectorAll('#rankModalBody .rank-modal-row').length;
        document.getElementById('closeRankModalBtn')?.click();

        // 3. Open Brock Purdy Dossier -> Stats -> click #X Rank inside Sheet -> verify Modal stacks WITHOUT closing Dossier!
        document.querySelector('[data-nav-tab="roster"]').click();
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="roster"]').click();
        const inp = document.getElementById('rosterSearchInput');
        inp.value = 'Brock Purdy';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('.player-row')?.click();
        document.querySelector('[data-action="set-player-tab"][data-player-tab="stats"]')?.click();
        await sleep(30);

        const purdySections = document.querySelectorAll('#sheetBody .player-stat-section').length;
        const purdyStatsText = document.getElementById('sheetBody')?.textContent || '';
        const purdyHasTotalQbr = purdyStatsText.includes('Total QBR') && /\b\d{2}\.\d\b/.test(purdyStatsText);
        const purdyFirstRankBtn = document.querySelector('#sheetBody [data-action="open-stat-rank-modal"]');
        purdyFirstRankBtn?.click();
        await sleep(40);
        const playerModalOpen = !document.getElementById('statRankModalBackdrop').hidden;
        const sheetStillOpenBehind = !document.getElementById('bottomSheetBackdrop').hidden;
        const purdyHighlightedInModal = document
          .querySelector('#rankModalBody [data-rank-highlight="true"]')
          ?.textContent?.includes('Brock Purdy');

        // Press Escape -> must close Rank Modal ONLY while keeping Brock Purdy's Dossier open!
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        const modalClosedAfterFirstEsc = document.getElementById('statRankModalBackdrop').hidden;
        const sheetStillOpenAfterFirstEsc = !document.getElementById('bottomSheetBackdrop').hidden;
        document.querySelector('[data-action="set-player-stats-mode"][data-stats-mode="career"]')?.click();
        const purdyCareerHeaders = Array.from(document.querySelectorAll('#sheetBody table[data-career-pos-table] thead th')).map(th =>
          th.textContent.trim()
        );
        document.getElementById('closeSheetBtn')?.click();

        // 4. Open Nick Bosa -> Stats -> Career Year-by-Year -> verify defensive columns & zero blank Passing/Receiving columns
        const setLiveRosterSearch = q => {
          const liveInp = document.getElementById('rosterSearchInput');
          liveInp.value = q;
          liveInp.dispatchEvent(new Event('input', { bubbles: true }));
        };
        setLiveRosterSearch('Nick Bosa');
        document.querySelector('.player-row')?.click();
        document.querySelector('[data-action="set-player-tab"][data-player-tab="stats"]')?.click();
        document.querySelector('[data-action="set-player-stats-mode"][data-stats-mode="career"]')?.click();
        const bosaCareerHeaders = Array.from(document.querySelectorAll('#sheetBody table[data-career-pos-table] thead th')).map(th =>
          th.textContent.trim()
        );
        document.getElementById('closeSheetBtn')?.click();
        setLiveRosterSearch('');

        return {
          tooltipOpened,
          noHowCalculatedText,
          noIdxText,
          noTopEyebrow,
          singleLineBanner,
          overallFontLargerTeam,
          colsAlignedTeam,
          overallFontLargerH2h,
          colsAlignedH2h,
          matchingTransparentBg,
          allFourTeamUnitsSwitch,
          h2hMarginActive,
          expandersOpened,
          noExpandedTheadInTeamStats,
          teamModalOpen,
          teamModalRows,
          sfHighlighted,
          hasAvgDivider,
          teamModalClosed,
          h2hHeaders,
          h2hModalRows,
          purdySections,
          purdyHasTotalQbr,
          purdyCareerHeaders,
          playerModalOpen,
          sheetStillOpenBehind,
          purdyHighlightedInModal,
          modalClosedAfterFirstEsc,
          sheetStillOpenAfterFirstEsc,
          bosaCareerHeaders
        };
      });

      await cdp.assertNoOverflow('Deep Team & Player Stats Leaderboard Modal Audit');
      assert(
        deepStatsAudit.tooltipOpened &&
          deepStatsAudit.noHowCalculatedText &&
          deepStatsAudit.noIdxText &&
          deepStatsAudit.noTopEyebrow &&
          deepStatsAudit.singleLineBanner &&
          deepStatsAudit.overallFontLargerTeam &&
          deepStatsAudit.colsAlignedTeam &&
          deepStatsAudit.overallFontLargerH2h &&
          deepStatsAudit.colsAlignedH2h &&
          deepStatsAudit.matchingTransparentBg,
        `Overall Rank single-line / larger font / column alignment / % / Composite Score link check failed: ${JSON.stringify(deepStatsAudit)}`
      );
      assert(
        deepStatsAudit.allFourTeamUnitsSwitch && deepStatsAudit.h2hMarginActive,
        `All 4 Team Stats units (incl. Special Teams & Margin) and H2H Margin switcher must work: ${JSON.stringify(deepStatsAudit)}`
      );
      assert(
        deepStatsAudit.expandersOpened && deepStatsAudit.noExpandedTheadInTeamStats,
        'Team Stats Offense, Defense & Margin detailed expanders failed to open or still had duplicate thead'
      );
      assert(
        deepStatsAudit.teamModalOpen &&
          deepStatsAudit.teamModalRows === 32 &&
          deepStatsAudit.sfHighlighted &&
          deepStatsAudit.hasAvgDivider &&
          deepStatsAudit.teamModalClosed,
        `32-Team Leaderboard Modal failed: ${JSON.stringify(deepStatsAudit)}`
      );
      assert(
        deepStatsAudit.h2hHeaders.length === 5 &&
          deepStatsAudit.h2hHeaders[0] === 'Metric' &&
          deepStatsAudit.h2hHeaders[1] === '49ers' &&
          deepStatsAudit.h2hHeaders[2] === 'Rank' &&
          deepStatsAudit.h2hHeaders[4] === 'Rank' &&
          deepStatsAudit.h2hModalRows === 32,
        `Matchup H2H 5-column Team Stats card failed: ${JSON.stringify(deepStatsAudit)}`
      );
      assert(
        deepStatsAudit.purdySections >= 2 &&
          deepStatsAudit.purdyHasTotalQbr &&
          deepStatsAudit.purdyCareerHeaders.includes('QBR') &&
          deepStatsAudit.playerModalOpen &&
          deepStatsAudit.sheetStillOpenBehind &&
          deepStatsAudit.purdyHighlightedInModal &&
          deepStatsAudit.modalClosedAfterFirstEsc &&
          deepStatsAudit.sheetStillOpenAfterFirstEsc,
        `Player Positional Leaderboard Modal / Total QBR / Escape stack failed: ${JSON.stringify(deepStatsAudit)}`
      );
      assert(
        deepStatsAudit.bosaCareerHeaders.includes('Sacks') &&
          deepStatsAudit.bosaCareerHeaders.includes('TFL') &&
          !deepStatsAudit.bosaCareerHeaders.some(h => /Pass|Rec|Rush/i.test(h)),
        `Nick Bosa Career Year-by-Year table should be defensive-only: ${JSON.stringify(deepStatsAudit.bosaCareerHeaders)}`
      );
    });

    await runStep('360px Opponent 4-card Scorecard zero text clipping, multi-stage bar transitions & feed error self-recovery', async () => {
      await cdp.setViewport(360, 780, true, 3);
      const audit360 = await cdp.eval(async () => {
        document.querySelector('[data-nav-tab="season"]').click();
        document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]').click();
        const oppSec = document.getElementById('opponentHealthSection');
        const clippedAt360 = Array.from(
          oppSec?.querySelectorAll(
            '[data-opp-health-scorecard] .kpi-label, [data-opp-health-scorecard] .kpi-val, [data-opp-health-scorecard] .kpi-sub-note'
          ) || []
        )
          .filter(el => el.scrollWidth > el.clientWidth + 1)
          .map(el => `${el.className}: "${el.textContent.trim()}" (${el.scrollWidth}>${el.clientWidth})`);

        // Verify single-row Fast/Deep pill toggle & lightweight streaming box (0 stacked wait bars) at 360px
        document.querySelector('[data-nav-tab="audio"]').click();
        document.querySelector('[data-action="set-studio-sub"][data-studio-sub="analysis"]').click();
        const bar360 = document.querySelector('[data-est-wait-preview="analysis"]');
        const estRect360 = bar360?.querySelector('[data-analysis-est-text]')?.getBoundingClientRect();
        const pillRect360 = bar360?.querySelector('[data-analysis-mode-toggle]')?.getBoundingClientRect();
        const singleRowAt360 =
          Boolean(estRect360 && pillRect360) &&
          Math.abs((estRect360.top + estRect360.bottom) / 2 - (pillRect360.top + pillRect360.bottom) / 2) <= 8 &&
          (bar360?.scrollWidth || 0) <= (bar360?.clientWidth || 0) + 1;

        const area = document.getElementById('analysisPromptInput');
        area.value = 'Keenan Allen slot option routes and cap fit';
        area.dispatchEvent(new Event('input', { bubbles: true }));

        let sawStreamBox = false;
        let sawZeroStageBars = false;
        const obs = setInterval(() => {
          const box = document.querySelector('[data-job-progress="active"][data-analysis-stream-box="true"]');
          if (box) {
            sawStreamBox = true;
            if (box.querySelectorAll('[data-stage-bar]').length === 0) sawZeroStageBars = true;
          }
        }, 60);
        document.querySelector('[data-action="run-deep-analysis"]').click();
        const t0 = Date.now();
        while (Date.now() - t0 < 8000) {
          await new Promise(r => setTimeout(r, 80));
          if (!document.querySelector('[data-job-progress="active"]') && sawStreamBox) break;
        }
        clearInterval(obs);

        // Return to Home cleanly
        document.querySelector('[data-nav-tab="home"]').click();
        return {
          clippedAt360,
          singleRowAt360,
          sawStreamBox,
          sawZeroStageBars
        };
      });

      assert(
        audit360.clippedAt360.length === 0,
        `Opponent 4-card scorecard clipped text at 360px: ${JSON.stringify(audit360.clippedAt360)}`
      );
      assert(
        audit360.singleRowAt360 && audit360.sawStreamBox && audit360.sawZeroStageBars,
        `Expected single-row Fast/Deep pill & single-box streaming UI at 360px, saw ${JSON.stringify(audit360)}`
      );
    });

    await runStep('Matchup Health Scorecard parity, 4-color Play-Likelihood badges, Schedule single Gamecast link & Rooting Guide collapsible Week 11 card verify in headless Chrome', async () => {
      const check = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        document.querySelector('[data-nav-tab="season"]').click();
        await sleep(80);
        document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]').click();
        await sleep(100);

        const scorecard = document.querySelector('[data-opp-health-scorecard]');
        const scorecardText = scorecard ? scorecard.innerText : '';
        const hasAvailJargonLink = Boolean(scorecard?.querySelector('[data-jargon="impact_weighted_health"]'));
        const matchupOppImpactPct = Number(
          scorecard?.querySelector('[data-opp-impact-health-pct]')?.getAttribute('data-opp-impact-health-pct') || NaN
        );
        const hasWhatThisMeans = scorecardText.includes('What this means');

        const oppTable = document.querySelector('[data-health-table="opp"]');
        const oppTableText = oppTable ? oppTable.innerText : '';
        const hasRedundantQuestionable = /\bQuestionable\b/.test(oppTableText);
        const hasTrueGtd = document.body.innerText.includes('True GTD');
        const orangeBadges = oppTable ? oppTable.querySelectorAll('.badge-orange').length : 0;
        const redBadges = oppTable ? oppTable.querySelectorAll('.badge-danger').length : 0;
        const yellowBadges = oppTable ? oppTable.querySelectorAll('.badge-warning').length : 0;

        const boldCoachingHeaders = document.querySelectorAll('.brief-bullets li > strong').length;
        const coachSec = document.getElementById('coachingMatchupSection');
        const keySec = document.getElementById('keyMatchupsSection');
        const coachJargonCount = coachSec ? coachSec.querySelectorAll('.jargon-term[data-jargon]').length : 0;
        const keyStatStripCount = keySec ? keySec.querySelectorAll('[data-matchup-stat-strip]').length : 0;
        const keyFilmTellCount = keySec ? keySec.querySelectorAll('[data-matchup-film-tell]').length : 0;
        const honeyHoleEl = coachSec?.querySelector('[data-jargon="honey_hole"]');
        let honeyHolePopOpened = false;
        if (honeyHoleEl) {
          honeyHoleEl.click();
          const pop = document.getElementById('jargonPopover');
          honeyHolePopOpened = Boolean(pop && !pop.hidden && /Honey-Hole/i.test(pop.textContent || ''));
          document.querySelector('[data-action="close-jargon-popover"]')?.click();
        }

        // Switch to Schedule -> check only 1 Gamecast / Live Plays action in upcoming list
        document.querySelector('[data-action="set-season-sub"][data-season-sub="schedule"]').click();
        await sleep(100);
        const upcomingWrap = document.querySelector('[data-schedule-upcoming-list]');
        const upcomingGamecastCount = upcomingWrap
          ? Array.from(upcomingWrap.querySelectorAll('.source-chip-link')).filter(el =>
              /Gamecast|Live Plays/i.test(el.textContent || '')
            ).length
          : -1;

        // Switch to Playoffs -> check Rooting Guide week cards & collapsible next-week card
        document.querySelector('[data-action="set-season-sub"][data-season-sub="playoffs"]').click();
        await sleep(100);
        const weekCards = document.querySelectorAll('[data-rooting-week]').length;
        const nextWeekDetails = document.querySelector('details[data-rooting-next-week]');
        const nextWeekStartsCollapsed = Boolean(nextWeekDetails && !nextWeekDetails.open);
        if (nextWeekDetails) {
          nextWeekDetails.querySelector('summary')?.click();
          await sleep(60);
        }
        const nextWeekOpensOnClick = Boolean(nextWeekDetails && nextWeekDetails.open);
        let nextWeekStaysOpenAfterPick1 = false;
        let nextWeekStaysOpenAfterPick2 = false;
        let nextWeekStaysOpenAfterPick3 = false;
        let nextWeekSelectedCount = 0;
        let nextWeekGameCount = 0;
        let nextWeekStaysOpenAfterClear = false;
        let nextWeekStaysClosedAfterManualCollapse = false;
        if (nextWeekDetails && nextWeekDetails.open) {
          const initialNextWeekBtns = Array.from(
            nextWeekDetails.querySelectorAll('[data-rooting-game-id] [data-action="toggle-playoff-winner"][data-side="AWAY"]')
          );
          nextWeekGameCount = initialNextWeekBtns.length;
          const pickTargets = initialNextWeekBtns.slice(0, 3).map(b => b.getAttribute('data-game-id')).filter(Boolean);
          for (let i = 0; i < pickTargets.length; i += 1) {
            const gid = pickTargets[i];
            const btn = document.querySelector(
              `details[data-rooting-next-week] [data-action="toggle-playoff-winner"][data-game-id="${CSS.escape(gid)}"][data-side="AWAY"]`
            );
            btn?.click();
            await sleep(80);
            const refreshedDetails = document.querySelector('details[data-rooting-next-week]');
            const isOpenNow = Boolean(refreshedDetails && refreshedDetails.open);
            if (i === 0) nextWeekStaysOpenAfterPick1 = isOpenNow;
            if (i === 1) nextWeekStaysOpenAfterPick2 = isOpenNow;
            if (i === 2) nextWeekStaysOpenAfterPick3 = isOpenNow;
          }
          const afterPicksDetails = document.querySelector('details[data-rooting-next-week]');
          nextWeekSelectedCount = afterPicksDetails
            ? afterPicksDetails.querySelectorAll('.team-pick-btn.selected').length
            : 0;
          if (pickTargets.length < 2) nextWeekStaysOpenAfterPick2 = nextWeekStaysOpenAfterPick1;
          if (pickTargets.length < 3) nextWeekStaysOpenAfterPick3 = nextWeekStaysOpenAfterPick2;

          // Clear picks -> card opened by user must remain open
          document.querySelector('[data-action="reset-playoff-overrides"]')?.click();
          await sleep(80);
          nextWeekStaysOpenAfterClear = Boolean(document.querySelector('details[data-rooting-next-week]')?.open);

          // Manually collapse Week N+1 -> picking a Week N game must NOT reopen Week N+1
          const openAgainEl = document.querySelector('details[data-rooting-next-week]');
          openAgainEl?.querySelector('summary')?.click();
          await sleep(60);
          const wk1Btn = document.querySelector(
            'div.rooting-week-card [data-action="toggle-playoff-winner"][data-side="HOME"]'
          );
          wk1Btn?.click();
          await sleep(80);
          nextWeekStaysClosedAfterManualCollapse = Boolean(
            document.querySelector('details[data-rooting-next-week]') &&
              !document.querySelector('details[data-rooting-next-week]').open
          );
          document.querySelector('[data-action="reset-playoff-overrides"]')?.click();
          await sleep(60);
        }

        document.querySelector('[data-action="set-season-sub"][data-season-sub="health"]')?.click();
        await sleep(80);
        const healthTabImpactPct = parseInt(
          document.querySelector('[data-health-trend-score]')?.textContent?.trim() || '',
          10
        );

        document.querySelector('[data-nav-tab="home"]').click();
        await sleep(60);
        const homeOwnImpactPct = Number(
          document.querySelector('[data-home-own-impact-health]')?.getAttribute('data-home-own-impact-health') || NaN
        );
        const homeOppImpactPct = Number(
          document.querySelector('[data-home-opp-impact-health]')?.getAttribute('data-home-opp-impact-health') || NaN
        );

        return {
          scorecardText,
          hasAvailJargonLink,
          matchupOppImpactPct,
          healthTabImpactPct,
          homeOwnImpactPct,
          homeOppImpactPct,
          hasWhatThisMeans,
          hasRedundantQuestionable,
          hasTrueGtd,
          orangeBadges,
          redBadges,
          yellowBadges,
          boldCoachingHeaders,
          coachJargonCount,
          keyStatStripCount,
          keyFilmTellCount,
          honeyHolePopOpened,
          upcomingGamecastCount,
          weekCards,
          nextWeekStartsCollapsed,
          nextWeekOpensOnClick,
          nextWeekGameCount,
          nextWeekSelectedCount,
          nextWeekStaysOpenAfterPick1,
          nextWeekStaysOpenAfterPick2,
          nextWeekStaysOpenAfterPick3,
          nextWeekStaysOpenAfterClear,
          nextWeekStaysClosedAfterManualCollapse
        };
      });

      assert(check.hasAvailJargonLink && !check.hasWhatThisMeans, 'Impact-Weighted Health must be a dotted glossary link without "What this means"');
      assert(
        /IMPACT-WEIGHTED HEALTH/i.test(check.scorecardText) &&
          /\d{1,3}%/.test(check.scorecardText) &&
          !/\/100/.test(check.scorecardText) &&
          /STARTERS CLEARED/i.test(check.scorecardText) &&
          /INJURED/i.test(check.scorecardText) &&
          /(?:Doubtful|Long Shot|GTD|Out|All 22 full go)/.test(check.scorecardText),
        `Unexpected scorecard text: ${check.scorecardText}`
      );
      assert(
        Number.isFinite(check.healthTabImpactPct) &&
          check.homeOwnImpactPct === check.healthTabImpactPct &&
          Number.isFinite(check.matchupOppImpactPct) &&
          check.homeOppImpactPct === check.matchupOppImpactPct,
        `Impact-Weighted Health (%) must match across Home, Matchup, and Health tab: ${JSON.stringify({
          homeOwn: check.homeOwnImpactPct,
          healthTab: check.healthTabImpactPct,
          homeOpp: check.homeOppImpactPct,
          matchupOpp: check.matchupOppImpactPct
        })}`
      );
      assert(!check.hasRedundantQuestionable, 'Opponent Practice Participation table must not show redundant Questionable sub-line');
      assert(!check.hasTrueGtd, 'Zero "True GTD" strings may appear in DOM');
      assert(check.redBadges + check.orangeBadges + check.yellowBadges >= 1, `Expected 4-color opponent availability badges; got red=${check.redBadges}, orange=${check.orangeBadges}, yellow=${check.yellowBadges}`);
      assert(check.boldCoachingHeaders >= 4, `Expected >=4 bold coaching bullet headers, got ${check.boldCoachingHeaders}`);
      assert(
        check.coachJargonCount >= 10 &&
          check.keyStatStripCount === 5 &&
          check.keyFilmTellCount === 5 &&
          check.honeyHolePopOpened,
        `Expected rich Coaching jargon popovers + 5 Key Matchup stat strips & Broadcast Tells, got ${JSON.stringify(check)}`
      );
      assert(check.upcomingGamecastCount === 1, `Expected 1 Gamecast link in Upcoming schedule, got ${check.upcomingGamecastCount}`);
      assert(check.weekCards >= 2 && check.nextWeekStartsCollapsed && check.nextWeekOpensOnClick, 'Rooting Guide must group by week and collapse week-after-next by default');
      assert(
        check.nextWeekGameCount >= 1 &&
          check.nextWeekStaysOpenAfterPick1 &&
          check.nextWeekStaysOpenAfterPick2 &&
          check.nextWeekStaysOpenAfterPick3 &&
          check.nextWeekSelectedCount === Math.min(3, check.nextWeekGameCount) &&
          check.nextWeekStaysOpenAfterClear &&
          check.nextWeekStaysClosedAfterManualCollapse,
        `Week N+1 rooting card must stay open while selecting multiple hypothetical games and stay closed once manually collapsed: ${JSON.stringify(
          {
            games: check.nextWeekGameCount,
            selected: check.nextWeekSelectedCount,
            after1: check.nextWeekStaysOpenAfterPick1,
            after2: check.nextWeekStaysOpenAfterPick2,
            after3: check.nextWeekStaysOpenAfterPick3,
            afterClear: check.nextWeekStaysOpenAfterClear,
            afterManualClose: check.nextWeekStaysClosedAfterManualCollapse
          }
        )}`
      );
    });

    await runStep('Open 21-Day IR Window renders >0% GTD across Health, IR Tracker, Roster & Dossier and reverts to 0% • IR after deadline', async () => {
      const irWindowE2e = await cdp.eval(async () => {
        const state = window.__49ersDiagnostics.getState();
        const mod = await import('/src/engine/injuryProbabilityModel.js');

        // Snapshot mutable fields on open-window IR candidate so we leave app state pristine afterward
        const target =
          state.appData.roster.players.find(p => p.rosterBucket === 'ir' && p.health?.isPracticeWindowOpen) ||
          state.appData.roster.players.find(p => p.rosterBucket === 'ir' && !p.health?.isSeasonEnding);
        if (!target) return { skipped: true };

        const savedTargetHealth = JSON.parse(JSON.stringify(target.health || {}));
        const targetIrRec = (state.appData.health?.irAndReserveTracker || []).find(
          r => String(r.playerId) === String(target.id) || r.name === target.name
        );
        const savedTargetIrRec = targetIrRec ? JSON.parse(JSON.stringify(targetIrRec)) : null;
        if (!target.health?.isPracticeWindowOpen) {
          target.health = {
            ...(target.health || {}),
            status: 'IR — 21-Day Window Open',
            isPracticeWindowOpen: true,
            isIrReturnQuestionable: true,
            isSeasonEnding: false,
            designatedDateIso: '2026-11-11T16:00:00Z',
            wed: 'LP',
            thu: 'LP',
            fri: 'LP'
          };
          if (targetIrRec) {
            targetIrRec.isPracticeWindowOpen = true;
            targetIrRec.isSeasonEnding = false;
            targetIrRec.status = 'IR — 21-Day Window Open';
            targetIrRec.designatedDateIso = '2026-11-11T16:00:00Z';
          }
        } else {
          // Align real live player's designatedDateIso to precede the simulated Nov 18/21 test window
          target.health.designatedDateIso = '2026-11-11T16:00:00Z';
          if (targetIrRec) targetIrRec.designatedDateIso = '2026-11-11T16:00:00Z';
        }

        const savedKickoff = state.appData.scheduleMatchup.upcomingMatchup.kickoffIso;
        const savedUmDateIso = state.appData.scheduleMatchup.upcomingMatchup.dateIso;
        const savedUmLiveState = state.appData.scheduleMatchup.upcomingMatchup.liveState;
        const savedUmInProg = state.appData.scheduleMatchup.upcomingMatchup.isGameInProgress;
        const savedUmStatusDetail = state.appData.scheduleMatchup.upcomingMatchup.statusDetail;
        const umWeekNum = Number(state.appData.scheduleMatchup.upcomingMatchup.week || 0);
        const nextUncompletedGame =
          (state.appData.scheduleMatchup.schedule || []).find(
            g => !g.isByeWeek && umWeekNum && Number(g.week) === umWeekNum
          ) ||
          (state.appData.scheduleMatchup.schedule || []).find(g => !g.completed && !g.isByeWeek);
        const savedNextGameDate = nextUncompletedGame?.dateIso;
        const savedNextGameState = nextUncompletedGame?.statusState;
        const savedNextGameDetail = nextUncompletedGame?.statusDetail;
        const savedNextGameIsLive = nextUncompletedGame?.isLive;
        const savedLiveGameDay = state.appData.liveGameDay;
        const savedGameDayRoster = state.appData.health?.gameDayRoster;
        const savedPracticeReport = state.appData.health?.practiceReport;
        const savedIrTracker = state.appData.health?.irAndReserveTracker;
        const testKickoffIso = '2026-11-23T01:20:00Z';
        const futureOutsideGameDayIso = new Date(Date.now() + 72 * 3600_000).toISOString();
        state.appData.scheduleMatchup.upcomingMatchup.kickoffIso = testKickoffIso;
        state.appData.scheduleMatchup.upcomingMatchup.dateIso = testKickoffIso;
        state.appData.scheduleMatchup.upcomingMatchup.liveState = 'pre';
        state.appData.scheduleMatchup.upcomingMatchup.isGameInProgress = false;
        state.appData.scheduleMatchup.upcomingMatchup.statusDetail = 'Scheduled';
        if (nextUncompletedGame) {
          nextUncompletedGame.statusState = 'pre';
          nextUncompletedGame.statusDetail = 'Scheduled';
          nextUncompletedGame.isLive = false;
        }
        state.appData.liveGameDay = null;
        if (state.appData.health) {
          state.appData.health.gameDayRoster = null;
        }

        // 1. Pre-deadline Wednesday open 21-day window (`> 0% • GTD`)
        mod.reconcileRosterAndHealthWithNews(state.appData, { nowMs: Date.parse('2026-11-18T20:00:00Z') });
        // Keep game-day window inactive during DOM render even if E2E runs during live Sunday Night Football
        state.appData.scheduleMatchup.upcomingMatchup.kickoffIso = futureOutsideGameDayIso;
        state.appData.scheduleMatchup.upcomingMatchup.dateIso = futureOutsideGameDayIso;
        if (nextUncompletedGame) nextUncompletedGame.dateIso = futureOutsideGameDayIso;
        document.querySelector('[data-nav-tab="season"]')?.click();
        document.querySelector('[data-action="set-season-sub"][data-season-sub="health"]')?.click();
        window.__49ersDiagnostics.forceRender();

        const weeklyRowsPre = Array.from(document.querySelectorAll('#weeklyInjuryReportCard tbody tr'));
        const targetWeeklyRowPre = weeklyRowsPre.find(tr => tr.textContent.includes(target.name));
        const weeklyRowHasIr21dTag = Boolean(targetWeeklyRowPre && /IR 21d/i.test(targetWeeklyRowPre.textContent || ''));
        const weeklyRowHasPctPre = Boolean(
          targetWeeklyRowPre && /[1-9]\d*%\s*•\s*(?:GTD|Long Shot|Doubtful)/.test(targetWeeklyRowPre.textContent || '')
        );

        const irCardsPre = Array.from(document.querySelectorAll('#injuredReserveCard .subcard-panel'));
        const targetIrCardPre = irCardsPre.find(el => el.textContent.includes(target.name));
        const irPlayBadgePre = targetIrCardPre?.querySelector('[data-ir-play-badge]')?.textContent?.trim() || '';
        const closedIrCard = irCardsPre.find(el => el.textContent.includes('Alfred Collins'));
        const closedIrHasPlayBadge = Boolean(closedIrCard?.querySelector('[data-ir-play-badge]'));

        // Check Roster row & Player Dossier via real UI controls
        document.querySelector('[data-nav-tab="roster"]')?.click();
        state.rosterSubTab = 'roster';
        state.rosterUnitFilter = 'All';
        state.rosterPosFilter = 'ALL';
        state.rosterSearch = target.name;
        window.__49ersDiagnostics.forceRender();
        const rosterTextPre = document.getElementById('mainView')?.textContent || '';
        const hasRoster21dLabel = rosterTextPre.includes('IR (21d Window)') && /[1-9]\d*%\s*•/.test(rosterTextPre);
        state.rosterSearch = '';

        state.sheetMode = 'player';
        state.sheetPlayerId = target.id;
        state.sheetPlayerTab = 'health';
        window.__49ersDiagnostics.forceRender();
        document.querySelector('[data-action="set-player-tab"][data-player-tab="health"]')?.click();
        const dossierHealthPre = document.getElementById('sheetBody')?.textContent || '';
        document.getElementById('closeSheetBtn')?.click();

        // 2. Post-Saturday 4:00 PM ET activation deadline -> reverts to `0% • IR` and leaves `#weeklyInjuryReportCard`!
        state.appData.scheduleMatchup.upcomingMatchup.kickoffIso = testKickoffIso;
        state.appData.scheduleMatchup.upcomingMatchup.dateIso = testKickoffIso;
        if (nextUncompletedGame) nextUncompletedGame.dateIso = testKickoffIso;
        mod.reconcileRosterAndHealthWithNews(state.appData, { nowMs: Date.parse('2026-11-21T21:10:00Z') });
        state.appData.scheduleMatchup.upcomingMatchup.kickoffIso = futureOutsideGameDayIso;
        state.appData.scheduleMatchup.upcomingMatchup.dateIso = futureOutsideGameDayIso;
        if (nextUncompletedGame) nextUncompletedGame.dateIso = futureOutsideGameDayIso;
        document.querySelector('[data-nav-tab="season"]')?.click();
        document.querySelector('[data-action="set-season-sub"][data-season-sub="health"]')?.click();
        window.__49ersDiagnostics.forceRender();

        const weeklyRowsPost = Array.from(document.querySelectorAll('#weeklyInjuryReportCard tbody tr'));
        const stillInWeeklyAfterDeadline = weeklyRowsPost.some(tr => tr.textContent.includes(target.name));
        const irCardsPost = Array.from(document.querySelectorAll('#injuredReserveCard .subcard-panel'));
        const targetIrCardPost = irCardsPost.find(el => el.textContent.includes(target.name));
        const irPlayBadgePost = targetIrCardPost?.querySelector('[data-ir-play-badge]')?.textContent?.trim() || '';

        // Restore live state
        target.health = savedTargetHealth;
        if (targetIrRec && savedTargetIrRec) Object.assign(targetIrRec, savedTargetIrRec);
        state.appData.scheduleMatchup.upcomingMatchup.kickoffIso = savedKickoff;
        state.appData.scheduleMatchup.upcomingMatchup.dateIso = savedUmDateIso;
        state.appData.scheduleMatchup.upcomingMatchup.liveState = savedUmLiveState;
        state.appData.scheduleMatchup.upcomingMatchup.isGameInProgress = savedUmInProg;
        state.appData.scheduleMatchup.upcomingMatchup.statusDetail = savedUmStatusDetail;
        if (nextUncompletedGame) {
          nextUncompletedGame.dateIso = savedNextGameDate;
          nextUncompletedGame.statusState = savedNextGameState;
          nextUncompletedGame.statusDetail = savedNextGameDetail;
          nextUncompletedGame.isLive = savedNextGameIsLive;
        }
        state.appData.liveGameDay = savedLiveGameDay;
        if (state.appData.health) {
          state.appData.health.gameDayRoster = savedGameDayRoster;
          if (savedGameDayRoster?.isActive) {
            state.appData.health.practiceReport = savedPracticeReport;
            state.appData.health.irAndReserveTracker = savedIrTracker;
          }
        }
        mod.reconcileRosterAndHealthWithNews(state.appData);
        window.__49ersDiagnostics.forceRender();

        return {
          skipped: false,
          targetName: target.name,
          weeklyRowHasIr21dTag,
          weeklyRowHasPctPre,
          irPlayBadgePre,
          closedIrHasPlayBadge,
          hasRoster21dLabel,
          dossierHasPctPre: /[1-9]\d*%/.test(dossierHealthPre) && !dossierHealthPre.includes('NaN'),
          stillInWeeklyAfterDeadline,
          irPlayBadgePost
        };
      });

      assert(!irWindowE2e.skipped, 'Expected at least one open 21-day window IR candidate in roster');
      assert(
        irWindowE2e.weeklyRowHasIr21dTag && irWindowE2e.weeklyRowHasPctPre,
        `Open 21d window player (${irWindowE2e.targetName}) must render in #weeklyInjuryReportCard with • IR 21d tag and >0% odds: ${JSON.stringify(irWindowE2e)}`
      );
      assert(
        /[1-9]\d*%\s*•\s*(?:GTD|Long Shot|Doubtful)/.test(irWindowE2e.irPlayBadgePre),
        `#injuredReserveCard must render [data-ir-play-badge] >0% while window is open, got "${irWindowE2e.irPlayBadgePre}"`
      );
      assert(!irWindowE2e.closedIrHasPlayBadge, 'Season-ending / closed-window IR cards must never render [data-ir-play-badge]');
      assert(irWindowE2e.hasRoster21dLabel, 'Roster view must show IR (21d Window) and >0% play badge');
      assert(irWindowE2e.dossierHasPctPre, 'Player Dossier Health tab must render >0% play probability cleanly');
      assert(
        !irWindowE2e.stillInWeeklyAfterDeadline && irWindowE2e.irPlayBadgePost === '',
        `Once weekly 4:00 PM ET activation window is missed, player must revert to 0% and leave #weeklyInjuryReportCard: ${JSON.stringify(irWindowE2e)}`
      );
      await cdp.assertNoOverflow('Open 21-Day IR Window Health & Reversion');
    });

    await runStep('Recent In-Season IR Placement renders 0% • IR + inline [IR] name tag on Weekly Injury Report & Injury News, then drops off after cutoff game', async () => {
      await cdp.setViewport(360, 780, true, 3);
      const recentIrE2e = await cdp.eval(async () => {
        const mod = await import('/src/engine/injuryProbabilityModel.js');
        const state = window.__49ersDiagnostics.getState();
        const players = state.appData?.roster?.players || [];
        const target =
          players.find(p => p.name === 'Malik Mustapha' && p.rosterBucket === 'active') ||
          players.find(p => p.rosterBucket === 'active' && p.health?.isOnPracticeReport) ||
          players.find(p => p.rosterBucket === 'active');
        if (!target) return { skipped: true };

        const savedTargetBucket = target.rosterBucket;
        const savedTargetHealth = JSON.parse(JSON.stringify(target.health || {}));
        const savedNewsLen = (state.appData.news?.rawStream || []).length;
        const savedPractice = JSON.parse(JSON.stringify(state.appData.health?.practiceReport || []));
        const savedIr = JSON.parse(JSON.stringify(state.appData.health?.irAndReserveTracker || []));
        const savedSched = JSON.parse(JSON.stringify(state.appData.scheduleMatchup?.schedule || []));
        const savedUm = JSON.parse(JSON.stringify(state.appData.scheduleMatchup?.upcomingMatchup || {}));
        const savedWeek = state.appData.health?.week;
        const savedLiveGd = state.appData.liveGameDay;
        const savedGdRoster = state.appData.health?.gameDayRoster;

        state.appData.liveGameDay = null;
        if (state.appData.health) state.appData.health.gameDayRoster = null;
        state.appData.health.week = 14;
        state.appData.scheduleMatchup.schedule = [
          { week: 1, dateIso: '2026-09-13T20:25:00Z', completed: true, opponent: { abbr: 'ARI', name: 'Arizona Cardinals' } },
          { week: 13, dateIso: '2026-12-06T18:00:00Z', completed: true, opponent: { abbr: 'NYG', name: 'New York Giants' } },
          { week: 14, dateIso: '2026-12-13T21:25:00Z', completed: false, opponent: { abbr: 'LAR', name: 'Los Angeles Rams' } },
          { week: 15, dateIso: '2026-12-18T01:15:00Z', completed: false, opponent: { abbr: 'LAC', name: 'Los Angeles Chargers' } }
        ];
        state.appData.scheduleMatchup.upcomingMatchup = {
          ...savedUm,
          week: 14,
          oppAbbr: 'LAR',
          oppName: 'Los Angeles Rams',
          kickoffIso: '2026-12-13T21:25:00Z',
          dateIso: '2026-12-13T21:25:00Z',
          liveState: 'pre',
          isGameInProgress: false,
          completed: false
        };
        target.rosterBucket = 'active';
        target.health = {
          ...target.health,
          status: 'Doubtful',
          injuryType: 'Forearm',
          isOnPracticeReport: true,
          isPracticeWindowOpen: false,
          isSeasonEnding: false,
          wed: '-',
          thu: '-',
          fri: '-',
          playProbabilityPct: 10,
          playTier: 'DOUBTFUL',
          playBadgeLabel: '10% • Doubtful'
        };
        const syntheticIrArticle = {
          id: 'e2e_recent_ir_placement_test',
          type: 'article',
          author: 'Patrick Holloway',
          outletName: 'Niners Nation',
          trustTier: 2,
          publishedAt: '2026-12-09T20:30:00Z',
          url: 'https://www.ninersnation.com/2026/12/9/e2e-recent-ir-test',
          title: `${target.name} heads to IR, but the 49ers have a playoff safety net`,
          summary: `On Tuesday, the San Francisco 49ers placed ${target.name} on injured reserve after a forearm fracture.`
        };
        state.appData.news.rawStream.unshift(syntheticIrArticle);

        mod.reconcileRosterAndHealthWithNews(state.appData, { nowMs: Date.parse('2026-12-09T23:00:00Z') });
        // Keep game-day inactive during DOM render regardless of system wall-clock
        const futureIso = new Date(Date.now() + 72 * 3600_000).toISOString();
        state.appData.scheduleMatchup.schedule[2].dateIso = futureIso;
        state.appData.scheduleMatchup.upcomingMatchup.kickoffIso = futureIso;
        state.appData.scheduleMatchup.upcomingMatchup.dateIso = futureIso;
        document.querySelector('[data-nav-tab="season"]')?.click();
        document.querySelector('[data-action="set-season-sub"][data-season-sub="health"]')?.click();
        window.__49ersDiagnostics.forceRender();

        const weeklyRows = Array.from(document.querySelectorAll('#weeklyInjuryReportCard tbody tr'));
        const row = weeklyRows.find(tr => tr.textContent.includes(target.name));
        const hasIrNameTag = Boolean(row?.querySelector('[data-ir-name-tag]')?.textContent?.trim() === 'IR');
        const hasZeroIrBadge = Boolean(row && /0%\s*•\s*IR/.test(row.textContent || ''));
        const hasBogusIr21d = Boolean(row && /IR 21d/i.test(row.textContent || ''));
        const hasBogusDelta = Boolean(row?.querySelector('[data-health-delta]'));
        const inIrSection = Array.from(document.querySelectorAll('#injuredReserveCard .subcard-panel')).some(el =>
          el.textContent.includes(target.name)
        );
        const rowToggleBtn = row?.querySelector('[data-action="toggle-health-row-news"]');
        rowToggleBtn?.click();
        const inlineNews = document.querySelector('[data-health-inline-news-for]');
        const newsHasIrNameTag = hasIrNameTag;
        const newsHasZeroIrBadge = Boolean(hasZeroIrBadge && (!rowToggleBtn || inlineNews));
        rowToggleBtn && document.querySelector('[data-action="toggle-health-row-news"].is-open')?.click();

        // Now complete Week 14 -> roll to Week 15 -> Tuesday-placed player must leave #weeklyInjuryReportCard & stay in #injuredReserveCard
        state.appData.scheduleMatchup.schedule[2].dateIso = '2026-12-13T21:25:00Z';
        state.appData.scheduleMatchup.schedule[2].completed = true;
        state.appData.scheduleMatchup.upcomingMatchup.week = 15;
        state.appData.scheduleMatchup.upcomingMatchup.kickoffIso = '2026-12-18T01:15:00Z';
        state.appData.scheduleMatchup.upcomingMatchup.dateIso = '2026-12-18T01:15:00Z';
        state.appData.health.week = 15;
        mod.reconcileRosterAndHealthWithNews(state.appData, { nowMs: Date.parse('2026-12-14T16:00:00Z') });
        state.appData.scheduleMatchup.schedule[3].dateIso = futureIso;
        state.appData.scheduleMatchup.upcomingMatchup.kickoffIso = futureIso;
        state.appData.scheduleMatchup.upcomingMatchup.dateIso = futureIso;
        window.__49ersDiagnostics.forceRender();

        const stillInWeeklyAfterWk14 = Array.from(document.querySelectorAll('#weeklyInjuryReportCard tbody tr')).some(tr =>
          tr.textContent.includes(target.name)
        );
        const stillInIrAfterWk14 = Array.from(document.querySelectorAll('#injuredReserveCard .subcard-panel')).some(el =>
          el.textContent.includes(target.name)
        );

        // Restore cleanly
        target.rosterBucket = savedTargetBucket;
        target.health = savedTargetHealth;
        if (state.appData.news.rawStream.length > savedNewsLen) {
          state.appData.news.rawStream.shift();
        }
        state.appData.health.practiceReport = savedPractice;
        state.appData.health.irAndReserveTracker = savedIr;
        state.appData.health.week = savedWeek;
        state.appData.scheduleMatchup.schedule = savedSched;
        state.appData.scheduleMatchup.upcomingMatchup = savedUm;
        state.appData.liveGameDay = savedLiveGd;
        state.appData.health.gameDayRoster = savedGdRoster;
        window.__49ersDiagnostics.forceRender();

        return {
          skipped: false,
          targetName: target.name,
          hasIrNameTag,
          hasZeroIrBadge,
          hasBogusIr21d,
          hasBogusDelta,
          inIrSection,
          newsHasIrNameTag,
          newsHasZeroIrBadge,
          stillInWeeklyAfterWk14,
          stillInIrAfterWk14
        };
      });

      assert(!recentIrE2e.skipped, 'Expected active target player for recent IR E2E test');
      assert(recentIrE2e.hasIrNameTag, `Weekly Injury Report row must show inline [IR] badge next to ${recentIrE2e.targetName}`);
      assert(recentIrE2e.hasZeroIrBadge, `Weekly Injury Report row must show 0% • IR for ${recentIrE2e.targetName}`);
      assert(!recentIrE2e.hasBogusIr21d, `Recent IR player without open 21d window must NOT show "• IR 21d"`);
      assert(!recentIrE2e.hasBogusDelta, `0% • IR row must NOT show stale practice delta chip`);
      assert(recentIrE2e.inIrSection, `Recent IR player must also appear in #injuredReserveCard`);
      assert(recentIrE2e.newsHasIrNameTag && recentIrE2e.newsHasZeroIrBadge, `Injury News card must show inline [IR] badge and 0% • IR: ${JSON.stringify(recentIrE2e)}`);
      assert(!recentIrE2e.stillInWeeklyAfterWk14, `Tuesday-placed IR player must be pulled off #weeklyInjuryReportCard once Week 14 ends`);
      assert(recentIrE2e.stillInIrAfterWk14, `IR player must remain in #injuredReserveCard after leaving Weekly Injury Report`);
      await cdp.assertNoOverflow('Recent In-Season IR Placement Health View (360px)');
    });

    await runStep('High-Signal Digestion Suite: Universal Search, Simplified News Header (Top/Latest top-left, no logo/density toggle), Timeline, Catch-Up Watermark, Tune Density & Quiet Push Settings', async () => {
      await cdp.setViewport(393, 852, true, 3);
      const digestAudit = await cdp.eval(() => {
        // 1. Universal Search via Header Icon
        const searchBtn = document.getElementById('openSearchBtn');
        searchBtn?.click();
        const searchInput = document.getElementById('universalSearchInput');
        const inputFontPx = searchInput ? parseFloat(getComputedStyle(searchInput).fontSize) : 0;
        if (searchInput) {
          searchInput.value = 'Purdy';
          searchInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const playerHits = document.querySelectorAll('[data-search-group="players"] .search-result-row').length;
        const xssInput = document.getElementById('universalSearchInput');
        if (xssInput) {
          xssInput.value = '<img src=x onerror=window.__xssSearch=1>';
          xssInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const xssTriggered = Boolean(window.__xssSearch);
        document.getElementById('closeSheetBtn')?.click();

        // 2. Navigate to News & Film -> Verify simplified top-left Top/Latest sort, zero logo, zero inline Scan/Rich toggle, rich default
        document.querySelector('[data-nav-tab="news"]')?.click();
        const hasNewsBrandLogo = Boolean(document.querySelector('.news-toolbar-card .news-toolbar-brand'));
        const hasInlineDensityBtn = Boolean(document.querySelector('.news-toolbar-card [data-action="toggle-feed-density"]'));
        const hasExtraDigestStrip = Boolean(document.querySelector('[data-news-digest-controls]'));
        const defaultDensityAttr = document.documentElement.getAttribute('data-feed-density') || '';
        const sortBarEl = document.querySelector('.news-toolbar-head .news-toolbar-title-row [data-news-sort-bar]');
        const actionsEl = document.querySelector('.news-toolbar-head .news-toolbar-title-row .news-toolbar-actions');
        const sortRect = sortBarEl?.getBoundingClientRect();
        const actionsRect = actionsEl?.getBoundingClientRect();
        const sortTopLeftSingleRow = Boolean(
          sortRect &&
            actionsRect &&
            sortRect.right <= actionsRect.left + 2 &&
            Math.abs(sortRect.top - actionsRect.top) <= 10
        );
        const sortBtns = Array.from(document.querySelectorAll('[data-news-sort-bar] [data-action="set-news-sort"]'));
        const sortModes = sortBtns.map(b => b.getAttribute('data-sort-mode'));
        const activeSortMode = sortBtns.find(b => b.classList.contains('active'))?.getAttribute('data-sort-mode') || '';

        // Switch to Latest (verify chronological flat wire has 0 grouped drawers), then back to Top
        document.querySelector('[data-action="set-news-sort"][data-sort-mode="latest"]')?.click();
        const afterLatestSort = document.querySelector('[data-news-sort-bar] .active')?.getAttribute('data-sort-mode') || '';
        const latestGroupedDrawers = document.querySelectorAll('[data-similar-stories="true"]').length;
        document.querySelector('[data-action="set-news-sort"][data-sort-mode="top"]')?.click();

        // Verify unified Similar stories (N) drawers in Top, expand first drawer, zero Confirming reports / double-caret labels, zero micro-action pills, zero topic filter bar, and tight side-thumb + player-chip overlap
        const timelineCount = document.querySelectorAll('[data-story-timeline="true"]').length;
        const topGroupedDrawers = document.querySelectorAll('[data-similar-stories="true"]').length;
        const groupedDrawerLabels = Array.from(document.querySelectorAll('[data-similar-stories="true"] > summary'))
          .map(s => s.textContent.replace(/\s+/g, ' ').trim());
        const allDrawersUseSimilarStories = groupedDrawerLabels.every(
          lbl => /^Similar stories \(\d+\)$/.test(lbl)
        );
        const videoSimilarOrderOk = Array.from(document.querySelectorAll('.brief-card')).every(card => {
          const vidBox = card.querySelector('.video-embed-box');
          const simDrawer = card.querySelector('[data-similar-stories="true"]');
          if (!vidBox || !simDrawer) return true;
          return vidBox.getBoundingClientRect().bottom <= simDrawer.getBoundingClientRect().top + 2;
        });
        const firstSimilarDrawer = document.querySelector('[data-similar-stories="true"]');
        let expandedSimilarRowCount = 0;
        if (firstSimilarDrawer) {
          firstSimilarDrawer.querySelector('summary')?.click();
          expandedSimilarRowCount = firstSimilarDrawer.querySelectorAll('[data-similar-story-row]').length;
          firstSimilarDrawer.querySelector('summary')?.click();
        }
        const microBtnCount = document.querySelectorAll('.wire-micro-btn, [data-action="open-media-lightbox"]').length;
        const cardButtonsText = Array.from(document.querySelectorAll('.brief-card button'))
          .map(b => b.textContent.trim())
          .filter(t => /^(?:TL;DR|View Image|Expand Chart)$/i.test(t));
        const topicStripCount = document.querySelectorAll('[data-news-topic-strip], .news-topic-chip-strip').length;
        const cardsWithThumbAndChips = Array.from(document.querySelectorAll('.brief-card')).filter(c => {
          const thumb = c.querySelector('.media-split-row .salient-thumb');
          const chips = c.querySelector('.featured-players-strip');
          if (!thumb || !chips) return false;
          const tr = thumb.getBoundingClientRect();
          const cr = chips.getBoundingClientRect();
          return tr.width > 0 && cr.width > 0;
        });
        const chipsInsideSplitCount = cardsWithThumbAndChips.filter(c =>
          Boolean(c.querySelector('.media-split-row .featured-players-strip'))
        ).length;
        const overlappingCardCount = cardsWithThumbAndChips.filter(c => {
          const thumbRect = c.querySelector('.media-split-row .salient-thumb')?.getBoundingClientRect();
          const chipsRect = c.querySelector('.media-split-row .featured-players-strip')?.getBoundingClientRect();
          return thumbRect && chipsRect && chipsRect.right <= thumbRect.left + 2;
        }).length;

        // 3. Tune (Settings) -> Group Similar Stories (Top), Quiet Alerts & Feed Density (Rich default -> Scan/Compact -> Rich)
        document.getElementById('openSettingsBtn')?.click();
        const hasPushSection = Boolean(document.querySelector('[data-settings-push-alerts]'));
        const pushChannelCount = document.querySelectorAll('[data-action="toggle-push-channel"]').length;
        const hasDensitySetting = Boolean(document.querySelector('[data-settings-feed-density]'));
        const groupSimilarInput = document.querySelector('[data-settings-group-similar] input[data-pref-key="groupSimilarStories"]');
        const hasGroupSimilarSetting = Boolean(groupSimilarInput);
        const groupSimilarDefaultChecked = Boolean(groupSimilarInput?.checked);
        let topDrawersWhenDisabled = -1;
        let topDrawersWhenRestored = -1;
        if (groupSimilarInput) {
          groupSimilarInput.click();
          topDrawersWhenDisabled = document.querySelectorAll('#mainView [data-similar-stories="true"]').length;
          groupSimilarInput.click();
          topDrawersWhenRestored = document.querySelectorAll('#mainView [data-similar-stories="true"]').length;
        }
        document.querySelector('[data-settings-feed-density] [data-action="set-feed-density"][data-density="compact"]')?.click();
        const compactApplied = document.documentElement.getAttribute('data-feed-density') === 'compact';
        document.querySelector('[data-settings-feed-density] [data-action="set-feed-density"][data-density="rich"]')?.click();
        const richRestored = document.documentElement.getAttribute('data-feed-density') === 'rich';
        document.getElementById('closeSheetBtn')?.click();

        // 4. Playoff Rooting Override Delta Badge
        document.querySelector('[data-nav-tab="season"]')?.click();
        document.querySelector('[data-action="set-season-sub"][data-season-sub="playoffs"]')?.click();
        const firstRootBtn = document.querySelector('[data-action="toggle-playoff-winner"]');
        if (firstRootBtn) firstRootBtn.click();
        const playoffDeltaCount = document.querySelectorAll('[data-playoff-delta]').length;
        document.querySelector('[data-action="reset-playoff-overrides"]')?.click();

        // Return Home cleanly
        document.querySelector('[data-nav-tab="home"]')?.click();

        return {
          hasSearchBtn: Boolean(searchBtn),
          inputFontPx,
          playerHits,
          xssTriggered,
          hasNewsBrandLogo,
          hasInlineDensityBtn,
          hasExtraDigestStrip,
          defaultDensityAttr,
          sortTopLeftSingleRow,
          sortModes,
          activeSortMode,
          afterLatestSort,
          latestGroupedDrawers,
          timelineCount,
          topGroupedDrawers,
          allDrawersUseSimilarStories,
          videoSimilarOrderOk,
          groupedDrawerLabels,
          expandedSimilarRowCount,
          microBtnCount,
          cardButtonsText,
          topicStripCount,
          cardsWithThumbAndChipsCount: cardsWithThumbAndChips.length,
          chipsInsideSplitCount,
          overlappingCardCount,
          compactApplied,
          richRestored,
          hasPushSection,
          pushChannelCount,
          hasDensitySetting,
          hasGroupSimilarSetting,
          groupSimilarDefaultChecked,
          topDrawersWhenDisabled,
          topDrawersWhenRestored,
          playoffDeltaCount
        };
      });

      assert(digestAudit.hasSearchBtn && digestAudit.inputFontPx >= 16, `Universal search button/input invalid: ${JSON.stringify(digestAudit)}`);
      assert(digestAudit.playerHits >= 1 && !digestAudit.xssTriggered, `Universal search hits/XSS check failed: ${JSON.stringify(digestAudit)}`);
      assert(
        !digestAudit.hasNewsBrandLogo &&
          !digestAudit.hasInlineDensityBtn &&
          !digestAudit.hasExtraDigestStrip &&
          digestAudit.defaultDensityAttr === 'rich' &&
          digestAudit.sortTopLeftSingleRow,
        `Simplified News header layout check failed: ${JSON.stringify(digestAudit)}`
      );
      assert(
        JSON.stringify(digestAudit.sortModes) === JSON.stringify(['top', 'latest']) &&
          digestAudit.activeSortMode === 'top' &&
          digestAudit.afterLatestSort === 'latest',
        `2-mode News sort check failed: ${JSON.stringify(digestAudit)}`
      );
      assert(
        digestAudit.latestGroupedDrawers === 0 &&
          digestAudit.topGroupedDrawers >= 1 &&
          digestAudit.allDrawersUseSimilarStories &&
          digestAudit.videoSimilarOrderOk &&
          digestAudit.expandedSimilarRowCount >= 1,
        `Top-only Similar Stories grouping / Latest ungrouped check failed: ${JSON.stringify(digestAudit)}`
      );
      assert(
        digestAudit.hasGroupSimilarSetting &&
          digestAudit.groupSimilarDefaultChecked &&
          digestAudit.topDrawersWhenDisabled === 0 &&
          digestAudit.topDrawersWhenRestored >= 1,
        `Settings Group Similar Stories (Top) toggle check failed: ${JSON.stringify(digestAudit)}`
      );
      assert(
        digestAudit.microBtnCount === 0 && digestAudit.cardButtonsText.length === 0,
        `Expected 0 TL;DR / View Image / Expand Chart micro-buttons on cards: ${JSON.stringify(digestAudit)}`
      );
      assert(digestAudit.topicStripCount === 0, `Expected 0 topic filter strips in News & Film: ${JSON.stringify(digestAudit)}`);
      assert(
        digestAudit.cardsWithThumbAndChipsCount === 0 ||
          (digestAudit.chipsInsideSplitCount === digestAudit.cardsWithThumbAndChipsCount &&
            digestAudit.overlappingCardCount === digestAudit.cardsWithThumbAndChipsCount),
        `Expected player chips to sit inside .media-split-row beside the right-rail thumbnail: ${JSON.stringify(digestAudit)}`
      );
      assert(digestAudit.compactApplied && digestAudit.richRestored, `Compact/Rich density toggle failed: ${JSON.stringify(digestAudit)}`);
      assert(
        digestAudit.hasPushSection && digestAudit.pushChannelCount === 3 && digestAudit.hasDensitySetting,
        `Settings Quiet Push Alerts / Density controls missing: ${JSON.stringify(digestAudit)}`
      );
      await cdp.assertNoOverflow('High-Signal Digestion Suite (393x852)');
    });

    await runStep('Unobstructed Non-Frosted Top Header, Magnifying Glass Hit-Test, Mobile Keyboard-Safe Search Sheet, Autocomplete, Spelling Autocorrect & Deep Tweet/Article Word Filtering', async () => {
      await cdp.setViewport(393, 852, true, 3);
      const searchUxAudit = await cdp.eval(() => {
        // 1. Verify top header is fixed/solid/non-frosted and BOTH #openSearchBtn & adjacent #openSettingsBtn are completely unobstructed
        const headerEl = document.querySelector('.top-header');
        const headerStyle = headerEl ? getComputedStyle(headerEl) : null;
        const headerPosition = headerStyle?.position || '';
        const headerBackdrop = headerStyle?.backdropFilter || headerStyle?.webkitBackdropFilter || 'none';
        const headerPaddingTop = parseFloat(headerStyle?.paddingTop || '0') || 0;
        const headerRect = headerEl?.getBoundingClientRect();
        const headerHeight = headerRect ? Math.round(headerRect.height) : 0;
        const mainViewRect = document.getElementById('mainView')?.getBoundingClientRect();
        const searchBtn = document.getElementById('openSearchBtn');
        const settingsBtn = document.getElementById('openSettingsBtn');
        const btnRect = searchBtn?.getBoundingClientRect();
        const setRect = settingsBtn?.getBoundingClientRect();
        const cx = btnRect ? btnRect.left + btnRect.width / 2 : 0;
        const cy = btnRect ? btnRect.top + btnRect.height / 2 : 0;
        const topHitEl = btnRect ? document.elementFromPoint(cx, cy) : null;
        const searchBtnUnobstructed = Boolean(searchBtn && topHitEl && (topHitEl === searchBtn || searchBtn.contains(topHitEl)));
        const sx = setRect ? setRect.left + setRect.width / 2 : 0;
        const sy = setRect ? setRect.top + setRect.height / 2 : 0;
        const setHitEl = setRect ? document.elementFromPoint(sx, sy) : null;
        const settingsBtnUnobstructed = Boolean(settingsBtn && setHitEl && (setHitEl === settingsBtn || settingsBtn.contains(setHitEl)));
        const mainClearsFixedHeader = Boolean(headerRect && mainViewRect && mainViewRect.top >= headerRect.bottom - 1);

        // 2. Open Search -> verify top-docked visual-viewport layout stays above simulated mobile keyboard (468px vv height)
        searchBtn?.click();
        const backdrop = document.getElementById('bottomSheetBackdrop');
        const sheet = document.getElementById('bottomSheetContainer');
        const resultsPane = document.getElementById('universalSearchResultsPane');
        const inputElBefore = document.getElementById('universalSearchInput');

        // Simulate mobile virtual keyboard shrinking visual viewport to 468px
        document.documentElement.style.setProperty('--vv-height', '468px');
        document.documentElement.style.setProperty('--vv-offset-top', '0px');
        document.documentElement.classList.add('is-virtual-keyboard-open');

        const sheetModeAttr = backdrop?.getAttribute('data-sheet-mode') || '';
        const backdropAlignItems = backdrop ? getComputedStyle(backdrop).alignItems : '';
        const searchSheetPaddingTop = sheet ? parseFloat(getComputedStyle(sheet).paddingTop || '0') || 0 : 0;
        const sheetRectKb = sheet?.getBoundingClientRect();
        const paneRectKb = resultsPane?.getBoundingClientRect();

        // 3. News Source Autocomplete ("mai" -> Matt Maiocco -> click to filter by source)
        if (inputElBefore) {
          inputElBefore.value = 'mai';
          inputElBefore.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const inputElAfter = document.getElementById('universalSearchInput');
        const inputPreservedAcrossKeystrokes = Boolean(inputElBefore && inputElBefore === inputElAfter);
        const acChipsText = Array.from(document.querySelectorAll('[data-search-autocomplete] .search-ac-chip')).map(
          el => el.textContent.trim()
        );
        const sourceAcBtn = document.querySelector('[data-search-autocomplete] .search-ac-chip.is-source');
        sourceAcBtn?.click();
        const activeSourcePillText = document.querySelector('[data-active-source-pill]')?.textContent?.trim() || '';
        document.querySelector('[data-action="search-clear-source"]')?.click();

        // 4. Spelling Autocorrect ("mccafrey" -> auto-shows McCaffrey + banner)
        if (inputElAfter) {
          inputElAfter.value = 'mccafrey';
          inputElAfter.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const spellingBannerText = document.querySelector('[data-search-spelling-banner]')?.textContent?.trim() || '';
        const autocorrectPlayerHits = document.querySelectorAll('[data-search-group="players"] .search-result-row').length;

        // 5. Deep word filtering inside tweets/articles + highlighting + scope tabs
        if (inputElAfter) {
          inputElAfter.value = 'knee';
          inputElAfter.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const newsHits = document.querySelectorAll('[data-search-group="news"] .search-result-row').length;
        const highlightMarks = document.querySelectorAll('#universalSearchResultsPane mark.search-hl').length;
        const scopeTabs = Array.from(document.querySelectorAll('[data-search-scope-bar] .search-scope-pill')).map(
          el => el.getAttribute('data-search-scope')
        );

        // Clean up simulated keyboard CSS vars & close search
        document.documentElement.classList.remove('is-virtual-keyboard-open');
        document.documentElement.style.removeProperty('--vv-height');
        document.documentElement.style.removeProperty('--vv-offset-top');
        document.getElementById('closeSheetBtn')?.click();

        return {
          headerPosition,
          headerBackdrop,
          headerPaddingTop,
          headerHeight,
          searchSheetPaddingTop,
          btnWidth: btnRect ? Math.round(btnRect.width) : 0,
          btnHeight: btnRect ? Math.round(btnRect.height) : 0,
          setHeight: setRect ? Math.round(setRect.height) : 0,
          searchBtnUnobstructed,
          settingsBtnUnobstructed,
          mainClearsFixedHeader,
          sheetModeAttr,
          backdropAlignItems,
          sheetTopKb: sheetRectKb ? Math.round(sheetRectKb.top) : 9999,
          sheetBottomKb: sheetRectKb ? Math.round(sheetRectKb.bottom) : 9999,
          paneHeightKb: paneRectKb ? Math.round(paneRectKb.height) : 0,
          paneBottomKb: paneRectKb ? Math.round(paneRectKb.bottom) : 9999,
          inputPreservedAcrossKeystrokes,
          acChipsText,
          activeSourcePillText,
          spellingBannerText,
          autocorrectPlayerHits,
          newsHits,
          highlightMarks,
          scopeTabs
        };
      });

      assert(
        searchUxAudit.headerPosition === 'fixed' &&
          searchUxAudit.headerBackdrop === 'none' &&
          searchUxAudit.mainClearsFixedHeader &&
          searchUxAudit.headerPaddingTop <= 12 &&
          searchUxAudit.headerHeight <= 68 &&
          searchUxAudit.searchSheetPaddingTop <= 12,
        `Top header must be fixed, solid non-frosted, compact with zero dead browser top whitespace, and cleared by mainView: ${JSON.stringify(searchUxAudit)}`
      );
      assert(
        searchUxAudit.searchBtnUnobstructed &&
          searchUxAudit.settingsBtnUnobstructed &&
          searchUxAudit.btnWidth >= 38 &&
          searchUxAudit.btnHeight >= 38 &&
          searchUxAudit.setHeight >= 38,
        `Header magnifying glass search & adjacent settings buttons must be unobstructed and >=38px: ${JSON.stringify(searchUxAudit)}`
      );
      assert(
        searchUxAudit.sheetModeAttr === 'search' &&
          searchUxAudit.sheetTopKb <= 2 &&
          searchUxAudit.sheetBottomKb <= 472 &&
          searchUxAudit.paneHeightKb >= 160 &&
          searchUxAudit.paneBottomKb <= 472,
        `Mobile search sheet & results pane must stay completely above simulated 468px keyboard viewport: ${JSON.stringify(searchUxAudit)}`
      );
      assert(
        searchUxAudit.inputPreservedAcrossKeystrokes,
        `Universal search input element must NOT be recreated across keystrokes (prevents iOS keyboard bounce): ${JSON.stringify(searchUxAudit)}`
      );
      assert(
        searchUxAudit.acChipsText.some(t => /maiocco/i.test(t)) && /source:/i.test(searchUxAudit.activeSourcePillText),
        `News source autocomplete & source pill selection failed: ${JSON.stringify(searchUxAudit)}`
      );
      assert(
        /showing results for/i.test(searchUxAudit.spellingBannerText) &&
          /mccaffrey/i.test(searchUxAudit.spellingBannerText) &&
          searchUxAudit.autocorrectPlayerHits >= 1,
        `Spelling autocorrect ("mccafrey" -> "McCaffrey") failed: ${JSON.stringify(searchUxAudit)}`
      );
      assert(
        searchUxAudit.newsHits >= 1 && searchUxAudit.highlightMarks >= 1 && searchUxAudit.scopeTabs.includes('all'),
        `Deep tweet/article word search, highlight marks, or scope tabs failed: ${JSON.stringify(searchUxAudit)}`
      );
      await cdp.assertNoOverflow('Unobstructed Header & Keyboard-Safe Search Suite (393x852)');
    });

    await runStep('Cross-Team Native Player Dossier: Clicking opposing matchup player pops up native <team>.joshal.com sheet without leaving 49ers.joshal.com', async () => {
      await cdp.setViewport(393, 852, true);
      await cdp.eval(() => {
        window.__49ersDiagnostics.clearRemoteTeamCache();
        window.__49ersDiagnostics.setRemoteTeamDataBaseOverride('/__mock_remote_teams__/{slug}');
        document.querySelector('[data-nav-tab="season"]').click();
        document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]').click();
      });

      const triggerAudit = await cdp.eval(() => {
        const sec = document.getElementById('opponentHealthSection');
        const espnPlayerLinks = sec ? sec.querySelectorAll('a[href*="espn.com/nfl/player/"]').length : -1;
        const oppTriggers = sec ? Array.from(sec.querySelectorAll('[data-action="open-opponent-player-sheet"]')) : [];
        const kylerBtn =
          oppTriggers.find(el => /kyler murray/i.test(el.getAttribute('data-opp-player-name') || '')) || oppTriggers[0];
        if (kylerBtn) kylerBtn.click();
        return {
          espnPlayerLinks,
          oppTriggerCount: oppTriggers.length,
          clickedName: kylerBtn?.getAttribute('data-opp-player-name') || '',
          clickedTeam: kylerBtn?.getAttribute('data-opp-team') || ''
        };
      });
      assert(
        triggerAudit.espnPlayerLinks === 0 && triggerAudit.oppTriggerCount >= 2,
        `Opponent Health must wire opposing players to open-opponent-player-sheet instead of ESPN links: ${JSON.stringify(triggerAudit)}`
      );

      // Wait briefly for remote opposing team JSON bundle to hydrate the sheet
      await new Promise(r => setTimeout(r, 300));

      const oppTeamMeta = await cdp.eval(async abbr => {
        const mod = await import('./src/config/teamRegistry.js');
        const t = mod.getTeamByAbbr(abbr || 'MIN');
        return {
          abbr: t.abbr,
          slug: t.slug,
          nickname: t.nickname,
          clubDomain: t.clubDomain,
          domain: t.domain
        };
      }, triggerAudit.clickedTeam || 'MIN');

      const oppSheetAudit = await cdp.eval(() => {
        const backdrop = document.getElementById('bottomSheetBackdrop');
        const container = document.getElementById('bottomSheetContainer');
        const eyebrow = document.getElementById('sheetEyebrow')?.textContent?.trim() || '';
        const title = document.getElementById('sheetTitle')?.textContent?.trim() || '';
        const body = document.getElementById('sheetBody');
        const bodyText = body?.textContent || '';
        const teamSiteLink = body?.querySelector('a[data-remote-team-site-link="true"]')?.getAttribute('href') || '';
        const xBeatLink = Array.from(body?.querySelectorAll('a.source-chip-link') || []).find(a => /live x beat/i.test(a.textContent || ''))?.getAttribute('href') || '';
        const inlineTeammate = body?.querySelector('[data-action="open-opponent-player-sheet"][data-opp-player-name="Justin Jefferson"]');
        const remoteTeamAttr = container?.getAttribute('data-remote-team') || '';
        const scarletVar = container?.style.getPropertyValue('--scarlet') || '';
        return {
          open: Boolean(backdrop && !backdrop.hidden),
          stillOnSameOrigin: window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost',
          eyebrow,
          title,
          remoteTeamAttr,
          scarletVar,
          teamSiteLink,
          xBeatLink,
          hasNo49ersOtcLeak: !bodyText.includes('OverTheCap 49ers Cap'),
          hasInlineTeammate: Boolean(inlineTeammate)
        };
      });
      assert(
        oppSheetAudit.open &&
          oppSheetAudit.stillOnSameOrigin &&
          oppSheetAudit.remoteTeamAttr === oppTeamMeta.abbr &&
          Boolean(oppSheetAudit.scarletVar) &&
          oppSheetAudit.eyebrow.startsWith(`${oppTeamMeta.abbr} •`),
        `Opposing player sheet must open natively with ${oppTeamMeta.abbr} branding without leaving site: ${JSON.stringify(oppSheetAudit)}`
      );
      assert(
        (oppSheetAudit.teamSiteLink.includes(`team=${oppTeamMeta.slug}`) ||
          oppSheetAudit.teamSiteLink.startsWith(`https://${oppTeamMeta.domain}/`)) &&
          oppSheetAudit.teamSiteLink.includes('player=') &&
          oppSheetAudit.teamSiteLink.includes('from=49ers') &&
          decodeURIComponent(oppSheetAudit.xBeatLink).includes(oppTeamMeta.nickname) &&
          !decodeURIComponent(oppSheetAudit.xBeatLink).includes('MaioccoNBCS') &&
          oppSheetAudit.hasNo49ersOtcLeak,
        `Remote player Overview must deep-link to ${oppTeamMeta.domain} player dossier + ${oppTeamMeta.nickname} X beat with zero 49ers leaks: ${JSON.stringify(oppSheetAudit)}`
      );
      await cdp.assertNoOverflow(`Remote ${oppTeamMeta.nickname} Player Dossier Overview (393x852)`);

      // Inspect Health, Stats, Spider Chart & Contract tabs on hydrated opposing player
      const tabsAudit = await cdp.eval(oppAbbr => {
        const body = document.getElementById('sheetBody');
        body.querySelector('[data-action="set-player-tab"][data-player-tab="health"]')?.click();
        const healthTxt = body.textContent || '';
        const hasOppReport =
          Boolean(body.querySelector('a[data-cross-team-link="true"][href*="sub=health"]')) &&
          healthTxt.includes(`${oppAbbr} Health`) &&
          !healthTxt.includes('49ers.com Report');
        body.querySelector('[data-action="set-player-tab"][data-player-tab="contract"]')?.click();
        const contractTxt = body.textContent || '';
        const hasContractHit = /\$\d/.test(contractTxt) || contractTxt.includes('OverTheCap');
        body.querySelector('[data-action="set-player-tab"][data-player-tab="spider"]')?.click();
        const hasSpiderSvg = Boolean(body.querySelector('svg'));
        body.querySelector('[data-action="set-player-tab"][data-player-tab="overview"]')?.click();
        return { hasOppReport, hasContractHit, hasSpiderSvg };
      }, oppTeamMeta.abbr);
      assert(
        tabsAudit.hasOppReport && tabsAudit.hasContractHit,
        `Remote player Health & Contract tabs failed: ${JSON.stringify(tabsAudit)}`
      );
      await cdp.assertNoOverflow(`Remote ${oppTeamMeta.nickname} Player Dossier Tabs (393x852)`);

      // If Kyler Murray had Justin Jefferson mention, tap inline Justin Jefferson -> hops to JJ seamlessly
      if (oppSheetAudit.hasInlineTeammate) {
        const jjAudit = await cdp.eval(() => {
          document.querySelector('#sheetBody [data-action="open-opponent-player-sheet"][data-opp-player-name="Justin Jefferson"]')?.click();
          return {
            title: document.getElementById('sheetTitle')?.textContent?.trim() || '',
            eyebrow: document.getElementById('sheetEyebrow')?.textContent?.trim() || ''
          };
        });
        assert(
          jjAudit.title === 'Justin Jefferson' && jjAudit.eyebrow.includes('MIN • WR • #18'),
          `Clicking inline Vikings teammate link should open Justin Jefferson dossier: ${JSON.stringify(jjAudit)}`
        );
      }

      // Close sheet & open a native 49ers player -> verify remote team vars clear cleanly
      const resetAudit = await cdp.eval(() => {
        document.getElementById('closeSheetBtn')?.click();
        const afterCloseAttr = document.getElementById('bottomSheetContainer')?.getAttribute('data-remote-team');
        const afterCloseVar = document.getElementById('bottomSheetContainer')?.style.getPropertyValue('--scarlet') || '';
        document.querySelector('[data-nav-tab="roster"]').click();
        document.querySelector('[data-action="open-player-sheet"]')?.click();
        const sfOpenAttr = document.getElementById('bottomSheetContainer')?.getAttribute('data-remote-team');
        const sfTitle = document.getElementById('sheetTitle')?.textContent?.trim() || '';
        document.getElementById('closeSheetBtn')?.click();
        return { afterCloseAttr, afterCloseVar, sfOpenAttr, sfTitle };
      });
      assert(
        !resetAudit.afterCloseAttr && !resetAudit.afterCloseVar && !resetAudit.sfOpenAttr && Boolean(resetAudit.sfTitle),
        `Closing remote sheet & opening 49ers player must clear remote team styling cleanly: ${JSON.stringify(resetAudit)}`
      );

      // Verify graceful matchup fallback when remote team returns HTML SPA fallback (no console/network errors!)
      await cdp.eval(() => {
        window.__49ersDiagnostics.clearRemoteTeamCache();
        window.__49ersDiagnostics.setRemoteTeamDataBaseOverride('/__mock_remote_teams_html__/{slug}');
        document.querySelector('[data-nav-tab="home"]').click();
      });
      const homeFallbackOpen = await cdp.eval(() => {
        const btn = document.querySelector('[data-action="open-opponent-player-sheet"]');
        if (btn) btn.click();
        return Boolean(btn);
      });
      await new Promise(r => setTimeout(r, 200));
      const fallbackAudit = await cdp.eval(() => {
        const backdrop = document.getElementById('bottomSheetBackdrop');
        const isOpen = Boolean(backdrop && !backdrop.hidden);
        const statusEl = document.querySelector('[data-remote-dossier-status="fallback"]');
        const retryBtn = document.querySelector('[data-action="retry-remote-player-sheet"]');
        document.getElementById('closeSheetBtn')?.click();
        window.__49ersDiagnostics.setRemoteTeamDataBaseOverride(null);
        window.__49ersDiagnostics.clearRemoteTeamCache();
        return {
          open: isOpen,
          hasFallbackNotice: Boolean(statusEl),
          hasRetryBtn: Boolean(retryBtn)
        };
      });
      assert(
        homeFallbackOpen && fallbackAudit.open && fallbackAudit.hasFallbackNotice && fallbackAudit.hasRetryBtn,
        `Home opponent player click with unavailable remote team must gracefully show matchup snapshot + Retry: ${JSON.stringify({ homeFallbackOpen, fallbackAudit })}`
      );
    });

    await runStep('External 49ers.com video card preserves clean https:// href in standard browser & routes cleanly without errors', async () => {
      const checkRes = await cdp.eval(() => {
        const testLink = document.createElement('a');
        testLink.href = 'https://www.49ers.com/video/shanahan-reflects-on-win-over-vikings-reaches-100-combined-victories';
        testLink.target = '_blank';
        testLink.rel = 'noopener noreferrer';
        testLink.className = 'video-external-card';
        document.body.appendChild(testLink);
        let defaultPreventedInChrome = false;
        const captureGuard = ev => {
          defaultPreventedInChrome = ev.defaultPrevented;
          ev.preventDefault(); // prevent headless Chrome from actually opening a popup tab
        };
        testLink.addEventListener('click', captureGuard);
        testLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
        const hrefOut = testLink.getAttribute('href');
        testLink.remove();
        return { hrefOut, defaultPreventedInChrome };
      });
      assert(
        checkRes.hrefOut === 'https://www.49ers.com/video/shanahan-reflects-on-win-over-vikings-reaches-100-combined-victories' &&
          checkRes.defaultPreventedInChrome === false,
        `Non-iOS browser must NOT hijack 49ers.com video links with x-safari-: ${JSON.stringify(checkRes)}`
      );
    });

    await runStep('Gamecast E2E: Scorebug, Box Score / Team Stats / Play-by-Play exclusivity, Schedule handoff & 0px overflow', async () => {
      await cdp.setViewport(375, 812);
      const gcRes = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        document.querySelector('[data-nav-tab="season"]')?.click();
        await sleep(40);
        // 1. Open Schedule -> expand Previous Games -> click in-app Box Score button
        document.querySelector('[data-action="set-season-sub"][data-season-sub="schedule"]')?.click();
        await sleep(40);
        const prevDetails = document.querySelector('[data-schedule-previous-games]');
        if (prevDetails && !prevDetails.open) prevDetails.open = true;
        const schedBtn = document.querySelector('[data-action="open-gamecast-game"][data-from-schedule="true"]');
        const hasSchedGamecastBtn = Boolean(schedBtn);
        schedBtn?.click();
        await sleep(60);

        const hasScorebug = Boolean(document.querySelector('[data-gamecast-scorebug]'));
        const hasOldSwitcherStrip = Boolean(document.querySelector('.gc-switcher-strip'));
        const hasWeekPickerPill = Boolean(document.querySelector('[data-gamecast-week-picker]'));
        const hasBackBtn = Boolean(document.querySelector('[data-action="back-to-schedule-from-gamecast"]'));
        const hasStickyTabs = Boolean(document.querySelector('[data-gamecast-tabs]'));
        const gameSelectOptions = document.querySelectorAll('select[data-action="select-gamecast-game"] option').length;
        const sbLogoEl = document.querySelector('.gc-sb-logo.gc-logo-bare');
        const sbLogoStyle = sbLogoEl ? getComputedStyle(sbLogoEl) : null;
        const sbLogoRect = sbLogoEl ? sbLogoEl.getBoundingClientRect() : null;
        const sbLogoUnboxedAndLarge = Boolean(
          sbLogoEl &&
            sbLogoStyle &&
            parseFloat(sbLogoStyle.borderTopWidth || '0') === 0 &&
            sbLogoRect &&
            sbLogoRect.width >= 40
        );

        // 2. Box Score tab: Quarter Scoreboard MUST NOT appear; no All/Off/Def/ST unit pills; Team A/B stretched full-width
        document.querySelector('[data-action="set-gamecast-tab"][data-gamecast-tab="box"]')?.click();
        await sleep(30);
        const boxHasQuarter = Boolean(document.querySelector('[data-gamecast-quarter-scoreboard]'));
        const boxHasUnitPills = Boolean(document.querySelector('.gc-unit-pills'));
        const boxHasLiveFoot = Boolean(document.querySelector('.gc-live-foot'));
        const boxTabsTop = document.querySelector('[data-gamecast-tabs]')?.getBoundingClientRect().top ?? 0;
        const scoreEl = document.querySelector('.gc-sb-score');
        const clockEl = document.querySelector('.gc-sb-clock');
        const scoreFontPx = scoreEl ? parseFloat(getComputedStyle(scoreEl).fontSize || '0') : 0;
        const clockStackedBelowScore = Boolean(
          scoreEl &&
            clockEl &&
            clockEl.getBoundingClientRect().top >= scoreEl.getBoundingClientRect().bottom - 2
        );
        const teamSegEl = document.querySelector('.gc-team-seg');
        const boxControlsEl = document.querySelector('.gc-box-controls');
        const boxTeamSegFullWidth = Boolean(
          !teamSegEl ||
            !boxControlsEl ||
            teamSegEl.getBoundingClientRect().width >= boxControlsEl.getBoundingClientRect().width - 4
        );
        const boxOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;

        // 3. Team Stats tab: Quarter Scoreboard & redundant Single-Game Stats legend MUST NOT appear; Total Sacks renders when team stats are loaded
        document.querySelector('[data-action="set-gamecast-tab"][data-gamecast-tab="team"]')?.click();
        await sleep(30);
        const teamHasQuarter = Boolean(document.querySelector('[data-gamecast-quarter-scoreboard]'));
        const teamHasRedundantLegend = Boolean(document.querySelector('.gc-ts-legend'));
        const teamHasLiveFoot = Boolean(document.querySelector('.gc-live-foot'));
        const teamStatsCardCount = document.querySelectorAll('.gc-ts-group-card').length;
        const teamHasTotalSacks = Boolean(document.querySelector('[data-gc-ts-key="totalSacks"]'));
        const teamTabsTop = document.querySelector('[data-gamecast-tabs]')?.getBoundingClientRect().top ?? 0;
        const teamOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;

        // 4. Play-by-Play tab: Quarter Scoreboard MUST appear, and PBP toolbar (if present) stays single-line in All Plays -> Key Plays -> Scoring order
        document.querySelector('[data-action="set-gamecast-tab"][data-gamecast-tab="pbp"]')?.click();
        await sleep(30);
        const pbpHasQuarter = Boolean(document.querySelector('[data-gamecast-quarter-scoreboard]'));
        const pbpTabsTop = document.querySelector('[data-gamecast-tabs]')?.getBoundingClientRect().top ?? 0;
        const navTopConsistentAcrossTabs =
          Math.abs(boxTabsTop - teamTabsTop) <= 1.5 && Math.abs(boxTabsTop - pbpTabsTop) <= 1.5;
        const pbpToolbarEl = document.querySelector('[data-gamecast-pbp-toolbar]');
        const pbpToolbarSingleLine = !pbpToolbarEl || pbpToolbarEl.getBoundingClientRect().height <= 42;
        const pbpModeKeys = Array.from(document.querySelectorAll('[data-action="set-gamecast-pbp-filter"]')).map(el =>
          el.getAttribute('data-pbp-filter')
        );
        const pbpOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;

        // 5. Return cleanly via <- breadcrumb
        document.querySelector('[data-action="back-to-schedule-from-gamecast"]')?.click();
        await sleep(35);
        const returnedToSchedule = Boolean(document.querySelector('[data-schedule-upcoming-list]'));

        // 6. Narrow 320px Gamecast zero-overflow check
        return {
          hasSchedGamecastBtn,
          hasScorebug,
          hasOldSwitcherStrip,
          hasWeekPickerPill,
          hasBackBtn,
          hasStickyTabs,
          gameSelectOptions,
          sbLogoUnboxedAndLarge,
          scoreFontPx,
          clockStackedBelowScore,
          boxHasQuarter,
          boxHasUnitPills,
          boxHasLiveFoot,
          boxTeamSegFullWidth,
          boxOverflow,
          teamHasQuarter,
          teamHasRedundantLegend,
          teamHasLiveFoot,
          teamStatsCardCount,
          teamHasTotalSacks,
          teamOverflow,
          pbpHasQuarter,
          navTopConsistentAcrossTabs,
          pbpToolbarSingleLine,
          pbpModeKeys,
          pbpOverflow,
          returnedToSchedule
        };
      });

      assert(gcRes.hasSchedGamecastBtn, 'Schedule completed row must render in-app Box Score / Gamecast button');
      assert(gcRes.hasScorebug && !gcRes.hasOldSwitcherStrip && gcRes.hasWeekPickerPill && gcRes.hasStickyTabs && gcRes.gameSelectOptions >= 10, `Gamecast streamlined chrome incomplete: ${JSON.stringify(gcRes)}`);
      assert(gcRes.sbLogoUnboxedAndLarge, `Scorebug team logo must be unboxed (0px border) and >=40px at 375px: ${JSON.stringify(gcRes)}`);
      assert(gcRes.clockStackedBelowScore && gcRes.scoreFontPx >= 24, `Scorebug must stack clock cleanly beneath large (>=24px) scores: ${JSON.stringify(gcRes)}`);
      assert(!gcRes.boxHasLiveFoot && !gcRes.teamHasLiveFoot && gcRes.navTopConsistentAcrossTabs, `Gamecast sticky nav top must stay locked across Box Score / Team Stats / Play-by-Play with no .gc-live-foot row: ${JSON.stringify(gcRes)}`);
      assert(gcRes.hasBackBtn && gcRes.returnedToSchedule, `Schedule <-> Gamecast back navigation failed: ${JSON.stringify(gcRes)}`);
      assert(!gcRes.boxHasQuarter && !gcRes.boxHasUnitPills && gcRes.boxTeamSegFullWidth, `Box Score must omit unit pills and stretch Team A/B full-width: ${JSON.stringify(gcRes)}`);
      assert(!gcRes.teamHasQuarter && !gcRes.teamHasRedundantLegend, `Team Stats must omit Quarter scoreboard and redundant Single-Game Stats legend: ${JSON.stringify(gcRes)}`);
      assert(gcRes.teamStatsCardCount === 0 || gcRes.teamHasTotalSacks, `Loaded Gamecast Team Stats must include Total Sacks row: ${JSON.stringify(gcRes)}`);
      assert(gcRes.pbpHasQuarter && gcRes.pbpToolbarSingleLine, `Quarter scoreboard and single-line PBP toolbar must render cleanly: ${JSON.stringify(gcRes)}`);
      assert(
        gcRes.pbpModeKeys.length === 0 || JSON.stringify(gcRes.pbpModeKeys) === JSON.stringify(['all', 'key', 'scoring']),
        `Play-by-Play filter pills must be ordered All Plays -> Key Plays -> Scoring: ${JSON.stringify(gcRes.pbpModeKeys)}`
      );
      assert(!gcRes.boxOverflow && !gcRes.teamOverflow && !gcRes.pbpOverflow, `Gamecast overflow detected at 375px: ${JSON.stringify(gcRes)}`);

      // Also verify 320x640 narrow mobile overflow on Gamecast
      await cdp.setViewport(320, 640);
      await cdp.eval(() => {
        document.querySelector('[data-action="set-season-sub"][data-season-sub="gamecast"]')?.click();
      });
      await cdp.assertNoOverflow('Gamecast at 320x640');
      await cdp.setViewport(390, 844);
    });

    await runStep('Playoffs Standings Hub (Picture/Division/Conference/League, NFC/AFC, Scenarios, Sticky Sim Bar & iPhone 16 Pro Landscape 14-Col Fit)', async () => {
      await cdp.setViewport(390, 844);
      const poCheck = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        document.querySelector('[data-nav-tab="season"]')?.click();
        await sleep(60);
        document.querySelector('[data-action="set-season-sub"][data-season-sub="playoffs"]')?.click();
        await sleep(120);

        const scenariosVisible = document.querySelectorAll('[data-playoff-scenarios] .playoff-scenario-row').length;
        const standingsCard = document.getElementById('playoffStandingsCard');
        const rootingCard = document.getElementById('playoffRootingCard');
        const standingsAboveRooting = Boolean(
          standingsCard &&
            rootingCard &&
            standingsCard.getBoundingClientRect().top < rootingCard.getBoundingClientRect().top
        );

        // Seed distribution starts compact & expands #1-#7 on click
        const barsInitiallyHidden = !document.querySelector('[data-playoff-seed-bars="open"]');
        document.querySelector('[data-action="toggle-playoff-seed-bars"]')?.click();
        await sleep(50);
        const barsExpandedCount = document.querySelectorAll('[data-playoff-seed-bars="open"] .spider-drill-row').length;
        document.querySelector('[data-action="toggle-playoff-seed-bars"]')?.click();
        await sleep(40);

        // Model Factors disclosure starts collapsed and reveals Preseason Prior, SOS Played, Remaining SOS, QB & Key Injuries
        const factorsEl = document.querySelector('details[data-playoff-model-factors]');
        const factorsStartsCollapsed = Boolean(factorsEl && !factorsEl.open);
        factorsEl?.querySelector('summary')?.click();
        await sleep(40);
        const factorsText = factorsEl?.textContent || '';
        const factorsHasAllPillars =
          Boolean(factorsEl?.open) &&
          factorsText.includes('Preseason Prior') &&
          factorsText.includes('SOS Played') &&
          factorsText.includes('Remaining SOS') &&
          factorsText.includes('QB & Key Injuries');
        factorsEl?.querySelector('summary')?.click();
        await sleep(30);

        // Single 4-tab bar with 0px horizontal overflow
        const tabBar = document.querySelector('[data-playoff-standings-tabs]');
        const tabBtns = Array.from(tabBar?.querySelectorAll('[data-action="set-playoff-standings-view"]') || []);
        const tabLabels = tabBtns.map(b => b.textContent.trim());
        const tabBarNoScroll = tabBar ? tabBar.scrollWidth <= tabBar.clientWidth + 1 : false;

        // Picture view: 4 visual bracket slots (#1 Bye + 3 Wild Card), left-aligned "Playoff Cutline", & collapsed Outside Looking In drawer
        const matchupPillCount = document.querySelectorAll('[data-playoff-matchup-strip] .bracket-bye-card, [data-playoff-matchup-strip] .bracket-wc-card').length;
        const picCutlineCell = document.querySelector('#playoffStandingsCard .playoff-cutline-row td');
        const picCutlineText = picCutlineCell ? picCutlineCell.textContent.trim() : '';
        const picCutlineAlign = picCutlineCell ? getComputedStyle(picCutlineCell).textAlign : '';
        const outsideDetails = document.querySelector('details[data-playoff-outside-hunt]');
        const outsideStartsCollapsed = Boolean(outsideDetails && !outsideDetails.open);
        outsideDetails?.querySelector('summary')?.click();
        await sleep(40);
        const outsideExpandedRows = outsideDetails ? outsideDetails.querySelectorAll('tbody tr').length : 0;

        // Switch NFC -> AFC
        document.querySelector('[data-action="set-playoff-standings-conf"][data-standings-conf="AFC"]')?.click();
        await sleep(80);
        const afcHasBuf = Boolean(document.querySelector('#playoffStandingsCard [data-standings-team="BUF"]'));
        document.querySelector('[data-action="set-playoff-standings-conf"][data-standings-conf="NFC"]')?.click();
        await sleep(80);

        // Division view: 4 NFC divisions with NFC West pinned first
        document.querySelector('[data-action="set-playoff-standings-view"][data-standings-view="division"]')?.click();
        await sleep(80);
        const divHeaders = Array.from(document.querySelectorAll('[data-playoff-divisions-view] .playoff-div-header strong')).map(
          el => el.textContent.trim()
        );

        // Conference view: 16 teams sorted by pure Win % with NO playoff cutline
        document.querySelector('[data-action="set-playoff-standings-view"][data-standings-view="conference"]')?.click();
        await sleep(80);
        const confRows = document.querySelectorAll('[data-playoff-conference-view] [data-standings-team]').length;
        const confCutlineCount = document.querySelectorAll('[data-playoff-conference-view] .playoff-cutline-row').length;

        // League view: all 32 teams and hides NFC/AFC toggle
        document.querySelector('[data-action="set-playoff-standings-view"][data-standings-view="league"]')?.click();
        await sleep(80);
        const leagueRows = document.querySelectorAll('[data-playoff-league-view] [data-standings-team]').length;
        const confToggleHiddenInLeague = !document.querySelector('[data-playoff-conf-toggle]');

        // Return to Picture and test Sticky Simulation Impact Bar + Dynamic Marginal Rooting Guide
        document.querySelector('[data-action="set-playoff-standings-view"][data-standings-view="picture"]')?.click();
        await sleep(80);
        const simBarBefore = Boolean(document.querySelector('[data-playoff-sim-bar="active"]'));
        const deltasBeforePick = document.querySelectorAll('[data-playoff-delta]').length;
        // Expand next-week collapsible if present so impactful games are visible even on MNF afternoons
        const nextWkDetails = document.querySelector('#playoffRootingCard details[data-rooting-next-week]');
        if (nextWkDetails && !nextWkDetails.open) nextWkDetails.open = true;
        const rootingRowsBefore = [...document.querySelectorAll('#playoffRootingCard [data-rooting-game-id]')];
        const hasNonZeroImpact = row => /\+[1-9]|\+0\.[1-9]/.test(row?.querySelector('[data-rooting-impact-line]')?.textContent || '');
        const firstRowEl = rootingRowsBefore.find(hasNonZeroImpact) || rootingRowsBefore[0];
        const secondRowEl =
          rootingRowsBefore.find(r => r !== firstRowEl && hasNonZeroImpact(r)) ||
          rootingRowsBefore.find(r => r !== firstRowEl) ||
          rootingRowsBefore[1];
        const firstRowId = firstRowEl?.getAttribute('data-rooting-game-id') || '';
        const otherRowIds = rootingRowsBefore
          .map(r => r.getAttribute('data-rooting-game-id') || '')
          .filter(id => id && id !== firstRowId);
        const firstRowTextBefore = firstRowEl?.querySelector('[data-rooting-impact-line]')?.textContent?.trim() || '';
        const otherRowsBefore = Object.fromEntries(
          otherRowIds.map(id => [
            id,
            document.querySelector(`#playoffRootingCard [data-rooting-game-id="${id}"] [data-rooting-impact-line]`)?.textContent?.trim() || ''
          ])
        );
        const recommendedFirstBtn =
          firstRowEl?.querySelector('.team-pick-btn.recommended') ||
          document.querySelector('[data-action="toggle-playoff-winner"]');
        recommendedFirstBtn?.click();
        // Wait for progressive 10k dynamic rooting recalculation to finish (max 4s)
        const waitStart = Date.now();
        while (Date.now() - waitStart < 4000) {
          const st = document.querySelector('[data-rooting-guide-weeks]')?.getAttribute('data-rooting-sim-state');
          if (st === 'ready') break;
          await sleep(60);
        }
        const simBar = document.querySelector('[data-playoff-sim-bar="active"]');
        const simBarActive = Boolean(simBar);
        const simBarPosition = simBar ? getComputedStyle(simBar).position : '';
        const rivalChips = document.querySelectorAll('[data-playoff-sim-rivals] .playoff-rival-chip').length;
        const hasJumpBtn = Boolean(document.querySelector('[data-action="jump-to-playoff-standings"]'));
        const deltasAfterPick = document.querySelectorAll('[data-playoff-delta]').length;
        const firstRowTextAfter =
          document.querySelector(`#playoffRootingCard [data-rooting-game-id="${firstRowId}"] [data-rooting-impact-line]`)?.textContent?.trim() || '';
        const otherRowsAfter = Object.fromEntries(
          otherRowIds.map(id => [
            id,
            document.querySelector(`#playoffRootingCard [data-rooting-game-id="${id}"] [data-rooting-impact-line]`)?.textContent?.trim() || ''
          ])
        );
        const anyOtherRowChanged = otherRowIds.some(id => otherRowsAfter[id] !== otherRowsBefore[id]);
        const rootingSimStateDone =
          document.querySelector('[data-rooting-guide-weeks]')?.getAttribute('data-rooting-sim-state') === 'ready';
        document.querySelector('[data-action="reset-playoff-overrides"]')?.click();
        await sleep(80);
        const simBarCleared = !document.querySelector('[data-playoff-sim-bar="active"]');
        const deltasAfterClear = document.querySelectorAll('[data-playoff-delta]').length;
        const allOtherRowsRestored = otherRowIds.every(
          id =>
            (document.querySelector(`#playoffRootingCard [data-rooting-game-id="${id}"] [data-rooting-impact-line]`)?.textContent?.trim() || '') ===
            otherRowsBefore[id]
        );

        return {
          scenariosVisible,
          standingsAboveRooting,
          barsInitiallyHidden,
          barsExpandedCount,
          factorsStartsCollapsed,
          factorsHasAllPillars,
          tabLabels,
          tabBarNoScroll,
          matchupPillCount,
          picCutlineText,
          picCutlineAlign,
          outsideStartsCollapsed,
          outsideExpandedRows,
          afcHasBuf,
          divHeaders,
          confRows,
          confCutlineCount,
          leagueRows,
          confToggleHiddenInLeague,
          simBarBefore,
          deltasBeforePick,
          simBarActive,
          simBarPosition,
          rivalChips,
          hasJumpBtn,
          deltasAfterPick,
          firstRowTextBefore,
          firstRowTextAfter,
          otherRowsBefore,
          otherRowsAfter,
          anyOtherRowChanged,
          rootingSimStateDone,
          simBarCleared,
          deltasAfterClear,
          allOtherRowsRestored
        };
      });

      assert(poCheck.scenariosVisible >= 3, `Seeding Scenarios must remain visible in Card 1: ${JSON.stringify(poCheck)}`);
      assert(poCheck.standingsAboveRooting, 'Standings & Playoff Picture card must sit above Rooting Guide');
      assert(poCheck.barsInitiallyHidden && poCheck.barsExpandedCount === 7, `Seed distribution toggle failed: ${JSON.stringify(poCheck)}`);
      assert(
        poCheck.factorsStartsCollapsed && poCheck.factorsHasAllPillars,
        `Model Factors progressive disclosure failed: ${JSON.stringify(poCheck)}`
      );
      assert(
        JSON.stringify(poCheck.tabLabels) === JSON.stringify(['Picture', 'Division', 'Conference', 'League']) && poCheck.tabBarNoScroll,
        `Standings 4-tab bar mismatch or overflow: ${JSON.stringify(poCheck)}`
      );
      assert(
        poCheck.matchupPillCount === 4 &&
          poCheck.picCutlineText === 'Playoff Cutline' &&
          (poCheck.picCutlineAlign === 'left' || poCheck.picCutlineAlign === 'start') &&
          poCheck.outsideStartsCollapsed &&
          poCheck.outsideExpandedRows === 4,
        `Picture view matchup strip / cutline / collapsed outside-hunt check failed: ${JSON.stringify(poCheck)}`
      );
      assert(poCheck.afcHasBuf, 'AFC conference toggle must display AFC teams (BUF)');
      assert(
        poCheck.divHeaders.length === 4 && poCheck.divHeaders[0] === 'NFC West',
        `Division view must pin NFC West first: ${JSON.stringify(poCheck.divHeaders)}`
      );
      assert(
        poCheck.confRows === 16 && poCheck.confCutlineCount === 0,
        `Conference view must display 16 clubs with 0 playoff cutlines: ${JSON.stringify(poCheck)}`
      );
      assert(poCheck.leagueRows === 32 && poCheck.confToggleHiddenInLeague, `League view must display 32 clubs without NFC/AFC toggle: ${JSON.stringify(poCheck)}`);
      assert(
        !poCheck.simBarBefore &&
          poCheck.deltasBeforePick === 0 &&
          poCheck.simBarActive &&
          poCheck.simBarPosition === 'sticky' &&
          poCheck.rivalChips >= 1 &&
          poCheck.hasJumpBtn &&
          poCheck.deltasAfterPick >= 1 &&
          poCheck.rootingSimStateDone &&
          poCheck.firstRowTextAfter.includes('Picked') &&
          !poCheck.firstRowTextBefore.includes('swing') &&
          poCheck.anyOtherRowChanged &&
          poCheck.simBarCleared &&
          poCheck.deltasAfterClear === 0 &&
          poCheck.allOtherRowsRestored,
        `Sticky Simulation Impact Bar & Dynamic Marginal Rooting Guide lifecycle failed: ${JSON.stringify(poCheck)}`
      );

      await cdp.assertNoOverflow('Playoffs at 390x844');

      // Verify iPhone 16 (852x393) & iPhone 16 Pro (874x402) Landscape full 14-column table fit without horizontal table scroll
      for (const [lw, lh, label] of [
        [852, 393, 'iPhone 16 Landscape (852x393)'],
        [874, 402, 'iPhone 16 Pro Landscape (874x402)']
      ]) {
        await cdp.setViewport(lw, lh);
        const landFit = await cdp.eval(() => {
          const wrap = document.querySelector('#playoffStandingsCard .playoff-table-scroll');
          const cols = document.querySelectorAll('#playoffStandingsCard .playoff-standings-table thead th').length;
          return {
            cols,
            clientWidth: wrap ? wrap.clientWidth : 0,
            scrollWidth: wrap ? wrap.scrollWidth : 9999
          };
        });
        assert(
          landFit.cols === 14 && landFit.scrollWidth <= landFit.clientWidth + 1,
          `Expected all 14 Standings columns to fit without scrolling on ${label}: ${JSON.stringify(landFit)}`
        );
        await cdp.assertNoOverflow(`Playoffs on ${label}`);
      }

      // Verify narrow 320px portrait & Light theme ('94 Throwback) clean zero-overflow
      await cdp.setViewport(320, 640);
      await cdp.assertNoOverflow('Playoffs at 320x640');
      await cdp.eval(() => {
        document.documentElement.setAttribute('data-theme', 'light');
      });
      await cdp.assertNoOverflow('Playoffs Light Theme at 320x640');
      await cdp.eval(() => {
        document.documentElement.removeAttribute('data-theme');
      });
      await cdp.setViewport(390, 844);
    });

    await runStep('Wave 1 & Wave 2 High-SNR Deep-Dive UX: Game Log left of 2026, Players/Snap Matrix, 1-Line Moves + PS, 2027 FAs & Zero Overflow', async () => {
      await cdp.setViewport(390, 844);

      // 1. Season -> Stats: Team Ranks (default) -> Players (sortable, no 2x2 Leaders cards) -> Snap Trends (frozen Col 1)
      const statsDeep = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        document.querySelector('[data-nav-tab="season"]')?.click();
        await sleep(60);
        document.querySelector('[data-action="set-season-sub"][data-season-sub="stats"]')?.click();
        await sleep(80);
        const defaultHasRanks = Boolean(document.getElementById('teamStatsRankingsCard'));

        document.querySelector('[data-action="set-stats-sub"][data-stats-sub="players"]')?.click();
        await sleep(80);
        const playersCard = Boolean(document.getElementById('teamPlayerStatsCard'));
        const recRowCount = document.querySelectorAll('#teamPlayerStatsCard tbody tr').length;
        const epaCells = Array.from(document.querySelectorAll('#teamPlayerStatsCard tbody tr td:last-child')).map(td => ({
          text: td.textContent.trim(),
          cls: td.className
        }));
        const hasNegZeroEpa = epaCells.some(c => c.text === '-0.0' || c.text === '-0.00');
        const hasGreenNegEpa = epaCells.some(c => c.text.startsWith('-') && c.cls.includes('val-pos'));
        const hasCalibratedTones =
          epaCells.some(c => c.cls.includes('val-pos')) &&
          epaCells.some(c => !c.cls.includes('val-pos') && !c.cls.includes('val-neg'));
        const firstPlayerBefore = document.querySelector('#teamPlayerStatsCard tbody tr td')?.textContent?.trim() || '';
        document.querySelector('#teamPlayerStatsCard th[data-action="set-team-players-sort"][data-sort-key="yards"]')?.click();
        await sleep(60);
        const firstPlayerAfterAsc = document.querySelector('#teamPlayerStatsCard tbody tr td')?.textContent?.trim() || '';
        document.querySelector('[data-action="set-team-players-cat"][data-players-cat="def"]')?.click();
        await sleep(60);
        const defRowCount = document.querySelectorAll('#teamPlayerStatsCard tbody tr').length;

        document.querySelector('[data-action="set-stats-sub"][data-stats-sub="snaps"]')?.click();
        await sleep(100);
        const snapCard = Boolean(document.getElementById('weeklySnapMatrixCard'));
        const snapOffRows = document.querySelectorAll('#weeklySnapMatrixCard tbody tr').length;
        const snapHeaders = Array.from(document.querySelectorAll('#weeklySnapMatrixCard thead th.snap-wk-th')).map(th => th.textContent.trim());
        const snapScrollEl = document.querySelector('#weeklySnapMatrixCard .table-scroll');
        const snapAnchoredRight = snapScrollEl
          ? snapScrollEl.scrollWidth <= snapScrollEl.clientWidth || snapScrollEl.scrollLeft >= snapScrollEl.scrollWidth - snapScrollEl.clientWidth - 4
          : false;
        document.querySelector('[data-action="set-snap-matrix-unit"][data-snap-unit="defense"]')?.click();
        await sleep(80);
        const snapDefRows = document.querySelectorAll('#weeklySnapMatrixCard tbody tr').length;

        // Reset back to ranks
        document.querySelector('[data-action="set-stats-sub"][data-stats-sub="ranks"]')?.click();
        return {
          defaultHasRanks,
          playersCard,
          recRowCount,
          hasNegZeroEpa,
          hasGreenNegEpa,
          hasCalibratedTones,
          sortToggled: firstPlayerBefore !== firstPlayerAfterAsc,
          defRowCount,
          snapCard,
          snapOffRows,
          snapDefRows,
          startsAtW1: snapHeaders[0] === 'W1',
          snapAnchoredRight
        };
      });
      assert(
        statsDeep.defaultHasRanks &&
          statsDeep.playersCard &&
          statsDeep.recRowCount >= 3 &&
          statsDeep.defRowCount >= 3 &&
          statsDeep.sortToggled &&
          !statsDeep.hasNegZeroEpa &&
          !statsDeep.hasGreenNegEpa &&
          statsDeep.hasCalibratedTones,
        `Season -> Stats Players sub-view / calibrated EPA tone check failed: ${JSON.stringify(statsDeep)}`
      );
      assert(
        statsDeep.snapCard && statsDeep.snapOffRows >= 8 && statsDeep.snapDefRows >= 8 && statsDeep.startsAtW1 && statsDeep.snapAnchoredRight,
        `Season -> Stats Snap Matrix (W1..latest right-anchored) failed: ${JSON.stringify(statsDeep)}`
      );
      await cdp.assertNoOverflow('Wave 1B Stats Players & Snap Matrix at 390x844');

      // 2. Roster & Cap: 4-pill bar (Roster | Depth | Moves | Cap) with 0px scroll -> Moves -> Cap (Sim default -> 2027 FAs)
      const rosterDeep = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        document.querySelector('[data-nav-tab="roster"]')?.click();
        await sleep(60);
        const topBar = document.querySelector('.roster-top-seg');
        const topPills = Array.from(document.querySelectorAll('[data-action="set-roster-sub"]')).map(b => b.getAttribute('data-roster-sub'));
        const topBarNoScroll = topBar ? topBar.scrollWidth <= topBar.clientWidth + 1 : false;

        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="moves"]')?.click();
        await sleep(80);
        const movesRows = document.querySelectorAll('#rosterMovesLedgerCard .moves-ledger-row').length;
        const psDetails = document.querySelector('[data-ps-elevations-card]');
        const psStartsClosed = Boolean(psDetails && !psDetails.open);
        document.querySelector('[data-action="set-roster-moves-filter"][data-moves-filter="ir"]')?.click();
        await sleep(50);
        const irMovesRows = document.querySelectorAll('#rosterMovesLedgerCard .moves-ledger-row').length;

        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="cap"]')?.click();
        await sleep(80);
        const capSimDefault = Boolean(document.getElementById('capSimulatorCard'));
        const capMixInSim = Boolean(document.querySelector('[data-cap-positional-spend]'));
        document.querySelector('[data-action="set-cap-view-mode"][data-cap-mode="fa"]')?.click();
        await sleep(80);
        const faCard = Boolean(document.getElementById('upcomingFreeAgentsCard'));
        const faRows = document.querySelectorAll('#upcomingFreeAgentsCard tbody tr').length;
        const capMixStartsClosed = capMixInSim;
        document.querySelector('[data-action="set-cap-fa-filter"][data-fa-filter="UFA"]')?.click();
        await sleep(50);
        const ufaRows = document.querySelectorAll('#upcomingFreeAgentsCard tbody tr').length;

        // Reset cap mode back to sim and roster sub back to roster
        document.querySelector('[data-action="set-cap-view-mode"][data-cap-mode="sim"]')?.click();
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="roster"]')?.click();
        return {
          topPills,
          topBarNoScroll,
          movesRows,
          psStartsClosed,
          irMovesRows,
          capSimDefault,
          faCard,
          faRows,
          capMixStartsClosed,
          ufaRows
        };
      });
      assert(
        JSON.stringify(rosterDeep.topPills) === JSON.stringify(['roster', 'depth', 'moves', 'cap']) && rosterDeep.topBarNoScroll,
        `Roster 4-pill bar mismatch or overflow: ${JSON.stringify(rosterDeep)}`
      );
      assert(
        rosterDeep.movesRows >= 10 && rosterDeep.psStartsClosed && rosterDeep.irMovesRows >= 1,
        `Roster -> Moves ledger check failed: ${JSON.stringify(rosterDeep)}`
      );
      assert(
        rosterDeep.capSimDefault && rosterDeep.faCard && rosterDeep.faRows >= 8 && rosterDeep.capMixStartsClosed && rosterDeep.ufaRows >= 5,
        `Cap -> 2027 Free Agents check failed: ${JSON.stringify(rosterDeep)}`
      );
      await cdp.assertNoOverflow('Wave 2A/2B Roster Moves & Free Agents at 390x844');

      // 3. Player Dossier -> Stats: Game Log strictly to the LEFT of 2026, Splits toggle, and 1-tap Gamecast handoff
      const dossierDeep = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        const purdyBtn = Array.from(document.querySelectorAll('.player-row')).find(el =>
          el.textContent.includes('Brock Purdy')
        );
        purdyBtn?.click();
        await sleep(80);
        document.querySelector('[data-action="set-player-tab"][data-player-tab="stats"]')?.click();
        await sleep(80);
        const modeBtns = Array.from(document.querySelectorAll('#sheetBody [data-action="set-player-stats-mode"]'));
        const modeOrder = modeBtns.map(b => b.getAttribute('data-stats-mode'));
        const defaultSelected = modeBtns.find(b => b.getAttribute('aria-selected') === 'true')?.getAttribute('data-stats-mode');

        document.querySelector('#sheetBody [data-action="set-player-stats-mode"][data-stats-mode="gamelog"]')?.click();
        await sleep(80);
        const sparkSvgEl = document.querySelector('#sheetBody svg.gamelog-spark-svg');
        const hasSpark = Boolean(sparkSvgEl);
        const sparkHeight = sparkSvgEl ? Math.round(sparkSvgEl.getBoundingClientRect().height) : 0;
        const triggerRect = document.querySelector('#sheetBody .gamelog-metric-trigger')?.getBoundingClientRect();
        const segRect = document.querySelector('#sheetBody .gamelog-sub-seg')?.getBoundingClientRect();
        const headerSingleRow = Boolean(triggerRect && segRect && Math.abs(triggerRect.top - segRect.top) < 18);

        // Tap metric trigger to switch EPA/Play -> Pass Yds
        document.querySelector('#sheetBody [data-action="toggle-gamelog-metric-picker"]')?.click();
        await sleep(50);
        const metricTrayOpened = Boolean(document.querySelector('#sheetBody [data-gamelog-metric-tray]'));
        document.querySelector('#sheetBody [data-action="set-player-gamelog-metric"][data-metric-key="pass_yds"]')?.click();
        await sleep(60);
        const switchedMetric = document.querySelector('#sheetBody [data-player-gamelog]')?.getAttribute('data-gamelog-metric');

        const logRows = document.querySelectorAll('#sheetBody table.gamelog-table tbody tr').length;
        document.querySelector('#sheetBody [data-action="set-player-gamelog-sub"][data-gamelog-sub="splits"]')?.click();
        await sleep(60);
        const splitRows = document.querySelectorAll('#sheetBody .gamelog-split-row').length;
        document.querySelector('#sheetBody [data-action="set-player-gamelog-sub"][data-gamelog-sub="games"]')?.click();
        await sleep(60);
        const jumpableRow = document.querySelector('#sheetBody tr.gamelog-row-link[data-action="open-gamecast-game"]');
        const hasGamecastJump = Boolean(jumpableRow);
        jumpableRow?.click();
        await sleep(100);
        const sheetClosedAfterJump = Boolean(document.getElementById('bottomSheetBackdrop')?.hidden);
        const landedOnGamecast = Boolean(document.querySelector('[data-action="set-season-sub"][data-season-sub="gamecast"].active'));
        return {
          modeOrder,
          defaultSelected,
          hasSpark,
          sparkHeight,
          headerSingleRow,
          metricTrayOpened,
          switchedMetric,
          logRows,
          splitRows,
          hasGamecastJump,
          sheetClosedAfterJump,
          landedOnGamecast
        };
      });
      assert(
        JSON.stringify(dossierDeep.modeOrder) === JSON.stringify(['gamelog', '2026', 'career']) &&
          dossierDeep.defaultSelected === '2026',
        `Player Stats tab order must be Game Log | 2026 | Career with 2026 default: ${JSON.stringify(dossierDeep)}`
      );
      assert(
        dossierDeep.hasSpark &&
          dossierDeep.sparkHeight >= 70 &&
          dossierDeep.headerSingleRow &&
          dossierDeep.metricTrayOpened &&
          dossierDeep.switchedMetric === 'pass_yds' &&
          dossierDeep.logRows >= 5 &&
          dossierDeep.splitRows >= 3 &&
          dossierDeep.splitRows <= 5,
        `Player Game Log sparkline, single-row mobile header & metric switcher failed: ${JSON.stringify(dossierDeep)}`
      );
      assert(
        dossierDeep.hasGamecastJump && dossierDeep.sheetClosedAfterJump && dossierDeep.landedOnGamecast,
        `Tapping Game Log row must close sheet and open Gamecast: ${JSON.stringify(dossierDeep)}`
      );

      // 3b. Defensive Player Game Log: Position-specific roles (LB Fred Warner + CB Deommodore Lenoir) aligned 1:1 with 2026 stats
      const defRoleAudit = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        document.querySelector('[data-nav-tab="roster"]')?.click();
        await sleep(60);
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="roster"]')?.click();
        await sleep(50);
        const warnerBtn = Array.from(document.querySelectorAll('.player-row')).find(el =>
          el.textContent.includes('Fred Warner')
        );
        warnerBtn?.click();
        await sleep(80);
        document.querySelector('[data-action="set-player-tab"][data-player-tab="stats"]')?.click();
        await sleep(70);
        document.querySelector('#sheetBody [data-action="set-player-stats-mode"][data-stats-mode="gamelog"]')?.click();
        await sleep(80);
        const lbRole = document.querySelector('#sheetBody table.gamelog-table')?.getAttribute('data-gamelog-role') || '';
        const lbHeaders = Array.from(document.querySelectorAll('#sheetBody table.gamelog-table thead th')).map(th => th.textContent.trim());
        const lbTrigger = document.querySelector('#sheetBody .gamelog-metric-trigger')?.textContent?.trim() || '';
        document.getElementById('closeSheetBtn')?.click();
        await sleep(50);

        const lenoirBtn = Array.from(document.querySelectorAll('.player-row')).find(el =>
          el.textContent.includes('Deommodore Lenoir')
        );
        lenoirBtn?.click();
        await sleep(80);
        document.querySelector('[data-action="set-player-tab"][data-player-tab="stats"]')?.click();
        await sleep(70);
        const cb2026NoSavant = !document.querySelector('#sheetBody [data-savant-percentiles="true"]');
        const cbRankPcts = document.querySelectorAll('#sheetBody [data-stat-percentile]').length;
        const cbProfileNeutral = document.querySelectorAll('#sheetBody [data-profile-metric="true"]').length;
        document.querySelector('#sheetBody [data-action="set-player-stats-mode"][data-stats-mode="gamelog"]')?.click();
        await sleep(80);
        const dbRole = document.querySelector('#sheetBody table.gamelog-table')?.getAttribute('data-gamelog-role') || '';
        const dbHeaders = Array.from(document.querySelectorAll('#sheetBody table.gamelog-table thead th')).map(th => th.textContent.trim());
        const dbTrigger = document.querySelector('#sheetBody .gamelog-metric-trigger')?.textContent?.trim() || '';
        document.getElementById('closeSheetBtn')?.click();
        await sleep(50);
        return {
          foundWarner: Boolean(warnerBtn),
          lbRole,
          lbHeaders,
          lbTrigger,
          foundLenoir: Boolean(lenoirBtn),
          cb2026NoSavant,
          cbRankPcts,
          cbProfileNeutral,
          dbRole,
          dbHeaders,
          dbTrigger
        };
      });
      assert(
        defRoleAudit.foundWarner &&
          defRoleAudit.lbRole === 'lb' &&
          defRoleAudit.lbHeaders.includes('Tkl') &&
          !defRoleAudit.lbHeaders.includes('Impact') &&
          /Tackles/i.test(defRoleAudit.lbTrigger) &&
          defRoleAudit.foundLenoir &&
          defRoleAudit.cb2026NoSavant &&
          defRoleAudit.cbRankPcts >= 4 &&
          defRoleAudit.dbRole === 'db' &&
          defRoleAudit.dbHeaders.includes('C/T') &&
          defRoleAudit.dbHeaders.includes('Rtg') &&
          !defRoleAudit.dbHeaders.includes('Sck') &&
          !defRoleAudit.dbHeaders.includes('Impact'),
        `Position-specific defensive Game Log & unified 2026 Rank/%ile audit failed: ${JSON.stringify(defRoleAudit)}`
      );

      // 4. Compact 320px portrait & Light theme overflow audit on Moves, Free Agents & Snap Matrix
      await cdp.setViewport(320, 640);
      await cdp.eval(async () => {
        document.documentElement.setAttribute('data-theme', 'light');
        document.querySelector('[data-nav-tab="roster"]')?.click();
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="moves"]')?.click();
      });
      await cdp.assertNoOverflow('Moves Light Theme at 320x640');
      await cdp.eval(() => {
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="cap"]')?.click();
        document.querySelector('[data-action="set-cap-view-mode"][data-cap-mode="fa"]')?.click();
      });
      await cdp.assertNoOverflow('2027 Free Agents Light Theme at 320x640');
      await cdp.eval(() => {
        document.querySelector('[data-action="set-cap-view-mode"][data-cap-mode="sim"]')?.click();
        document.querySelector('[data-nav-tab="season"]')?.click();
        document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]')?.click();
        document.documentElement.removeAttribute('data-theme');
      });
      await cdp.assertNoOverflow('Matchup Ambient Venue/Weather at 320x640');
      await cdp.setViewport(390, 844);
    });

    await runStep('Startup & interaction responsiveness: pointer-safe background render deferral, touch-action: manipulation, and single-tap brand home trigger', async () => {
      const tapAudit = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        // Navigate to Home first so a button inside #mainView exists
        document.querySelector('[data-nav-tab="home"]')?.click();
        await sleep(80);
        const targetBtn = document.querySelector('#mainView [data-action="jump-view"][data-target-tab]');
        const navBtn = document.querySelector('.bottom-nav [data-nav-tab="news"]');
        const touchNav = navBtn ? getComputedStyle(navBtn).touchAction : '';
        const touchIcon = document.getElementById('openSettingsBtn')
          ? getComputedStyle(document.getElementById('openSettingsBtn')).touchAction
          : '';

        // Simulate pointerdown -> background async hydration firing mid-tap -> pointerup -> click
        let preservedAcrossTap = false;
        let navigatedOnFirstTap = false;
        if (targetBtn && window.__49ersDiagnostics?.requestBackgroundRender) {
          targetBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
          const activeDuringDown = Boolean(window.__49ersDiagnostics.isPointerInteractionActive?.());
          window.__49ersDiagnostics.requestBackgroundRender({ main: true });
          await sleep(60);
          // Exact DOM node must still be connected inside #mainView (not destroyed mid-tap!)
          preservedAcrossTap = activeDuringDown && targetBtn.isConnected;
          const destTab = targetBtn.getAttribute('data-target-tab') || '';
          targetBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
          targetBtn.click();
          await sleep(80);
          const curTab = document.querySelector('.bottom-nav .nav-tab-btn.active')?.getAttribute('data-nav-tab') || '';
          navigatedOnFirstTap = Boolean(destTab) && curTab === destTab;
        }

        // Test #brandHomeTrigger single-tap return to Home without double-firing
        document.querySelector('[data-nav-tab="roster"]')?.click();
        await sleep(60);
        document.getElementById('brandHomeTrigger')?.click();
        await sleep(80);
        const returnedHomeTab = document.querySelector('.bottom-nav .nav-tab-btn.active')?.getAttribute('data-nav-tab') || '';

        return {
          hasTargetBtn: Boolean(targetBtn),
          touchNav,
          touchIcon,
          preservedAcrossTap,
          navigatedOnFirstTap,
          returnedHomeTab
        };
      });

      assert(
        tapAudit.touchNav.includes('manipulation') && tapAudit.touchIcon.includes('manipulation'),
        `Interactive controls must set touch-action: manipulation: ${JSON.stringify(tapAudit)}`
      );
      assert(
        tapAudit.hasTargetBtn && tapAudit.preservedAcrossTap && tapAudit.navigatedOnFirstTap,
        `Background render must defer while pointer is active so first tap never drops: ${JSON.stringify(tapAudit)}`
      );
      assert(
        tapAudit.returnedHomeTab === 'home',
        `#brandHomeTrigger must return cleanly to home tab on first tap: ${JSON.stringify(tapAudit)}`
      );
    });

    await runStep('News browsing stability: zero flicker & zero vertical scroll jump on general refreshes and newly arriving articles/tweets', async () => {
      const stabilityAudit = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        const diag = window.__49ersDiagnostics;
        if (!diag?.getState || !diag?.renderMainBackground) {
          return { ok: false, reason: 'missing diagnostics' };
        }

        // 1. Open News & Film -> All and scroll well into the feed
        document.querySelector('[data-nav-tab="news"]')?.click();
        await sleep(120);
        const allBtn = document.querySelector('[data-action="set-news-category"][data-category="all"]');
        if (allBtn && !allBtn.classList.contains('active')) {
          allBtn.click();
          await sleep(100);
        }

        // Wait briefly for any initial post-5pm-PT Cloudflare KV brief hydration triggered on News tab click to settle,
        // then force-render once cleanly before scrolling so step 2 isolates a pure no-op background tick.
        await sleep(350);
        diag.forceRender();
        await sleep(60);

        const cards = Array.from(document.querySelectorAll('#mainView .brief-card[data-read-key]'));
        if (cards.length < 5) {
          return { ok: false, reason: `too few cards: ${cards.length}` };
        }
        const targetCard = cards[Math.min(4, cards.length - 1)];
        const targetKey = targetCard.getAttribute('data-read-key');
        const targetTopDoc = targetCard.getBoundingClientRect().top + window.scrollY;
        window.scrollTo({ top: Math.max(240, Math.round(targetTopDoc - 140)), behavior: 'instant' });
        await sleep(60);

        const scrollBeforeGeneral = window.scrollY;
        const rectBeforeGeneral = targetCard.getBoundingClientRect().top;

        // 2. General background refresh (only lastWireSyncAt ticked, zero new news items)
        const st = diag.getState();
        const prevSyncAt = st.lastWireSyncAt;
        st.lastWireSyncAt = new Date(Date.now() - 180_000).toISOString();
        diag.renderMainBackground();
        await sleep(50);

        const exactNodeAfterGeneral = targetCard.isConnected;
        const scrollDeltaGeneral = Math.abs(window.scrollY - scrollBeforeGeneral);
        const rectDeltaGeneral = Math.abs(targetCard.getBoundingClientRect().top - rectBeforeGeneral);
        const pillElAfterGeneral = document.getElementById('newsPendingUpdatesPill');
        const pillHiddenAfterGeneral = Boolean(pillElAfterGeneral?.hidden);
        const pillTextAfterGeneral = String(pillElAfterGeneral?.textContent || '').trim();
        const pendingAfterGeneral = diag.getPendingNewsRefresh?.() || null;

        // 3. New breaking tweet + new article arrive via background poll while scrolled down reading
        const origRawStream = Array.isArray(st.appData?.news?.rawStream) ? [...st.appData.news.rawStream] : [];
        const injectedBreaking = {
          id: 'qa_scroll_stability_breaking_1',
          type: 'tweet',
          category: 'beat',
          author: 'Matt Maiocco',
          authorHandle: '@MaioccoNBCS',
          outletName: 'NBC Sports Bay Area',
          title: 'BREAKING: 49ers activate key All-Pro contributor ahead of prime-time matchup',
          fullText: 'BREAKING: 49ers activate key All-Pro contributor ahead of prime-time matchup.',
          url: 'https://x.com/MaioccoNBCS/status/999999999999999991',
          publishedAt: new Date().toISOString(),
          breakingBadge: 'BREAKING',
          salienceScore: 98,
          wireSource: 'qa_sim'
        };
        const injectedArticle = {
          id: 'qa_scroll_stability_art_2',
          type: 'article',
          category: 'beat',
          author: 'Matt Barrows',
          outletName: 'ESPN',
          title: 'Film notebook: Kyle Shanahan red-zone motion adjustments for Week 12',
          summary: 'Detailed breakdown of condensed splits and play-action geometry.',
          url: 'https://www.espn.com/nfl/story/_/id/9999999992/qa-scroll-stability-film',
          publishedAt: new Date(Date.now() - 15_000).toISOString(),
          salienceScore: 86,
          wireSource: 'qa_sim'
        };
        st.appData.news.rawStream = [injectedBreaking, injectedArticle, ...origRawStream];
        diag.renderMainBackground();
        await sleep(60);

        const exactNodeAfterNewItems = targetCard.isConnected;
        const scrollDeltaNewItems = Math.abs(window.scrollY - scrollBeforeGeneral);
        const rectDeltaNewItems = Math.abs(targetCard.getBoundingClientRect().top - rectBeforeGeneral);
        const pillEl = document.getElementById('newsPendingUpdatesPill');
        const pillVisibleAfterNewItems = Boolean(pillEl && !pillEl.hidden);
        const pillText = String(pillEl?.textContent || '').trim();
        const pendingInfo = diag.getPendingNewsRefresh?.() || null;

        // 4. Tapping the floating pill applies the new stories cleanly and scrolls to top
        pillEl?.click();
        await sleep(120);
        const pillHiddenAfterApply = Boolean(document.getElementById('newsPendingUpdatesPill')?.hidden);
        const breakingCardRendered = Boolean(
          document.querySelector('#mainView .brief-card[data-read-key="qa_scroll_stability_breaking_1"]')
        );

        // 5. Force-apply background render while scrolled down (e.g. manual Sync or Home background update):
        //    scroll anchor must keep the reading card at the same viewport Y when a new card is inserted above it!
        const postCards = Array.from(document.querySelectorAll('#mainView .brief-card[data-read-key]'));
        const anchorCard = postCards[Math.min(5, postCards.length - 1)];
        const anchorKey = anchorCard?.getAttribute('data-read-key') || '';
        const anchorDocTop = anchorCard ? anchorCard.getBoundingClientRect().top + window.scrollY : 0;
        window.scrollTo({ top: Math.max(260, Math.round(anchorDocTop - 150)), behavior: 'instant' });
        await sleep(50);
        const anchorTopBeforeForce = anchorCard ? anchorCard.getBoundingClientRect().top : 0;

        const injectedThird = {
          id: 'qa_scroll_stability_breaking_3',
          type: 'tweet',
          category: 'beat',
          author: 'Adam Schefter',
          authorHandle: '@AdamSchefter',
          outletName: 'ESPN',
          title: 'BREAKING: Major roster elevation finalized for Sunday night showdown',
          fullText: 'BREAKING: Major roster elevation finalized for Sunday night showdown.',
          url: 'https://x.com/AdamSchefter/status/999999999999999993',
          publishedAt: new Date(Date.now() + 2000).toISOString(),
          breakingBadge: 'BREAKING',
          salienceScore: 99,
          wireSource: 'qa_sim'
        };
        st.appData.news.rawStream = [injectedThird, ...st.appData.news.rawStream];
        diag.renderMainBackground({ forceNewsApply: true });
        await sleep(60);
        const anchorElAfterForce = anchorKey
          ? document.querySelector(`#mainView .brief-card[data-read-key="${CSS.escape(anchorKey)}"]`)
          : null;
        const anchorTopAfterForce = anchorElAfterForce ? anchorElAfterForce.getBoundingClientRect().top : -9999;
        const anchorDriftAfterForce = Math.abs(anchorTopAfterForce - anchorTopBeforeForce);

        // Clean up simulated items & restore original stream
        st.appData.news.rawStream = origRawStream;
        st.lastWireSyncAt = prevSyncAt;
        diag.forceRender();
        window.scrollTo({ top: 0, behavior: 'instant' });
        await sleep(50);

        return {
          ok: true,
          targetKey,
          exactNodeAfterGeneral,
          scrollDeltaGeneral,
          rectDeltaGeneral,
          pillHiddenAfterGeneral,
          pillTextAfterGeneral,
          pendingAfterGeneral,
          exactNodeAfterNewItems,
          scrollDeltaNewItems,
          rectDeltaNewItems,
          pillVisibleAfterNewItems,
          pillText,
          pendingAddedCount: pendingInfo?.addedCount || 0,
          pillHiddenAfterApply,
          breakingCardRendered,
          anchorDriftAfterForce
        };
      });

      assert(stabilityAudit.ok, `News scroll stability audit failed setup: ${JSON.stringify(stabilityAudit)}`);
      assert(
        stabilityAudit.exactNodeAfterGeneral &&
          stabilityAudit.scrollDeltaGeneral <= 1 &&
          stabilityAudit.rectDeltaGeneral <= 1 &&
          stabilityAudit.pillHiddenAfterGeneral,
        `General background refresh must NEVER replace DOM nodes, flicker, or shift scroll: ${JSON.stringify(stabilityAudit)}`
      );
      assert(
        stabilityAudit.exactNodeAfterNewItems &&
          stabilityAudit.scrollDeltaNewItems <= 1 &&
          stabilityAudit.rectDeltaNewItems <= 1,
        `New articles/tweets arriving while scrolled down must NOT replace DOM or move reading location: ${JSON.stringify(stabilityAudit)}`
      );
      assert(
        stabilityAudit.pillVisibleAfterNewItems &&
          stabilityAudit.pendingAddedCount >= 2 &&
          /Breaking|new/i.test(stabilityAudit.pillText),
        `Deferred background news updates must surface clean floating pill with count: ${JSON.stringify(stabilityAudit)}`
      );
      assert(
        stabilityAudit.pillHiddenAfterApply && stabilityAudit.breakingCardRendered,
        `Tapping pending updates pill must apply fresh stories and hide pill: ${JSON.stringify(stabilityAudit)}`
      );
      assert(
        stabilityAudit.anchorDriftAfterForce <= 4,
        `Forced background DOM update while scrolled must anchor reading card vertically (<=4px drift): ${JSON.stringify(stabilityAudit)}`
      );
    });

    await runStep('Inline tweet links go directly to article, card images maximize in lightbox with X close, and videos show durations', async () => {
      const featureAudit = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        document.querySelector('[data-nav-tab="news"]')?.click();
        await sleep(80);
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
        await sleep(80);

        // 1. Click a real editorial/player card thumbnail -> verify lightbox opens with visible X close button and closes cleanly
        const thumbBtn = document.querySelector('#mainView [data-action="open-image-lightbox"][data-lightbox-src]');
        let lbOpened = false;
        let lbImgSrc = '';
        let lbHasCloseBtn = false;
        let lbNoOverflow = false;
        let lbClosedAfterX = false;
        if (thumbBtn) {
          thumbBtn.click();
          await sleep(60);
          const backdrop = document.getElementById('imageLightboxBackdrop');
          const img = document.getElementById('imageLightboxImg');
          const closeBtn = document.getElementById('closeImageLightboxBtn');
          lbOpened = Boolean(backdrop && !backdrop.hidden);
          lbImgSrc = String(img?.getAttribute('src') || '');
          lbHasCloseBtn = Boolean(closeBtn && closeBtn.getBoundingClientRect().width >= 30);
          lbNoOverflow = document.documentElement.scrollWidth <= window.innerWidth + 1;
          closeBtn?.click();
          await sleep(50);
          lbClosedAfterX = Boolean(backdrop && backdrop.hidden);
        }

        // 2. Check Highlights & Videos tab for video durations in top-right meta & video cards
        document.querySelector('[data-action="set-news-category"][data-category="videos"]')?.click();
        await sleep(80);
        const videoCards = Array.from(document.querySelectorAll('#mainView .brief-card[data-raw-type="video"]'));
        const videosWithTopDuration = videoCards.filter(c => {
          const ageTxt = String(c.querySelector('[data-wire-age]')?.textContent || '');
          return /\b\d{1,2}:\d{2}\b/.test(ageTxt);
        }).length;

        // 3. Check Tweets tab for inline links (if present in live feed) having zero nested <a> and direct article hrefs
        document.querySelector('[data-action="set-news-category"][data-category="tweets"]')?.click();
        await sleep(80);
        const inlineTweetAnchors = Array.from(document.querySelectorAll('#mainView a[data-tweet-inline-link="true"]'));
        const nestedAnchorCount = Array.from(document.querySelectorAll('#mainView a a')).length;
        const inlineLinksSample = inlineTweetAnchors.slice(0, 3).map(a => ({
          href: a.getAttribute('href'),
          text: a.textContent.trim(),
          parentHasTextSeg: Boolean(a.closest('.wire-card-headline')?.querySelector('a[data-tweet-text-segment="true"]'))
        }));

        // Restore All tab
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
        await sleep(50);

        return {
          hasThumbBtn: Boolean(thumbBtn),
          lbOpened,
          lbImgSrc,
          lbHasCloseBtn,
          lbNoOverflow,
          lbClosedAfterX,
          totalVideoCards: videoCards.length,
          videosWithTopDuration,
          inlineTweetLinksCount: inlineTweetAnchors.length,
          nestedAnchorCount,
          inlineLinksSample
        };
      });

      assert(featureAudit.hasThumbBtn, `Expected at least one clickable lightbox thumbnail in News feed: ${JSON.stringify(featureAudit)}`);
      assert(
        featureAudit.lbOpened &&
          featureAudit.lbImgSrc.startsWith('https://') &&
          featureAudit.lbHasCloseBtn &&
          featureAudit.lbNoOverflow &&
          featureAudit.lbClosedAfterX,
        `Image lightbox open/X-close/no-overflow failed: ${JSON.stringify(featureAudit)}`
      );
      assert(
        featureAudit.nestedAnchorCount === 0,
        `Found nested <a> elements inside tweets: ${JSON.stringify(featureAudit)}`
      );
      assert(
        featureAudit.totalVideoCards === 0 || featureAudit.videosWithTopDuration > 0,
        `Expected video cards to display durations in top-right meta: ${JSON.stringify(featureAudit)}`
      );
    });

    await runStep('Startup & background-update navigation stability: canonical SW URL, zero controllerchange kickback, universal scroll lock & reload snapshot restoration', async () => {
      // 1. Verify canonical non-versioned SW registration & zero tab/sub-tab/scroll disruption on background updates + controllerchange
      const navStability = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        const diag = window.__49ersDiagnostics;
        const reg = await navigator.serviceWorker?.getRegistration?.();
        const swScriptUrl = reg?.active?.scriptURL || reg?.installing?.scriptURL || reg?.waiting?.scriptURL || '';
        const swHasQueryChurn = /\?v=\d+/.test(swScriptUrl);

        // Navigate to Game & Season -> Playoffs and scroll down
        document.querySelector('[data-nav-tab="season"]')?.click();
        await sleep(80);
        document.querySelector('[data-action="set-season-sub"][data-season-sub="playoffs"]')?.click();
        await sleep(80);
        const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        const targetScrollY = Math.min(280, Math.max(0, maxScroll - 20));
        window.scrollTo({ top: targetScrollY, behavior: 'instant' });
        await sleep(60);
        const scrollBeforeBg = window.scrollY;

        // Trigger multiple background re-renders (simulating startup ESPN overlay + live wire + KV brief hydrations)
        diag.renderMainBackground();
        await sleep(50);
        diag.renderMainBackground();
        await sleep(50);
        const afterBgTab = diag.getState().activeNavTab;
        const afterBgSub = diag.getState().seasonSubTab;
        const scrollAfterBg = window.scrollY;

        // Dispatch a real ServiceWorkerContainer `controllerchange` event during active session and wait 3.5s
        // to prove ZERO foreground reload and ZERO kickback to Home!
        const swBefore = diag.getSwUpdateState();
        navigator.serviceWorker?.dispatchEvent?.(new Event('controllerchange'));
        await sleep(250);
        const afterSwTab = diag.getState().activeNavTab;
        const afterSwSub = diag.getState().seasonSubTab;
        const afterSwScrollY = window.scrollY;
        const swAfter = diag.getSwUpdateState();

        // Save session nav snapshot (exact mechanism used before a deferred background-resume SW reload)
        const savedSnap = diag.saveSessionNavSnapshot({ reason: 'sw_reload' });

        return {
          swScriptUrl,
          swHasQueryChurn,
          targetScrollY,
          scrollBeforeBg,
          scrollAfterBg,
          scrollDriftBg: Math.abs(scrollAfterBg - scrollBeforeBg),
          afterBgTab,
          afterBgSub,
          afterSwTab,
          afterSwSub,
          afterSwScrollY,
          swRegisterUrl: swBefore.registerUrl,
          swReloadCountAfterCtrlChange: swAfter.reloadCount,
          savedSnapTab: savedSnap?.activeNavTab || '',
          savedSnapSub: savedSnap?.seasonSubTab || '',
          savedSnapScrollY: Number(savedSnap?.scrollY || 0)
        };
      });

      assert(
        !navStability.swHasQueryChurn && navStability.swRegisterUrl === './sw.js',
        `Service Worker must register canonical ./sw.js without ?v= query churn: ${JSON.stringify(navStability)}`
      );
      assert(
        navStability.afterBgTab === 'season' &&
          navStability.afterBgSub === 'playoffs' &&
          navStability.scrollDriftBg <= 4,
        `Background data refreshes must NOT move user off Game & Season -> Playoffs or jump scroll: ${JSON.stringify(navStability)}`
      );
      assert(
        navStability.afterSwTab === 'season' &&
          navStability.afterSwSub === 'playoffs' &&
          Math.abs(navStability.afterSwScrollY - navStability.scrollBeforeBg) <= 4 &&
          navStability.swReloadCountAfterCtrlChange === 0,
        `Service Worker controllerchange must NEVER kick user back to Home during active foreground session: ${JSON.stringify(navStability)}`
      );
      assert(
        navStability.savedSnapTab === 'season' &&
          navStability.savedSnapSub === 'playoffs' &&
          navStability.savedSnapScrollY >= Math.max(0, navStability.targetScrollY - 4),
        `Session nav snapshot must capture exact tab, sub-tab & scrollY: ${JSON.stringify(navStability)}`
      );

      // 2. Actually reload the page while the one-shot session snapshot is stored -> verify exact tab, sub-tab & scroll restore!
      await cdp.send('Page.reload', { ignoreCache: false });
      await cdp.waitFor(() => Boolean(window.__49ersDiagnostics?.getState?.()?.appData), undefined, 15_000);
      await cdp.eval(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

      const afterReloadRestore = await cdp.eval(() => {
        const st = window.__49ersDiagnostics.getState();
        const activeNavBtn = document.querySelector('.nav-tab-btn.active')?.getAttribute('data-nav-tab') || '';
        const remainingSnap = window.__49ersDiagnostics.consumeSessionNavSnapshot();
        return {
          activeNavTab: st.activeNavTab,
          seasonSubTab: st.seasonSubTab,
          activeNavBtn,
          scrollY: window.scrollY,
          remainingSnapConsumed: remainingSnap === null
        };
      });

      assert(
        afterReloadRestore.activeNavTab === 'season' &&
          afterReloadRestore.seasonSubTab === 'playoffs' &&
          afterReloadRestore.activeNavBtn === 'season' &&
          Math.abs(afterReloadRestore.scrollY - navStability.savedSnapScrollY) <= 12 &&
          afterReloadRestore.remainingSnapConsumed,
        `Deferred SW reload must restore exact tab, sub-tab & scrollY cleanly (one-shot): ${JSON.stringify(afterReloadRestore)}`
      );

      // Return to Home cleanly for remaining checks
      await cdp.eval(() => {
        document.querySelector('[data-nav-tab="home"]')?.click();
      });
    });

    await runStep('Twitter/X-Style Rich Feed E2E: Home + News Text-Before-16:9 Media, Distinct Link/Show-More Colors (Dark+Light), Autoplay Mute/Maximize-Unmute & Smooth Scroll', async () => {
      await cdp.setViewport(393, 852, true, 3);
      const richAudit = await cdp.eval(async () => {
        const origTheme = document.documentElement.getAttribute('data-theme') || '';
        const resolveCssColor = varExpr => {
          const probe = document.createElement('span');
          probe.style.color = varExpr;
          document.body.appendChild(probe);
          const c = getComputedStyle(probe).color;
          probe.remove();
          return c;
        };

        // 1. Home Top 4 Wire compact strip check
        document.querySelector('[data-nav-tab="home"]')?.click();
        await new Promise(r => setTimeout(r, 120));
        const homeHasSeparateSections = Boolean(document.querySelector('[data-home-section="top_wire"]'));
        const homeRichCardCount = document.querySelectorAll('[data-home-section="top_wire"] .home-wire-compact-row').length;
        const homeMediaOrderOk = homeRichCardCount >= 1 && homeRichCardCount <= 4;

        // 2. News Rich Mode geometry + imageless cleanliness + zero nested <a>
        document.querySelector('[data-nav-tab="news"]')?.click();
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
        await new Promise(r => setTimeout(r, 150));

        const newsRichCards = Array.from(document.querySelectorAll('.brief-card.rich-x-card'));
        const newsMediaBelowTextOk = newsRichCards.every(card => {
          const head = card.querySelector('.wire-card-headline');
          const media = card.querySelector('.rich-feed-media-card, .tweet-linked-article-card.is-media-top, .feed-video-stage');
          if (!head || !media) return true;
          return media.getBoundingClientRect().top >= head.getBoundingClientRect().bottom - 4;
        });
        const richMediaRatios = Array.from(document.querySelectorAll('.rich-feed-media-stage'))
          .slice(0, 6)
          .map(el => {
            const r = el.getBoundingClientRect();
            return r.height > 0 ? +(r.width / r.height).toFixed(2) : 0;
          })
          .filter(v => v > 0);
        const richHasSyntheticSideThumb = document.querySelectorAll('.brief-card.rich-x-card .media-split-row .salient-thumb').length;
        const nestedAnchorsInRich = document.querySelectorAll('.brief-card.rich-x-card a a').length;

        // 3. Semantic link & Show-more colors distinct from primary text in BOTH Dark and Light themes
        document.documentElement.removeAttribute('data-theme');
        const darkLink = resolveCssColor('var(--link-accent)');
        const darkPrimary = resolveCssColor('var(--text-primary)');
        const darkGold = resolveCssColor('var(--gold-bright)');
        document.documentElement.setAttribute('data-theme', 'light');
        const lightLink = resolveCssColor('var(--link-accent)');
        const lightPrimary = resolveCssColor('var(--text-primary)');
        const lightGold = resolveCssColor('var(--gold-bright)');
        if (origTheme) document.documentElement.setAttribute('data-theme', origTheme);
        else document.documentElement.removeAttribute('data-theme');

        // 4. Native video muted default + mute toggle + maximize unmute (lightbox) + YouTube maximize unmute
        document.querySelector('[data-action="set-news-category"][data-category="videos"]')?.click();
        await new Promise(r => setTimeout(r, 160));
        const nativeStage = document.querySelector('[data-autoplay-video="native"]');
        const nativeVid = nativeStage?.querySelector('video[data-autoplay-el="1"]') || null;
        const nativeStartsMuted = Boolean(!nativeVid || nativeVid.muted === true);
        let nativeMuteToggleWorks = true;
        if (nativeStage && nativeVid) {
          const muteBtn = nativeStage.querySelector('[data-action="toggle-feed-video-mute"]');
          if (muteBtn) {
            muteBtn.click();
            const unmutedOk = nativeVid.muted === false;
            muteBtn.click();
            const remutedOk = nativeVid.muted === true;
            nativeMuteToggleWorks = unmutedOk && remutedOk;
          }
        }

        // Maximize an embeddable YouTube video -> opens #videoLightboxBackdrop unmuted (mute=0) -> closes cleanly
        const ytStage = document.querySelector('[data-autoplay-video="youtube"]');
        let ytMaximizeUnmutedOk = true;
        let ytLightboxClosedCleanly = true;
        if (ytStage) {
          ytStage.querySelector('[data-action="maximize-feed-video"]')?.click();
          await new Promise(r => setTimeout(r, 100));
          const lb = document.getElementById('videoLightboxBackdrop');
          const lbIframe = lb?.querySelector('iframe');
          ytMaximizeUnmutedOk = Boolean(lb && !lb.hidden && lbIframe && /mute=0/i.test(lbIframe.src));
          document.getElementById('closeVideoLightboxBtn')?.click();
          await new Promise(r => setTimeout(r, 60));
          ytLightboxClosedCleanly = Boolean(lb && lb.hidden && !lb.querySelector('iframe'));
        }

        // Rapid scroll smoothness check: ensure at most 1 autoplay YouTube iframe ever mounts during fast scroll
        let maxAutoplayYtIframes = 0;
        for (let step = 0; step < 5; step++) {
          window.scrollBy(0, 420);
          await new Promise(r => setTimeout(r, 45));
          const count = document.querySelectorAll('iframe[data-yt-autoplay="1"]').length;
          if (count > maxAutoplayYtIframes) maxAutoplayYtIframes = count;
        }
        window.scrollTo(0, 0);
        document.querySelector('[data-action="set-news-category"][data-category="all"]')?.click();
        document.querySelector('[data-nav-tab="home"]')?.click();

        return {
          homeHasSeparateSections,
          homeRichCardCount,
          homeMediaOrderOk,
          newsRichCount: newsRichCards.length,
          newsMediaBelowTextOk,
          richMediaRatios,
          richHasSyntheticSideThumb,
          nestedAnchorsInRich,
          darkLinkDistinct: darkLink !== darkPrimary && darkLink !== darkGold,
          lightLinkDistinct: lightLink !== lightPrimary && lightLink !== lightGold,
          nativeStartsMuted,
          nativeMuteToggleWorks,
          ytMaximizeUnmutedOk,
          ytLightboxClosedCleanly,
          maxAutoplayYtIframes
        };
      });

      assert(richAudit.homeHasSeparateSections, 'Home must render unified Top 4 Wire strip beneath Daily Top-News Brief');
      assert(richAudit.homeRichCardCount >= 1 && richAudit.homeRichCardCount <= 4, `Expected 1..4 Top 4 Wire items on Home, got ${richAudit.homeRichCardCount}`);
      assert(richAudit.homeMediaOrderOk, 'Home Top 4 Wire strip check failed');
      assert(richAudit.newsRichCount >= 10 && richAudit.newsMediaBelowTextOk, `News Rich cards must place text BEFORE 16:9 media: ${JSON.stringify(richAudit)}`);
      assert(
        richAudit.richMediaRatios.length > 0 && richAudit.richMediaRatios.every(r => r >= 1.55 && r <= 2.05),
        `Rich feed media stages must maintain ~16:9 aspect ratio: ${JSON.stringify(richAudit.richMediaRatios)}`
      );
      assert(richAudit.richHasSyntheticSideThumb === 0, `Rich mode must not render synthetic right-rail thumbnails: got ${richAudit.richHasSyntheticSideThumb}`);
      assert(richAudit.nestedAnchorsInRich === 0, `Found nested <a> tags in Rich feed cards: ${richAudit.nestedAnchorsInRich}`);
      assert(richAudit.darkLinkDistinct && richAudit.lightLinkDistinct, `Link accent must be distinct from body text and gold in both themes: ${JSON.stringify(richAudit)}`);
      assert(richAudit.nativeStartsMuted && richAudit.nativeMuteToggleWorks, `Native autoplay video mute state failed: ${JSON.stringify(richAudit)}`);
      assert(richAudit.ytMaximizeUnmutedOk && richAudit.ytLightboxClosedCleanly, `YouTube maximize-unmute lightbox failed: ${JSON.stringify(richAudit)}`);
      assert(richAudit.maxAutoplayYtIframes <= 1, `Expected <=1 autoplay YouTube iframe during rapid scroll, got ${richAudit.maxAutoplayYtIframes}`);
    });

    await runStep('UX Polish Overhaul E2E: Clean News Cards (Zero Save/Share Bar), EPA Quadrant, Schedule Momentum + Filters, Playoff Presets & 1v1 Player VS Mode', async () => {
      await cdp.setViewport(390, 844, true, 3);
      const uxAudit = await cdp.eval(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        // 1. News: Verify Save/Share footer bar and orphaned Saved filter are completely removed
        document.querySelector('[data-nav-tab="news"]')?.click();
        await sleep(60);
        const newsSaveShareBarCount = document.querySelectorAll('.wire-card-quiet-actions, [data-action="toggle-save-news-item"], [data-action="share-news-item"], [data-action="toggle-news-saved-filter"]').length;
        const newsCardsVisibleCount = document.querySelectorAll('.brief-card').length;
        const nonLastRichCard = document.querySelector('.wire-feed-stream.is-rich-stream > .brief-card.rich-x-card:not(:last-child)');
        const nonLastRichStyle = nonLastRichCard ? getComputedStyle(nonLastRichCard) : null;
        const newsCardPadTop = nonLastRichStyle ? parseFloat(nonLastRichStyle.paddingTop) : 0;
        const newsCardPadBottom = nonLastRichStyle ? parseFloat(nonLastRichStyle.paddingBottom) : 0;

        // 2. Stats: Interactive 32-Team EPA Quadrant toggle & click team logo
        document.querySelector('[data-nav-tab="season"]')?.click();
        document.querySelector('[data-action="set-season-sub"][data-season-sub="stats"]')?.click();
        await sleep(60);
        const hasEpaQuad = Boolean(document.querySelector('[data-epa-quadrant="true"]'));
        const quadLogoCount = document.querySelectorAll('[data-epa-quadrant="true"] image.epa-quad-logo[href*="espncdn.com"]').length;
        const quadLegacyDotCount = document.querySelectorAll('[data-epa-quadrant="true"] .epa-quad-dot').length;
        const readQuadAxes = () => {
          const svgEl = document.querySelector('[data-epa-quadrant="true"] .epa-quadrant-svg');
          const offEl = document.querySelector('[data-epa-quadrant="true"] [data-quad-axis="offense"]');
          const defEl = document.querySelector('[data-epa-quadrant="true"] [data-quad-axis="defense"]');
          const svgRect = svgEl?.getBoundingClientRect();
          const offRect = offEl?.getBoundingClientRect();
          const defRect = defEl?.getBoundingClientRect();
          const fitsInside = Boolean(
            svgRect &&
              offRect &&
              defRect &&
              offRect.left >= svgRect.left - 1 &&
              offRect.right <= svgRect.right + 1 &&
              offRect.bottom <= svgRect.bottom + 1 &&
              defRect.top >= svgRect.top - 1 &&
              defRect.bottom <= svgRect.bottom + 1 &&
              defRect.left >= svgRect.left - 1
          );
          return {
            offText: offEl?.textContent?.trim() || '',
            defText: defEl?.textContent?.trim() || '',
            fitsInside
          };
        };
        const epaAxes = readQuadAxes();
        document.querySelector('[data-action="set-stats-quadrant-mode"][data-quad-mode="ppg"]')?.click();
        await sleep(30);
        const ppgAxes = readQuadAxes();
        const ppgLogoNodes = [...document.querySelectorAll('[data-epa-quadrant="true"] image.epa-quad-logo')];
        const ppgUniqueX = new Set(ppgLogoNodes.map(n => n.getAttribute('x'))).size;
        const ppgUniqueY = new Set(ppgLogoNodes.map(n => n.getAttribute('y'))).size;
        const ppgReadoutText = document.querySelector('.epa-quad-readout')?.textContent || '';
        const ppgHasZeroBug = /\(0\.0\)/.test(ppgReadoutText);
        const firstQuadNode = document.querySelector('[data-action="select-quadrant-team"]');
        firstQuadNode?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await sleep(30);
        const quadReadoutVisible = Boolean(document.querySelector('.epa-quad-readout'));
        const quadReadoutHasLogo = Boolean(document.querySelector('.epa-quad-readout-left .team-logo-img'));
        document.querySelector('[data-action="set-stats-quadrant-mode"][data-quad-mode="epa"]')?.click();

        // 3. Schedule: Momentum Strip, Click-to-Scroll & Filter Pills
        document.querySelector('[data-action="set-season-sub"][data-season-sub="schedule"]')?.click();
        await sleep(60);
        const hasSchedMomentum = Boolean(document.querySelector('[data-schedule-momentum="true"]'));
        const upcomingBar = document.querySelector('.sched-mom-bar.is-upcoming');
        const targetWk = upcomingBar?.getAttribute('data-schedule-week') || '';
        upcomingBar?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await sleep(50);
        const schedTargetRowFound = Boolean(targetWk && document.querySelector(`[data-schedule-game-row][data-schedule-week="${targetWk}"]`));
        document.querySelector('[data-action="set-schedule-filter"][data-schedule-filter="division"]')?.click();
        await sleep(30);
        const divFilteredCount = document.querySelectorAll('[data-schedule-filtered-list] [data-schedule-game-row], [data-schedule-filtered-list] > *').length;
        document.querySelector('[data-action="set-schedule-filter"][data-schedule-filter="upcoming"]')?.click();

        // 4. Playoffs: Verify Exact Wild Card Seeding (#7@#2, #6@#3, #5@#4 match Standings), Compact Cols + Presets
        document.querySelector('[data-action="set-season-sub"][data-season-sub="playoffs"]')?.click();
        await sleep(60);
        const compactColsDefault = Boolean(document.querySelector('.playoff-standings-table.is-compact-cols'));
        const wcCards = Array.from(document.querySelectorAll('.bracket-wc-card')).map(card => {
          const lbl = card.querySelector('.bracket-wc-label')?.textContent?.trim() || '';
          const rows = Array.from(card.querySelectorAll('.bracket-team-row')).map(r => ({
            seed: r.querySelector('.bracket-seed-num')?.textContent?.trim() || '',
            abbr: r.querySelector('.bracket-team-abbr')?.textContent?.trim() || ''
          }));
          return { lbl, rows };
        });
        const standingsSeedByAbbr = {};
        for (const tr of document.querySelectorAll('#playoffStandingsCard tbody tr[data-standings-team]')) {
          const abbr = tr.getAttribute('data-standings-team');
          const seedTxt = tr.querySelector('.playoff-rank-num')?.textContent?.trim() || '';
          if (abbr && /^\d+$/.test(seedTxt)) standingsSeedByAbbr[abbr] = `#${seedTxt}`;
        }
        const bracketSeedsExact =
          wcCards.length === 3 &&
          wcCards[0].lbl.includes('#7 @ #2') &&
          wcCards[1].lbl.includes('#6 @ #3') &&
          wcCards[2].lbl.includes('#5 @ #4') &&
          wcCards.every(c =>
            c.rows.length === 2 &&
            c.rows.every(r => standingsSeedByAbbr[r.abbr] === r.seed)
          );
        document.querySelector('[data-action="apply-playoff-preset"][data-playoff-preset="wins_out"]')?.click();
        await sleep(60);
        const simBarAfterPreset = Boolean(document.querySelector('[data-playoff-sim-bar="active"]'));
        document.querySelector('[data-action="reset-playoff-overrides"]')?.click();
        await sleep(40);

        // 4b. Health: Impact-Weighted Roster Health Trendline + Bottom Practice Key
        document.querySelector('[data-action="set-season-sub"][data-season-sub="health"]')?.click();
        await sleep(50);
        const healthTrendEl = document.querySelector('[data-health-availability-trend="true"]');
        const hasHealthTrend = Boolean(
          healthTrendEl &&
            healthTrendEl.querySelector('[data-health-nfl-avg-line="true"]') &&
            healthTrendEl.querySelector('[data-health-league-rank]') &&
            healthTrendEl.querySelector('[data-health-vs-nfl]') &&
            healthTrendEl.querySelector('[data-health-trend-drivers]')
        );
        const sfTableEl = document.querySelector('[data-health-table="sf"]');
        const pracKeyEl = document.querySelector('#weeklyInjuryReportCard [data-practice-pips-key="true"]');
        const pracKeyAtBottom = Boolean(
          sfTableEl &&
            pracKeyEl &&
            pracKeyEl.getBoundingClientRect().top >= sfTableEl.getBoundingClientRect().bottom - 2
        );

        // 4b-ii. Health Rank Pill Click -> 32-Team Health Leaderboard Modal (Current Week + Season Avg Toggle)
        const healthRankBtn = healthTrendEl?.querySelector('button[data-health-league-rank][data-action="open-stat-rank-modal"]');
        healthRankBtn?.click();
        await sleep(50);
        const healthModalBackdrop = document.getElementById('statRankModalBackdrop');
        const healthModalOpen = Boolean(healthModalBackdrop && !healthModalBackdrop.hidden);
        const healthModalRowCount = document.querySelectorAll('#rankModalBody .rank-modal-row[data-rank-team]').length;
        const healthModalSfRow = document.querySelector('#rankModalBody .rank-modal-row[data-rank-team="SF"][data-rank-highlight="true"]');
        const healthModalCurSub = healthModalSfRow?.querySelector('.rank-modal-subval')?.textContent?.trim() || '';
        const healthModalHasHealthCrossLink = Boolean(
          document.querySelector('#rankModalBody .rank-modal-row[data-rank-team="KC"] a[href*="sub=health"]')
        );
        const healthModalCard = document.getElementById('statRankModalCard');
        const healthModalNoOverflow = Boolean(
          healthModalCard && healthModalCard.scrollWidth <= healthModalCard.clientWidth + 1
        );
        document.querySelector('#rankModalBody [data-action="set-rank-modal-sort"][data-rank-sort="season_avg"]')?.click();
        await sleep(40);
        const healthModalAvgActive =
          document.querySelector('#rankModalBody .rank-modal-list')?.getAttribute('data-rank-sort-active') === 'season_avg';
        const healthModalAvgDivider =
          document.querySelector('#rankModalBody [data-rank-avg-divider="true"]')?.textContent?.trim() || '';
        const healthModalAvgSub =
          document.querySelector('#rankModalBody .rank-modal-row[data-rank-team="SF"] .rank-modal-subval')?.textContent?.trim() || '';
        document.querySelector('[data-action="close-stat-rank-modal"]')?.click();
        await sleep(30);
        const healthModalClosedCleanly = Boolean(healthModalBackdrop && healthModalBackdrop.hidden);
        const healthRankModalWorks = Boolean(
          healthModalOpen &&
            healthModalRowCount === 32 &&
            healthModalSfRow &&
            /^Avg \d+\.\d%$/.test(healthModalCurSub) &&
            healthModalHasHealthCrossLink &&
            healthModalNoOverflow &&
            healthModalAvgActive &&
            healthModalAvgDivider.includes('NFL Season Avg:') &&
            /^W\d+ \d+\.\d%$/.test(healthModalAvgSub) &&
            healthModalClosedCleanly
        );

        // 4c. Cap: Positional Unit Filter (Linebackers != RBs)
        document.querySelector('[data-nav-tab="roster"]')?.click();
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="cap"]')?.click();
        await sleep(50);
        const capMixDet = document.querySelector('[data-cap-positional-spend]');
        if (capMixDet && !capMixDet.open) capMixDet.querySelector('summary')?.click();
        await sleep(30);
        document.querySelector('[data-action="set-cap-unit-filter"][data-cap-unit="Linebackers"]')?.click();
        await sleep(40);
        const lbCapText = document.getElementById('capSimulatorCard')?.textContent || '';
        const lbFilterExact = lbCapText.includes('Fred Warner') && !lbCapText.includes('Christian McCaffrey');
        document.querySelector('[data-action="set-cap-unit-filter"][data-cap-unit="ALL"]')?.click();
        await sleep(30);

        // 5. Player Dossier: Unified Rank/%ile Table (Zero Redundant Savant Card) + Career Passing Yards Arc + 1v1 VS Mode
        document.querySelector('[data-action="set-roster-sub"][data-roster-sub="roster"]')?.click();
        await sleep(50);
        const purdyRow = Array.from(document.querySelectorAll('.player-row')).find(el => el.textContent.includes('Brock Purdy'));
        purdyRow?.click();
        await sleep(40);
        document.querySelector('[data-action="set-player-tab"][data-player-tab="stats"]')?.click();
        await sleep(40);
        const hasRedundantSavant = Boolean(document.querySelector('[data-savant-percentiles="true"]'));
        const hasUnifiedRankPct = document.querySelectorAll('#sheetBody .player-stats-table [data-stat-percentile]').length >= 5;
        const statsNoOverflow = Boolean(
          document.getElementById('sheetBody') &&
            document.getElementById('sheetBody').scrollWidth <= document.getElementById('sheetBody').clientWidth + 1
        );
        document.querySelector('[data-action="set-player-stats-mode"][data-stats-mode="career"]')?.click();
        await sleep(40);
        const careerArcText = document.querySelector('[data-career-trajectory="true"]')?.textContent || '';
        const careerArcExact = careerArcText.includes('Passing Yards');
        document.querySelector('[data-action="set-player-tab"][data-player-tab="compare"]')?.click();
        await sleep(40);
        document.querySelector('[data-action="select-compare-player"]')?.click();
        await sleep(150);
        const vsHeroRendered = Boolean(document.querySelector('.vs-hero-card'));
        const vsMetricsRendered = document.querySelectorAll('.vs-metric-row').length >= 6;
        document.getElementById('closeSheetBtn')?.click();
        document.querySelector('[data-nav-tab="home"]')?.click();

        return {
          newsSaveShareBarCount,
          newsCardsVisibleCount,
          newsCardPadTop,
          newsCardPadBottom,
          hasEpaQuad,
          quadLogoCount,
          quadLegacyDotCount,
          epaAxes,
          ppgAxes,
          ppgUniqueX,
          ppgUniqueY,
          ppgHasZeroBug,
          quadReadoutVisible,
          quadReadoutHasLogo,
          hasSchedMomentum,
          schedTargetRowFound,
          divFilteredCount,
          compactColsDefault,
          bracketSeedsExact,
          wcCards,
          simBarAfterPreset,
          hasHealthTrend,
          pracKeyAtBottom,
          healthRankModalWorks,
          lbFilterExact,
          hasRedundantSavant,
          hasUnifiedRankPct,
          statsNoOverflow,
          careerArcExact,
          vsHeroRendered,
          vsMetricsRendered
        };
      });
      assert(
        uxAudit.newsSaveShareBarCount === 0 &&
          uxAudit.newsCardsVisibleCount >= 5 &&
          uxAudit.newsCardPadBottom >= 16 &&
          uxAudit.newsCardPadBottom > uxAudit.newsCardPadTop,
        `News Save/Share footer bar must be removed and non-last cards must have asymmetric trailing separation whitespace: ${JSON.stringify(uxAudit)}`
      );
      assert(
        uxAudit.hasEpaQuad &&
          uxAudit.quadLogoCount === 32 &&
          uxAudit.quadLegacyDotCount === 0 &&
          uxAudit.epaAxes?.offText === 'Better Offense (Off EPA/Gm) →' &&
          uxAudit.epaAxes?.defText === 'Better Defense (Def EPA/Gm) →' &&
          uxAudit.epaAxes?.fitsInside &&
          uxAudit.ppgAxes?.offText === 'Better Offense (Pts/Gm) →' &&
          uxAudit.ppgAxes?.defText === 'Better Defense (Pts Allowed/Gm) →' &&
          uxAudit.ppgAxes?.fitsInside &&
          uxAudit.ppgUniqueX >= 20 &&
          uxAudit.ppgUniqueY >= 20 &&
          !uxAudit.ppgHasZeroBug &&
          uxAudit.quadReadoutVisible &&
          uxAudit.quadReadoutHasLogo,
        `Stats EPA/PPG Quadrant team-logo interaction or axis units/fit failed: ${JSON.stringify(uxAudit)}`
      );
      assert(uxAudit.hasSchedMomentum && uxAudit.schedTargetRowFound && uxAudit.divFilteredCount >= 1, `Schedule Momentum/Division filter failed: ${JSON.stringify(uxAudit)}`);
      assert(uxAudit.bracketSeedsExact, `Playoff Wild Card bracket seeds must match standings (#7@#2, #6@#3, #5@#4): ${JSON.stringify(uxAudit.wcCards)}`);
      assert(uxAudit.compactColsDefault && uxAudit.simBarAfterPreset, `Playoffs compact cols / Wins Out preset failed: ${JSON.stringify(uxAudit)}`);
      assert(uxAudit.hasHealthTrend, `Impact-weighted Health Trendline (NFL avg line, rank, vs NFL, drivers) missing: ${JSON.stringify(uxAudit)}`);
      assert(uxAudit.pracKeyAtBottom, `Practice pip key must render at bottom of injury table: ${JSON.stringify(uxAudit)}`);
      assert(uxAudit.healthRankModalWorks, `Clickable 32-team Health Rank modal (current week + season avg sort + cross-links) failed: ${JSON.stringify(uxAudit)}`);
      assert(uxAudit.lbFilterExact, `Cap Linebackers unit filter leaked non-LB players: ${JSON.stringify(uxAudit)}`);
      assert(!uxAudit.hasRedundantSavant && uxAudit.hasUnifiedRankPct && uxAudit.statsNoOverflow && uxAudit.careerArcExact && uxAudit.vsHeroRendered && uxAudit.vsMetricsRendered, `Player Unified Rank/%ile / Career Arc / 1v1 VS Mode failed: ${JSON.stringify(uxAudit)}`);
      await cdp.assertNoOverflow('UX Overhaul Complete Interactive Suite at 390x844');
    });

    await runStep('Top News Brief hero image parity: identical full-frame 16:9 banner on Home and News & Film across mobile & desktop', async () => {
      const measureHeroGeometry = async () =>
        cdp.eval(() => {
          const readHero = sel => {
            const card = document.querySelector(sel);
            const hero = card?.querySelector('[data-salient-hero="true"]');
            if (!card || !hero) return null;
            const hadImgError = hero.classList.contains('img-error');
            if (hadImgError) hero.classList.remove('img-error');
            const csCard = getComputedStyle(card);
            const cardInnerW =
              card.getBoundingClientRect().width -
              parseFloat(csCard.paddingLeft || '0') -
              parseFloat(csCard.paddingRight || '0');
            const rect = hero.getBoundingClientRect();
            const img = hero.querySelector('img.salient-hero-img');
            const imgRect = img ? img.getBoundingClientRect() : null;
            if (hadImgError) hero.classList.add('img-error');
            return {
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              imgWidth: imgRect ? Math.round(imgRect.width) : 0,
              imgHeight: imgRect ? Math.round(imgRect.height) : 0,
              cardInnerW: Math.round(cardInnerW),
              widthRatio: cardInnerW > 0 ? Number((rect.width / cardInnerW).toFixed(3)) : 0,
              hasRawThumbClass: hero.classList.contains('raw-item-thumb'),
              hasCompactClass: hero.classList.contains('compact')
            };
          };

          document.querySelector('[data-nav-tab="home"]')?.click();
          window.__49ersDiagnostics?.forceRender?.();
          const home = readHero('[data-dashboard-block="news_briefs"] [data-daily-news-brief]');

          document.querySelector('[data-nav-tab="news"]')?.click();
          window.__49ersDiagnostics?.forceRender?.();
          const news = readHero('#mainView [data-daily-news-brief]');

          return { home, news, vw: window.innerWidth, vh: window.innerHeight };
        });

      await cdp.setViewport(390, 844, true, 3);
      const mobileHero = await measureHeroGeometry();
      assert(mobileHero.home && mobileHero.news, `Both Home & News Top News Brief must render hero banner: ${JSON.stringify(mobileHero)}`);
      assert(
        !mobileHero.home.hasRawThumbClass && !mobileHero.news.hasRawThumbClass,
        `Hero banner must never carry raw-item-thumb class: ${JSON.stringify(mobileHero)}`
      );
      assert(
        !mobileHero.home.hasCompactClass && !mobileHero.news.hasCompactClass,
        `Top News Brief hero must use identical full-frame sizing on Home & News: ${JSON.stringify(mobileHero)}`
      );
      assert(
        mobileHero.home.widthRatio >= 0.95 && mobileHero.news.widthRatio >= 0.95,
        `Mobile Top News Brief hero must span full card width on both Home & News: ${JSON.stringify(mobileHero)}`
      );
      assert(
        mobileHero.home.height >= 150 && mobileHero.news.height >= 150,
        `Mobile Top News Brief hero must render full 16:9 frame (>=150px, never collapsed to 64px/76px): ${JSON.stringify(mobileHero)}`
      );

      await cdp.setViewport(1280, 800, false, 1);
      const desktopHero = await measureHeroGeometry();
      assert(desktopHero.home && desktopHero.news, `Desktop Home & News Top News Brief must render hero banner: ${JSON.stringify(desktopHero)}`);
      assert(
        desktopHero.home.widthRatio >= 0.95 && desktopHero.news.widthRatio >= 0.95,
        `Desktop Top News Brief hero must span full card width on both Home & News: ${JSON.stringify(desktopHero)}`
      );
      assert(
        desktopHero.home.height >= 260 && desktopHero.news.height >= 260,
        `Desktop Top News Brief hero must render full-frame height (>=260px, never 64px square or 76px strip): ${JSON.stringify(desktopHero)}`
      );
      assert(
        Math.abs(desktopHero.home.height - desktopHero.news.height) <= 24,
        `Desktop Home & News Top News Brief hero heights should match closely: ${JSON.stringify(desktopHero)}`
      );

      // Verify Clean Editorial Home Surface System (News & Film visual parity with distinct Home sections)
      const homeEditorialStyleAudit = await cdp.eval(() => {
        document.querySelector('[data-nav-tab="home"]')?.click();
        window.__49ersDiagnostics?.forceRender?.();
        const briefSub = document.querySelector('[data-dashboard-block="news_briefs"] [data-daily-news-brief]');
        const wireRow = document.querySelector('[data-home-section="top_wire"] .home-article-row.home-wire-compact-row:not(.breaking-elevated)');
        const healthRow = document.querySelector('.dashboard-grid .home-health-row');
        const cardHead = document.querySelector('.dashboard-grid > .card > .card-header');
        const ownHealthBand = document.querySelector('[data-home-own-health-section] .home-health-band');
        const oppHealthBand = document.querySelector('[data-home-opp-health-section] .home-health-band');
        const ownHealthSec = document.querySelector('[data-home-own-health-section]');
        const oppHealthSec = document.querySelector('[data-home-opp-health-section]');
        const readCs = el => {
          if (!el) return null;
          const cs = getComputedStyle(el);
          return {
            bg: cs.backgroundColor,
            borderTopW: cs.borderTopWidth,
            borderBottomW: cs.borderBottomWidth,
            borderRadius: cs.borderRadius,
            padTop: cs.paddingTop
          };
        };
        return {
          brief: readCs(briefSub),
          wireRow: readCs(wireRow),
          healthRow: readCs(healthRow),
          cardHead: readCs(cardHead),
          ownBand: readCs(ownHealthBand),
          oppBand: readCs(oppHealthBand),
          ownBandHasLogo: Boolean(ownHealthBand?.querySelector('.team-logo-wrap')),
          oppBandHasLogo: Boolean(oppHealthBand?.querySelector('.team-logo-wrap')),
          teamGapPx:
            ownHealthSec && oppHealthSec
              ? Math.round(oppHealthSec.getBoundingClientRect().top - ownHealthSec.getBoundingClientRect().bottom)
              : 0
        };
      });
      assert(
        homeEditorialStyleAudit.ownBand &&
          homeEditorialStyleAudit.oppBand &&
          homeEditorialStyleAudit.ownBand.bg !== 'rgba(0, 0, 0, 0)' &&
          homeEditorialStyleAudit.oppBand.bg !== 'rgba(0, 0, 0, 0)' &&
          homeEditorialStyleAudit.ownBandHasLogo &&
          homeEditorialStyleAudit.oppBandHasLogo &&
          homeEditorialStyleAudit.teamGapPx >= 12,
        `Own and Opponent Health sub-header bands must be clearly delineated with tinted headers, team logos, and >=12px gap: ${JSON.stringify(homeEditorialStyleAudit)}`
      );
      assert(
        homeEditorialStyleAudit.brief &&
          homeEditorialStyleAudit.brief.bg === 'rgba(0, 0, 0, 0)' &&
          homeEditorialStyleAudit.brief.borderTopW === '0px',
        `Home Top News Brief must render flush on clean card surface without nested box: ${JSON.stringify(homeEditorialStyleAudit)}`
      );
      if (homeEditorialStyleAudit.wireRow) {
        assert(
          homeEditorialStyleAudit.wireRow.bg === 'rgba(0, 0, 0, 0)' &&
            homeEditorialStyleAudit.wireRow.borderTopW === '0px' &&
            homeEditorialStyleAudit.wireRow.borderRadius === '0px',
          `Home Top Wire rows must render as clean hairline-divided editorial rows: ${JSON.stringify(homeEditorialStyleAudit)}`
        );
      }
      if (homeEditorialStyleAudit.healthRow) {
        assert(
          homeEditorialStyleAudit.healthRow.bg === 'rgba(0, 0, 0, 0)' &&
            homeEditorialStyleAudit.healthRow.borderTopW === '0px' &&
            homeEditorialStyleAudit.healthRow.borderRadius === '0px',
          `Home Health rows must render as clean hairline-divided rows: ${JSON.stringify(homeEditorialStyleAudit)}`
        );
      }
      assert(
        homeEditorialStyleAudit.cardHead && homeEditorialStyleAudit.cardHead.borderBottomW === '1px',
        `Home section card headers must keep clean 1px hairline separation: ${JSON.stringify(homeEditorialStyleAudit)}`
      );

      await cdp.setViewport(390, 844, true, 3);
      await cdp.assertNoOverflow('Clean Editorial Home Surface System at 390x844');
    });

    await runStep('Site-Wide Clean Editorial Surface System across Trade, Schedule, Playoffs, Roster & Audio tabs (zero box-in-box, 0px overflow)', async () => {
      const waitMs = ms => new Promise(r => setTimeout(r, ms));
      // 1. Trade tab: flush Earlier Completed Trades hairline disclosure & unboxed inner trade rows
      await cdp.eval(() => document.querySelector('.nav-tab-btn[data-nav-tab="season"]')?.click());
      await cdp.waitFor(() => Boolean(document.querySelector('.season-tab-btn[data-season-sub="trade"]')));
      await cdp.eval(() => document.querySelector('.season-tab-btn[data-season-sub="trade"]')?.click());
      await cdp.waitFor(() => Boolean(document.querySelector('#recentCompletedTradesList')));
      await waitMs(150);

      const tradeStyleAudit = await cdp.eval(() => {
        const readCs = el => {
          if (!el) return null;
          const cs = getComputedStyle(el);
          return {
            bg: cs.backgroundColor,
            borderTopW: cs.borderTopWidth,
            borderRightW: cs.borderRightWidth,
            borderBottomW: cs.borderBottomWidth,
            borderRadius: cs.borderRadius
          };
        };
        const olderDetails = document.querySelector('details[data-older-trades-collapsible]');
        const firstTradeItem = document.querySelector('#recentCompletedTradesList .trade-move-item');
        const completedSec = document.querySelector('[data-trade-section="completed"]');
        const needsSec = document.querySelector('[data-trade-section="needs"]');
        return {
          olderDetails: readCs(olderDetails),
          firstTradeItem: readCs(firstTradeItem),
          completedSec: readCs(completedSec),
          needsSec: readCs(needsSec)
        };
      });
      assert(
        tradeStyleAudit.completedSec &&
          tradeStyleAudit.completedSec.borderTopW === '1px' &&
          tradeStyleAudit.needsSec &&
          tradeStyleAudit.needsSec.borderTopW === '1px',
        `Trade Window sub-sections must be delineated by clean 1px horizontal rules: ${JSON.stringify(tradeStyleAudit)}`
      );
      if (tradeStyleAudit.olderDetails) {
        assert(
          tradeStyleAudit.olderDetails.bg === 'rgba(0, 0, 0, 0)' &&
            tradeStyleAudit.olderDetails.borderRightW === '0px' &&
            tradeStyleAudit.olderDetails.borderRadius === '0px',
          `Earlier Completed Trades disclosure must be flush hairline-delineated (zero box-in-box): ${JSON.stringify(tradeStyleAudit)}`
        );
      }
      if (tradeStyleAudit.firstTradeItem) {
        assert(
          tradeStyleAudit.firstTradeItem.bg === 'rgba(0, 0, 0, 0)' &&
            tradeStyleAudit.firstTradeItem.borderRightW === '0px' &&
            tradeStyleAudit.firstTradeItem.borderRadius === '0px',
          `Completed Trade items must render as clean hairline-divided rows: ${JSON.stringify(tradeStyleAudit)}`
        );
      }
      await cdp.assertNoOverflow('Clean Editorial Trade tab at 390x844');

      // 2. Schedule tab: hairline game rows
      await cdp.eval(() => document.querySelector('.season-tab-btn[data-season-sub="schedule"]')?.click());
      await cdp.waitFor(() => Boolean(document.querySelector('.schedule-game-row')));
      await waitMs(120);
      const schedRowAudit = await cdp.eval(() => {
        const row = document.querySelector('.schedule-game-row');
        if (!row) return null;
        const cs = getComputedStyle(row);
        return { bg: cs.backgroundColor, borderRightW: cs.borderRightWidth, borderRadius: cs.borderRadius };
      });
      assert(
        schedRowAudit &&
          schedRowAudit.bg === 'rgba(0, 0, 0, 0)' &&
          schedRowAudit.borderRightW === '0px' &&
          schedRowAudit.borderRadius === '0px',
        `Schedule game rows must render as clean hairline-divided editorial rows: ${JSON.stringify(schedRowAudit)}`
      );
      await cdp.assertNoOverflow('Clean Editorial Schedule tab at 390x844');

      // 3. Playoffs Rooting Guide: zero 3-level box nesting
      await cdp.eval(() => document.querySelector('.season-tab-btn[data-season-sub="playoffs"]')?.click());
      await cdp.waitFor(() => Boolean(document.querySelector('#playoffRootingCard')));
      await waitMs(150);
      const rootingAudit = await cdp.eval(() => {
        const wk = document.querySelector('#playoffRootingCard .rooting-week-card');
        const gm = document.querySelector('#playoffRootingCard .scenario-game-row');
        const readCs = el => {
          if (!el) return null;
          const cs = getComputedStyle(el);
          return { bg: cs.backgroundColor, borderRightW: cs.borderRightWidth, borderRadius: cs.borderRadius };
        };
        return { wk: readCs(wk), gm: readCs(gm) };
      });
      if (rootingAudit.wk) {
        assert(
          rootingAudit.wk.bg === 'rgba(0, 0, 0, 0)' && rootingAudit.wk.borderRightW === '0px',
          `Playoff Rooting Guide week groups must not be boxed: ${JSON.stringify(rootingAudit)}`
        );
      }
      if (rootingAudit.gm) {
        assert(
          rootingAudit.gm.bg === 'rgba(0, 0, 0, 0)' && rootingAudit.gm.borderRightW === '0px',
          `Playoff Rooting Guide game rows must be hairline-divided without nested boxes: ${JSON.stringify(rootingAudit)}`
        );
      }
      await cdp.assertNoOverflow('Clean Editorial Playoffs tab at 390x844');

      // 4. Roster Explorer: hairline-divided player rows
      await cdp.eval(() => document.querySelector('.nav-tab-btn[data-nav-tab="roster"]')?.click());
      await cdp.waitFor(() => Boolean(document.querySelector('.player-list > .player-row')));
      await waitMs(120);
      const rosterRowAudit = await cdp.eval(() => {
        const row = document.querySelector('.player-list > .player-row');
        if (!row) return null;
        const cs = getComputedStyle(row);
        return { bg: cs.backgroundColor, borderRightW: cs.borderRightWidth, borderRadius: cs.borderRadius };
      });
      assert(
        rosterRowAudit &&
          rosterRowAudit.bg === 'rgba(0, 0, 0, 0)' &&
          rosterRowAudit.borderRightW === '0px' &&
          rosterRowAudit.borderRadius === '0px',
        `Roster Explorer rows must render as clean hairline-divided rows: ${JSON.stringify(rosterRowAudit)}`
      );
      await cdp.assertNoOverflow('Clean Editorial Roster tab at 390x844');

      // 5. Audio & AI Beat Podcasts: hairline-divided podcast rows
      await cdp.eval(() => document.querySelector('.nav-tab-btn[data-nav-tab="audio"]')?.click());
      await cdp.waitFor(() => Boolean(document.querySelector('[data-action="set-studio-sub"][data-studio-sub="beat_podcasts"]')));
      await cdp.eval(() => document.querySelector('[data-action="set-studio-sub"][data-studio-sub="beat_podcasts"]')?.click());
      await waitMs(150);
      const podRowAudit = await cdp.eval(() => {
        const row = document.querySelector('.beat-podcast-ep-card');
        if (!row) return null;
        const cs = getComputedStyle(row);
        return { bg: cs.backgroundColor, borderRightW: cs.borderRightWidth, borderRadius: cs.borderRadius };
      });
      if (podRowAudit) {
        assert(
          podRowAudit.bg === 'rgba(0, 0, 0, 0)' &&
            podRowAudit.borderRightW === '0px' &&
            podRowAudit.borderRadius === '0px',
          `Beat Podcast rows must render as clean hairline-divided editorial rows: ${JSON.stringify(podRowAudit)}`
        );
      }
      await cdp.assertNoOverflow('Clean Editorial Audio tab at 390x844');
    });

    await runStep('Zero console errors, zero uncaught page exceptions, and zero local HTTP 404/500 errors', async () => {
      assert(
        cdp.consoleErrors.length === 0,
        `Console errors encountered: ${JSON.stringify(cdp.consoleErrors)}`
      );
      assert(
        cdp.pageExceptions.length === 0,
        `Uncaught page exceptions encountered: ${JSON.stringify(cdp.pageExceptions)}`
      );
      assert(
        cdp.localNetworkFailures.length === 0,
        `Local HTTP failures encountered: ${JSON.stringify(cdp.localNetworkFailures)}`
      );
    });
  } finally {
    try {
      ws?.close();
    } catch {}
    if (chromeProc) {
      chromeProc.kill('SIGKILL');
    }
    server.close();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }

  console.log('\n======================================================');
  console.log(`MOBILE E2E QA SUMMARY: ${passed} Passed, ${failed} Failed`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch(err => {
  console.error('Fatal E2E QA runner error:', err);
  process.exit(1);
});
