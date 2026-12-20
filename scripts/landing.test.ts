#!/usr/bin/env node
/** v0.1.75 — Landing v4: compact by default, unfolds on hover/pointer (no buttons) into a huge simple-language guide with prints + config tips, sequential 00–07 numbering, latest-only download, APK-only mobile, 9 languages incl. ko. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const html = read('landing/index.html');
const i18nSrc = read('landing/i18n.js');

// ── Sequential numbering 00–07 ──────────────────────────────────────────────
for (const label of ['00 — install', '00 — connect', '01 — the walk', '02 — the pantheon', '03 — brain', '04 — mission', '04 — curation', '05 — mobile', '06 — receipts', '07 — features']) {
  assert.ok(html.includes(label), `missing sequential label: ${label}`);
}
const order = ['install', 'connect', 'walk', 'pantheon', 'brain', 'mission', 'curation', 'mobile', 'receipts', 'more', 'explore'];
let lastPos = -1;
for (const id of order) {
  const pos = html.indexOf(`<section id="${id}"`);
  assert.ok(pos > lastPos, `section ${id} out of order`);
  lastPos = pos;
}

// ── Latest-only download (no version dropdown) ──────────────────────────────
assert.equal(html.includes('dl-pick'), false, 'no version picker');
assert.equal(html.includes('{{DOWNLOAD_OPTIONS}}'), false, 'no version options placeholder');
assert.equal(/id="dl-version"/.test(html), false, 'no version select');
assert.ok(html.includes('id="dl-main"') && html.includes('href="{{DOWNLOAD_URL}}"'), 'single latest download');

// ── APK-only mobile (no QR/web-connect box) ─────────────────────────────────
assert.ok(html.includes('id="mobile"') && html.includes('href="{{ANDROID_URL}}"'), 'APK download present');
assert.ok(html.includes('{{ANDROID_SHA256}}') && html.includes('{{ANDROID_VERSION}}') && html.includes('{{ANDROID_ASSET}}'));
const mobileSection = html.slice(html.indexOf('<section id="mobile"'), html.indexOf('<section id="receipts"'));
assert.equal((mobileSection.match(/class="mcard"/g) || []).length, 1, 'mobile section is APK-only (one card)');
assert.equal(mobileSection.includes('mob_web_'), false, 'no web connect card');
assert.equal(mobileSection.includes('QR code with the phone camera'), false, 'no public web QR box');
assert.equal(html.includes('id="web-qr"'), false, 'no public QR canvas');
assert.equal(html.includes('id="pair-link"'), false, 'no public pairing-link input');
assert.equal(html.includes('/qr.js'), false, 'no public QR script');
assert.equal(fs.existsSync(path.join(ROOT, 'landing/qr.js')), false, 'landing/qr.js removed');

// ── Hover/pointer unfold, no Continue/Collapse buttons ──────────────────────
assert.equal(html.includes('id="continue-btn"'), false, 'no Continue button');
assert.equal(html.includes('id="collapse-btn"'), false, 'no Collapse button');
assert.ok(html.includes('id="unfold-zone"') && html.includes('id="more"') && html.includes('id="explore"'), 'unfold zone wraps teaser + explore');
assert.match(html, /#explore\{max-height:0;opacity:0;overflow:hidden/, 'explore compact by default');
assert.match(html, /#explore\.open\{max-height:14000px/, 'explore grows huge when unfolded');
assert.ok(html.includes("addEventListener('pointerenter'") && html.includes("addEventListener('pointerleave'"), 'unfold on hover/pointer');
assert.ok(html.includes("addEventListener('focusin'") && html.includes("e.key==='Escape'"), 'keyboard/focus accessible + Escape collapses');

// ── Huge guide: 18 feature cards, each with a print and a config tip ────────
assert.equal((html.match(/class="ex-card"/g) || []).length, 18, '18 feature cards');
assert.equal((html.match(/data-print="/g) || []).length, 18, 'a visual print for every feature card');
assert.equal((html.match(/data-i18n="explore_tip_label"/g) || []).length, 18, 'a config tip on every card');
assert.ok(html.includes('id="next-versions"') && html.includes('{{NEXT_VERSIONS}}'), 'dynamic next versions list');
assert.ok(html.includes('Content-Security-Policy') && /script-src 'self' 'unsafe-inline'/.test(html) && /img-src 'self' data:/.test(html));
assert.equal(/<script[^>]+src="https?:/.test(html), false, 'no external scripts');
assert.equal(/<img[^>]+src="https?:/.test(html), false, 'no external images');

// ── 9 languages incl. ko ────────────────────────────────────────────────────
assert.ok(html.includes('hreflang="ko"') && html.includes('?lang=ko'), 'ko hreflang');
for (const lang of ['en', 'pt', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko']) {
  assert.ok(html.includes(`<option value="${lang}">`), `language option ${lang}`);
}

// Copy button stays visible while the command scrolls horizontally.
assert.match(html, /\.cmd\{[^}]*overflow:hidden\}/, '.cmd clips instead of scrolling the button away');
assert.match(html, /\.cmd code\{[^}]*overflow-x:auto;flex:1;min-width:0/, '.cmd code scrolls horizontally');
assert.match(html, /\.copy\{[^}]*flex-shrink:0/, 'copy button never shrinks away');

// ── i18n: all data-i18n keys resolve in EN; v4 keys exist in all 9 languages ─
const sandbox: any = {
  document: { readyState: 'complete', documentElement: {}, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, title: '' },
  navigator: { language: 'en' }, location: { search: '' },
  localStorage: { getItem: () => null, setItem: () => {} },
  URLSearchParams, console,
};
sandbox.window = sandbox;
vm.runInNewContext(i18nSrc, sandbox);
const i18n = sandbox.OLY_I18N;
assert.ok(i18n && typeof i18n.apply === 'function' && typeof i18n.t === 'function');
const keys = [...html.matchAll(/data-i18n="([a-z0-9_]+)"/g)].map((m) => m[1]);
const uniqueKeys = [...new Set(keys)];
assert.ok(uniqueKeys.length > 120, `expected many i18n keys, got ${uniqueKeys.length}`);
i18n.apply('en');
const missingEn = uniqueKeys.filter((k) => !i18n.t(k));
assert.deepEqual(missingEn, [], 'every data-i18n key has an English string');
const v4Keys = uniqueKeys.filter((k) => /^(explore_tip_label|tip_|ex_1[3-8][tp]$|more_hover_hint|mission_eyebrow|mob_title|mob_sub|mob_apk_body|mob_apk_note)/.test(k));
assert.ok(v4Keys.length >= 31, `expected v4 keys, got ${v4Keys.length}`);
for (const lang of ['en', 'pt', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko']) {
  i18n.apply(lang);
  for (const key of v4Keys) {
    const value = i18n.t(key);
    assert.ok(typeof value === 'string' && value.trim().length > 0 && value !== key, `${lang}.${key} missing`);
  }
}
i18n.apply('pt');
assert.match(i18n.t('mob_apk_body'), /HTTP ou HTTPS/);
assert.match(i18n.t('more_hover_hint'), /passe o mouse/);
i18n.apply('ko');
assert.ok(i18n.t('tip_strategy').length > 5 && i18n.t('explore_tip_label') !== 'explore_tip_label');
i18n.apply('en');

// ── Android metadata + build-site injection ─────────────────────────────────
const android = JSON.parse(read('public/android.json'));
assert.match(android.sha256, /^[a-f0-9]{64}$/);
assert.equal(android.asset, `OLYMPUS-${android.version}-android.apk`);
assert.equal(android.url, `https://github.com/texugo7badger/OLYMPUS/releases/download/v${android.version}/${android.asset}`);
assert.ok(android.size > 0 && android.minSdk >= 26 && android.targetSdk >= 34);
const build = spawnSync('node', ['scripts/build-site.mjs'], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
assert.equal(build.status, 0, build.stderr || build.stdout);
const out = read('dist-site/index.html');
assert.equal(/\{\{[A-Z0-9_]+\}\}/.test(out), false, 'no unresolved placeholders in dist-site/index.html');
assert.ok(out.includes(android.url) && out.includes(android.sha256) && out.includes(android.asset), 'APK data injected');
assert.equal(out.includes('/qr.js'), false, 'no public QR script shipped');
assert.equal(fs.existsSync(path.join(ROOT, 'dist-site/qr.js')), false, 'qr.js not copied to dist-site');
assert.ok(out.includes('id="unfold-zone"') && out.includes('id="explore"'), 'unfold zone shipped');
assert.equal(out.includes('id="continue-btn"') || out.includes('id="collapse-btn"'), false, 'no unfold buttons shipped');
const verNow = read('VERSION').trim();
if (verNow === '0.2.0') {
  assert.ok(out.includes('id="next-versions"'), 'next versions container shipped (empty at v0.2.0: every planned row is measured)');
} else {
  assert.match(out, /<li><b>v0\.(?:1|2)\.\d+<\/b>/, 'next versions list injected from guide roadmap');
  assert.ok((out.match(/<li><b>v0\.(?:1|2)\.\d+<\/b>/g) || []).length >= 1, 'next versions list has upcoming rows');
}
assert.ok(fs.existsSync(path.join(ROOT, 'dist-site/mission/index.html')), 'mission copied');

console.log('landing v4: hover-unfold, 00–07 numbering, latest-only download, APK-only mobile, 18 prints/tips, 9-language parity PASS');
