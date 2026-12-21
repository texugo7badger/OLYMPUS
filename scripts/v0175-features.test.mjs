#!/usr/bin/env node
/**
 * v0175-features.test.mjs — v0.1.75: Landing v4 (hover-unfold, 00–07 numbering,
 * latest-only download, APK-only mobile, 18 prints + config tips, 9 languages
 * incl. ko) and docs/screens/README/Mission regeneration.
 *
 * Run: npx tsx scripts/v0175-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const html = read('landing/index.html');
const i18n = read('landing/i18n.js');
check('L1: Landing v5 unfolds and compacts with explicit buttons (no hover auto-unfold)',
  /id="unfold-btn"/.test(html) && /id="compact-btn"/.test(html) && /unfold\?\.addEventListener\('click'/.test(html)
  && !/addEventListener\('pointerenter'/.test(html) && /#explore\{max-height:0;opacity:0/.test(html));
check('L2: unique sequential 00–07 numbering and section order',
  ['00 — install', '01 — the walk', '02 — the pantheon', '03 — brain', '04 — mission', '05 — mobile', '06 — receipts', '07 — features'].every((s) => html.includes(s)) && !html.includes('00 — connect') && !html.includes('04 — curation')
  && html.indexOf('<section id="install"') < html.indexOf('<section id="walk"')
  && html.indexOf('<section id="brain"') < html.indexOf('<section id="mission"')
  && html.indexOf('<section id="mission"') < html.indexOf('<section id="mobile"')
  && html.indexOf('<section id="mobile"') < html.indexOf('<section id="receipts"')
  && html.indexOf('<section id="receipts"') < html.indexOf('<section id="explore"'));
check('L3: download latest only (no version dropdown)',
  !/dl-pick/.test(html) && !/id="dl-version"/.test(html) && !/\{\{DOWNLOAD_OPTIONS\}\}/.test(html) && /id="dl-main"/.test(html));
check('L4: mobile section is APK-only (web connect/QR box removed)',
  (html.match(/class="mcard"/g) || []).length === 1 && !/mob_web_/.test(html) && !/id="web-qr"/.test(html) && !/\/qr\.js/.test(html));
check('L5: huge guide — 18 cards each with a real screenshot and a config tip + full screen gallery',
  (html.match(/class="ex-card"/g) || []).length === 18 && (html.match(/class="real-shot"/g) || []).length === 18
  && (html.match(/data-i18n="explore_tip_label"/g) || []).length === 18 && /data-real-screens/.test(html) && /id="next-versions"/.test(html));
check('L6: 9 languages incl. Korean hreflang and translated v4 keys',
  /hreflang="ko"/.test(html) && /\?lang=ko/.test(html) && /var V0175/.test(i18n)
  && ['en', 'pt', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko'].every((l) => new RegExp(`["']?${l}["']?\\s*:\\s*\\{`).test(i18n))
  && /explore_tip_label/.test(i18n) && /tip_strategy/.test(i18n) && /ex_18p/.test(i18n));
check('L7: landing test updated for v5 (button unfold, real screens, real brain, latest-only, APK-only)',
  /Landing v5/.test(read('scripts/landing.test.ts')) && /button unfold/.test(read('scripts/landing.test.ts'))
  && /real brain/.test(read('scripts/landing.test.ts')) && /latest-only download/.test(read('scripts/landing.test.ts')) && /APK-only mobile/.test(read('scripts/landing.test.ts')));
const ver = read('VERSION').trim();
const pkg = JSON.parse(read('package.json'));
check('D1: docs and 9 READMEs regenerated at the release version',
  pkg.version === ver && read('README.md').includes(ver) && read('README.ko.md').includes(ver) && read('README.pt-BR.md').includes(ver)
  && read('ROADMAP.md').includes(ver) && read('CHANGELOG.md').includes(`v${ver}`) && read('docs/guide.html').includes(ver));
import { stableVersion } from './lib/stable-version.mjs';
check('D2: screenshots manifest and android metadata exist for the release',
  fs.existsSync(path.join(ROOT, 'screenshots/assets.manifest.json')) && JSON.parse(read('public/android.json')).version === ver
  && JSON.parse(read('public/stable.json')).version === stableVersion(ver) && JSON.parse(read('public/releases.json')).latest === ver);
const guide = read('docs/guide.html');
check('D3: guide DTA carries v0.1.75 measured + roadmap next versions',
  /v0\.1\.75/.test(guide) && /Landing v4/.test(guide) && /v0\.1\.76/.test(guide) && /Symphony 2026/.test(guide));

console.log(failures ? `\nv0175-features: ${failures} failure(s)` : '\nv0175-features: all checks passed');
process.exit(failures ? 1 : 0);
