#!/usr/bin/env node
/**
 * v0203-release.test.mjs — v0.2.3: release hygiene — real screenshot manifest,
 * README screen, 9 READMEs, guide DTA roadmap through v0.3.0, Android manifest,
 * APK artifact and landing screen manifest hashes.
 *
 * Run: npx tsx scripts/v0203-release.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
const sha = (rel) => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const ver = read('VERSION').trim();
const manifest = JSON.parse(read('screenshots/assets.manifest.json'));
check('R1: landing real screens manifest carries hashes that match every PNG on disk',
  manifest.landing_screens && Object.keys(manifest.landing_screens).length >= 28
  && Object.entries(manifest.landing_screens).every(([file, hash]) => fs.existsSync(path.join(ROOT, 'landing/screens', file)) && sha(`landing/screens/${file}`) === hash));
check('R2: README hero screen is the clean real OLYMPUS capture and matches the manifest',
  sha('screenshots/olympus.png') === manifest.screen_sha256 && fs.statSync(path.join(ROOT, 'screenshots/olympus.png')).size > 30000
  && manifest.width === 1600 && manifest.height === 1000);
check('R3: 9 READMEs, guide and CHANGELOG carry the release version',
  JSON.parse(read('package.json')).version === ver
  && ['README.md', 'README.pt-BR.md', 'README.es.md', 'README.fr.md', 'README.de.md', 'README.ja.md', 'README.zh.md', 'README.ar.md', 'README.ko.md'].every((f) => read(f).includes(ver))
  && read('docs/guide.html').includes(ver) && read('CHANGELOG.md').includes(`[v${ver}]`));
const guide = read('docs/guide.html');
const dta = JSON.parse((() => { const s = guide.indexOf('var DTA='); const o = guide.indexOf('{', s); let d = 0, q = null, e = false, end = -1; for (let i = o; i < guide.length; i++) { const c = guide[i]; if (q) { if (e) e = false; else if (c === '\\') e = true; else if (c === q) q = null; continue; } if (c === '"' || c === "'" || c === '`') { q = c; continue; } if (c === '{') d++; else if (c === '}') { d--; if (d === 0) { end = i; break; } } } return guide.slice(o, end + 1); })());
const row = (v) => (dta.road || []).find((r) => r[0] === v);
check('R4: guide roadmap has v0.2.2 + v0.2.3 measured and v0.3.0 planned (mission through v0.3.0)',
  row('v0.2.2')?.[5] === 'measured' && row('v0.2.3')?.[5] === 'measured' && row('v0.3.0')?.[5] === 'planned'
  && /Mission through v0\.3\.0/.test(read('ROADMAP.md')) && /v0\.3\.0/.test(read('ROADMAP.md')));
const android = JSON.parse(read('public/android.json'));
check('R5: Android manifest + APK artifact match the release version',
  android.version === ver && android.asset === `OLYMPUS-${ver}-android.apk` && android.sha256.length === 64
  && fs.existsSync(path.join(ROOT, 'dist', `olympus-${ver}-android.apk`)));
import { stableVersion } from './lib/stable-version.mjs';
const stable = JSON.parse(read('public/stable.json'));
const releases = JSON.parse(read('public/releases.json'));
check('R6: stable/releases JSON name the current version and patch notes carry it',
  stable.version === stableVersion(ver) && releases.latest === ver && releases.releases[0].version === ver
  && JSON.parse(read('public/patch-notes.json')).current === ver);
check('R7: global orchestration + self-dev branch policy are documented in the guide data',
  /"v0?2?2?"/.test(guide) && JSON.stringify(dta).includes('v0.2.2') && read('src/lib/release-020.ts').includes("SELF_DEV_BRANCH_PREFIX = 'olympus/self-dev-'")
  && fs.existsSync(path.join(ROOT, 'src/app/api/olympus/global/chat/route.ts')));

console.log(failures ? `\nv0203-release: ${failures} failure(s)` : '\nv0203-release: all checks passed');
process.exit(failures ? 1 : 0);
