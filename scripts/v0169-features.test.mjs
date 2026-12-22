#!/usr/bin/env node
/**
 * v0169-features.test.mjs — v0.1.69: Dashboard/More dedupe, pinned panes,
 * explanatory LLM Strategy page, full Benchmarks, Vault + extensions card.
 * Also pins the v0.1.68 follow-ups: stored passphrase auto-used and presets
 * wired into model resolution.
 *
 * Run: npx tsx scripts/v0169-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { presetModelForGod, writeUserPresets, defaultUserPresets } from '../src/lib/user-presets.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const bar = read('src/components/olympus/activity-bar.tsx');
check('D1: secondary menu drops God Intelligence and adds Strategy + Vault',
  !/god-intelligence/.test(bar) && /id: 'strategy'/.test(bar) && /id: 'vault'/.test(bar));
check('D2: dock renders pinned panes with a persisted store slice',
  /data-pinned-pane/.test(bar) && /pinnedPanes/.test(bar)
  && /pinnedPanes: string\[\]/.test(read('src/lib/olympus-store.ts')) && /togglePinPane/.test(read('src/lib/olympus-store.ts'))
  && /olympus:pinned-panes-v1/.test(read('src/lib/olympus-store.ts')));
const stage = read('src/components/olympus/surface-stage.tsx');
const moreStage = stage.slice(stage.indexOf('function MoreStage'), stage.indexOf('const MARKET_GODS'));
check('D3: MoreStage removes Market, Settings and God Intelligence duplicates',
  moreStage.length > 100 && !/setSurface\('market'\)/.test(moreStage) && !/setSettingsOpen/.test(moreStage) && !/god-intelligence/.test(moreStage)
  && /function MoreStage/.test(stage));
check('D4: MoreStage offers pin toggles and the weekly community radar (editor extensions retired)',
  /data-pin-pane/.test(stage) && /togglePinPane/.test(stage) && /CommunityRadar/.test(stage)
  && !/Editor extensions/.test(stage) && !/data-extensions-card/.test(stage)
  && /data-community-radar/.test(read('src/components/olympus/community-radar.tsx'))
  && /data\/community-radar\.json/.test(read('src/app/api/olympus/community/radar/route.ts')));
const radar = JSON.parse(read('data/community-radar.json'));
const radarUi = read('src/components/olympus/community-radar.tsx');
const radarRoute = read('src/app/api/olympus/community/radar/route.ts');
check('D4b: weekly community radar is curated, live-enriched and installable',
  Array.isArray(radar.entries) && radar.entries.length >= 35
  && ['mcp', 'skill', 'agent', 'tool'].every((k) => radar.entries.some((e) => e.kind === k))
  && radar.entries.every((e) => /^https:\/\/github\.com\/[^/]+\/[^/]+$/.test(e.url) && e.description && e.fit && e.snapshot)
  && /api\.github\.com\/repos\//.test(radarRoute) && /community-radar-live\.json/.test(radarRoute) && /installedSet/.test(radarRoute)
  && /data-radar-entry=/.test(radarUi) && /data-radar-add=/.test(radarUi) && /data-radar-repo=/.test(radarUi)
  && /data-radar-copy=/.test(radarUi) && /\/api\/olympus\/mcp\/add/.test(radarUi) && /olympus:radar-picks-v1/.test(radarUi));
const strategy = read('src/components/olympus/llm-strategy-page.tsx');
check('D5: LLM Strategy is an explanatory page with modes, builds, presets and providers',
  /data-llm-strategy-page/.test(strategy) && /Automatic routing is the default/.test(strategy)
  && /ECO/.test(strategy) && /MODERATE/.test(strategy) && /BURN/.test(strategy)
  && /\/api\/olympus\/policy\/builds/.test(strategy) && /\/api\/olympus\/presets/.test(strategy) && /\/api\/olympus\/auth\/status/.test(strategy)
  && /action: 'save'/.test(strategy) && /action: 'install'/.test(strategy));
const page = read('src/app/page.tsx');
check('D6: SecondaryStage renders strategy and vault panes',
  /leftPane === 'strategy'/.test(page) && /leftPane === 'vault'/.test(page) && /LLMStrategyPage/.test(page) && /VaultSummary/.test(page));
const bench = read('src/components/olympus/benchmarks-panel.tsx');
check('D7: Benchmarks page explains optional local recording and keeps project/global + off-by-default',
  /data-benchmarks-guide/.test(bench) && /Recording is OFF by default/.test(bench) && /'project' \| 'global'/.test(bench) && /recording \? '● REC' : 'OFF'/.test(bench));

// v0.1.68 follow-ups
const mission = read('src/app/api/olympus/mission/route.ts');
check('M1: capsule action auto-uses the stored/generated Mission passphrase',
  /ensureMissionPassphrase/.test(mission) && /String\(body\.passphrase \|\| ''\)\.trim\(\) \|\| ensureMissionPassphrase\(\)\.passphrase/.test(mission));
const settings = read('src/components/olympus/settings-dialog.tsx');
check('M2: Settings masks the stored passphrase input', /type="password" value=\{missionPassphrase\}/.test(settings));
const agent = read('src/lib/agent-model.ts');
check('M3: active user preset is consulted in model resolution (after pin, before configured strategy)',
  /presetModelForGod/.test(agent) && /pinnedModelForGod\(god\) \|\| presetModelForGod\(god\) \|\| configuredModelForGod\(god\)/.test(agent));
const ph = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-preset-route-'));
writeUserPresets({ ...defaultUserPresets(), activePresetId: 'p1', presets: [{ id: 'p1', name: 'P1', basedOn: 'balanced', models: { apollo: 'opencode-go/deepseek-v4.1-flash' } }] }, ph);
check('M4: presetModelForGod resolves the active preset per god and returns null for unset gods',
  presetModelForGod('apollo', ph) === 'opencode-go/deepseek-v4.1-flash' && presetModelForGod('athena', ph) === null);
fs.rmSync(ph, { recursive: true, force: true });

console.log(failures ? `\nv0169-features: ${failures} failure(s)` : '\nv0169-features: all checks passed');
process.exit(failures ? 1 : 0);
