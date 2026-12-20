#!/usr/bin/env node
/**
 * v0199-features.test.mjs — v0.1.99: final calibration, pruning, feature freeze.
 *
 * Run: npx tsx scripts/v0199-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ALLOWED_DURING_FREEZE, FEATURE_FREEZE, FREEZE_2026_SCHEMA, FROZEN_SURFACES,
  calibrateLanes, freeze2026Config, guardChange, planPruning,
} from '../src/lib/freeze-2026.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

check('F1: feature freeze is active with frozen surfaces/panes and an explicit allowlist',
  FEATURE_FREEZE === true && FREEZE_2026_SCHEMA === 'olympus.freeze-2026/1'
  && FROZEN_SURFACES.includes('terminal') && FROZEN_SURFACES.includes('brain')
  && JSON.stringify(ALLOWED_DURING_FREEZE) === JSON.stringify(['bugfix', 'docs', 'tests', 'release-engineering', 'security', 'calibration']));
check('F2: guardChange allows only allowlisted kinds and refuses new/frozen surfaces',
  guardChange({ kind: 'bugfix', name: 'fix-typo' }).allowed
  && guardChange({ kind: 'security', name: 'patch' }).allowed
  && !guardChange({ kind: 'feature', name: 'new-chat' }).allowed
  && !guardChange({ kind: 'bugfix', name: 'terminal' }).allowed
  && !guardChange({ kind: 'bugfix', name: '' }).allowed);
const now = Date.parse('2026-12-20T00:00:00Z');
const items = [
  { id: 'kernel-x', area: 'kernel', enabledByDefault: true, usageCount: 0 },
  { id: 'gates-x', area: 'gates', enabledByDefault: true, usageCount: 0 },
  { id: 'used', area: 'ux', enabledByDefault: true, usageCount: 5, lastUsedAt: '2026-12-18T00:00:00Z' },
  { id: 'kept', area: 'ux', enabledByDefault: false, usageCount: 0, keep: true },
  { id: 'idle-default', area: 'ux', enabledByDefault: true, usageCount: 0 },
  { id: 'idle-optin', area: 'ux', enabledByDefault: false, usageCount: 0 },
];
const report = planPruning(items, now, 45);
const byId = Object.fromEntries(report.decisions.map((d) => [d.id, d]));
check('F3: protected areas (kernel, gates) are never pruned',
  byId['kernel-x'].action === 'keep' && /protected/.test(byId['kernel-x'].reason) && byId['gates-x'].action === 'keep'
  && report.protectedSkipped.includes('kernel-x') && report.protectedSkipped.includes('gates-x'));
check('F4: pruning keeps used/kept items, turns unused default-on into opt-in and prunes only unused opt-in',
  byId['used'].action === 'keep' && byId['kept'].action === 'keep' && byId['idle-default'].action === 'opt-in'
  && byId['idle-optin'].action === 'prune' && report.counts.keep === 4 && report.counts['opt-in'] === 1 && report.counts.prune === 1);
const cal = calibrateLanes([
  { lane: 'go', compositeScore: 88, blendedPriceUsd: 0.2 },
  { lane: 'cheap', compositeScore: 75, blendedPriceUsd: 0.05 },
  { lane: 'stale', compositeScore: 99, blendedPriceUsd: 0.01, stalePrice: true },
  { lane: 'mid', compositeScore: 75, blendedPriceUsd: 0.1 },
]);
check('F5: calibration orders lanes by score (price tie-break) and excludes stale prices',
  cal.recommendedOrder.join(',') === 'go,cheap,mid' && cal.excludedStale.join(',') === 'stale'
  && cal.lanes.length === 3 && cal.thresholds.minQualityScore >= 50 && cal.thresholds.maxBlendedPriceUsd > 0);
check('F6: config lists freeze surfaces, panes, allowlist, protected areas and three rules',
  freeze2026Config().featureFreeze === true && freeze2026Config().frozenSurfaces.length >= 9
  && freeze2026Config().frozenPanes.length >= 8 && Object.keys(freeze2026Config().rules).length === 3);
const route = read('src/app/api/olympus/freeze/route.ts');
check('F7: API is auth-gated, pure (no fs writes) and exposes guard/prune/calibrate',
  /requireReadAuth/.test(route) && /requireAuth/.test(route) && !/writeFileSync/.test(route)
  && /'guard'/.test(route) && /'prune'/.test(route) && /'calibrate'/.test(route));

console.log(failures ? `\nv0199-features: ${failures} failure(s)` : '\nv0199-features: all checks passed');
process.exit(failures ? 1 : 0);
