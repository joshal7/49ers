#!/usr/bin/env node
/**
 * Wrangler & Tooling Security Hygiene QA Suite (`tests/wrangler-security-qa.mjs`).
 *
 * Prevents recurrence of endpoint vulnerability alerts (e.g. GHSA-rgj7-g3m4-5g8c in `sharp`)
 * by enforcing:
 *  1. Safe semver resolution (bypassing stale registry `latest` tags like `4.23.0`).
 *  2. Hard version floors (`wrangler >= 4.163.0`, `sharp >= 0.35.4`) on both hoisted and nested trees.
 *  3. Surgical cleanup of stale `wrangler` & empty entries in `~/.npm/_npx`.
 *  4. Repo-wide ban on raw `npx wrangler` invocations in deploy scripts, CI templates, and docs.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MIN_SAFE_SHARP_VERSION,
  MIN_SAFE_WRANGLER_VERSION,
  compareSemver,
  parseStableSemver,
  pickLatestSafeWranglerVersion,
  sweepStaleWranglerNpxCaches,
  verifyInstalledPackages
} from '../scripts/lib/wranglerRunner.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log('\n[QA] Wrangler Security & Zero-Residue Tooling Suite');

check('parseStableSemver & compareSemver handle multi-digit versions and reject prereleases', () => {
  assert.deepEqual(parseStableSemver('4.163.0'), [4, 163, 0]);
  assert.equal(parseStableSemver('4.163.0-beta.1'), null);
  assert.equal(parseStableSemver('0.0.0-abc123'), null);
  assert.equal(parseStableSemver('latest'), null);
  assert.ok(compareSemver('4.163.0', '4.23.0') > 0);
  assert.ok(compareSemver('4.23.0', '4.9.0') > 0);
  assert.equal(compareSemver('0.35.4', '0.35.4'), 0);
  assert.ok(compareSemver('0.35.5', '0.35.4') > 0);
  assert.ok(compareSemver('0.33.5', '0.35.4') < 0);
});

check('pickLatestSafeWranglerVersion ignores stale latest/4.23.0, prereleases, and major v5', () => {
  const best = pickLatestSafeWranglerVersion([
    '0.0.0-79593e603',
    '3.114.7',
    '4.23.0',
    '4.162.9',
    '4.163.0',
    '4.164.0-rc.0',
    '4.170.2',
    '5.0.0'
  ]);
  assert.equal(best, '4.170.2');

  // If registry only had vulnerable/older releases, returns null rather than downgrading.
  assert.equal(pickLatestSafeWranglerVersion(['4.23.0', '4.100.0', '4.162.0']), null);
  assert.equal(pickLatestSafeWranglerVersion('4.163.0'), '4.163.0');
});

check('verifyInstalledPackages enforces safe wrangler & sharp floors (hoisted + nested)', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-wrangler-verify-'));
  try {
    const writePkg = (relPath, version) => {
      const full = path.join(scratch, relPath);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, JSON.stringify({ name: path.basename(path.dirname(full)), version }));
    };

    // Valid safe versions
    writePkg('ok/node_modules/wrangler/package.json', MIN_SAFE_WRANGLER_VERSION);
    writePkg('ok/node_modules/sharp/package.json', '0.35.5');
    const okRes = verifyInstalledPackages(path.join(scratch, 'ok'));
    assert.equal(okRes.wranglerVersion, MIN_SAFE_WRANGLER_VERSION);
    assert.equal(okRes.sharpVersion, '0.35.5');

    // Valid future wrangler with sharp completely removed
    writePkg('no-sharp/node_modules/wrangler/package.json', '4.200.0');
    const noSharpRes = verifyInstalledPackages(path.join(scratch, 'no-sharp'));
    assert.equal(noSharpRes.wranglerVersion, '4.200.0');
    assert.equal(noSharpRes.sharpVersion, null);

    // Rejects outdated wrangler@4.23.0
    writePkg('old-wrangler/node_modules/wrangler/package.json', '4.23.0');
    assert.throws(() => verifyInstalledPackages(path.join(scratch, 'old-wrangler')), /outdated wrangler@4\.23\.0/i);

    // Rejects vulnerable hoisted sharp@0.33.5 (GHSA-rgj7-g3m4-5g8c)
    writePkg('bad-sharp/node_modules/wrangler/package.json', MIN_SAFE_WRANGLER_VERSION);
    writePkg('bad-sharp/node_modules/sharp/package.json', '0.33.5');
    assert.throws(() => verifyInstalledPackages(path.join(scratch, 'bad-sharp')), /vulnerable sharp@0\.33\.5/i);

    // Rejects vulnerable sharp@0.35.3 nested under miniflare
    writePkg('bad-nested/node_modules/wrangler/package.json', MIN_SAFE_WRANGLER_VERSION);
    writePkg('bad-nested/node_modules/miniflare/node_modules/sharp/package.json', '0.35.3');
    assert.throws(
      () => verifyInstalledPackages(path.join(scratch, 'bad-nested')),
      new RegExp(`requires sharp >= ${MIN_SAFE_SHARP_VERSION.replace(/\./g, '\\.')}`)
    );
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

check('sweepStaleWranglerNpxCaches removes wrangler & empty dirs while preserving unrelated tools', () => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-npx-sweep-'));
  try {
    const mockNpx = path.join(scratch, '_npx');
    const wranglerDepDir = path.join(mockNpx, 'c943b712072b77c4');
    const wranglerNpxDir = path.join(mockNpx, 'deadbeef12345678');
    const emptyDir = path.join(mockNpx, 'aab42732f01924e5');
    const unrelatedDir = path.join(mockNpx, 'keepme9876543210');

    fs.mkdirSync(wranglerDepDir, { recursive: true });
    fs.writeFileSync(path.join(wranglerDepDir, 'package.json'), JSON.stringify({ dependencies: { wrangler: '^4.23.0' } }));

    fs.mkdirSync(wranglerNpxDir, { recursive: true });
    fs.writeFileSync(
      path.join(wranglerNpxDir, 'package.json'),
      JSON.stringify({ _npx: { packages: ['wrangler@4'] } })
    );

    fs.mkdirSync(emptyDir, { recursive: true });

    fs.mkdirSync(unrelatedDir, { recursive: true });
    fs.writeFileSync(path.join(unrelatedDir, 'package.json'), JSON.stringify({ dependencies: { cowsay: '^1.0.0' } }));

    const removed = sweepStaleWranglerNpxCaches(mockNpx);
    assert.equal(removed.length, 3);
    assert.equal(fs.existsSync(wranglerDepDir), false);
    assert.equal(fs.existsSync(wranglerNpxDir), false);
    assert.equal(fs.existsSync(emptyDir), false);
    assert.equal(fs.existsSync(unrelatedDir), true);

    // If all remaining dirs are removed, parent _npx dir is removed too.
    fs.rmSync(unrelatedDir, { recursive: true, force: true });
    sweepStaleWranglerNpxCaches(mockNpx);
    assert.equal(fs.existsSync(mockNpx), false);
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
});

check('deploy scripts, CI templates, and docs never invoke raw `npx wrangler`', () => {
  const checkedFiles = [
    'scripts/deploy-nfl-teams.mjs',
    'scripts/deploy-nfl-portal.mjs',
    'scripts/ci/refresh-all-teams.yml',
    'README.md',
    'worker/wrangler.toml',
    'package.json'
  ];
  const rawNpxWranglerRe = /\bnpx\b[^\n]*\bwrangler\b/i;

  for (const rel of checkedFiles) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(
      rawNpxWranglerRe.test(content),
      false,
      `${rel} must not invoke raw "npx wrangler" (use scripts/lib/wranglerRunner.mjs or "npm run wrangler -- ...")`
    );
  }

  for (const deployScript of ['scripts/deploy-nfl-teams.mjs', 'scripts/deploy-nfl-portal.mjs']) {
    const content = fs.readFileSync(path.join(ROOT, deployScript), 'utf8');
    assert.ok(
      content.includes("from './lib/wranglerRunner.mjs'") && content.includes('withWranglerSession'),
      `${deployScript} must delegate Wrangler execution to withWranglerSession`
    );
  }

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(pkg.scripts?.wrangler?.includes('scripts/lib/wranglerRunner.mjs'), 'package.json must expose npm run wrangler');
  assert.ok(pkg.scripts?.['test:security']?.includes('wrangler-security-qa.mjs'), 'package.json must expose test:security');
  assert.ok(pkg.scripts?.['test:all']?.includes('test:security'), 'package.json test:all must include test:security');
});

console.log(`\nPASS: ${passed}/${passed} Wrangler security & zero-residue QA checks passed.\n`);
