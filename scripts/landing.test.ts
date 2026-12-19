#!/usr/bin/env node
/** v0.1.58 — Landing v3: APK card, Web Connect QR (local encoder), Continue/Explore, 8-language parity, build-site injection. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const html = read('landing/index.html');
const i18nSrc = read('landing/i18n.js');
const require = createRequire(import.meta.url);
const npmQR = require('qrcode');

// ── Landing structure ───────────────────────────────────────────────────────
assert.ok(html.includes('id="mobile"'), 'mobile section present');
assert.ok(html.includes('href="{{ANDROID_URL}}"'), 'APK download placeholder');
assert.ok(html.includes('{{ANDROID_SHA256}}') && html.includes('{{ANDROID_VERSION}}') && html.includes('{{ANDROID_ASSET}}'));
assert.ok(html.includes('id="web-qr"') && html.includes('id="pair-link"') && html.includes('id="qr-make"') && html.includes('id="qr-clear"'), 'web connect QR card');
assert.ok(html.includes('<script src="/qr.js"></script>'), 'local QR library loaded');
assert.ok(html.includes('id="continue-btn"') && html.includes('aria-expanded="false"') && html.includes('aria-controls="explore"'), 'continue button a11y');
assert.ok(html.includes('id="explore" hidden') && html.includes('id="collapse-btn"'), 'explore section hidden until continue');
assert.equal((html.match(/class="ex-card"/g) || []).length, 12, '12 feature cards in the unfolded landing');
assert.ok(html.includes('id="next-versions"') && html.includes('{{NEXT_VERSIONS}}'), 'dynamic next versions list');
assert.ok(html.includes('Content-Security-Policy') && /script-src 'self' 'unsafe-inline'/.test(html) && /img-src 'self' data:/.test(html));
assert.equal(/<script[^>]+src="https?:/.test(html), false, 'no external scripts');
assert.equal(/<img[^>]+src="https?:/.test(html), false, 'no external images');
assert.ok(html.includes('data-i18n="nav_mobile"') && html.includes('data-i18n="more_continue"') && html.includes('data-i18n="ex_12p"'));

// ── i18n: all data-i18n keys resolve in EN, new keys exist in all 8 languages ─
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
assert.ok(uniqueKeys.length > 100, `expected many i18n keys, got ${uniqueKeys.length}`);
i18n.apply('en');
const missingEn = uniqueKeys.filter((k) => !i18n.t(k));
assert.deepEqual(missingEn, [], 'every data-i18n key has an English string');
const newKeys = uniqueKeys.filter((k) => /^(nav_mobile|mob_|more_|explore_|ex_\d+[tp]$)/.test(k));
assert.equal(newKeys.length, 49, `expected 49 new v0.1.58 HTML keys, got ${newKeys.length}`);
// Dynamic status keys used by the QR script (not present as data-i18n nodes).
const dynamicKeys = ['mob_web_invalid', 'mob_web_ready', 'mob_web_toolong'];
for (const lang of ['en', 'pt', 'es', 'fr', 'de', 'ja', 'zh', 'ar']) {
  i18n.apply(lang);
  for (const key of [...newKeys, ...dynamicKeys]) {
    const value = i18n.t(key);
    assert.ok(typeof value === 'string' && value.trim().length > 0 && value !== key, `${lang}.${key} missing`);
  }
}
i18n.apply('pt');
assert.equal(i18n.t('more_continue'), 'Continuar');
assert.equal(i18n.t('nav_mobile'), 'Celular');
i18n.apply('ar');
assert.match(i18n.t('mob_web_make'), /QR/);

// ── Local QR encoder matches the npm qrcode byte-mode matrices ──────────────
const qrSandbox: any = {};
vm.runInNewContext(read('landing/qr.js'), qrSandbox);
const OLY_QR = qrSandbox.OLY_QR;
assert.ok(OLY_QR && typeof OLY_QR.encode === 'function' && typeof OLY_QR.renderToCanvas === 'function' && typeof OLY_QR.toDataURL === 'function');
const qrBase = 'https://abcdefgh.example/m#pair=';
for (const len of [40, 72, 92, 112, 132]) {
  const text = qrBase + 'abcdefghijklmnopqrstuvwxyz'.repeat(10).slice(0, len);
  const ours = OLY_QR.encode(text);
  const ref = npmQR.create(text, { errorCorrectionLevel: 'M' });
  assert.equal(ours.size, ref.modules.size, `QR size for ${len}`);
  for (let i = 0; i < ref.modules.data.length; i++) {
    assert.equal(ours.modules[i] ? 1 : 0, ref.modules.data[i] ? 1 : 0, `QR module mismatch at ${i} for len ${len}`);
  }
}
assert.throws(() => OLY_QR.encode('x'.repeat(230)), /too long/);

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
assert.ok(out.includes('<script src="/qr.js"></script>') && fs.existsSync(path.join(ROOT, 'dist-site/qr.js')), 'qr.js shipped');
assert.ok(out.includes('id="continue-btn"') && out.includes('id="explore"'), 'unfold section shipped');
assert.match(out, /<li><b>v0\.1\.58<\/b>/, 'next versions list injected from guide roadmap');
assert.ok(fs.existsSync(path.join(ROOT, 'dist-site/mission/index.html')), 'mission copied');

console.log('landing: APK card, local QR (npm-identical byte mode), Continue/Explore and 8-language parity PASS');
