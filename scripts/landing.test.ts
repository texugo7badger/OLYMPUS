#!/usr/bin/env node
/** v0.2.2 — Landing v5 (unslop): button unfold/compact, real English screenshots of every menu + app + webview, real brain graph simulation (pure/medium/wise/addicted), unique 00–07 numbering, latest-only download, APK-only mobile next to download, Go/GPT/Cloudflare/Local connect, 9 languages. */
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

// ── Unique sequential numbering 00–07 (connect/curation carry no number) ─────
for (const label of ['00 — install', '01 — the walk', '02 — the pantheon', '03 — brain', '04 — mission', '05 — mobile', '06 — receipts', '07 — features']) {
  assert.ok(html.includes(label), `missing sequential label: ${label}`);
  assert.equal(html.split(label).length - 1, 1, `label must appear exactly once: ${label}`);
}
assert.equal(html.includes('00 — connect'), false, 'connect must not repeat 00');
assert.equal(html.includes('04 — curation'), false, 'curation must not repeat 04');
const order = ['install', 'connect', 'walk', 'pantheon', 'brain', 'mission', 'curation', 'mobile', 'receipts', 'more', 'explore'];
let lastPos = -1;
for (const id of order) {
  const pos = html.indexOf(`<section id="${id}"`);
  assert.ok(pos > lastPos, `section ${id} out of order`);
  lastPos = pos;
}

// ── Button unfold / compact (no hover auto-unfold) ──────────────────────────
assert.ok(html.includes('id="unfold-btn"') && html.includes('aria-controls="explore"') && html.includes('id="compact-btn"'), 'unfold/compact buttons');
assert.equal(html.includes('addEventListener(\'pointerenter\''), false, 'no hover auto-unfold');
assert.match(html, /#explore\{max-height:0;opacity:0;overflow:hidden/, 'explore compact by default');
assert.match(html, /#explore\.open\{max-height:40000px/, 'explore grows huge when unfolded');
assert.ok(html.includes("unfold?.addEventListener('click'") && html.includes("compact?.addEventListener('click'"), 'buttons drive unfold/compact');

// ── Real screenshots everywhere (no fake prints) ────────────────────────────
assert.equal(html.includes('data-print'), false, 'no mock SVG prints');
assert.equal(html.includes('Illustrative screen print'), false, 'no illustrative skeleton prints');
const screensDir = path.join(ROOT, 'landing/screens');
const pngs = fs.readdirSync(screensDir).filter((f) => f.endsWith('.png'));
assert.ok(pngs.length >= 28, `expected real screenshots, got ${pngs.length}`);
for (const required of ['hero-apollo.png', 'terminal.png', 'brain.png', 'preview.png', 'gods.png', 'cost.png', 'more.png', 'strategy.png', 'skills.png', 'demigods.png', 'benchmarks.png', 'vault.png', 'logs.png', 'craft.png', 'references.png', 'mcp.png', 'market.png', 'market-agents.png', 'settings.png', 'settings-presets.png', 'global.png', 'guide.png', 'whats-new.png', 'creativity.png', 'creativity-global.png', 'mobile-apk.png', 'mobile-web.png', 'apk-setup.png']) {
  assert.ok(pngs.includes(required), `missing real screenshot ${required}`);
}
assert.equal((html.match(/<article class="ex-card"/g) || []).length, 18, '18 feature cards');
assert.equal((html.match(/class="real-shot"/g) || []).length, 18, 'each feature card uses a real screenshot');
const galleryHtml = html.match(/data-real-screens[\s\S]*?<\/section>/)?.[0] || '';
assert.ok(html.includes('data-real-screens') && (galleryHtml.match(/<figure/g) || []).length >= 27, 'screen gallery shows every desktop screen');
assert.equal(/mobile-apk\.png|mobile-web\.png|apk-setup\.png/.test(galleryHtml), false, 'mobile screens are not repeated in the desktop screen gallery');
assert.ok(html.includes('/screens/mobile-apk.png') && html.includes('/screens/mobile-web.png') && html.includes('/screens/apk-setup.png'), 'mobile webview + APK screens');
assert.ok(html.includes('/screens/hero-apollo.png') && html.includes('data-release-min'), 'install section has real app screen');

// ── Minimalist download (no SHA/copy noise) ─────────────────────────────────
assert.equal(html.includes('dl-sha'), false, 'no SHA block in the landing');
assert.equal(html.includes('sha256sum'), false, 'no sha256sum command copy');
assert.equal(html.includes('dl-pick'), false, 'no version picker');
assert.equal(html.includes('id="dl-version"'), false, 'no version select');
assert.ok(html.includes('id="dl-main"') && html.includes('href="{{DOWNLOAD_URL}}"'), 'single latest download');

// ── Mobile APK only + mobile next to download at the top ────────────────────
const mobileSection = html.slice(html.indexOf('<section id="mobile"'), html.indexOf('<section id="receipts"'));
assert.equal((mobileSection.match(/class="mcard"/g) || []).length, 1, 'mobile section is APK-only');
assert.equal(mobileSection.includes('mob_web_'), false, 'no web connect card');
assert.equal(html.includes('id="web-qr"'), false, 'no public QR canvas');
const header = html.slice(html.indexOf('<header>'), html.indexOf('</header>'));
const navStart = header.indexOf('<nav');
const nav = header.slice(navStart);
const apkPos = nav.indexOf('href="{{ANDROID_URL}}"');
const dlPos = nav.indexOf('js-dl');
assert.ok(apkPos > 0 && dlPos > apkPos, 'mobile APK button sits next to Download in the top bar');
assert.ok(html.includes('data-i18n="hero_apk"') && html.includes('href="{{ANDROID_URL}}"'), 'hero has APK download');

// ── Connect: Go / ChatGPT Plus / Cloudflare Workers AI / Local (no Zen) ─────
assert.equal(html.includes('data-auth="zen"'), false, 'Zen tab removed');
assert.equal(/OpenCode Zen/.test(html), false, 'no OpenCode Zen copy');
for (const id of ['go', 'gpt', 'cf', 'local']) assert.ok(html.includes(`data-auth="${id}"`), `connect tab ${id}`);
assert.ok(html.includes('id="auth-gpt"') && html.includes('id="auth-cf"') && html.includes('data-i18n="auth_cf"'), 'GPT + Cloudflare panels');
assert.ok(html.includes("gpt:document.getElementById('auth-gpt')") && html.includes("cf:document.getElementById('auth-cf')"), 'auth panel JS map');

// ── Real brain simulation from running OLYMPUS ──────────────────────────────
const brainDataSrc = read('landing/brain-data.js');
const brainSim = read('landing/brain-sim.js');
assert.ok(html.includes('id="brain-sim"') && html.includes('src="/brain-data.js"') && html.includes('src="/brain-sim.js"'), 'brain simulation wired');
for (const st of ['pure', 'medium', 'wise', 'addicted']) assert.ok(html.includes(`data-brain-state="${st}"`), `brain state ${st}`);
const dataMatch = brainDataSrc.match(/window\.OLY_BRAIN_DATA = (\{.*\});/s);
assert.ok(dataMatch, 'brain data snapshot exists');
const brainData = JSON.parse(dataMatch![1]);
assert.ok(brainData.nodes.length >= 100 && brainData.links.length >= 100, 'real graph snapshot has real node/link counts');
assert.ok(['god', 'skill', 'knowledge', 'instinct'].every((t: string) => brainData.nodes.some((n: any) => n.type === t)), 'real graph keeps all four node types');
assert.ok(brainSim.includes("state === 'addicted'") && brainSim.includes('visibleSet') && brainSim.includes('OLY_BRAIN_DATA'), 'brain simulation states implemented');

// ── Theme-aware real screenshots (v0.2.4) ───────────────────────────────────
assert.ok(html.includes('function themeScreens') && html.includes('/screens/themes/'), 'landing swaps screens with the selected theme');
for (const themeId of ['olympus', 'vampire', 'celestial', 'paper', 'bloom', 'mint']) {
  const dir = path.join(screensDir, 'themes', themeId);
  assert.ok(fs.existsSync(dir), `theme screens ${themeId}`);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.png'));
  assert.ok(files.length >= 28, `${themeId}: expected real theme screenshots, got ${files.length}`);
  for (const required of ['hero-apollo.png', 'terminal.png', 'brain.png', 'gods.png', 'settings.png', 'mobile-apk.png', 'mobile-web.png', 'apk-setup.png']) {
    assert.ok(files.includes(required), `${themeId} missing ${required}`);
  }
}

// ── TEXUGO signature restored (belongs to the vault projects) ────────────────
assert.ok(html.includes('data-texugo-canvas') && html.includes('/texugo.js'), 'TEXUGO overlay canvas + script restored');
assert.ok(html.includes('class="texugo-sig"') && html.includes('Texugo Signature'), 'TEXUGO footer signature restored');
assert.ok(fs.existsSync(path.join(ROOT, 'landing/texugo.js')) && fs.existsSync(path.join(ROOT, 'landing/texugo-icon.svg')), 'TEXUGO assets live inside the project in the vault');

// ── 9 languages incl. ko ────────────────────────────────────────────────────
assert.ok(html.includes('hreflang="ko"') && html.includes('?lang=ko'), 'ko hreflang');
for (const lang of ['en', 'pt', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko']) {
  assert.ok(html.includes(`<option value="${lang}">`), `language option ${lang}`);
}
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
assert.deepEqual(uniqueKeys.filter((k) => !i18n.t(k)), [], 'every data-i18n key has an English string');
const v5Keys = ['nav_apk', 'hero_apk', 'auth_gpt', 'auth_gpt_p', 'auth_cf', 'auth_cf_p', 'more_continue', 'more_collapse', 'explore_screens_title', 'explore_screens_sub', 'brain_real_caption', 'ex_11p', 'ex_13p', 'mob_apk_body'];
for (const lang of ['en', 'pt', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko']) {
  i18n.apply(lang);
  for (const key of v5Keys) {
    const value = i18n.t(key);
    assert.ok(typeof value === 'string' && value.trim().length > 0 && value !== key, `${lang}.${key} missing`);
  }
}
i18n.apply('pt');
assert.match(i18n.t('more_continue'), /Abrir/);
assert.match(i18n.t('auth_cf_p'), /Cloudflare/);
i18n.apply('en');

// Copy button stays visible while the command scrolls horizontally.
assert.match(html, /\.cmd\{[^}]*overflow:hidden\}/, '.cmd clips instead of scrolling the button away');
assert.match(html, /\.cmd code\{[^}]*overflow-x:auto;flex:1;min-width:0/, '.cmd code scrolls horizontally');
assert.match(html, /\.copy\{[^}]*flex-shrink:0/, 'copy button never shrinks away');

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
assert.ok(out.includes(android.url) && out.includes(android.asset), 'APK download data injected (minimalist: no SHA copy on the landing)');
assert.ok(fs.existsSync(path.join(ROOT, 'dist-site/screens/hero-apollo.png')) && fs.existsSync(path.join(ROOT, 'dist-site/screens/mobile-apk.png')), 'real screenshots copied to dist-site');
assert.ok(fs.existsSync(path.join(ROOT, 'dist-site/brain-data.js')) && fs.existsSync(path.join(ROOT, 'dist-site/brain-sim.js')), 'brain simulation copied to dist-site');
assert.ok(fs.existsSync(path.join(ROOT, 'dist-site/texugo.js')) && fs.existsSync(path.join(ROOT, 'dist-site/texugo-icon.svg')), 'TEXUGO signature assets shipped');
assert.equal(out.includes('id="unfold-btn"') && out.includes('id="compact-btn"'), true, 'button unfold shipped');
const verNow = read('VERSION').trim();
if (verNow === '0.2.0') {
  assert.ok(out.includes('id="next-versions"'), 'next versions container shipped');
} else {
  assert.match(out, /<li><b>v0\.(?:1|2|3)\.\d+<\/b>/, 'next versions list injected from guide roadmap');
}
assert.ok(fs.existsSync(path.join(ROOT, 'dist-site/mission/index.html')), 'mission copied');

console.log('landing v5: button unfold, unique 00–07, real screens everywhere, real brain simulation, minimalist download, mobile APK next to download, Go/GPT/Cloudflare/Local connect, 9 languages PASS');
