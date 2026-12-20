#!/usr/bin/env node
/**
 * v0159-features.test.mjs — v0.1.59 Refinement & Hygiene contract.
 *
 * Pins the user-visible v0.1.59 deliverables:
 *   L  live limits (Favorites + Free, 8-language i18n, theme tokens)
 *   B  BrowserBox tabs + default favorites + pin/unpin + DuckDuckGo search
 *   W  OLYMPUS Guide wizard (first run + once-per-version updates + permanent access)
 *   S  ZEN removed from UI/strategies; automatic presets + connected-only Builder
 *   D  docs hygiene (D-17 ignores git-ignored local docs)
 *
 * Run: npx tsx scripts/v0159-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -- ${detail}`}`);
  if (!ok) failures++;
}

// L — live limits
const limitsUi = read('src/components/olympus/subscription-limits.tsx');
const subs = read('src/lib/subscriptions.ts');
check('L1: limits UI uses localized keys and theme tokens only',
  /t\('limits\.title'/.test(limitsUi) && /t\('limits\.favorites'/.test(limitsUi) && /t\('limits\.free'/.test(limitsUi)
  && /t\('limits\.used'/.test(limitsUi) && /t\('limits\.freeLeft'/.test(limitsUi) && /resetAt/.test(limitsUi)
  && /bg-olympus-|text-olympus-|border-olympus-/.test(limitsUi) && !/#[0-9a-fA-F]{6}/.test(limitsUi)
  && !/[áàâãéêíóôõúç]/i.test(limitsUi.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')),
  'limits UI check failed');
check('L2: subscriptions expose Favorites (ChatGPT, OpenCode Go, Cloudflare) + Free (NVIDIA, OpenCode, OpenCode GO, OpenRouter)',
  /tier: 'favorite'/.test(subs) && /tier: 'favorite' \| 'free'/.test(subs) && /extra\('nvidia',[^\n]*'free'/.test(subs)
  && ['chatgpt', 'opencode-go', 'cloudflare', 'nvidia', 'opencode-free', 'opencode-go-free', 'openrouter'].every((id) => subs.includes(`'${id}'`)),
  'provider tiers missing');

// B — BrowserBox
const browser = read('src/components/olympus/browser-box.tsx');
check('B1: BrowserBox has tabs, default favorites and pin/unpin',
  /role="tablist"/.test(browser) && /Mission/.test(browser) && /OpenCode/.test(browser) && /GitHub/.test(browser) && /DuckDuckGo AI/.test(browser)
  && /BOOKMARKS_KEY/.test(browser) && /t\('browser\.pin'/.test(browser) && /t\('browser\.unpin'/.test(browser),
  'tabs/favorites/pin missing');
check('B2: BrowserBox URL bar searches DuckDuckGo and is localized',
  /duckduckgo\.com\/\?q=/.test(browser) && /t\('browser\.addressPlaceholder'/.test(browser) && /useLanguage\(\)/.test(browser) && /sandbox=/.test(browser),
  'search/i18n/sandbox check failed');

// W — Guide wizard
const wizard = read('src/components/olympus/onboarding-wizard.tsx');
const onboardingRoute = read('src/app/api/olympus/onboarding/route.ts');
const page = read('src/app/page.tsx');
const statusBar = read('src/components/olympus/status-bar.tsx');
check('W1: wizard has first-run steps + update mode in 8 languages',
  /wiz\.welcomeTitle/.test(wizard) && /wiz\.updatesTitle/.test(wizard) && /patch-notes\.json/.test(wizard)
  && /wiz\.autoEco/.test(wizard) && /wiz\.autoBurn/.test(wizard) && /totalSteps = 4/.test(wizard)
  && /useLanguage\(\)/.test(wizard) && /olympus:strategy-changed/.test(wizard),
  'wizard steps/update/i18n missing');
check('W2: onboarding API stores completed + seenVersion and derives needsUpdate',
  /seenVersion/.test(onboardingRoute) && /needsUpdate: state\.completed/.test(onboardingRoute) && /raw\.startsWith\('\{'\)/.test(onboardingRoute)
  && /mode === 'updates'/.test(wizard),
  'onboarding state missing');
check('W3: guide opens once per version and has permanent access from the status bar',
  /d\?\.completed === false \|\| d\?\.needsUpdate === true/.test(page) && /olympus:open-guide/.test(page)
  && /olympus:open-guide/.test(statusBar) && /data-guide-access/.test(statusBar) && /t\('wiz\.guide'/.test(statusBar),
  'auto-open or permanent access missing');

// S — ZEN removed, automatic presets, connected-only Builder
const provider = read('src/components/olympus/provider-settings.tsx');
const builder = read('src/components/olympus/strategy-builder.tsx');
const settings = read('src/components/olympus/settings-dialog.tsx');
const dJson = JSON.parse(read('builds/d.json'));
check('S1: ZEN strategy labels removed from the v0.1.59 UI surfaces',
  !/zenStrategies/.test(provider) && !/ZEN API/.test(provider) && !/zenStrategies/.test(settings)
  && !/setRegisteredOnly\(false\)/.test(builder) && !/all providers/.test(builder)
  && !/ZEN Max Quality/.test(wizard) && !/128-agent/.test(wizard),
  'ZEN or legacy strategy UI remains');
check('S2: LLM Strategy is automatic presets + empty-by-default My strategies; Builder is connected-only',
  /goStrategies/.test(provider) && /prov\.autoPresets/.test(provider) && /prov\.myStrategies/.test(provider) && /prov\.noCustom/.test(provider)
  && /sb\.connectedOnly/.test(builder) && /registeredOnly/.test(builder),
  'strategy simplification missing');
check('S3: build D documents pay-to-go credit on the connected GO account (legacy requirement kept)',
  Array.isArray(dJson.requires) && dJson.requires.includes('zen') && /pay-to-go/i.test(dJson.name + ' ' + dJson.note),
  'build D note missing');

// D — docs hygiene
const docsCheck = read('scripts/docs-check.mjs');
check('D1: D-17 ignores git-ignored local docs', /check-ignore/.test(docsCheck) && /isGitIgnored\(f\)/.test(docsCheck), 'D-17 ignore missing');

console.log(failures ? `\nv0.1.59 features: ${failures} failure(s)` : '\nv0.1.59 features: all checks passed');
process.exit(failures ? 1 : 0);
