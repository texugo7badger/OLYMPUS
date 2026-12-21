#!/usr/bin/env node
/**
 * v0205-features.test.mjs — v0.2.5: companion pairing freeze fix (Host origin
 * on 0.0.0.0/LAN + bounded dialog requests), the modern minimalist OLYMPUS
 * icon across desktop/mobile/landing/mission favicons, and the dynamic vs
 * all-live browser/live-preview power policy (60 FPS on screen, RAM saved
 * off-screen, user-configurable).
 *
 * Run: npx tsx scripts/v0205-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolveMobileRequestOrigin } from '../src/lib/auth.ts';
import { normalizeWebviewPowerMode, webviewPowerDecision } from '../src/lib/webview-power.ts';
import { POWER_V025_DICTS } from '../src/lib/i18n-power-v025.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
const sha = (rel) => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 260)}`);
  if (!ok) failures++;
}

// ── Companion pairing freeze fix ────────────────────────────────────────────
function reqLike(nextUrl, host, origin) {
  return { nextUrl: new URL(nextUrl), url: nextUrl, headers: new Headers({ host, origin }) };
}
const boundLan = reqLike('http://192.168.0.6:3840/api/olympus/mobile/pair', '127.0.0.1:3840', 'http://127.0.0.1:3840');
check('P1: LAN bind (0.0.0.0) uses the validated Host header instead of Next internal host',
  resolveMobileRequestOrigin(boundLan, 'lan') === 'http://127.0.0.1:3840'
  && resolveMobileRequestOrigin(reqLike('http://192.168.0.6:3840/x', '192.168.0.6:3840', 'http://192.168.0.6:3840'), 'lan') === 'http://192.168.0.6:3840'
  && resolveMobileRequestOrigin(reqLike('http://192.168.0.6:3840/x', '127.0.0.1:3840', 'http://attacker.example'), 'lan') === null
  && resolveMobileRequestOrigin(reqLike('http://127.0.0.1:3840/x', '127.0.0.1:3840', 'http://127.0.0.1:3840'), 'tunnel') === null,
  JSON.stringify({ boundLan: resolveMobileRequestOrigin(boundLan, 'lan') }));
const dialog = read('src/components/olympus/mobile-pair-dialog.tsx');
check('P2: companion dialog requests are bounded by an AbortController timeout (never stuck)',
  /async function fetchWithTimeout/.test(dialog) && /new AbortController\(\)/.test(dialog) && /controller\.abort\(\)/.test(dialog)
  && !/await fetch\(/.test(dialog.replace(/return await fetch\(input, \{ \.\.\.init, signal: controller\.signal \}\);/, ''))
  && /data-pair-session-modes/.test(dialog) && /data-new-pairing/.test(dialog) && /data-pair-devices/.test(dialog));
check('P3: pairing route still accepts HTTP(S) session modes and server-side self-revoke',
  /parseMobileSessionMode/.test(read('src/app/api/olympus/mobile/pair/route.ts'))
  && /action === 'disconnect'/.test(read('src/app/api/olympus/mobile/session/route.ts'))
  && /body\?\.all === true/.test(read('src/app/api/olympus/mobile/devices/route.ts')));

// ── Modern minimalist OLYMPUS icon (full-bleed, no white border) ────────────
const logo = read('public/logo.svg');
const landingIcon = read('landing/icon.svg');
const newPeak512 = /M256 96 L416 416 L324 416 L256 256 L188 416 L96 416 Z/;
const newRing512 = /circle cx="256" cy="256" r="216"/;
check('I1: canonical logo.svg + landing icon.svg are the full-bleed minimalist ring + peak + single dot (no gradient, no transparent corners)',
  sha('public/logo.svg') === sha('landing/icon.svg')
  && /<rect width="512" height="512" fill="#080B12"\/>/.test(logo)
  && newPeak512.test(logo) && newRing512.test(logo) && /circle cx="256" cy="64" r="14" fill="#9B7BAE"/.test(logo)
  && !/<ellipse|linearGradient|radialGradient|rx="/.test(logo) && (logo.match(/#9B7BAE/g) || []).length === 1);
const themed = read('src/components/olympus/themed-logo.tsx');
const animated = read('src/components/olympus/animated-mark.tsx');
const themeLib = read('src/lib/theme.ts');
check('I2: desktop/mobile themed marks use the complete minimalist geometry and palette variables',
  /M64 24 L104 104 L81 104 L64 64 L47 104 L24 104 Z/.test(themed) && /c\.gold/.test(themed) && /c\.purple/.test(themed)
  && /circle cx="64" cy="16" r="3\.5" fill=\{c\.purple\}/.test(themed)
  && /M64 24 L104 104 L81 104 L64 64 L47 104 L24 104 Z/.test(animated) && /var\(--olympus-gold/.test(animated) && /var\(--olympus-purple/.test(animated)
  && /<rect width="64" height="64" fill="\$\{c\.bg\}"\/>/.test(themeLib)
  && /M32 12 L52 52 L40\.5 52 L32 32 L23\.5 52 L12 52 Z/.test(themeLib) && /c\.gold/.test(themeLib) && /c\.purple/.test(themeLib)
  && !/rx=/.test(themeLib.slice(themeLib.indexOf('export function themedFaviconSvg'), themeLib.indexOf('export function themedFaviconSvg') + 700)));
check('I3: landing, mission and APK setup inline marks use the complete new icon',
  /M64 24 L104 104/.test(read('landing/index.html')) && /M256 96 L416 416/.test(read('landing/index.html'))
  && /M256 96 L416 416/.test(read('docs/guide.html')) && /M32 12 L52 52/.test(read('docs/guide.html'))
  && /M64 24 L104 104/.test(read('android/assets/setup.html')) && /--purple:/.test(read('android/assets/setup.html'))
  && /M64 24 L104 104/.test(read('public/header.svg')));
check('I4: Electron theme icon + loader + error page carry the complete new icon',
  /0\.8125/.test(read('electron/desktop-notify.ts')) && /ringR/.test(read('electron/desktop-notify.ts'))
  && /Full-bleed opaque tile/.test(read('electron/desktop-notify.ts'))
  && /M64 24 L104 104 L81 104 L64 64 L47 104 L24 104 Z/.test(read('electron/main.ts'))
  && /M128 48 L208 208 L162 208 L128 128 L94 208 L48 208 Z/.test(read('public/olympus-loader.svg')));
check('I5: landing and mission favicons are cache-busted and regenerated from the new icon',
  /icon\.svg\?v=5/.test(read('landing/index.html')) && /favicon-32\.png\?v=5/.test(read('landing/index.html'))
  && /favicon-32\.png\?v=5/.test(read('docs/guide.html')) && /data:image\/svg\+xml/.test(read('docs/guide.html'))
  && fs.existsSync(path.join(ROOT, 'landing/favicon-32.png')) && fs.existsSync(path.join(ROOT, 'public/favicon.ico'))
  && fs.existsSync(path.join(ROOT, 'public/icons/olympus-192.png')) && fs.existsSync(path.join(ROOT, 'android/res/drawable/ic_launcher.png'))
  && sha('public/logo.png') === sha('landing/icon-512.png')
  && sha('public/icons/olympus-512.png') === sha('landing/icon-512.png'));
const { default: sharp } = await import('sharp');
const cornerIsBg = async (rel) => {
  const { data, info } = await sharp(path.join(ROOT, rel)).raw().toBuffer({ resolveWithObject: true });
  const stats = await sharp(path.join(ROOT, rel)).stats();
  const at = (x, y) => [...data.slice((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3)];
  const corners = [at(0, 0), at(info.width - 1, 0), at(0, info.height - 1), at(info.width - 1, info.height - 1)];
  return stats.isOpaque && corners.every(([r, g, b]) => r === 8 && g === 11 && b === 18);
};
const opaqueIcons = [];
for (const rel of ['public/logo.png', 'public/logo-32x32.png', 'landing/icon-192.png', 'public/icons/olympus-512.png', 'android/res/drawable/ic_launcher.png']) {
  if (await cornerIsBg(rel)) opaqueIcons.push(rel);
}
check('I6: every launcher/favicon PNG is full-bleed opaque midnight (no transparent border → no white launcher frame)',
  opaqueIcons.length === 5, opaqueIcons.join(', '));
const adaptive = read('android/res/drawable-v26/ic_launcher.xml');
const adaptiveColors = read('android/res/values/colors.xml');
check('I7: Android 8+ adaptive icon has a full-bleed background + transparent mark foreground (complete OLYMPUS, no white frame)',
  /<adaptive-icon/.test(adaptive) && /@color\/ic_launcher_background/.test(adaptive)
  && /ic_launcher_foreground/.test(adaptive) && /#080B12/.test(adaptiveColors)
  && fs.existsSync(path.join(ROOT, 'android/res/drawable/ic_launcher_foreground.png')));
const mManifest = read('src/lib/theme-manifest.ts');
const mLayout = read('src/app/m/layout.tsx');
check('I8: mobile /m + /m/widget themed icons and manifests carry the full-bleed mark and cache-bust by theme',
  /themedAppIconSvg/.test(mManifest) && /maskable/.test(mManifest) && /\/m\/icon\/\$\{size\}\?v=\$\{version\}/.test(mManifest)
  && /\/m\/icon\/192\?v=\$\{version\}/.test(mLayout) && /\/m\/icon\/180\?v=\$\{version\}/.test(mLayout)
  && fs.existsSync(path.join(ROOT, 'src/app/m/icon/[size]/route.ts'))
  && /themedFaviconSvg\(normalizeThemeState\(theme\)\)/.test(read('src/app/m/page.tsx'))
  && /themedFaviconSvg\(normalizeThemeState\(theme\)\)/.test(read('src/app/m/widget/page.tsx')));

// ── Dynamic vs all-live browser / preview power ─────────────────────────────
check('W1: power policy defaults to dynamic, validates modes and frees hidden guests',
  normalizeWebviewPowerMode(undefined) === 'dynamic' && normalizeWebviewPowerMode('all-live') === 'all-live'
  && JSON.stringify(webviewPowerDecision('dynamic', true)) === JSON.stringify({ live: true, mount: true, backgroundThrottling: false })
  && JSON.stringify(webviewPowerDecision('dynamic', false)) === JSON.stringify({ live: false, mount: false, backgroundThrottling: true })
  && JSON.stringify(webviewPowerDecision('all-live', false)) === JSON.stringify({ live: true, mount: true, backgroundThrottling: false }));
const browser = read('src/components/olympus/browser-box.tsx');
const previewSurface = read('src/components/olympus/preview-surface.tsx');
const livePreview = read('src/components/olympus/live-preview.tsx');
check('W2: BrowserBox dynamic mode keeps only the active tab alive; all-live keeps visited tabs',
  /useWebviewPowerMode/.test(browser) && /webviewPowerDecision/.test(browser) && /data-browser-power/.test(browser)
  && /powerMode === 'all-live'\s*\?\s*tabs\.filter\(\(tab\) => mountedIds\.includes\(tab\.id\)/.test(browser)
  && /tabs\.filter\(\(tab\) => tab\.id === active\?\.id && tab\.url !== BLANK\)/.test(browser)
  && /backgroundThrottling=\$\{live \? 'no' : 'yes'\}/.test(browser) && /data-browser-tab-suspended/.test(browser));
check('W3: Live Preview uses dynamic power (live/suspended) and releases the guest off-screen',
  /useWebviewPowerMode/.test(livePreview) && /useOnScreen/.test(livePreview) && /webviewPowerDecision/.test(livePreview)
  && /suspended=\{!previewPower\.mount\}/.test(livePreview) && /live=\{previewPower\.live\}/.test(livePreview)
  && /live\?: boolean/.test(previewSurface) && /suspended\?: boolean/.test(previewSurface)
  && /data-preview-suspended/.test(previewSurface) && /setWebviewPower/.test(previewSurface));
check('W4: user setting (dynamic vs all-live) exists in Settings with 9-language copy',
  /data-webview-power-setting/.test(read('src/components/olympus/settings-dialog.tsx'))
  && /data-webview-power-mode=\{mode\}/.test(read('src/components/olympus/settings-dialog.tsx'))
  && /setWebviewPowerMode/.test(read('src/components/olympus/settings-dialog.tsx'))
  && ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko'].every((l) => POWER_V025_DICTS[l] && Object.keys(POWER_V025_DICTS[l]).length === Object.keys(POWER_V025_DICTS.en).length)
  && /POWER_V025_DICTS/.test(read('src/lib/i18n.ts'))
  && /bootWebviewPowerMode/.test(read('src/app/page.tsx')));
check('W5: Electron main/preload apply guest power (background throttling + mute) and custom frames follow it',
  /ipcMain\.on\('olympus:set-webview-power'/.test(read('electron/main.ts'))
  && /setBackgroundThrottling\(!live\)/.test(read('electron/main.ts'))
  && /setAudioMuted\(!live\)/.test(read('electron/main.ts'))
  && /setWebviewPower/.test(read('electron/preload.ts'))
  && /setWebviewPower\?/.test(read('src/types/electron.d.ts'))
  && /useWebviewPowerMode/.test(read('src/components/olympus/custom-frames.tsx'))
  && /data-frame-suspended/.test(read('src/components/olympus/custom-frames.tsx')));

// ── LLM Strategy icon + mobile connect UX (APK/PWA/session) ─────────────────
const bar = read('src/components/olympus/activity-bar.tsx');
const stage = read('src/components/olympus/surface-stage.tsx');
const strategyPage = read('src/components/olympus/llm-strategy-page.tsx');
const store = read('src/lib/olympus-store.ts');
check('X1: LLM Strategy has its own Route icon, not Hermes\'s Compass god icon',
  /hermes: Compass/.test(store) && /id: 'strategy', icon: Route/.test(bar) && /strategy: Route/.test(stage)
  && /<Route size=\{18\}/.test(strategyPage) && !/strategy: Compass/.test(stage) && !/icon: Compass/.test(bar));
const mPage = read('src/app/m/page.tsx');
const mobileI18n = read('src/lib/i18n-mobile.ts');
const androidRoute = read('src/app/api/olympus/mobile/android/route.ts');
check('X2: /m connect screen offers APK download, home-screen install and the session lifecycle explanation',
  /data-mobile-apk-card/.test(mPage) && /data-mobile-apk-download/.test(mPage) && /\/api\/olympus\/mobile\/android\?download=1/.test(mPage)
  && /data-mobile-install-card/.test(mPage) && /data-mobile-session-card/.test(mPage) && /data-mobile-session-info/.test(mPage)
  && /m\.apkNote/.test(mPage) && /m\.installHintLong/.test(mPage) && /m\.sessionReconnect/.test(mPage)
  && /m\.sessionExpires/.test(mPage) && /isIos/.test(mPage) && /verify the SHA-256 or scan the APK/i.test(mobileI18n)
  && ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko'].every((l) => new RegExp(`"${l}": \\{[\\s\\S]*?'m\\.sessionReconnect'`).test(mobileI18n)));
check('X3: /api/olympus/mobile/android serves metadata and redirects only to the pinned OLYMPUS GitHub release',
  /export async function GET/.test(androidRoute) && /public\/android\.json/.test(androidRoute)
  && /searchParams\.get\('download'\) === '1'/.test(androidRoute) && /NextResponse\.redirect\(target\.toString\(\), 302\)/.test(androidRoute)
  && /target\.protocol !== 'https:' \|\| target\.hostname !== 'github\.com'/.test(androidRoute)
  && /pathname === '\/api\/olympus\/mobile\/android'/.test(read('src/proxy.ts')));
check('X4: mobile redemption returns the device expiry metadata used by the session card',
  /redeemMobilePairingSession/.test(read('src/lib/mobile-session.ts'))
  && /MOBILE_SESSION_META_KEY/.test(read('src/lib/mobile-session.ts'))
  && /writeMobileSessionMeta/.test(mPage) && /readMobileSessionMeta/.test(mPage)
  && /redeemMobilePairingSession/.test(read('src/app/m/widget/page.tsx')));

console.log(failures ? `\nv0205-features: ${failures} failure(s)` : '\nv0205-features: all checks passed');
process.exit(failures ? 1 : 0);
