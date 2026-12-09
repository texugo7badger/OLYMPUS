#!/usr/bin/env node
/**
 * capacity-unlock.test.mjs — v0.1.40.
 *
 * Proves the Parthenon defect is cured:
 *   1. with the spend guard OFF, the GO monthly 93% no longer zeroes the
 *      local slots (the v0.1.39 card showed 0 projects with no control);
 *   2. manual mode ignores the weekly 97% hard block for NEW campaigns;
 *   3. manual mode opens up to maxWalks / maxOpenTabs instead of the old
 *      2-walk / 1-project policy.
 *
 * Run: npx tsx scripts/capacity-unlock.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-capacity-'));
process.env.OLYMPUS_HOME = TMP;
fs.writeFileSync(path.join(TMP, 'spend-guard.json'), JSON.stringify({
  mode: 'eco', enabled: false, monthlyHardPct: 85, weeklyHardPct: 75, h5HardPct: 40,
  monthlyCapUsd: 200, forwardMonthlyUsd: 20, forwardWeeklyUsd: 5, forwardFiveHourUsd: 0.75,
  updatedAt: new Date().toISOString(),
}, null, 2));
fs.writeFileSync(path.join(TMP, 'go-console.json'), JSON.stringify({
  plan: 'go-plus', monthlyPct: 93, weeklyPct: 97, h5Pct: 17,
  resetAt: '2027-01-05T18:15:00.000Z', capturedAt: new Date().toISOString(),
}, null, 2));
let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 320)}`);
  if (!cond) failures++;
}

async function main() {
  const { capacityAdvice } = await import('../src/lib/capacity-advisor.ts');
  const { computeProjectLimit } = await import('../src/lib/project-limit.ts');

  const advice = capacityAdvice({ cacheMs: 0 });
  expect('manual mode is the default', advice.mode === 'manual', JSON.stringify(advice));
  expect('guard OFF + monthly 93% does not zero the slots', advice.cost.slots > 0, JSON.stringify(advice.cost));
  expect('the Parthenon sees real capacity', advice.walks > 0, JSON.stringify({ walks: advice.walks, binding: advice.binding, ram: advice.ram }));
  expect('quota is a warning, not a block', advice.blocked === false && Boolean(advice.quotaWarning), JSON.stringify({ blocked: advice.blocked, quotaWarning: advice.quotaWarning }));

  const multi = {
    mode: 'manual', maxWalks: 4, maxPreviews: 4, maxOpenTabs: 8,
    quotaBlocks: false, floorMb: 1200, updatedAt: new Date().toISOString(),
  };
  const limit = computeProjectLimit(3, {
    hardware: { cores: 8, totalMemGB: 15, freeMemGB: 6, load1: 1, loadPerCore: 0.125 },
    usage: { monthlyPct: 93, weeklyPct: 97, h5Pct: 17, resetAt: null, weeklyResetAt: null, anchorAgeMs: 1_000 },
    multi,
  });
  expect('manual mode is not blocked by weekly 97%', limit.blocked === false, JSON.stringify(limit));
  expect('manual mode allows 4 walks', limit.maxConcurrentWalks === 4, JSON.stringify(limit));
  expect('manual mode allows 8 open tabs', limit.maxOpenProjects === 8, JSON.stringify(limit));
  expect('the quota override is named', limit.warnings.some((w) => /quota/i.test(w)), JSON.stringify(limit.warnings));

  try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* best effort */ }
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => { console.error(err); process.exit(1); });
