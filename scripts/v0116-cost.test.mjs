#!/usr/bin/env node
/**
 * v0116-cost.test.mjs — v0.1.16: live cost truth, chart scale and i18n.
 *
 * Run: npx tsx scripts/v0116-cost.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-v0116-'));
process.env.OLYMPUS_HOME = HOME;

let passed = 0;
function ok(name, fn) {
  try { fn(); console.log('PASS ', name); passed++; }
  catch (e) { console.log('FAIL ', name, '—', e?.message || e); process.exitCode = 1; }
}
const src = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

const consoleLib = await import(ROOT + '/src/lib/go-console.ts');
const usageLib = await import(ROOT + '/src/lib/go-usage.ts');
const { COST_DICTS } = await import(ROOT + '/src/lib/i18n-cost.ts');
const { t } = await import(ROOT + '/src/lib/i18n.ts');

const now = Date.now();
consoleLib.writeGoConsoleAnchor({
  plan: 'go-plus', monthlyPct: 76, h5Pct: 0, weeklyPct: 41,
  resetAt: '2026-12-05T18:15:00.000Z', capUsd: 149.6,
  localSpendMonthUsd: 99, localSpend5hUsd: 0, localSpend7dUsd: 25, localSpendWeekUsd: 1,
  requests: 22059, tokens: 3633000000, modelMix: [],
  capturedAt: new Date(now).toISOString(), source: 'browser',
});

const fake = {
  plan: 'go-plus', models: [],
  account: {
    monthlyPct: 75, weeklyPct: null, h5Pct: 0,
    spendMonthUsd: 99, spend5hUsd: 0, spend7dUsd: 25, spendWeekUsd: 1,
    capUsd: 149.6, source: 'console', anchorAt: new Date(now - 60_000).toISOString(), anchorAgeMs: 60_000,
    weeklyResetAt: '2026-12-07T00:00:00.000Z', rollingResetAt: null, resetAt: '2026-12-05T18:15:00.000Z',
    requests: 1, tokens: 1, modelMix: [],
    forecast: { model: 'account', currentPct: 75, dailyPct: 3, projectedPct: 88, hitAt: null, resetAt: '2026-12-05T18:15:00.000Z', periodStart: '2026-11-05T18:15:00.000Z', points: [{ ts: '2026-11-05T18:15:00.000Z', pct: 0 }, { ts: new Date(now - 60_000).toISOString(), pct: 75 }] },
  },
  windows: { h5: { pct: null, model: null, resetAt: null }, d7: { pct: null, model: null, resetAt: null }, month: { pct: null, model: null, resetAt: null } },
  binding: null, forecast: null, source: 'local-ledger',
  periodStart: '2026-11-05T18:15:00.000Z', updatedAt: new Date(now).toISOString(), note: '',
};

ok('C1: the live anchor overrides a stale cached 75% with 76%', () => {
  const live = usageLib.overlayLiveAnchor(structuredClone(fake), now);
  assert.equal(live.account.monthlyPct, 76);
  assert.equal(live.account.forecast.currentPct, 76);
  const last = live.account.forecast.points[live.account.forecast.points.length - 1];
  assert.equal(last.pct, 76);
  assert.ok(Date.parse(last.ts) >= now - 1000);
});

ok('C2: the chart uses a 25-step scale and never rounds 76/88 to 200', () => {
  const chart = src('src/components/olympus/go-forecast-chart.tsx');
  assert.match(chart, /Math\.min\(200,[\s\S]{0,120}\/ 25\) \* 25/);
  assert.doesNotMatch(chart, /\/ 100\) \* 100/);
  assert.match(chart, /liveNow/);
  assert.match(chart, /actual\.length >= 2/);
});

ok('C3: chart and usage surface headings are translated', () => {
  assert.equal(t('cost.title', 'pt-BR'), 'Custo');
  assert.equal(t('burn.title', 'pt-BR'), 'Queima inteligente');
  assert.equal(t('go.forecast.monthlyLimit', 'pt-BR'), 'LIMITE MENSAL');
  for (const lang of ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh']) {
    for (const key of ['cost.title', 'cost.reconnecting', 'burn.title', 'burn.errorTimeout', 'go.forecast.stale']) {
      assert.ok(COST_DICTS[lang]?.[key], `${lang} missing ${key}`);
    }
  }
  const chart = src('src/components/olympus/go-forecast-chart.tsx');
  assert.match(chart, /useLanguage/);
  assert.match(chart, /t\('go\.forecast\.renews'/);
});

ok('C4: abort errors are normalized, never printed raw', () => {
  const burn = src('src/components/olympus/burn-panel.tsx');
  const bar = src('src/components/olympus/go-usage-bar.tsx');
  assert.match(burn, /e\?\.name === 'AbortError'/);
  assert.match(bar, /e\?\.name === 'AbortError'/);
  assert.doesNotMatch(burn, /setError\(e\?\.message \|\| String\(e\)\)/);
});

ok('C5: the isolated console sync reaches the main renderer', () => {
  const main = src('electron/main.ts');
  assert.match(main, /olympus:go-console-synced/);
  const preload = src('electron/preload.ts');
  assert.match(preload, /onGoConsoleSynced/);
  const dashboard = src('src/components/olympus/cost-dashboard.tsx');
  assert.match(dashboard, /onGoConsoleSynced/);
});

ok('C6: a single slow cost poll does not flash the reconnect banner', () => {
  const dashboard = src('src/components/olympus/cost-dashboard.tsx');
  assert.match(dashboard, /costFailRef\.current >= 3/);
  assert.match(dashboard, /costFailRef\.current = 0/);
});

console.log(`\nv0116-cost: ${passed} passed${process.exitCode ? ', failures' : ', all green'}.`);
