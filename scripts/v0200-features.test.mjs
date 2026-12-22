#!/usr/bin/env node
/**
 * v0200-features.test.mjs — v0.2.0: release verification, builds A–D tested
 * fallback matrix and self-dev branch policy.
 *
 * Run: npx tsx scripts/v0200-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FALLBACK_MATRIX, RELEASE_020_SCHEMA, TARGET_VERSION, fallbackFor, guardSelfDev,
  release020Config, verifyRelease,
} from '../src/lib/release-020.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const sha = 'a'.repeat(64);
const v = read('VERSION').trim();
const release = {
  version: v, tag: `v${v}`,
  assets: [
    { name: `OLYMPUS-${v}-linux-x86_64.AppImage`, sha256: sha },
    { name: 'latest-linux.yml' },
    { name: `OLYMPUS-${v}-android.apk`, sha256: sha },
    { name: `SHA256SUMS-v${v}.txt` },
  ],
  docs: { version: v, readmes: 9, guide: true },
  builds: ['A', 'B', 'C', 'D'],
};
check('R1: target follows VERSION and config pins schema, fallback matrix and self-dev policy',
  TARGET_VERSION === v && RELEASE_020_SCHEMA === 'olympus.release-020/1'
  && release020Config().fallbackMatrix.length === 4 && release020Config().selfDev.branch === 'dev'
  && release020Config().selfDev.stableBranch === 'main' && release020Config().selfDev.backgroundTestsRequired === true
  && release020Config().selfDev.directMainPush === false && Object.keys(release020Config().rules).length === 3);
check('R2: complete release (AppImage + latest-linux.yml + APK + SHA256SUMS + docs + builds A–D) verifies',
  verifyRelease(release).ok && verifyRelease(release).problems.length === 0);
check('R3: missing asset, bad checksum, wrong version/tag/docs or untested build is refused',
  !verifyRelease({ ...release, assets: release.assets.slice(1) }).ok
  && !verifyRelease({ ...release, assets: [{ ...release.assets[0], sha256: 'xyz' }, ...release.assets.slice(1)] }).ok
  && !verifyRelease({ ...release, version: '0.1.99' }).ok
  && !verifyRelease({ ...release, tag: 'v0.1.99' }).ok
  && !verifyRelease({ ...release, docs: { ...release.docs, readmes: 8 } }).ok
  && !verifyRelease({ ...release, builds: ['A', 'B', 'C'] }).ok);
check('R4: builds A–D always fall back to a subscription-safe lane or local, never automatic pay-as-you-go',
  FALLBACK_MATRIX.every((b) => b.payAsYouGoAutomatic === false && b.fallbacks.includes('local'))
  && fallbackFor('A').join(',') === 'local' && fallbackFor('D').join(',') === 'opencode-go-plus,chatgpt,local'
  && fallbackFor('B', false)[0] === 'chatgpt' && fallbackFor('Z').length === 0);
check('R5: self-dev policy requires the dev branch, background tests and a reviewed PR before main',
  guardSelfDev('dev').allowed
  && !guardSelfDev('main').allowed && /never pushes directly/.test(guardSelfDev('main').reason)
  && !guardSelfDev('feature/random').allowed
  && !guardSelfDev('dev', { target: 'main', reviewed: false }).allowed
  && !guardSelfDev('dev', { target: 'main', reviewed: true, testsGreen: false }).allowed
  && guardSelfDev('dev', { target: 'main', reviewed: true, testsGreen: true }).allowed);
const route = read('src/app/api/olympus/release/route.ts');
check('R6: API is auth-gated, pure (no fs writes) and exposes verify/self-dev/fallback',
  /requireReadAuth/.test(route) && /requireAuth/.test(route) && !/writeFileSync/.test(route)
  && /'verify'/.test(route) && /'self-dev'/.test(route) && /'fallback'/.test(route));

console.log(failures ? `\nv0200-features: ${failures} failure(s)` : '\nv0200-features: all checks passed');
process.exit(failures ? 1 : 0);
