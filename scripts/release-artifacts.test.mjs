#!/usr/bin/env node
/**
 * release-artifacts.test.mjs — v0.2.14: GitHub release builds upload their
 * verified installer, updater metadata and checksum instead of relying on a
 * local heavy build.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const yml = fs.readFileSync(path.join(ROOT, '.github/workflows/release.yml'), 'utf8');

assert.match(yml, /olympus\/release\/v\*/, 'release branch trigger stays');
assert.match(yml, /workflow_dispatch:/, 'manual dispatch stays');
assert.match(yml, /verify-updater-metadata\.mjs --dir dist-electron/, 'updater metadata gate stays before upload');
assert.match(yml, /node scripts\/bundle-walker\.mjs/, 'detached walker is bundled before verification');
assert.ok(yml.indexOf('bundle-walker.mjs') < yml.indexOf('verify-standalone.mjs'), 'walker bundle runs before verify-standalone');
assert.match(yml, /sha256sum "OLYMPUS-\$\{V\}-linux-x86_64\.AppImage" > "SHA256SUMS-v\$\{V\}\.txt"/, 'checksum is generated for the built AppImage');
assert.match(yml, /uses: actions\/upload-artifact@v4/, 'artifact upload step present');
assert.match(yml, /name: olympus-linux-\$\{\{ github\.sha \}\}/, 'artifact name is tied to the built commit');
for (const asset of ['dist-electron/OLYMPUS-*-linux-x86_64.AppImage', 'dist-electron/latest-linux.yml', 'dist-electron/SHA256SUMS-v*.txt']) {
  assert.ok(yml.includes(asset), `artifact upload includes ${asset}`);
}
assert.match(yml, /if-no-files-found: error/, 'a missing installer fails the workflow instead of uploading nothing');
assert.match(yml, /retention-days: 14/);
const verifyAt = yml.indexOf('verify-updater-metadata.mjs --dir dist-electron');
const uploadAt = yml.indexOf('uses: actions/upload-artifact@v4');
assert.ok(verifyAt >= 0 && uploadAt > verifyAt, 'upload happens only after verification');

console.log('release-artifacts: GitHub build uploads AppImage + latest-linux.yml + checksum PASS');
