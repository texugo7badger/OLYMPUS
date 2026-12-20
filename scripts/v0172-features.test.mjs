#!/usr/bin/env node
/**
 * v0172-features.test.mjs — v0.1.72: Cost transparency (provider pins/links,
 * opt-in local telemetry averages, dynamic chart with explanations) and
 * default-off free endpoints with exact model, tokens/s and training warning.
 *
 * Run: npx tsx scripts/v0172-features.test.mjs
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

const cost = read('src/components/olympus/cost-dashboard.tsx');
check('C1: provider rows offer pin (persisted) and external dashboard links',
  /data-pin-provider/.test(cost) && /olympus:cost-provider-pins/.test(cost) && /PROVIDER_LINKS/.test(cost)
  && /data-provider-link/.test(cost) && /platform\.openai\.com\/usage/.test(cost) && /openrouter\.ai\/activity/.test(cost));
check('C2: telemetry averages are opt-in, local-only and off by default',
  /data-cost-telemetry/.test(cost) && /olympus:cost-telemetry/.test(cost) && /local averages/.test(cost)
  && /Nothing is uploaded/.test(cost) && /localStorage\.getItem\('olympus:cost-telemetry'\) === '1'/.test(cost));
check('C3: dynamic chart supports bars/area/line with explanations on the right',
  /data-cost-chart/.test(cost) && /data-chart-mode/.test(cost) && /'bars', 'area', 'line'/.test(cost)
  && /data-cost-explanations/.test(cost) && /lg:grid-cols-\[1\.4fr_1fr\]/.test(cost) && /<svg viewBox="0 0 100 100"/.test(cost));
check('C4: cost explanations cover step cost, list value, invoice unknown, chart and free endpoints',
  /Step cost/.test(cost) && /List value/.test(cost) && /Invoice unknown/.test(cost) && /Free endpoints/.test(cost));

const optin = read('src/components/olympus/free-lanes-optin.tsx');
check('F1: free endpoints panel is default-off, opt-in with revoke and kill switch',
  /data-free-lanes-optin/.test(optin) && /off by default/.test(optin) && /Enable opt-in/.test(optin)
  && /Revoke/.test(optin) && /Kill switch/.test(optin) && /confirm: true/.test(optin));
check('F2: free lanes show exact model/lane, tokens/s and training warning',
  /exact lane/.test(optin) && /tok\/s/.test(optin) && /trainingWarning/.test(optin) && /training YES/.test(optin)
  && /data-free-lane=/.test(optin));
const route = read('src/app/api/olympus/free-lanes/route.ts');
check('F3: free-lanes API is read-auth, read-only and exposes exact model, tokens/s and training warning',
  /requireReadAuth/.test(route) && !/export async function POST/.test(route) && /trainingWarning/.test(route)
  && /tokensPerSec/.test(route) && /model:/.test(route));
const costApi = read('src/app/api/olympus/costs/route.ts');
check('C5: cost API stays ledger-only (no per-god model presets added)',
  !/data-per-god|perGodPreset|GOD_MODEL_PRESETS/.test(cost) && /data-provider-row/.test(cost) && costApi.length > 100);

console.log(failures ? `\nv0172-features: ${failures} failure(s)` : '\nv0172-features: all checks passed');
process.exit(failures ? 1 : 0);
