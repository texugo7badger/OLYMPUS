#!/usr/bin/env node
/**
 * v0164-features.test.mjs — v0.1.64: free-lanes canary R3, Build F (free),
 * opt-in free continuation and DEGRADAÇÃO blocks.
 *
 * Run: npx tsx scripts/v0164-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CANARY_SCHEMA, DEGRADATION_SCHEMA, buildDegradationBlock, canaryKillSwitch,
  evaluateCanaryR3,
} from '../src/lib/free-lanes-canary.ts';
import { validatePolicyBuild, computePolicyBundle } from '../src/lib/policy.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

const granted = { granted: true, grantedAt: '2026-12-20T00:00:00Z', scope: 'free-canary' };
const base = { optIn: true, consent: granted, laneId: 'cloudflare-deepseek-v4.1-flash', dataClass: 'public', training: 'no', samples: 10, gateGreenRate: 0.95, baselineRate: 0.96 };
const pass = evaluateCanaryR3(base);
check('F1: canary passes within 2pp of baseline and continues free with 0 paid calls',
  pass.status === 'passed' && pass.gateGreenOk && pass.deltaPp === -1 && pass.next === 'continue-free' && pass.paidCalls === 0 && pass.schema === CANARY_SCHEMA, JSON.stringify(pass));
const fail = evaluateCanaryR3({ ...base, gateGreenRate: 0.93 });
check('F2: canary below baseline by more than 2pp fails and parks (never paid)',
  fail.status === 'failed' && fail.gateGreenOk === false && fail.next === 'park-never-paid' && fail.paidCalls === 0, JSON.stringify(fail));
check('F3: canary needs explicit consent and opt-in',
  evaluateCanaryR3({ ...base, optIn: false }).status === 'blocked' && evaluateCanaryR3({ ...base, consent: { granted: false } }).status === 'blocked'
  && evaluateCanaryR3({ ...base, consent: { granted: true, revokedAt: '2026-12-20T01:00:00Z' } }).status === 'blocked');
check('F4: data-class gate: secret never, internal requires training=no, public warning',
  evaluateCanaryR3({ ...base, dataClass: 'secret' }).status === 'blocked'
  && evaluateCanaryR3({ ...base, dataClass: 'internal', training: 'yes' }).status === 'blocked'
  && evaluateCanaryR3({ ...base, dataClass: 'internal', training: 'unknown' }).status === 'blocked'
  && evaluateCanaryR3({ ...base, dataClass: 'internal', training: 'no' }).status === 'passed'
  && evaluateCanaryR3({ ...base, training: 'unknown' }).trainingWarning !== null);
check('F5: pending without samples and all-dead parks without paid fallback',
  evaluateCanaryR3({ ...base, samples: 0, gateGreenRate: null }).status === 'pending'
  && evaluateCanaryR3({ ...base, allLanesDead: true }).status === 'blocked' && evaluateCanaryR3({ ...base, allLanesDead: true }).next === 'park-never-paid'
  && evaluateCanaryR3({ ...base, allLanesDead: true }).paidCalls === 0);
check('F6: kill switch blocks the canary and env kill switch is recognized',
  evaluateCanaryR3({ ...base, killSwitch: true }).status === 'blocked' && evaluateCanaryR3({ ...base, killSwitch: true }).reason === 'kill-switch'
  && canaryKillSwitch({ OLYMPUS_FREE_CANARY_KILL: '1' }) && canaryKillSwitch({ OLYMPUS_FREE_CANARY: '0' }) && !canaryKillSwitch({}));

const deg = buildDegradationBlock({ reason: 'free-lane-failed', cause: 'gate-green below baseline', at: '2026-12-20T00:00:00Z' });
check('F7: DEGRADAÇÃO block carries schema, cause, fallback park and 0 paid calls',
  deg.schema === DEGRADATION_SCHEMA && deg.degraded === true && deg.fallback === 'park' && deg.paidCalls === 0 && deg.reason === 'free-lane-failed');

const buildF = JSON.parse(read('builds/f.json'));
const problems = validatePolicyBuild(buildF);
check('F8: Build F (free) validates as a clean opt-in build with no paid subscription',
  problems.length === 0 && buildF.id === 'f' && buildF.requires.length === 0 && buildF.mcp.enabled.length === 0 && buildF.skills.enabled.length === 0
  && buildF.optIn?.judgmentAllowed === false && buildF.optIn?.freeLanes === 'explicit-consent', problems.join('; '));
const bundle = computePolicyBundle(ROOT);
check('F9: policy bundle includes Build F with 8 builds', bundle.builds.some((b) => b.file === 'f.json' && b.valid) && bundle.builds.length === 8, bundle.builds.map((b) => b.file).join(','));

const route = read('src/app/api/olympus/free-lanes/canary/route.ts');
check('F10: canary API is auth-gated, default off and has a kill switch',
  /requireReadAuth/.test(route) && /requireAuth/.test(route) && /confirm !== true/.test(route) && /defaultOff: true/.test(route) && /'kill'/.test(route) && /NO_CACHE_HEADERS/.test(route));

console.log(failures ? `\nv0164-features: ${failures} failure(s)` : '\nv0164-features: all checks passed');
process.exit(failures ? 1 : 0);
