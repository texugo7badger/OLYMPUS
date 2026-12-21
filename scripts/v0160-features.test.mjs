#!/usr/bin/env node
/**
 * v0160-features.test.mjs — v0.1.60: real connections, real cost, automatic UI.
 *
 * Checks:
 *   C  connection detection from OpenCode v2 DB + integration env
 *      (OpenAI, Cloudflare Workers AI, OpenRouter, NVIDIA, OpenCode, GO)
 *   K  cost window: one live limits card, real ledger summary, no duplicate
 *      GO bars/forecast/burn and no per-god model table or strategy chip
 *   A  automatic settings + lean Market (no browser/builds/settings cards)
 *   B  browser fluidity (blank start, mounted tabs, memoized viewport, draft)
 *   P  preview fluidity (memo surface, slower probe, short route probes)
 *
 * Run: npx tsx scripts/v0160-features.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { getSubscriptionSnapshot, resetSubscriptionCache, resolveSubscriptionAuth } from '../src/lib/subscriptions.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  -- ${detail}`}`);
  if (!ok) failures++;
}

// ── C — OpenCode v2 DB credentials ──────────────────────────────────────────
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-v0160-'));
const dbFile = path.join(tmp, 'opencode.db');
const db = new Database(dbFile);
db.exec('CREATE TABLE credential (id TEXT, integration_id TEXT, label TEXT, value TEXT, active INTEGER)');
const insert = db.prepare('INSERT INTO credential (id, integration_id, label, value, active) VALUES (?, ?, ?, ?, 1)');
insert.run('c1', 'opencode-go', 'OpenCode Go', JSON.stringify({ type: 'key', key: 'db-go-secret-key' }));
insert.run('c2', 'openai', 'OpenAI', JSON.stringify({ type: 'oauth', access: 'db-openai-oauth-token', metadata: { email: 'user@example.com' } }));
insert.run('c3', 'cloudflare-workers-ai', 'Cloudflare Workers AI', JSON.stringify({ type: 'key', key: 'db-cf-secret-key', metadata: { accountId: 'acct-1234567890' } }));
insert.run('c4', 'openrouter', 'OpenRouter', JSON.stringify({ type: 'key', key: 'db-or-secret-key' }));
insert.run('c5', 'nvidia', 'Nvidia', JSON.stringify({ type: 'key', key: 'db-nv-secret-key' }));
insert.run('c6', 'opencode', 'Default', JSON.stringify({ type: 'oauth', access: 'db-opencode-oauth-token' }));
db.close();

const prev = {
  dataDir: process.env.OPENCODE_DATA_DIR,
  creds: process.env.OPENCODE_CREDENTIALS_CONTENT,
  auth: process.env.OPENCODE_AUTH_CONTENT,
  go: process.env.OPENCODE_GO_API_KEY,
  gpt: process.env.CHATGPT_ACCESS_TOKEN,
  gptAlt: process.env.OPENAI_CODEX_ACCESS_TOKEN,
  openaiKey: process.env.OPENAI_API_KEY,
  cf: process.env.CLOUDFLARE_API_TOKEN,
  cfAcct: process.env.CLOUDFLARE_ACCOUNT_ID,
  home: process.env.HOME,
};
process.env.OPENCODE_DATA_DIR = tmp;
delete process.env.OPENCODE_CREDENTIALS_CONTENT;
process.env.OPENCODE_AUTH_CONTENT = '{}';
delete process.env.OPENCODE_GO_API_KEY;
delete process.env.CHATGPT_ACCESS_TOKEN;
delete process.env.OPENAI_CODEX_ACCESS_TOKEN;
delete process.env.OPENAI_API_KEY;
delete process.env.CLOUDFLARE_API_TOKEN;
delete process.env.CLOUDFLARE_ACCOUNT_ID;
process.env.HOME = tmp;
resetSubscriptionCache();

const auth = resolveSubscriptionAuth();
check('C1: OpenCode v2 DB credentials are detected (GO, OpenAI, Cloudflare, OpenRouter, NVIDIA, OpenCode)',
  auth.go.key === 'db-go-secret-key' && auth.go.source === 'opencode db'
  && auth.chatgpt.token === 'db-openai-oauth-token' && auth.chatgpt.source === 'opencode db'
  && auth.extras.cloudflare.token === 'db-cf-secret-key' && auth.extras.cloudflare.accountId === 'acct-1234567890' && auth.extras.cloudflare.source === 'opencode db'
  && auth.extras.openrouter.key === 'db-or-secret-key' && auth.extras.nvidia.key === 'db-nv-secret-key'
  && auth.extras.opencodeFree.connected === true,
  JSON.stringify({ go: auth.go.source, gpt: auth.chatgpt.source, cf: auth.extras.cloudflare.source, or: auth.extras.openrouter.source }));

const seenUrls = [];
const mockFetch = async (url) => {
  const u = String(url);
  seenUrls.push(u);
  if (u.includes('opencode.ai')) {
    return { ok: true, status: 200, json: async () => ({ plan: 'go', usage: { rolling: { percent: 5, resetsAt: '2026-12-20T00:00:00Z' }, weekly: { percent: 10, resetsAt: '2026-12-25T00:00:00Z' }, monthly: { percent: 20, resetsAt: '2027-01-05T00:00:00Z' } } }) };
  }
  if (u.includes('cloudflare.com')) {
    return { ok: true, status: 200, json: async () => ({ success: true, result: { status: 'active' } }) };
  }
  return { ok: false, status: 404, json: async () => ({}) };
};
const snap = await getSubscriptionSnapshot({ force: true, fetchImpl: mockFetch });
const byId = Object.fromEntries(snap.providers.map((p) => [p.id, p]));
const snapText = JSON.stringify(snap);
check('C2: live snapshot shows OpenCode Go, OpenAI and Cloudflare Workers AI as connected',
  byId['opencode-go']?.status === 'live' && byId.chatgpt?.status === 'connected' && byId.chatgpt?.source === 'configured'
  && byId.cloudflare?.status === 'live' && byId.cloudflare?.source === 'live-api'
  && byId.openrouter?.status === 'live' && byId.nvidia?.status === 'live' && byId['opencode-free']?.status === 'live'
  && snap.combined.connected === 3 && snap.combined.total === 3,
  JSON.stringify({ go: byId['opencode-go']?.status, gpt: byId.chatgpt?.status, cf: byId.cloudflare?.status, combined: snap.combined }));
check('C3: credentials never leak into the snapshot and OpenAI without live windows is not fetched',
  !snapText.includes('db-go-secret-key') && !snapText.includes('db-openai-oauth-token') && !snapText.includes('db-cf-secret-key')
  && !seenUrls.some((u) => u.includes('chatgpt.com')),
  `leak or unexpected fetch: ${seenUrls.join(',')}`);

// integration env (~/.olympus/.env) is read too (keys saved outside the shell)
const home2 = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-v0160-home-'));
fs.mkdirSync(path.join(home2, '.olympus'), { recursive: true });
fs.writeFileSync(path.join(home2, '.olympus', '.env'), 'OPENAI_API_KEY=sk-from-home-env\n');
delete process.env.OPENCODE_DATA_DIR;
process.env.HOME = home2;
resetSubscriptionCache();
const auth2 = resolveSubscriptionAuth();
check('C4: ~/.olympus/.env keys are detected (OPENAI_API_KEY)', auth2.chatgpt.apiKey === 'sk-from-home-env' && auth2.chatgpt.apiKeySource === 'env', JSON.stringify({ apiKey: Boolean(auth2.chatgpt.apiKey), source: auth2.chatgpt.apiKeySource }));

// restore env
if (prev.dataDir === undefined) delete process.env.OPENCODE_DATA_DIR; else process.env.OPENCODE_DATA_DIR = prev.dataDir;
if (prev.creds === undefined) delete process.env.OPENCODE_CREDENTIALS_CONTENT; else process.env.OPENCODE_CREDENTIALS_CONTENT = prev.creds;
if (prev.auth === undefined) delete process.env.OPENCODE_AUTH_CONTENT; else process.env.OPENCODE_AUTH_CONTENT = prev.auth;
if (prev.go === undefined) delete process.env.OPENCODE_GO_API_KEY; else process.env.OPENCODE_GO_API_KEY = prev.go;
if (prev.gpt === undefined) delete process.env.CHATGPT_ACCESS_TOKEN; else process.env.CHATGPT_ACCESS_TOKEN = prev.gpt;
if (prev.gptAlt === undefined) delete process.env.OPENAI_CODEX_ACCESS_TOKEN; else process.env.OPENAI_CODEX_ACCESS_TOKEN = prev.gptAlt;
if (prev.openaiKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = prev.openaiKey;
if (prev.cf === undefined) delete process.env.CLOUDFLARE_API_TOKEN; else process.env.CLOUDFLARE_API_TOKEN = prev.cf;
if (prev.cfAcct === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID; else process.env.CLOUDFLARE_ACCOUNT_ID = prev.cfAcct;
if (prev.home === undefined) delete process.env.HOME; else process.env.HOME = prev.home;
resetSubscriptionCache();
fs.rmSync(tmp, { recursive: true, force: true });
fs.rmSync(home2, { recursive: true, force: true });

// ── K — real cost window ────────────────────────────────────────────────────
const cost = read('src/components/olympus/cost-dashboard.tsx');
const subs = read('src/lib/subscriptions.ts');
check('K1: cost window mounts one live limits card and no duplicate GO bars/forecast/burn',
  /<SubscriptionLimits/.test(cost) && !/GoUsageBar|GoForecastChart|BurnPanel/.test(cost),
  'duplicate cost widgets remain');
check('K2: cost window drops per-god model presets and strategy chips; shows ledger providers + recent requests',
  !/GodRow|fetchAllDispatchCatalogs|strategyLabel|useActiveStrategy|setStrategy/.test(cost) && /cost\.ledgerProviders/.test(cost) && /cost\.recentRequests/.test(cost) && /cost\.noEvents/.test(cost),
  'legacy presets remain in Cost');
check('K3: subscriptions read OpenCode v2 DB + integration env + metadata accountId',
  /credential WHERE active = 1/.test(subs) && /loadIntegrationEnv/.test(subs) && /metadata\?\.accountId/.test(subs) && /opencode db/.test(subs),
  'connection sources missing');
const olympusLib = read('src/lib/olympus.ts');
check('K4: costSummary exposes a provider breakdown from the ledger', /providerBuckets/.test(olympusLib) && /providers,\n\s+project: projectFilter/.test(olympusLib), 'provider breakdown missing');
const chip = read('src/components/olympus/status-cost-chip.tsx');
check('K5: status cost chip opens the Cost surface and shows no strategy label', /setSurface\('cost'\)/.test(chip) && !/useActiveStrategy|strategyText/.test(chip), 'status chip still strategy-bound');

// ── A — automatic settings + lean Market ────────────────────────────────────
const settings = read('src/components/olympus/settings-dialog.tsx');
check('A1: Settings keeps automatic routing default, drops the old per-god grid/budget wall and restores the Builds box (v0.2.4)',
  !/STRATEGY_MODELS|perGodModel|Per-God|settings\.budgetTitle|budget-guard|spend-guard|startStrategyTrial/.test(settings)
  && /data-builds-box/.test(settings) && /setBuilderOpen/.test(settings) && /<StrategyBuilder/.test(settings)
  && /settings\.autoTitle/.test(settings) && /settings\.autoBody/.test(settings) && /data-auto-routing/.test(settings),
  'automatic routing or Builds box drifted');
check('A2: Settings keeps Mission & privacy, Appearance, presets, Brain and the collapsed Advanced cards',
  /data-mission-settings/.test(settings) && /settings\.appearance/.test(settings) && /data-presets-section/.test(settings) && /data-brain-section/.test(settings) && /SystemHealthCard/.test(settings) && /BrainV2Card/.test(settings) && /ResourceGovernorCard/.test(settings),
  'required settings sections missing');
const stage = read('src/components/olympus/surface-stage.tsx');
check('A3: Market embeds the browser in its own tab (v0.1.73) and drops preset Builds/Settings cards',
  /data-market-browser/.test(stage) && /<BrowserBox compact/.test(stage) && !/id: 'builds'|id: 'settings'/.test(stage) && /market\.mcp/.test(stage) && /market\.skills/.test(stage),
  'Market browser tab or cards drifted');
const bar = read('src/components/olympus/activity-bar.tsx');
check('A4: More pane drops the legacy provider-settings (LLM strategy) entry', !/provider-settings/.test(bar), 'provider-settings still in the dock');

// ── B — browser fluidity ────────────────────────────────────────────────────
const browser = read('src/components/olympus/browser-box.tsx');
check('B1: BrowserBox starts blank, mounts tabs lazily and keeps visited tabs mounted',
  /initialUrl = BLANK/.test(browser) && /mountedIds/.test(browser) && /data-browser-tab-panel/.test(browser) && /display: 'none'/.test(browser) && /browser\.startHint/.test(browser),
  'browser tab persistence/start page missing');
check('B2: BrowserBox memoizes the viewport and keeps the address bar in local draft state',
  /memo\(function TabViewport/.test(browser) && /addressDraft/.test(browser) && /useState<boolean>\(\(\) => typeof window/.test(browser),
  'browser memo/draft/lazy electron missing');

// ── P — preview fluidity ────────────────────────────────────────────────────
const live = read('src/components/olympus/live-preview.tsx');
const surface = read('src/components/olympus/preview-surface.tsx');
const liveRoute = read('src/app/api/olympus/live-preview/route.ts');
const previewRoute = read('src/app/api/olympus/projects/preview/route.ts');
const previewWin = read('src/app/preview-window/page.tsx');
check('P1: live preview polls slower, never overlaps probes and does not flash the loader on visibility resume',
  /PROBE_INTERVAL_MS = 6000/.test(live) && /probeInFlightRef/.test(live) && /document\.visibilityState !== 'hidden'/.test(live) && !/setIframeLoaded\(false\); setProbing\(true\)/.test(live),
  'preview polling/reset still heavy');
check('P2: preview routes reuse manager probes and use short bounded probes (no 2.5s retry stack)',
  /manager\?\.running && manager\.url/.test(liveRoute) && /probeDevServer\(port, 800\)/.test(liveRoute)
  && /status\?\.running && status\.url/.test(previewRoute) && /probeDevServer\(port, 800\)/.test(previewRoute) && !/probeDevServer\(port, 2500\)/.test(previewRoute),
  'route probes still heavy');
check('P3: PreviewSurface is memoized; preview window polls every 5s and skips hidden',
  /export default memo\(PreviewSurface\)/.test(surface) && /5_000/.test(previewWin) && /document\.visibilityState !== 'hidden'/.test(previewWin) && /inFlight/.test(previewWin),
  'surface memo/window polling missing');

console.log(failures ? `\nv0.1.60 features: ${failures} failure(s)` : '\nv0.1.60 features: all checks passed');
process.exit(failures ? 1 : 0);
