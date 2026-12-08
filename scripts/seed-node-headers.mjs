#!/usr/bin/env node
/**
 * seed-node-headers.mjs — make `npm ci` survive node-gyp 13 + tar 8.
 *
 * WHY THIS EXISTS
 *   The project pins `tar@8` (a security fix). node-gyp 13.1.0 still calls the
 *   tar 7 streaming API (`tar.extract(options)` with no `input`), so its
 *   header download dies with "extract needs input or file" before node-pty
 *   can compile — the v0.1.17 → v0.1.36 release pipeline failure.
 *
 * WHAT IT DOES
 *   `npm` runs the root `preinstall` BEFORE installing dependencies. This
 *   script pre-seeds node-gyp's own header cache with the system `tar`
 *   binary, so node-gyp finds the headers and never enters its broken
 *   download path. It keeps `tar@8` everywhere (no audit exception) and
 *   changes nothing in node-gyp or node-pty.
 *
 * GUARANTEES
 *   - Fast no-op when the cache is already complete.
 *   - Never fails the install: on any error it warns and exits 0, leaving
 *     node-gyp to try its own path.
 *   - Linux and macOS. Windows is skipped (the release lane is Linux only;
 *     the Windows header layout also needs node.lib).
 *   - Set OLYMPUS_SKIP_NODE_HEADERS=1 to bypass.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { get as httpsGet } from 'node:https';

const SKIP = process.env.OLYMPUS_SKIP_NODE_HEADERS === '1';
const INSTALL_VERSION = 11; // node-gyp 13.1.0 → package.json installVersion
const HEADERS_BASE = 'https://nodejs.org/download/release';

function log(msg) { console.log(`[seed-node-headers] ${msg}`); }
function warn(msg) { console.warn(`[seed-node-headers] ⚠ ${msg}`); }

function cacheRoot() {
  const explicit = process.env.npm_config_devdir || process.env.NODE_GYP_DEVDIR;
  if (explicit) return explicit.replace(/^~/, homedir());
  const home = homedir();
  if (process.platform === 'darwin') return join(home, 'Library', 'Caches', 'node-gyp');
  if (process.platform === 'win32') {
    return join(process.env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'node-gyp', 'Cache');
  }
  return join(process.env.XDG_CACHE_HOME || join(home, '.cache'), 'node-gyp');
}

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const file = [];
    const req = httpsGet(url, { headers: { 'user-agent': 'olympus-seed-node-headers' } }, (res) => {
      if (res.statusCode === 301 || res.statusCode === 302) {
        res.resume();
        download(res.headers.location, dest).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        return;
      }
      res.on('data', (chunk) => file.push(chunk));
      res.on('end', () => {
        try {
          writeFileSync(dest, Buffer.concat(file));
          resolve();
        } catch (err) { reject(err); }
      });
    });
    req.on('error', reject);
    req.setTimeout(120_000, () => req.destroy(new Error(`timeout downloading ${url}`)));
  });
}

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function extract(tarball, dest) {
  const res = spawnSync('tar', ['-xzf', tarball, '-C', dest, '--strip-components=1'], { stdio: 'pipe' });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`tar exited ${res.status}: ${String(res.stderr || '').trim()}`);
  }
}

async function main() {
  if (SKIP) { log('skipped (OLYMPUS_SKIP_NODE_HEADERS=1)'); return; }
  if (process.platform === 'win32') { log('skipped on Windows (Linux/macOS install lanes only)'); return; }
  if (process.version.includes('-pre')) { log(`skipped for prerelease ${process.version}`); return; }

  const version = process.version.replace(/^v/, '');
  const root = cacheRoot();
  const nodeDir = join(root, version);
  const installFile = join(nodeDir, 'installVersion');
  const headerFile = join(nodeDir, 'include', 'node', 'node.h');

  if (existsSync(installFile) && existsSync(headerFile)) {
    return; // cache is complete — the fast path for every repeat install
  }

  log(`seeding node-gyp headers for Node v${version} (tar 8 keeps node-gyp's own download broken)`);
  mkdirSync(root, { recursive: true });
  // Keep the staging dir on the same filesystem as the cache so the final
  // rename is atomic (a cross-device rename would throw EXDEV).
  const temp = mkdtempSync(join(root, '.seed-'));
  const tarball = join(temp, `node-v${version}-headers.tar.gz`);
  const extractDir = join(temp, 'extract');
  mkdirSync(extractDir, { recursive: true });

  try {
    const shasumsUrl = `${HEADERS_BASE}/v${version}/SHASUMS256.txt`;
    const shasumsFile = join(temp, 'SHASUMS256.txt');
    await download(shasumsUrl, shasumsFile);
    await download(`${HEADERS_BASE}/v${version}/node-v${version}-headers.tar.gz`, tarball);

    const expected = readFileSync(shasumsFile, 'utf8')
      .split('\n')
      .find((line) => line.trim().endsWith(`node-v${version}-headers.tar.gz`))
      ?.trim().split(/\s+/)[0];
    const actual = sha256(tarball);
    if (expected && expected.toLowerCase() !== actual.toLowerCase()) {
      throw new Error(`checksum mismatch for node-v${version}-headers.tar.gz`);
    }

    extract(tarball, extractDir);
    writeFileSync(join(extractDir, 'installVersion'), `${INSTALL_VERSION}\n`);

    // Replace the partial cache if one exists; same-filesystem rename is atomic.
    rmSync(nodeDir, { recursive: true, force: true });
    renameSync(extractDir, nodeDir);

    log(`headers ready at ${nodeDir}`);
  } catch (err) {
    warn(`could not seed node-gyp headers: ${err.message}`);
    warn('  node-gyp may fail to download headers while tar@8 is pinned.');
    warn('  Workaround: npm ci --ignore-scripts, then npm run rebuild:native');
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

main().catch((err) => {
  warn(err.message);
  process.exitCode = 0; // never block the install
});
