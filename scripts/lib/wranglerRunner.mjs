#!/usr/bin/env node
/**
 * Ephemeral, Zero-Residue Wrangler Runner (`scripts/lib/wranglerRunner.mjs`).
 *
 * Why this exists:
 *  1. Running raw `npx --yes wrangler@4` leaves an unmanaged `node_modules` tree permanently on disk
 *     under `~/.npm/_npx/<hash>`.
 *  2. Registries with a stale `dist-tags.latest` (e.g. `4.23.0`) cause `npx wrangler@4` to install
 *     an outdated Wrangler/Miniflare chain carrying vulnerable `sharp@0.33.5` (GHSA-rgj7-g3m4-5g8c),
 *     repeatedly re-triggering endpoint security scanner alerts.
 *  3. Even an up-to-date persistent install eventually goes stale as future advisories drop.
 *
 * How this works:
 *  - Queries the configured npm registry for all published `wrangler` versions and selects the
 *    highest stable `4.x.y` release >= `MIN_SAFE_WRANGLER_VERSION` (bypassing any stale `latest` tag).
 *  - Installs `wrangler@<resolved>` into an ephemeral temp directory under `os.tmpdir()`
 *    (reusing `~/.npm/_cacache` tarballs for speed without ever touching `~/.npm/_npx`).
 *  - Verifies that any transitive `sharp` package meets `MIN_SAFE_SHARP_VERSION` (`>= 0.35.4`).
 *  - Always removes the ephemeral directory on normal exit, errors, `SIGINT`, and `SIGTERM`,
 *    and sweeps any stale `wrangler` or empty directories from `~/.npm/_npx`.
 *
 * CLI usage:
 *   node scripts/lib/wranglerRunner.mjs <wrangler-args...>
 *   npm run wrangler -- whoami
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const MIN_SAFE_WRANGLER_VERSION = '4.163.0';
export const MIN_SAFE_SHARP_VERSION = '0.35.4';
export const TARGET_WRANGLER_MAJOR = 4;

const STABLE_SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;

export function parseStableSemver(version) {
  const m = STABLE_SEMVER_RE.exec(String(version || '').trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function compareSemver(a, b) {
  const pa = parseStableSemver(a);
  const pb = parseStableSemver(b);
  if (!pa || !pb) {
    throw new Error(`Invalid stable semver comparison: "${a}" vs "${b}"`);
  }
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

/**
 * Picks the highest stable version in `versionsList` matching `major` and `>= minVersion`.
 * Ignores prereleases (`-beta`, `-rc`, `0.0.0-...`) and ignores stale `latest` dist-tags.
 */
export function pickLatestSafeWranglerVersion(
  versionsList,
  { minVersion = MIN_SAFE_WRANGLER_VERSION, major = TARGET_WRANGLER_MAJOR } = {}
) {
  const list = Array.isArray(versionsList) ? versionsList : typeof versionsList === 'string' ? [versionsList] : [];
  const candidates = [];
  for (const raw of list) {
    const parsed = parseStableSemver(raw);
    if (!parsed) continue;
    if (major != null && parsed[0] !== major) continue;
    if (compareSemver(raw, minVersion) < 0) continue;
    candidates.push(String(raw).trim());
  }
  if (!candidates.length) return null;
  candidates.sort((x, y) => compareSemver(y, x));
  return candidates[0];
}

export function buildWranglerEnv(extraEnv = {}) {
  const macCa =
    process.platform === 'darwin' && !process.env.NODE_EXTRA_CA_CERTS && fs.existsSync('/etc/ssl/cert.pem')
      ? { NODE_EXTRA_CA_CERTS: '/etc/ssl/cert.pem' }
      : {};
  return {
    ...process.env,
    ...macCa,
    ...extraEnv
  };
}

/**
 * Queries the active npm registry for all `wrangler` versions and returns the highest safe stable
 * version (`>= MIN_SAFE_WRANGLER_VERSION`). Falls back to `^${MIN_SAFE_WRANGLER_VERSION}` (which
 * cannot match a stale `latest` dist-tag like `4.23.0`) if metadata lookup is unavailable.
 */
export function resolveLatestSafeWranglerSpec({ env = buildWranglerEnv(), timeoutMs = 15000 } = {}) {
  try {
    const res = spawnSync('npm', ['view', 'wrangler', 'versions', '--json'], {
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: timeoutMs
    });
    if (res.status === 0 && res.stdout) {
      const parsed = JSON.parse(res.stdout.trim());
      const best = pickLatestSafeWranglerVersion(parsed);
      if (best) return { version: best, spec: `wrangler@${best}` };
    }
  } catch {
    // Fall through to safe caret floor below.
  }
  return {
    version: null,
    spec: `wrangler@^${MIN_SAFE_WRANGLER_VERSION}`
  };
}

/**
 * Verifies installed `wrangler` and transitive `sharp` versions inside an ephemeral install directory.
 */
export function verifyInstalledPackages(installDir) {
  const wranglerPkgPath = path.join(installDir, 'node_modules', 'wrangler', 'package.json');
  if (!fs.existsSync(wranglerPkgPath)) {
    throw new Error(`Ephemeral wrangler install missing ${wranglerPkgPath}`);
  }
  const wranglerPkg = JSON.parse(fs.readFileSync(wranglerPkgPath, 'utf8'));
  const wranglerVersion = String(wranglerPkg.version || '').trim();
  if (!parseStableSemver(wranglerVersion) || compareSemver(wranglerVersion, MIN_SAFE_WRANGLER_VERSION) < 0) {
    throw new Error(
      `Refusing to execute outdated wrangler@${wranglerVersion || 'unknown'} (minimum safe version: ${MIN_SAFE_WRANGLER_VERSION}).`
    );
  }

  // Check both hoisted and nested sharp installations inside the ephemeral tree.
  const sharpLocations = [
    path.join(installDir, 'node_modules', 'sharp', 'package.json'),
    path.join(installDir, 'node_modules', 'miniflare', 'node_modules', 'sharp', 'package.json')
  ];
  let sharpVersion = null;
  for (const sharpPkgPath of sharpLocations) {
    if (!fs.existsSync(sharpPkgPath)) continue;
    const sharpPkg = JSON.parse(fs.readFileSync(sharpPkgPath, 'utf8'));
    const ver = String(sharpPkg.version || '').trim();
    sharpVersion = ver;
    if (!parseStableSemver(ver) || compareSemver(ver, MIN_SAFE_SHARP_VERSION) < 0) {
      throw new Error(
        `Refusing to execute wrangler@${wranglerVersion} with vulnerable sharp@${ver || 'unknown'} ` +
          `(requires sharp >= ${MIN_SAFE_SHARP_VERSION} for GHSA-rgj7-g3m4-5g8c).`
      );
    }
  }

  return { wranglerVersion, sharpVersion };
}

/**
 * Sweeps stale `wrangler` entries (and empty orphaned subdirectories) from `~/.npm/_npx`
 * without disturbing unrelated active npx packages.
 */
export function sweepStaleWranglerNpxCaches(npxDir = path.join(os.homedir(), '.npm', '_npx')) {
  const removed = [];
  if (!npxDir || !fs.existsSync(npxDir)) return removed;

  let entries;
  try {
    entries = fs.readdirSync(npxDir, { withFileTypes: true });
  } catch {
    return removed;
  }

  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const subDir = path.join(npxDir, ent.name);
    const pkgPath = path.join(subDir, 'package.json');
    let shouldRemove = false;

    if (!fs.existsSync(pkgPath)) {
      try {
        const children = fs.readdirSync(subDir);
        if (children.length === 0) shouldRemove = true;
      } catch {
        // Ignore unreadable subdirs.
      }
    } else {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        const deps = pkg?.dependencies || {};
        const npxPkgs = Array.isArray(pkg?._npx?.packages) ? pkg._npx.packages : [];
        const hasWrangler =
          Boolean(deps.wrangler) ||
          npxPkgs.some(p => /^wrangler(?:@|$)/.test(String(p || '').trim()));
        if (hasWrangler) shouldRemove = true;
      } catch {
        // Ignore malformed package.json from unrelated tools.
      }
    }

    if (shouldRemove) {
      try {
        fs.rmSync(subDir, { recursive: true, force: true });
        removed.push(subDir);
      } catch {
        // Best-effort cleanup.
      }
    }
  }

  // If `~/.npm/_npx` is now completely empty, remove the empty directory too.
  try {
    if (fs.existsSync(npxDir) && fs.readdirSync(npxDir).length === 0) {
      fs.rmdirSync(npxDir);
    }
  } catch {
    // Ignore if non-empty or concurrently modified.
  }

  return removed;
}

/**
 * Creates a self-cleaning ephemeral Wrangler session.
 * Always call `session.cleanup()` (or prefer `withWranglerSession(fn)`).
 */
export function createWranglerSession({ env = buildWranglerEnv(), quiet = false } = {}) {
  // Respect an explicit caller-supplied binary override (for specialized environments/tests).
  const explicitBin = String(process.env.WRANGLER_BIN || '').trim();
  if (explicitBin && fs.existsSync(explicitBin)) {
    return {
      binPath: explicitBin,
      tmpDir: null,
      wranglerVersion: null,
      sharpVersion: null,
      run(args, opts = {}) {
        return spawnSync(explicitBin, args, {
          cwd: opts.cwd || process.cwd(),
          env: buildWranglerEnv(opts.env),
          stdio: opts.capture ? ['pipe', 'pipe', 'pipe'] : opts.inherit === false ? ['pipe', 'pipe', 'pipe'] : 'inherit',
          input: opts.input,
          encoding: 'utf8'
        });
      },
      cleanup() {
        sweepStaleWranglerNpxCaches();
      }
    };
  }

  const resolved = resolveLatestSafeWranglerSpec({ env });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nfl-wrangler-'));
  let cleaned = false;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    process.off('exit', onExit);
    process.off('SIGINT', onSigInt);
    process.off('SIGTERM', onSigTerm);
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup.
    }
    sweepStaleWranglerNpxCaches();
  };

  const onExit = () => cleanup();
  const onSigInt = () => {
    cleanup();
    process.exit(130);
  };
  const onSigTerm = () => {
    cleanup();
    process.exit(143);
  };

  process.on('exit', onExit);
  process.on('SIGINT', onSigInt);
  process.on('SIGTERM', onSigTerm);

  try {
    if (!quiet) {
      console.log(`  [wrangler] Installing ephemeral ${resolved.spec} (zero ~/.npm/_npx residue)...`);
    }
    const installRes = spawnSync(
      'npm',
      [
        'install',
        '--no-save',
        '--no-audit',
        '--no-fund',
        '--ignore-scripts',
        '--loglevel=error',
        '--prefix',
        tmpDir,
        resolved.spec
      ],
      {
        env,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe']
      }
    );
    if (installRes.status !== 0) {
      const detail = [installRes.stdout, installRes.stderr].filter(Boolean).join('\n').trim();
      throw new Error(`Failed to install ephemeral ${resolved.spec} (exit ${installRes.status}):\n${detail}`);
    }

    const { wranglerVersion, sharpVersion } = verifyInstalledPackages(tmpDir);
    const binName = process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler';
    const binPath = path.join(tmpDir, 'node_modules', '.bin', binName);
    if (!fs.existsSync(binPath)) {
      throw new Error(`Ephemeral wrangler binary not found at ${binPath}`);
    }

    if (!quiet) {
      const sharpNote = sharpVersion ? `, sharp@${sharpVersion}` : '';
      console.log(`  [wrangler] Ready: wrangler@${wranglerVersion}${sharpNote} (auto-cleaned on exit).`);
    }

    return {
      binPath,
      tmpDir,
      wranglerVersion,
      sharpVersion,
      run(args, opts = {}) {
        const stdio = opts.capture
          ? ['pipe', 'pipe', 'pipe']
          : opts.inherit === false
            ? ['pipe', 'pipe', 'pipe']
            : 'inherit';
        return spawnSync(binPath, args, {
          cwd: opts.cwd || process.cwd(),
          env: buildWranglerEnv(opts.env),
          stdio,
          input: opts.input,
          encoding: 'utf8'
        });
      },
      cleanup
    };
  } catch (err) {
    cleanup();
    throw err;
  }
}

/**
 * Executes `fn(session)` with a single ephemeral Wrangler install and guarantees
 * zero leftover `node_modules` or `~/.npm/_npx` cache directories afterward.
 */
export async function withWranglerSession(fn, opts = {}) {
  const session = createWranglerSession(opts);
  try {
    return await fn(session);
  } finally {
    session.cleanup();
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('Usage: node scripts/lib/wranglerRunner.mjs <wrangler-args...>');
    process.exit(1);
  }
  withWranglerSession(session => {
    const res = session.run(args, { inherit: true });
    process.exitCode = res.status ?? 1;
  }).catch(err => {
    console.error(err?.message || err);
    process.exit(1);
  });
}
