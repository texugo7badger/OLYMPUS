#!/usr/bin/env node
/** v0.1.57 — updater: promise settling, metadata/AppImage verification, CI wiring. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { parseLatestLinuxYml, verifyUpdaterMetadata } = await import('../scripts/verify-updater-metadata.mjs');

const version = '0.1.57';
const appName = `OLYMPUS-${version}-linux-x86_64.AppImage`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-updater-'));
try {
  const content = Buffer.from('synthetic-appimage-bytes-'.repeat(1000));
  fs.writeFileSync(path.join(tmp, appName), content);
  const sha512 = crypto.createHash('sha512').update(content).digest('base64');
  const yml = [
    `version: ${version}`,
    'files:',
    `  - url: ${appName}`,
    `    sha512: ${sha512}`,
    `    size: ${content.length}`,
    `path: ${appName}`,
    `sha512: ${sha512}`,
    "releaseDate: '2026-12-19T00:00:00.000Z'",
  ].join('\n');
  fs.writeFileSync(path.join(tmp, 'latest-linux.yml'), yml);

  const parsed = parseLatestLinuxYml(yml);
  assert.equal(parsed.top.version, version);
  assert.equal(parsed.top.path, appName);
  assert.equal(parsed.files.length, 1);
  assert.equal(parsed.files[0].url, appName);
  assert.equal(Number(parsed.files[0].size), content.length);

  const ok = verifyUpdaterMetadata({ dir: tmp, version });
  assert.equal(ok.ok, true, JSON.stringify(ok.problems));

  const badVersion = verifyUpdaterMetadata({ dir: tmp, version: '0.1.58' });
  assert.equal(badVersion.ok, false);
  assert.ok(badVersion.problems.some((p: string) => p.includes('does not match VERSION')));

  fs.writeFileSync(path.join(tmp, 'latest-linux.yml'), yml.replace(`size: ${content.length}`, `size: ${content.length + 1}`));
  const badSize = verifyUpdaterMetadata({ dir: tmp, version });
  assert.equal(badSize.ok, false);
  assert.ok(badSize.problems.some((p: string) => p.includes('size')));

  fs.writeFileSync(path.join(tmp, 'latest-linux.yml'), yml.replace(sha512, sha512.slice(0, -4) + 'AAAA'));
  const badHash = verifyUpdaterMetadata({ dir: tmp, version });
  assert.equal(badHash.ok, false);
  assert.ok(badHash.problems.some((p: string) => p.includes('sha512')));

  fs.writeFileSync(path.join(tmp, 'latest-linux.yml'), yml.replace(`url: ${appName}`, 'url: other.AppImage').replace(`path: ${appName}`, 'path: other.AppImage'));
  const badPath = verifyUpdaterMetadata({ dir: tmp, version });
  assert.equal(badPath.ok, false);
  assert.ok(badPath.problems.some((p: string) => p.includes('path')));

  fs.writeFileSync(path.join(tmp, 'latest-linux.yml'), yml);
  fs.renameSync(path.join(tmp, appName), path.join(tmp, 'moved.AppImage'));
  const missing = verifyUpdaterMetadata({ dir: tmp, version });
  assert.equal(missing.ok, false);
  assert.ok(missing.problems.some((p: string) => p.includes('AppImage not found')));

  fs.rmSync(path.join(tmp, 'latest-linux.yml'));
  const noMeta = verifyUpdaterMetadata({ dir: tmp, version });
  assert.equal(noMeta.ok, false);
  assert.ok(noMeta.problems.some((p: string) => p.includes('latest-linux.yml not found')));
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

// Source-level contracts: unhandled rejections are settled and errors are normalized.
const main = fs.readFileSync(path.join(ROOT, 'electron/main.ts'), 'utf8');
assert.match(main, /function settleUpdatePromise\(/);
assert.match(main, /function updateErrorMessage\(/);
assert.match(main, /settleUpdatePromise\('auto-update-check', autoUpdater\.checkForUpdates\(\)\)/);
assert.match(main, /settleUpdatePromise\('auto-update-download', autoUpdater\.downloadUpdate\(\)\)/);
assert.match(main, /settleUpdatePromise\('auto-update-install', autoUpdater\.quitAndInstall\(\)\)/);
assert.equal(/\n\s*autoUpdater\.checkForUpdates\(\);\s*\n/.test(main), false, 'bare checkForUpdates() must not remain');
assert.equal(/\n\s*autoUpdater\.downloadUpdate\(\);\s*\n/.test(main), false, 'bare downloadUpdate() must not remain');
assert.match(main, /Update metadata \(latest-linux\.yml\) is not available/);

const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/release.yml'), 'utf8');
assert.match(workflow, /node scripts\/verify-updater-metadata\.mjs --dir dist-electron/);
assert.equal(/gh release (create|edit|upload)|--clobber/.test(workflow), false, 'release CI still cannot publish/overwrite');
assert.match(workflow, /latest-linux\.yml/);

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
assert.equal(pkg.overrides?.['electron-updater']?.semver, '7.8.6', 'semver ReDoS override must stay pinned');

console.log('updater: promise settling, metadata verification and CI wiring PASS');
