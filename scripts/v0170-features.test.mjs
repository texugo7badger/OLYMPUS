#!/usr/bin/env node
/**
 * v0170-features.test.mjs — v0.1.70: Browser/Live Preview URL sync + GPU,
 * clean blank browser start, terminal free chat + project/global autonomy.
 *
 * Run: npx tsx scripts/v0170-features.test.mjs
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

const browser = read('src/components/olympus/browser-box.tsx');
check('B1: BrowserBox starts truly blank (no preloaded sites); favorites are user-defined',
  /BROWSER_BOOKMARK_DEFAULTS[^=]*= \[\]/.test(browser) && !/olympus\.7badger\.com\/mission|opencode\.ai|github\.com|duck\.ai/.test(browser)
  && /readBookmarks/.test(browser) && /BOOKMARKS_KEY/.test(browser));
check('B2: BrowserBox URL bar syncs with webview navigation (did-navigate + in-page) and iframe load',
  /did-navigate/.test(browser) && /did-navigate-in-page/.test(browser) && /onNavigate/.test(browser) && /handleNavigate/.test(browser)
  && /contentWindow\?\.location\?\.href/.test(browser));
// v0.2.5 — dynamic power keeps the visible tab/preview unthrottled and only
// throttles the sleeping guest (all-live keeps every mounted guest live).
check('B3: BrowserBox webviews run unthrottled while live and throttle only when sleeping (dynamic/all-live)',
  /backgroundThrottling=\$\{live \? 'no' : 'yes'\}/.test(browser)
  && /webviewPowerDecision/.test(browser) && /data-browser-power/.test(browser));
const preview = read('src/components/olympus/preview-surface.tsx');
const live = read('src/components/olympus/live-preview.tsx');
check('L1: Live Preview syncs in-page navigation to the URL bar and follows the dynamic power policy',
  /onNavigate\?\./.test(preview) || /onNavigate\?:/.test(preview)
  && /did-navigate/.test(preview) && /backgroundThrottling=\$\{live \? 'no' : 'yes'\}/.test(preview)
  && /onNavigate=\{\(u\) =>/.test(live) && /setUrlDraft\(u\)/.test(live));
check('L2: Live Preview keeps its memoized surface and bounded probe',
  /export default memo\(PreviewSurface\)/.test(preview) && /useCallback/.test(live));

const term = read('src/components/olympus/interactive-terminal.tsx');
check('T1: Terminal empty state removes Plan/Fix/Open-the-brain prompt buttons (free chat)',
  !/apollo\.planPrompt/.test(term) && !/apollo\.fixPrompt/.test(term) && !/apollo\.brain'/.test(term) && /apollo\.emptyTitle/.test(term));
check('T2: Terminal has no project/global autonomy toggles (global is pinned in the status bar)',
  !/AutonomyControls/.test(term) && !/unattendedEnabled\(projectSlug/.test(term) && /unattendedEnabled\(\)/.test(term)
  && /GlobalPinnedButton/.test(read('src/components/olympus/status-bar.tsx')));
const auto = read('src/lib/autonomy.ts');
check('T3: global unattended is a single global lane persisted in localStorage (no per-project global)',
  /olympus:unattended/.test(auto) && /keyFor/.test(auto) && /Apollo Global/.test(read('src/components/olympus/global-console.tsx'))
  && /setUnattendedEnabled\(v\)/.test(read('src/components/olympus/global-console.tsx')));

const main = read('electron/main.ts');
check('G1: hardware acceleration stays the default with safe GPU/WebGL/VA-API flags',
  /enable-gpu-rasterization/.test(main) && /ignore-gpu-blocklist/.test(main) && /enable-zero-copy/.test(main)
  && /VaapiVideoDecoder/.test(main) && /disable-background-timer-throttling/.test(main) && /backgroundThrottling: false/.test(main));
check('G2: software fallback remains only the crash/explicit recovery path',
  /gpuMarkerPersisted/.test(main) && /gpuExplicitlyOff/.test(main) && /gpuCrashCount >= 2/.test(main) && /disable-webgl/.test(main));
const pkg = JSON.parse(read('package.json'));
check('G3: GPU diagnose script reports the marker and can reset it',
  pkg.scripts['gpu:diagnose'] === 'node scripts/gpu-diagnose.mjs'
  && /gpu-fallback/.test(read('scripts/gpu-diagnose.mjs')) && /--reset/.test(read('scripts/gpu-diagnose.mjs')));

console.log(failures ? `\nv0170-features: ${failures} failure(s)` : '\nv0170-features: all checks passed');
process.exit(failures ? 1 : 0);
