#!/usr/bin/env node
/**
 * v0173-features.test.mjs — v0.1.73: Market embedded browser + Agents,
 * MCP/Skills/Agents clarity, Craft without Engine bridge/Studio,
 * References websearch + saved/terminal links.
 *
 * Run: npx tsx scripts/v0173-features.test.mjs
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

const stage = read('src/components/olympus/surface-stage.tsx');
const market = stage.slice(stage.indexOf('function MarketStage'), stage.indexOf('type SkillRow'));
check('M1: Market has catalog, embedded browser and agents tabs',
  /data-market-tab/.test(stage) && /'catalog' \| 'browse' \| 'agents'/.test(stage) && /data-market-browser/.test(stage)
  && /<BrowserBox compact initialUrl=/.test(stage) && /data-market-agents/.test(stage));
check('M2: Market explains MCP vs Skills vs Agents vs Craft in plain language',
  /data-market-clarity/.test(stage) && /MCP<\/span> = external tool servers/.test(stage) && /Skills<\/span> = reusable playbooks/.test(stage)
  && /Agents<\/span> = demigod specialists/.test(stage) && /Craft<\/span> = local vendored apps/.test(stage));
check('M3: Agents (demigods) are listed per god from the live dispatch graph',
  /MARKET_GODS/.test(stage) && /dispatch-graph\?god=/.test(stage) && /data-market-agent=/.test(stage) && /demigod-author tool/.test(stage));

const craft = read('src/components/olympus/craft-apps-panel.tsx');
check('C1: Craft removes the Studio card and the Engine bridge strip from the UX',
  !/openStudio/.test(craft) && !/\{studio && \(/.test(craft) && /false && tab === 'apps' && nativeTools/.test(craft)
  && /legacy tools/.test(craft));
check('C2: Craft keeps apps live/vendored with update-to-latest via the vendor updater',
  /update to latest → v/.test(craft) && /vendored/.test(craft) && /live web/.test(craft) && /install\(view\.app, 'web'\)/.test(craft));
check('R1: References embeds web search (BrowserBox) toggled from the toolbar',
  /import BrowserBox from '\.\/browser-box'/.test(craft) && /data-ref-web-toggle/.test(craft) && /data-references-web/.test(craft)
  && /duckduckgo\.com/.test(craft));
check('R2: References saves links (terminal/web) into the learned catalog via /learn',
  /data-references-save-link/.test(craft) && /\/api\/olympus\/ui-references\/learn/.test(craft) && /library: 'community'/.test(craft)
  && /paste a link from the terminal or web/.test(craft));
const learn = read('src/app/api/olympus/ui-references/learn/route.ts');
check('R3: learn route accepts community library and stays auth-gated + validated',
  /'community'/.test(learn) && /requireAuth/.test(learn) && /\^https:\\\/\\\//.test(learn) && /0o600/.test(learn));

console.log(failures ? `\nv0173-features: ${failures} failure(s)` : '\nv0173-features: all checks passed');
process.exit(failures ? 1 : 0);
