#!/usr/bin/env node
/**
 * Dedicated Cross-Team & Player Deep-Linking E2E QA Suite (Headless Chrome CDP)
 *
 * Verifies end-to-end in a real mobile Chromium viewport (393x852):
 * 1. Playoffs Standings: 49ers Playoffs -> click SEA -> lands directly on Seahawks Playoffs (NOT Home)
 *    with upper-left `#nflHubBackBtn` pointing back to 49ers Playoffs, clean stripped address bar,
 *    and 0px horizontal overflow.
 * 2. Reload & Tab-Switch Resilience: switching tabs and reloading on Seahawks keeps `#nflHubBackBtn`
 *    visible pointing to 49ers via `sessionStorage`.
 * 3. Multi-Hop Original-Site Preservation: while on Seahawks (origin 49ers), clicking LAR in Playoffs
 *    lands on Rams Playoffs while `#nflHubBackBtn` STILL points back to 49ers (the original site!).
 * 4. Back Arrow Return: clicking `#nflHubBackBtn` on Rams returns directly to 49ers Playoffs and
 *    hides `#nflHubBackBtn` cleanly (zero stale return arrow on origin site).
 * 5. Trade Target Player Cross-Link: on 49ers Trade Window, clicking a Trade Target player navigates
 *    directly to that player's team app and auto-opens their native 5-tab Player Dossier Sheet on
 *    the `contract` tab with `#nflHubBackBtn` returning to 49ers Trade Window.
 * 6. 32-Team Stat Leaderboard Modal Cross-Link: on 49ers Stats, opening a 32-team stat leaderboard
 *    and clicking another team navigates directly to that team's `Stats` tab with back arrow.
 * 7. Opponent Health Cross-Link: on 49ers Matchup, clicking Opponent Health navigates directly to
 *    that opponent's `Health` tab with back arrow returning to 49ers Matchup.
 * 8. Zero console errors, zero uncaught page exceptions, zero local 404/500 network failures.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.m4a': 'audio/mp4'
};

function resolveChromeBinary() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium'
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`Chrome binary not found. Checked: ${candidates.join(', ')}`);
}

async function startStaticServer() {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    let relPath = decodeURIComponent(reqUrl.pathname || '/');
    if (relPath === '/' || relPath === '') relPath = '/index.html';
    const filePath = path.resolve(ROOT, `.${relPath}`);
    if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(filePath).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, origin: `http://127.0.0.1:${port}` };
}

async function launchChrome(startUrl) {
  const chromeBin = resolveChromeBinary();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nfl-crosslink-qa-'));
  const debugPort = 9400 + Math.floor(Math.random() * 400);
  const proc = spawn(
    chromeBin,
    [
      '--headless=new',
      `--remote-debugging-port=${debugPort}`,
      '--disable-gpu',
      '--disable-extensions',
      '--no-first-run',
      '--no-default-browser-check',
      '--mute-audio',
      `--user-data-dir=${userDataDir}`,
      startUrl
    ],
    { stdio: 'ignore' }
  );

  let target = null;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://127.0.0.1:${debugPort}/json`);
      const list = await r.json();
      target = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
      if (target) break;
    } catch {}
    await new Promise(r => setTimeout(r, 120));
  }
  if (!target) {
    proc.kill('SIGKILL');
    fs.rmSync(userDataDir, { recursive: true, force: true });
    throw new Error('Timed out connecting to Headless Chrome CDP');
  }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();
  ws.addEventListener('message', ev => {
    const msg = JSON.parse(String(ev.data || '{}'));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (msg.method && listeners.has(msg.method)) {
      for (const fn of listeners.get(msg.method)) fn(msg.params);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const on = (method, fn) => {
    if (!listeners.has(method)) listeners.set(method, []);
    listeners.get(method).push(fn);
  };
  const evalJs = async expr => {
    const res = await send('Runtime.evaluate', {
      expression: expr,
      awaitPromise: true,
      returnByValue: true
    });
    if (res?.exceptionDetails) {
      throw new Error(`Browser exception: ${res.exceptionDetails.text || JSON.stringify(res.exceptionDetails)}`);
    }
    return res?.result?.value;
  };
  const waitFor = async (expr, timeoutMs = 12000) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      try {
        if (await evalJs(`Boolean(${expr})`)) return true;
      } catch {}
      await new Promise(r => setTimeout(r, 80));
    }
    let diag = '';
    try {
      diag = JSON.stringify(
        await evalJs(`({ href: location.href, team: document.documentElement.getAttribute('data-team'), backHidden: document.getElementById('nflHubBackBtn')?.hidden, backHref: document.getElementById('nflHubBackBtn')?.getAttribute('href'), hasAppData: Boolean(window.__49ersDiagnostics?.getState()?.appData) })`)
      );
    } catch {}
    throw new Error(`Timed out waiting for: ${expr} | diag=${diag}`);
  };
  const close = () => {
    try { ws.close(); } catch {}
    try { proc.kill('SIGKILL'); } catch {}
    fs.rmSync(userDataDir, { recursive: true, force: true });
  };

  return { send, on, evalJs, waitFor, close };
}

let passed = 0;
let failed = 0;
async function step(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err?.stack || err}`);
  }
}

console.log('\n==============================================================');
console.log('  CROSS-TEAM & PLAYER DEEP-LINKING E2E QA SUITE');
console.log('==============================================================\n');

const { server, origin } = await startStaticServer();
const chrome = await launchChrome(`${origin}/?team=49ers`);
const pageErrors = [];
const failedLocalRequests = [];

try {
  await chrome.send('Page.enable');
  await chrome.send('Runtime.enable');
  await chrome.send('Network.enable');
  await chrome.send('Emulation.setDeviceMetricsOverride', {
    width: 393,
    height: 852,
    deviceScaleFactor: 2,
    mobile: true
  });

  chrome.on('Runtime.exceptionThrown', p => {
    pageErrors.push(p?.exceptionDetails?.text || 'exception');
  });
  chrome.on('Network.responseReceived', p => {
    const u = String(p?.response?.url || '');
    const st = Number(p?.response?.status || 0);
    if (u.startsWith(origin) && st >= 400 && !u.includes('/api/')) {
      failedLocalRequests.push(`${st} ${u}`);
    }
  });

  await chrome.waitFor(`Boolean(window.__49ersDiagnostics?.getState()?.appData)`);

  // 1. Playoffs Standings: 49ers Playoffs -> Seahawks Playoffs (NOT Home) with back arrow
  await step('1. Playoffs Standings: 49ers -> SEA jumps straight to Seahawks Playoffs with upper-left back arrow', async () => {
    await chrome.evalJs(`document.querySelector('[data-nav-tab="season"]').click()`);
    await chrome.waitFor(`Boolean(document.querySelector('[data-action="set-season-sub"][data-season-sub="playoffs"]'))`);
    await chrome.evalJs(`document.querySelector('[data-action="set-season-sub"][data-season-sub="playoffs"]').click()`);
    await chrome.waitFor(`Boolean(document.querySelector('tr[data-standings-team="SEA"] a.playoff-team-link[data-cross-team-link="true"]'))`);

    const sfPreCheck = await chrome.evalJs(`(() => {
      const seaA = document.querySelector('tr[data-standings-team="SEA"] a.playoff-team-link');
      const sfA = document.querySelector('tr[data-standings-team="SF"] a.playoff-team-link');
      const backBtn = document.getElementById('nflHubBackBtn');
      return {
        seaHref: seaA?.getAttribute('href') || '',
        seaTarget: seaA?.getAttribute('target'),
        sfHasAnchor: Boolean(sfA),
        backHidden: backBtn?.hidden
      };
    })()`);
    assert.ok(sfPreCheck.seaHref.includes('team=seahawks') && sfPreCheck.seaHref.includes('tab=season') && sfPreCheck.seaHref.includes('sub=playoffs') && sfPreCheck.seaHref.includes('from=49ers'), `Unexpected SEA href: ${sfPreCheck.seaHref}`);
    assert.equal(sfPreCheck.seaTarget, null, 'Cross-team link must navigate same-tab');
    assert.equal(sfPreCheck.sfHasAnchor, false, 'Own team row in Playoffs must not bounce externally');
    assert.equal(sfPreCheck.backHidden, true, 'Standalone origin site must keep back arrow hidden');

    // Click SEA link!
    await chrome.evalJs(`document.querySelector('tr[data-standings-team="SEA"] a.playoff-team-link').click()`);
    await chrome.waitFor(`document.documentElement.getAttribute('data-team') === 'seahawks' && Boolean(window.__49ersDiagnostics?.getState()?.appData)`);

    const seaLanding = await chrome.evalJs(`(() => {
      const st = window.__49ersDiagnostics.getState();
      const back = document.getElementById('nflHubBackBtn');
      const rect = back ? back.getBoundingClientRect() : { width: 0, height: 0 };
      return {
        dataTeam: document.documentElement.getAttribute('data-team'),
        activeNavTab: st.activeNavTab,
        seasonSubTab: st.seasonSubTab,
        search: window.location.search,
        backHidden: back?.hidden,
        backTarget: back?.getAttribute('data-cross-team-back'),
        backTitle: back?.getAttribute('title'),
        backHref: back?.getAttribute('href') || '',
        backW: rect.width,
        backH: rect.height,
        overflow: document.documentElement.scrollWidth - window.innerWidth
      };
    })()`);
    assert.equal(seaLanding.dataTeam, 'seahawks');
    assert.equal(seaLanding.activeNavTab, 'season', 'Must land on Season tab, NOT Home');
    assert.equal(seaLanding.seasonSubTab, 'playoffs', 'Must land directly on Seahawks Playoffs sub-tab');
    assert.ok(!seaLanding.search.includes('from='), `Ephemeral from= param should be stripped cleanly from address bar: ${seaLanding.search}`);
    assert.equal(seaLanding.backHidden, false, 'Upper-left back arrow must be visible on Seahawks');
    assert.equal(seaLanding.backTarget, '49ers');
    assert.equal(seaLanding.backTitle, 'Back to 49ers');
    assert.ok(seaLanding.backHref.includes('team=49ers') && seaLanding.backHref.includes('tab=season') && seaLanding.backHref.includes('sub=playoffs'), `Back href must return to 49ers Playoffs: ${seaLanding.backHref}`);
    assert.ok(seaLanding.backW >= 24 && seaLanding.backH >= 24, 'Back arrow must have tappable hit geometry');
    assert.ok(seaLanding.overflow <= 1, `Horizontal overflow on Seahawks Playoffs: ${seaLanding.overflow}px`);
  });

  // 2. Reload & tab-switch persistence on Seahawks
  await step('2. Switching tabs & reloading on Seahawks preserves upper-left back arrow to 49ers', async () => {
    await chrome.evalJs(`document.querySelector('[data-nav-tab="roster"]').click()`);
    await chrome.waitFor(`window.__49ersDiagnostics.getState().activeNavTab === 'roster'`);
    const stillVisible = await chrome.evalJs(`document.getElementById('nflHubBackBtn')?.hidden === false && document.getElementById('nflHubBackBtn')?.getAttribute('data-cross-team-back') === '49ers'`);
    assert.equal(stillVisible, true, 'Back arrow must remain visible while browsing tabs on Seahawks');

    await chrome.send('Page.reload');
    await chrome.waitFor(`document.documentElement.getAttribute('data-team') === 'seahawks' && Boolean(window.__49ersDiagnostics?.getState()?.appData)`);
    const afterReload = await chrome.evalJs(`({
      hidden: document.getElementById('nflHubBackBtn')?.hidden,
      backTarget: document.getElementById('nflHubBackBtn')?.getAttribute('data-cross-team-back')
    })`);
    assert.equal(afterReload.hidden, false, 'Back arrow must persist across reload via sessionStorage');
    assert.equal(afterReload.backTarget, '49ers');
  });

  // 3. Multi-hop chaining: Seahawks -> Rams STILL keeps back arrow pointing to 49ers (original site!)
  await step('3. Multi-hop jump (49ers -> Seahawks -> Rams) keeps back arrow pointing to original 49ers site', async () => {
    await chrome.waitFor(`Boolean(document.querySelector('tr[data-standings-team="LAR"] a.playoff-team-link[data-cross-team-link="true"]'))`);
    const larHref = await chrome.evalJs(`document.querySelector('tr[data-standings-team="LAR"] a.playoff-team-link')?.getAttribute('href') || ''`);
    assert.ok(larHref.includes('team=rams') && larHref.includes('from=49ers'), `Multi-hop link must propagate original from=49ers: ${larHref}`);

    await chrome.evalJs(`document.querySelector('tr[data-standings-team="LAR"] a.playoff-team-link').click()`);
    await chrome.waitFor(`document.documentElement.getAttribute('data-team') === 'rams' && Boolean(window.__49ersDiagnostics?.getState()?.appData)`);

    const ramsCheck = await chrome.evalJs(`(() => {
      const st = window.__49ersDiagnostics.getState();
      const back = document.getElementById('nflHubBackBtn');
      return {
        dataTeam: document.documentElement.getAttribute('data-team'),
        activeNavTab: st.activeNavTab,
        seasonSubTab: st.seasonSubTab,
        backHidden: back?.hidden,
        backTarget: back?.getAttribute('data-cross-team-back'),
        backTitle: back?.getAttribute('title')
      };
    })()`);
    assert.equal(ramsCheck.dataTeam, 'rams');
    assert.equal(ramsCheck.activeNavTab, 'season');
    assert.equal(ramsCheck.seasonSubTab, 'playoffs');
    assert.equal(ramsCheck.backHidden, false);
    assert.equal(ramsCheck.backTarget, '49ers', 'Back arrow on Rams must STILL return to original 49ers site');
    assert.equal(ramsCheck.backTitle, 'Back to 49ers');
  });

  // 4. Clicking Back Arrow returns directly to 49ers Playoffs and hides back arrow
  await step('4. Clicking upper-left back arrow returns straight to 49ers Playoffs with hidden back arrow', async () => {
    await chrome.evalJs(`document.getElementById('nflHubBackBtn').click()`);
    await chrome.waitFor(`document.documentElement.getAttribute('data-team') === '49ers' && Boolean(window.__49ersDiagnostics?.getState()?.appData)`);

    const backHome = await chrome.evalJs(`(() => {
      const st = window.__49ersDiagnostics.getState();
      const back = document.getElementById('nflHubBackBtn');
      return {
        dataTeam: document.documentElement.getAttribute('data-team'),
        activeNavTab: st.activeNavTab,
        seasonSubTab: st.seasonSubTab,
        backHidden: back?.hidden,
        search: window.location.search
      };
    })()`);
    assert.equal(backHome.dataTeam, '49ers');
    assert.equal(backHome.activeNavTab, 'season');
    assert.equal(backHome.seasonSubTab, 'playoffs');
    assert.equal(backHome.backHidden, true, 'Returning to original standalone team site must hide back arrow');
    assert.ok(!backHome.search.includes('cross_back='), 'cross_back param must be cleaned from URL');
  });

  // 5. Player Cross-Link: Trade Target player -> target team app with Player Dossier Sheet auto-opened on Contract tab!
  await step('5. Trade Target player click deep-links directly to player Contract Dossier on target team app + back arrow', async () => {
    await chrome.evalJs(`document.querySelector('[data-action="set-season-sub"][data-season-sub="trade"]').click()`);
    await chrome.waitFor(`Boolean(document.querySelector('#mainView a[data-cross-team-link="true"][href*="ptab=contract"]'))`);

    const targetInfo = await chrome.evalJs(`(() => {
      const a = document.querySelector('#mainView a[data-cross-team-link="true"][href*="ptab=contract"]');
      return {
        href: a?.getAttribute('href') || '',
        targetSlug: a?.getAttribute('data-cross-team-target') || '',
        text: (a?.textContent || '').trim()
      };
    })()`);
    assert.ok(targetInfo.targetSlug && targetInfo.targetSlug !== '49ers', `Expected non-49ers trade target: ${JSON.stringify(targetInfo)}`);
    assert.ok(targetInfo.href.includes('player=') && targetInfo.href.includes('ptab=contract') && targetInfo.href.includes('from=49ers'), `Unexpected trade target href: ${targetInfo.href}`);

    await chrome.evalJs(`document.querySelector('#mainView a[data-cross-team-link="true"][href*="ptab=contract"]').click()`);
    await chrome.waitFor(`document.documentElement.getAttribute('data-team') === ${JSON.stringify(targetInfo.targetSlug)} && Boolean(window.__49ersDiagnostics?.getState()?.appData)`);

    const playerLanding = await chrome.evalJs(`(() => {
      const st = window.__49ersDiagnostics.getState();
      const backdrop = document.getElementById('bottomSheetBackdrop');
      const title = document.getElementById('sheetTitle')?.textContent?.trim() || '';
      const back = document.getElementById('nflHubBackBtn');
      return {
        dataTeam: document.documentElement.getAttribute('data-team'),
        sheetOpen: Boolean(backdrop && !backdrop.hidden),
        sheetMode: st.sheetMode,
        sheetPlayerTab: st.sheetPlayerTab,
        sheetTitle: title,
        backHidden: back?.hidden,
        backTarget: back?.getAttribute('data-cross-team-back'),
        backHref: back?.getAttribute('href') || ''
      };
    })()`);
    assert.equal(playerLanding.dataTeam, targetInfo.targetSlug);
    assert.equal(playerLanding.sheetOpen, true, `Target player dossier sheet must auto-open: ${JSON.stringify(playerLanding)}`);
    assert.equal(playerLanding.sheetMode, 'player');
    assert.equal(playerLanding.sheetPlayerTab, 'contract', 'Trade target player must open directly on Contract tab');
    assert.equal(playerLanding.backHidden, false);
    assert.equal(playerLanding.backTarget, '49ers');
    assert.ok(playerLanding.backHref.includes('sub=trade'), `Back arrow must return to 49ers Trade Window: ${playerLanding.backHref}`);

    // Close sheet & click back arrow -> returns to 49ers Trade Window
    await chrome.evalJs(`document.getElementById('closeSheetBtn')?.click()`);
    await chrome.evalJs(`document.getElementById('nflHubBackBtn').click()`);
    await chrome.waitFor(`document.documentElement.getAttribute('data-team') === '49ers' && Boolean(window.__49ersDiagnostics?.getState()?.appData)`);
    const backTrade = await chrome.evalJs(`({ tab: window.__49ersDiagnostics.getState().activeNavTab, sub: window.__49ersDiagnostics.getState().seasonSubTab, backHidden: document.getElementById('nflHubBackBtn')?.hidden })`);
    assert.equal(backTrade.tab, 'season');
    assert.equal(backTrade.sub, 'trade');
    assert.equal(backTrade.backHidden, true);
  });

  // 6. 32-Team Stat Leaderboard Modal -> target team Stats tab + back arrow
  await step('6. 32-Team Stat Leaderboard modal team click deep-links directly to target team Stats tab + back arrow', async () => {
    await chrome.evalJs(`document.querySelector('[data-action="set-season-sub"][data-season-sub="stats"]').click()`);
    await chrome.waitFor(`Boolean(document.querySelector('[data-action="open-stat-rank-modal"]'))`);
    await chrome.evalJs(`document.querySelector('[data-action="open-stat-rank-modal"]').click()`);
    await chrome.waitFor(`!document.getElementById('statRankModalBackdrop').hidden && Boolean(document.querySelector('#rankModalBody a[data-cross-team-link="true"]'))`);

    const rankTeamLink = await chrome.evalJs(`(() => {
      const a = document.querySelector('#rankModalBody a[data-cross-team-link="true"]');
      const sfRowHasAnchor = Boolean(document.querySelector('#rankModalBody [data-rank-team="SF"] a'));
      return {
        href: a?.getAttribute('href') || '',
        slug: a?.getAttribute('data-cross-team-target') || '',
        sfRowHasAnchor
      };
    })()`);
    assert.equal(rankTeamLink.sfRowHasAnchor, false, 'Own team row in 32-Team Stat Leaderboard must not link externally');
    assert.ok(rankTeamLink.href.includes('tab=season') && rankTeamLink.href.includes('sub=stats') && rankTeamLink.href.includes('from=49ers'), `Unexpected stat modal link: ${rankTeamLink.href}`);

    await chrome.evalJs(`document.querySelector('#rankModalBody a[data-cross-team-link="true"]').click()`);
    await chrome.waitFor(`document.documentElement.getAttribute('data-team') === ${JSON.stringify(rankTeamLink.slug)} && Boolean(window.__49ersDiagnostics?.getState()?.appData)`);

    const statsLanding = await chrome.evalJs(`({
      dataTeam: document.documentElement.getAttribute('data-team'),
      tab: window.__49ersDiagnostics.getState().activeNavTab,
      sub: window.__49ersDiagnostics.getState().seasonSubTab,
      backHidden: document.getElementById('nflHubBackBtn')?.hidden,
      backTarget: document.getElementById('nflHubBackBtn')?.getAttribute('data-cross-team-back')
    })`);
    assert.equal(statsLanding.dataTeam, rankTeamLink.slug);
    assert.equal(statsLanding.tab, 'season');
    assert.equal(statsLanding.sub, 'stats');
    assert.equal(statsLanding.backHidden, false);
    assert.equal(statsLanding.backTarget, '49ers');

    // Return to 49ers Stats
    await chrome.evalJs(`document.getElementById('nflHubBackBtn').click()`);
    await chrome.waitFor(`document.documentElement.getAttribute('data-team') === '49ers' && Boolean(window.__49ersDiagnostics?.getState()?.appData)`);
  });

  // 7. Matchup Opponent Health link -> Opponent Health tab + back arrow
  await step('7. Matchup Opponent Health click deep-links directly to opponent Health tab + back arrow', async () => {
    await chrome.evalJs(`document.querySelector('[data-action="set-season-sub"][data-season-sub="matchup"]').click()`);
    await chrome.waitFor(`Boolean(document.querySelector('#opponentHealthSection a[data-cross-team-link="true"][href*="sub=health"]'))`);
    const oppHealthLink = await chrome.evalJs(`(() => {
      const a = document.querySelector('#opponentHealthSection a[data-cross-team-link="true"][href*="sub=health"]');
      return { href: a?.getAttribute('href') || '', slug: a?.getAttribute('data-cross-team-target') || '' };
    })()`);
    assert.ok(oppHealthLink.slug && oppHealthLink.slug !== '49ers');
    await chrome.evalJs(`document.querySelector('#opponentHealthSection a[data-cross-team-link="true"][href*="sub=health"]').click()`);
    await chrome.waitFor(`document.documentElement.getAttribute('data-team') === ${JSON.stringify(oppHealthLink.slug)} && Boolean(window.__49ersDiagnostics?.getState()?.appData)`);

    const oppHealthLanding = await chrome.evalJs(`({
      dataTeam: document.documentElement.getAttribute('data-team'),
      tab: window.__49ersDiagnostics.getState().activeNavTab,
      sub: window.__49ersDiagnostics.getState().seasonSubTab,
      backHidden: document.getElementById('nflHubBackBtn')?.hidden,
      backTarget: document.getElementById('nflHubBackBtn')?.getAttribute('data-cross-team-back'),
      backHref: document.getElementById('nflHubBackBtn')?.getAttribute('href') || ''
    })`);
    assert.equal(oppHealthLanding.dataTeam, oppHealthLink.slug);
    assert.equal(oppHealthLanding.tab, 'season');
    assert.equal(oppHealthLanding.sub, 'health');
    assert.equal(oppHealthLanding.backHidden, false);
    assert.equal(oppHealthLanding.backTarget, '49ers');
    assert.ok(oppHealthLanding.backHref.includes('sub=matchup'));
  });

  // 8. Full-site scrub: zero bare home-page cross-links, zero ESPN other-team links & SW/app/index.html version parity
  await step('8. Full-site scrub (49ers + Bears): zero bare home-page cross-links, zero other-team ESPN links & SW/app/index.html version parity', async () => {
    const idxHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
    const idxV = idxHtml.match(/\.\/src\/app\.js\?v=(\d+)/)?.[1] || '';
    const idxCssV = idxHtml.match(/\.\/src\/styles\.css\?v=(\d+)/)?.[1] || '';
    const swV = swSrc.match(/APP_ASSET_VERSION\s*=\s*'(\d+)'/)?.[1] || '';
    const swCssV = swSrc.match(/STYLES_ASSET_VERSION\s*=\s*'(\d+)'/)?.[1] || '';
    const appV = appSrc.match(/RUNNING_APP_ASSET_VERSION\s*=\s*'(\d+)'/)?.[1] || '';
    assert.ok(idxV && swV && idxV === swV, `sw.js APP_ASSET_VERSION (${swV}) must match index.html app.js?v=${idxV}`);
    assert.ok(idxCssV && swCssV && idxCssV === swCssV, `sw.js STYLES_ASSET_VERSION (${swCssV}) must match index.html styles.css?v=${idxCssV}`);
    assert.ok(appV && appV === idxV, `src/app.js RUNNING_APP_ASSET_VERSION (${appV}) must match index.html app.js?v=${idxV}`);
    assert.ok(swSrc.includes('bypassStaleSrcCache'), 'sw.js must bypass stale /src/* cache when a newer app.js?v= or styles.css?v= arrives');

    // Navigate back to 49ers and scrub Home, Matchup, Playoffs, Trade, Schedule, Stats + 32-team Modal, Moves & Cap
    await chrome.evalJs(`document.getElementById('nflHubBackBtn')?.click()`);
    await chrome.waitFor(`document.documentElement.getAttribute('data-team') === '49ers' && Boolean(window.__49ersDiagnostics?.getState()?.appData)`);

    const runTeamFullScrub = async (teamSlug, espnSelfSlug) =>
      chrome.evalJs(`(async () => {
        const sleep = ms => new Promise(r => setTimeout(r, ms));
        const badBareHome = [];
        const badEspnTeamLinks = [];
        let totalCrossLinks = 0;
        let playoffRootingCrossLinks = 0;

        const scan = view => {
          for (const a of document.querySelectorAll('#mainView a[href], #rankModalBody a[href], #bottomSheetBackdrop:not([hidden]) a[href]')) {
            const href = a.getAttribute('href') || '';
            if (a.getAttribute('data-cross-team-link') === 'true') {
              totalCrossLinks += 1;
              const hasSubTarget = /(?:[?&])(tab|sub|player)=/i.test(href);
              if (!hasSubTarget) badBareHome.push({ view, href, text: (a.textContent || '').trim().slice(0, 40) });
              if (view === 'season:playoffs' && a.closest('#playoffRootingCard')) {
                playoffRootingCrossLinks += 1;
              }
            }
            if (/espn\\.com\\/nfl\\/team\\/_\\/name\\//i.test(href)) {
              // No team cell in Standings/Playoffs/Stats/Matchup/Home/Schedule/Trade/Roster/Cap should link to ESPN team homepages
              badEspnTeamLinks.push({ view, href, text: (a.textContent || '').trim().slice(0, 40) });
            }
          }
        };

        document.querySelector('[data-nav-tab="home"]')?.click();
        await sleep(60);
        scan('home');

        document.querySelector('[data-nav-tab="season"]')?.click();
        await sleep(60);
        for (const sub of ['matchup', 'playoffs', 'trade', 'schedule', 'stats']) {
          document.querySelector('[data-action="set-season-sub"][data-season-sub="' + sub + '"]')?.click();
          await sleep(60);
          scan('season:' + sub);
          if (sub === 'stats') {
            document.querySelector('[data-action="open-stat-rank-modal"]')?.click();
            await sleep(50);
            scan('season:stats:modal');
            document.getElementById('closeRankModalBtn')?.click();
            await sleep(30);
          }
        }

        document.querySelector('[data-nav-tab="roster"]')?.click();
        await sleep(60);
        for (const rsub of ['moves', 'cap']) {
          document.querySelector('[data-action="set-roster-sub"][data-roster-sub="' + rsub + '"]')?.click();
          await sleep(50);
          scan('roster:' + rsub);
        }

        return { teamSlug: ${JSON.stringify(teamSlug)}, totalCrossLinks, playoffRootingCrossLinks, badBareHome, badEspnTeamLinks };
      })()`);

    const sfScrub = await runTeamFullScrub('49ers', 'sf');
    assert.ok(sfScrub.totalCrossLinks >= 45, `49ers: Expected >=45 deep cross-team links across site, got ${sfScrub.totalCrossLinks}`);
    assert.ok(sfScrub.playoffRootingCrossLinks >= 1, '49ers: Rooting Guide must cross-link non-active teams to Playoffs');
    assert.deepEqual(sfScrub.badBareHome, [], `49ers: Found bare home-page cross-links: ${JSON.stringify(sfScrub.badBareHome)}`);
    assert.deepEqual(sfScrub.badEspnTeamLinks, [], `49ers: Found ESPN team links: ${JSON.stringify(sfScrub.badEspnTeamLinks)}`);

    // Also run the exact same scrub on Bears (`bears.joshal.com` / `?team=bears`) verifying CHI has zero ESPN links in Standings & Playoff Picture!
    await chrome.send('Page.navigate', { url: `${origin}/?team=bears&tab=season&sub=playoffs` });
    await chrome.waitFor(`document.documentElement.getAttribute('data-team') === 'bears' && Boolean(document.querySelector('tr[data-standings-team="SF"] a.playoff-team-link[data-cross-team-link="true"]'))`);
    const bearsPlayoffCheck = await chrome.evalJs(`(() => {
      const chiLink = document.querySelector('tr[data-standings-team="CHI"] a.playoff-team-link');
      const sfLink = document.querySelector('tr[data-standings-team="SF"] a.playoff-team-link');
      return {
        chiIsLink: Boolean(chiLink),
        sfHref: sfLink?.getAttribute('href') || '',
        sfTarget: sfLink?.getAttribute('data-cross-team-target') || ''
      };
    })()`);
    assert.equal(bearsPlayoffCheck.chiIsLink, false, 'Bears Playoffs: active team CHI must NOT be a link (neither ESPN nor self)');
    assert.equal(bearsPlayoffCheck.sfTarget, '49ers', 'Bears Playoffs: SF row must cross-link to 49ers');
    assert.ok(bearsPlayoffCheck.sfHref.includes('team=49ers') && bearsPlayoffCheck.sfHref.includes('sub=playoffs'));

    const bearsScrub = await runTeamFullScrub('bears', 'chi');
    assert.ok(bearsScrub.totalCrossLinks >= 45, `Bears: Expected >=45 deep cross-team links across site, got ${bearsScrub.totalCrossLinks}`);
    assert.ok(bearsScrub.playoffRootingCrossLinks >= 1, 'Bears: Rooting Guide must cross-link non-active teams to Playoffs');
    assert.deepEqual(bearsScrub.badBareHome, [], `Bears: Found bare home-page cross-links: ${JSON.stringify(bearsScrub.badBareHome)}`);
    assert.deepEqual(bearsScrub.badEspnTeamLinks, [], `Bears: Found ESPN team links: ${JSON.stringify(bearsScrub.badEspnTeamLinks)}`);
  });

  // 9. Zero runtime/network errors
  await step('9. Zero uncaught page errors and zero local HTTP 404/500 errors across entire multi-hop E2E journey', async () => {
    assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join(' | ')}`);
    assert.equal(failedLocalRequests.length, 0, `Failed local requests: ${failedLocalRequests.join(' | ')}`);
  });
} finally {
  chrome.close();
  server.close();
}

console.log(`\n==============================================================`);
console.log(`CROSS-LINKING E2E QA SUMMARY: ${passed} Passed, ${failed} Failed`);
console.log(`==============================================================\n`);
if (failed > 0) process.exit(1);
