#!/usr/bin/env node
/**
 * v0112-runtime.test.mjs — v0.1.12: the cost/GO stability contract.
 *
 * Pins the pieces that end the self-DoS and the console coupling:
 *   1. the request path reads a compact cache, never the 812 MB ledger;
 *   2. the ledger scans by rowid/time-index in chunks and refreshes by offset;
 *   3. the forecast chart rejects invalid dates/NaN points and never blanks
 *      a valid graph on a slow response;
 *   4. the GO console runs in an isolated BrowserWindow with its own preload;
 *   5. a mark carries DOM element identity, not only coordinates.
 *
 * Run: npx tsx scripts/v0112-runtime.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-v0112-'));
process.env.OLYMPUS_HOME = HOME;

let passed = 0;
function ok(name, fn) {
  try { fn(); console.log('PASS ', name); passed++; }
  catch (e) { console.log('FAIL ', name, '—', e?.message || e); process.exitCode = 1; }
}
const src = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

const goUsage = await import(ROOT + '/src/lib/go-usage.ts');
const ledgerCache = await import(ROOT + '/src/lib/go-ledger-cache.ts');
const marks = await import(ROOT + '/src/lib/marks-store.ts');
const format = await import(ROOT + '/src/lib/marks-format.ts');

const fakeUsage = {
  plan: 'go-plus',
  models: [],
  account: {
    monthlyPct: 76,
    weeklyPct: 41,
    h5Pct: 0,
    spendMonthUsd: 99,
    spend5hUsd: 0,
    spend7dUsd: 25,
    spendWeekUsd: 0,
    capUsd: 149.6,
    source: 'console',
    anchorAt: new Date().toISOString(),
    anchorAgeMs: 0,
    weeklyResetAt: new Date().toISOString(),
    rollingResetAt: null,
    resetAt: '2026-12-05T18:15:00.000Z',
    requests: 22059,
    tokens: 3633000000,
    modelMix: [],
    forecast: null,
  },
  windows: {
    h5: { pct: null, model: null, resetAt: null },
    d7: { pct: null, model: null, resetAt: null },
    month: { pct: null, model: null, resetAt: null },
  },
  binding: null,
  forecast: null,
  source: 'local-ledger',
  periodStart: '2026-11-05T18:15:00.000Z',
  updatedAt: new Date().toISOString(),
  note: '',
};

ok('G1: the compact cache serves a snapshot without warming or scanning', () => {
  ledgerCache.writeLedgerUsageCache({
    version: 2,
    generatedAt: new Date().toISOString(),
    ledgerRows: 57947,
    catalogSource: 'cache',
    catalogModels: 10,
    since: Date.parse('2026-11-05T18:15:00Z'),
    plans: { 'go-plus': fakeUsage },
  });
  const snap = goUsage.getFastUsageSnapshot('go-plus');
  assert.equal(snap.ledgerRows, 57947);
  assert.equal(snap.warming, false);
  assert.equal(snap.usage.account.monthlyPct, 76);
  assert.ok(snap.ledgerAgeMs != null && snap.ledgerAgeMs < 5000);
});

ok('G2: an absent/corrupt cache falls back honestly and never throws', () => {
  fs.writeFileSync(ledgerCache.usageCacheFile(), '{not json');
  const snap = goUsage.getFastUsageSnapshot('go-plus');
  assert.equal(snap.warming, true);
  assert.equal(snap.ledgerRows, 0);
  assert.equal(ledgerCache.readLedgerUsage('go-plus'), null);
});

ok('G3: the request path never calls the blocking ledger scan', () => {
  const route = src('src/app/api/olympus/go-usage/route.ts');
  assert.match(route, /getFastUsageSnapshot/);
  assert.match(route, /void ensureLedgerRefresh\(\)/);
  assert.doesNotMatch(route, /readSpendRows/);
  const usage = src('src/lib/go-usage.ts');
  const start = usage.indexOf('export function getFastUsageSnapshot');
  const fast = usage.slice(start);
  assert.doesNotMatch(fast.slice(0, fast.indexOf('\n}\n') + 3), /readSpendRows|getUsageSnapshot\(/);
});

ok('G4: the ledger is chunked, incremental and time-indexed', () => {
  const ledger = src('src/lib/go-ledger.ts');
  assert.match(ledger, /setImmediate/);
  assert.match(ledger, /LIMIT 200/);
  assert.match(ledger, /i % 40 === 0/);
  assert.match(ledger, /time_created >= \?/);
  assert.match(ledger, /cache\.jsonl/);
  assert.match(ledger, /writeLedgerUsageCache/);
  assert.match(ledger, /createRequire/);
  assert.doesNotMatch(ledger, /readFileSync\(ledger, 'utf-8'\)\.trim\(\)\.split/);
});

ok('G5: the forecast rejects invalid dates/NaN and keeps the last graph', () => {
  const chart = src('src/components/olympus/go-forecast-chart.tsx');
  assert.match(chart, /function sanitizeForecast/);
  assert.match(chart, /validDate\(raw\.periodStart\)/);
  assert.match(chart, /Number\.isFinite\(Number\(p\.pct\)\)/);
  assert.match(chart, /20_000/);
  assert.match(chart, /setRefreshing\(true\)/);
  assert.doesNotMatch(chart, /12_000/);
  assert.match(chart, /stale — console authoritative/);
});

ok('G6: the GO console is isolated in its own window with a crash boundary', () => {
  const main = src('electron/main.ts');
  assert.match(main, /openGoConsoleWindow/);
  assert.match(main, /olympus:open-go-console/);
  assert.match(main, /render-process-gone/);
  assert.match(main, /go-console-preload\.js/);
  const preload = src('electron/go-console-preload.ts');
  assert.match(preload, /olympus:go-console-text/);
  assert.match(preload, /setInterval\(readAndSend, 30_000\)/);
  const frames = src('src/components/olympus/custom-frames.tsx');
  assert.match(frames, /openGoConsole/);
  assert.match(frames, /GO console runs in its own window/);
  const raw = src('src/app/api/olympus/go-usage/console/raw/route.ts');
  assert.match(raw, /parseGoConsoleText/);
});

ok('G7: a mark carries the element identity and the prompt names it', () => {
  marks.writeMarks('aime', [{
    x: 100, y: 80, page: '/', instruction: 'align this card',
    viewport: { width: 1600, height: 1000 },
    element: {
      selector: 'main > section.hero:nth-of-type(1) > button.cta',
      tag: 'button', classes: ['cta'], text: 'Start', testId: 'cta-start',
      rect: { x: 100, y: 80, width: 120, height: 40 },
    },
  }]);
  const list = marks.readMarks('aime');
  assert.equal(list.length, 1);
  assert.equal(list[0].element.selector, 'main > section.hero:nth-of-type(1) > button.cta');
  const prompt = format.marksPrompt('aime', list, 'http://127.0.0.1:3038/', 'apollo');
  assert.match(prompt, /main > section\.hero/);
  assert.match(prompt, /data-testid=cta-start/);
  assert.match(prompt, /align this card/);
});

ok('G8: the element probe is defensive and runs inside the webview', () => {
  const probe = src('src/lib/preview-element.ts');
  assert.match(probe, /document\.elementFromPoint/);
  assert.match(probe, /CSS\.escape/);
  assert.match(probe, /executeWebviewJs/);
  assert.match(probe, /data-testid/);
  const preview = src('src/components/olympus/live-preview.tsx');
  assert.match(preview, /capturePreviewElement/);
  assert.match(preview, /element: pendingMark\.element/);
});

console.log(`\nv0112-runtime: ${passed} passed${process.exitCode ? ', failures' : ', all green'}.`);
