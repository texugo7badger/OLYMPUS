#!/usr/bin/env node
/**
 * v0176-features.test.mjs — v0.1.76: Symphony 2026 — return_to(god, slice),
 * one writer per surface, layered review, ≤2 cycles, quality cap 30%,
 * cache floor 89.7%.
 *
 * Run: npx tsx scripts/v0176-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CACHE_HIT_FLOOR, MAX_RETURN_CYCLES, QUALITY_BUDGET_CAP, SYMPHONY_2026_SCHEMA,
  checkSymphonyBudget, claimSurface, emptySurfaceRegistry, layeredReview,
  releaseSurface, releaseWriter, returnTo, symphony2026Config,
} from '../src/lib/symphony-2026.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 240)}`);
  if (!ok) failures++;
}

check('S1: constants pin ≤2 cycles, quality cap 30% and cache floor 89.7%',
  MAX_RETURN_CYCLES === 2 && QUALITY_BUDGET_CAP === 0.30 && Math.abs(CACHE_HIT_FLOOR - 0.897) < 1e-9 && SYMPHONY_2026_SCHEMA === 'olympus.symphony-2026/1');

const r1 = returnTo({ god: 'athena', slice: 'src/components/ui/button.tsx', reason: 'fix contrast' });
check('S2: return_to(god, slice) builds a bounded targeted return',
  r1.ok && r1.returnTo?.kind === 'return_to' && r1.returnTo.god === 'athena' && r1.returnTo.slice === 'src/components/ui/button.tsx' && r1.returnTo.cycle === 1);
check('S3: return_to rejects unknown god, empty slice, broad re-plans and cycles > 2',
  !returnTo({ god: 'zeus', slice: 'a' }).ok && !returnTo({ god: 'atlas', slice: '' }).ok
  && !returnTo({ god: 'atlas', slice: '*' }).ok && !returnTo({ god: 'atlas', slice: '**' }).ok
  && returnTo({ god: 'atlas', slice: 'src/a.ts', cycle: 2 }).ok && !returnTo({ god: 'atlas', slice: 'src/a.ts', cycle: 3 }).ok);

let reg = emptySurfaceRegistry();
const c1 = claimSurface(reg, { surface: 'src/a.ts', god: 'hephaestus', hopId: 'h1' });
check('S4: one writer per surface — first claim wins, second writer is refused', c1.ok);
reg = c1.registry;
const c2 = claimSurface(reg, { surface: 'src/a.ts', god: 'athena', hopId: 'h2' });
check('S5: a different god/hop cannot write the same surface while claimed',
  !c2.ok && /already has a writer/.test(c2.reason || ''));
const c3 = claimSurface(reg, { surface: 'src/a.ts', god: 'hephaestus', hopId: 'h1' });
check('S6: the same writer may re-claim idempotently; release frees the surface',
  c3.ok && claimSurface(releaseSurface(reg, 'src/a.ts'), { surface: 'src/a.ts', god: 'athena', hopId: 'h2' }).ok
  && Object.keys(releaseWriter(reg, 'hephaestus', 'h1').writers).length === 0);

check('S7: layered review rejects on failed gates or low rubric with no judgment spend',
  layeredReview({ gatesPassed: false, rubricScore: 1 }).next === 'reject'
  && layeredReview({ gatesPassed: true, rubricScore: 0.4 }).next === 'reject');
check('S8: judgment only runs on survivors and within the 30% quality cap',
  layeredReview({ gatesPassed: true, rubricScore: 0.9, sliceBudgetUsd: 1, judgmentSpentUsd: 0, estimatedJudgmentUsd: 0.1 }).judgmentAllowed
  && !layeredReview({ gatesPassed: true, rubricScore: 0.9, sliceBudgetUsd: 1, judgmentSpentUsd: 0.25, estimatedJudgmentUsd: 0.1 }).judgmentAllowed);

const bOk = checkSymphonyBudget({ sliceBudgetUsd: 2, judgmentSpentUsd: 0.5, cacheHitRate: 0.897, cycles: 2 });
const bBad = checkSymphonyBudget({ sliceBudgetUsd: 2, judgmentSpentUsd: 0.7, cacheHitRate: 0.897, cycles: 3 });
check('S9: budget accepts cap boundary + 89.7% cache + 2 cycles and refuses excess',
  bOk.ok && Math.abs(bOk.qualityCapUsd - 0.6) < 1e-9 && !bBad.ok && bBad.problems.some((p) => /quality cap/.test(p))
  && bBad.problems.some((p) => /cycles/.test(p)));
check('S10: cache floor refuses 89.6% and accepts 89.7%+',
  !checkSymphonyBudget({ sliceBudgetUsd: 1, cacheHitRate: 0.896 }).cacheOk
  && checkSymphonyBudget({ sliceBudgetUsd: 1, cacheHitRate: 0.897 }).cacheOk
  && checkSymphonyBudget({ sliceBudgetUsd: 1, cacheHitRate: 0.95 }).ok);

const route = read('src/app/api/olympus/symphony/route.ts');
check('S11: symphony API is auth-gated, pure (no fs writes) and exposes the four operations',
  /requireAuth/.test(route) && /requireReadAuth/.test(route) && !/writeFileSync/.test(route)
  && /'return_to'/.test(route) && /'claim'/.test(route) && /'review'/.test(route) && /'budget'/.test(route));
check('S12: config advertises the four rules and constants',
  (() => { const c = symphony2026Config(); return c.maxCycles === 2 && c.qualityCap === 0.30 && c.cacheHitFloor === 0.897 && Object.keys(c.rules).length === 5; })());

console.log(failures ? `\nv0176-features: ${failures} failure(s)` : '\nv0176-features: all checks passed');
process.exit(failures ? 1 : 0);
