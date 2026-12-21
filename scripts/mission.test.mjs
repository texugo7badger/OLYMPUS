#!/usr/bin/env node
/** mission.test.mjs — v0.1.53: private auto-benchmarks, encrypted contexts, explicit approval. */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { NextRequest } from 'next/server.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let failures = 0;
function expect(name, cond, detail) {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' — ' + String(detail).slice(0, 260)}`);
  if (!cond) failures++;
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-mission-'));
const home = path.join(tmp, 'home');
const vault = path.join(tmp, 'vault');
const workspace = path.join(vault, '07_Reviews', 'mission');
fs.mkdirSync(path.join(home, '.olympus'), { recursive: true });
fs.mkdirSync(path.join(vault, '02_Projects', 'alpha'), { recursive: true });
fs.mkdirSync(path.join(vault, '02_Projects', 'beta'), { recursive: true });
const iso = (ms) => new Date(ms).toISOString();
const T0 = Date.parse('2026-12-15T12:00:00Z');
const rows = [
  { ts: iso(T0 + 1000), hop: 'a1', status: 'completed', durationMs: 100, tokensIn: 10, tokensOut: 5 },
  { ts: iso(T0 + 2000), hop: 'a1', status: 'parked-verify-failed', durationMs: 300, tokensIn: null, tokensOut: null },
  { ts: iso(T0 + 3000), hop: 'a2', status: 'completed', durationMs: 200, tokensIn: 20, tokensOut: 10 },
];
fs.writeFileSync(path.join(vault, '02_Projects', 'alpha', '.olympus-hop-telemetry.jsonl'), rows.map((r) => JSON.stringify({ ...r, reasoning: 'SECRET_REASONING' })).join('\n') + '\n');
fs.writeFileSync(path.join(vault, '02_Projects', 'beta', '.olympus-hop-telemetry.jsonl'), JSON.stringify({ ts: iso(T0 + 4000), hop: 'b1', status: 'completed', durationMs: 50, tokensIn: 1, tokensOut: 1 }) + '\n');
process.env.OLYMPUS_HOME = home;
process.env.OLYMPUS_VAULT = vault;
process.env.OLYMPUS_MISSION_DIR = workspace;
process.env.OLYMPUS_DECISION_LEDGER = '0';

const lib = await import('../src/lib/mission-benchmarks.ts');
const opts = { home, vaultRoot: vault, workspace, now: T0 + 10_000 };
const defaults = lib.loadMissionPreferences(opts);
expect('MS-1: auto benchmark + global session default ON', defaults.autoBenchmark === true && defaults.autoSession === true, JSON.stringify(defaults));
const refreshed = lib.refreshMissionBenchmarks({ ...opts, force: true });
const alpha = refreshed.projects.find((p) => p.slug === 'alpha');
const global = refreshed.global;
expect('MS-2: per-project snapshot aggregates events, tokens, duration and stays honest on spend', alpha?.events === 3 && alpha?.completed === 2 && alpha?.parked === 1 && alpha?.withTokens === 2 && alpha?.tokensIn === 30 && alpha?.tokensOut === 15 && alpha?.durationP50Ms === 200 && alpha?.durationP95Ms === 300 && alpha?.spendUsd === null && alpha?.tag === 'MEASURED', JSON.stringify(alpha));
expect('MS-3: global session includes projects + telemetry + dispatch stats without fake spend', global?.projectsTotal === 2 && global?.projectsWithTelemetry === 2 && global?.events === 4 && global?.dispatches === 0 && global?.dispatchSpendUsd === null && global?.telemetrySpendUsd === null && global?.sourceSha256?.length === 64, JSON.stringify(global));
const globalRaw = fs.readFileSync(path.join(workspace, 'benchmarks', 'global.olycap'), 'utf8');
const alphaRaw = fs.readFileSync(path.join(workspace, 'benchmarks', 'projects', 'alpha.olycap'), 'utf8');
expect('MS-4: snapshots are encrypted at rest and strip reasoning/proposals', !globalRaw.includes('events') && !globalRaw.includes('completed') && !alphaRaw.includes('SECRET_REASONING') && JSON.parse(globalRaw).schema === 'olympus.local-capsule/1' && (fs.statSync(path.join(workspace, 'benchmarks', 'global.olycap')).mode & 0o777) === 0o600, alphaRaw.slice(0, 60));
const readBack = lib.readMissionBenchmarks(opts);
expect('MS-5: local reader decrypts the private snapshots', readBack.global?.events === 4 && readBack.projects.length === 2 && readBack.projects.every((p) => p.privacy === 'local-encrypted'), JSON.stringify(readBack.projects.map((p) => p.slug)));
const tampered = JSON.parse(globalRaw);
tampered.ciphertext = Buffer.from('tampered').toString('base64');
fs.writeFileSync(path.join(workspace, 'benchmarks', 'global.olycap'), JSON.stringify(tampered));
expect('MS-6: tampered ciphertext fails authentication and reads as absent', lib.readMissionBenchmarks(opts).global === null, 'tampered read succeeded');
lib.refreshMissionBenchmarks({ ...opts, force: true });

const meta = lib.saveMissionContext({ slug: 'alpha', title: 'Contexto alpha', content: 'private project notes with secret plan', files: ['src/app.tsx'], source: 'external-cli' }, opts);
const ctxRaw = fs.readFileSync(path.join(workspace, 'contexts', `${meta.id}.olycap`), 'utf8');
expect('MS-7: imported project context is encrypted at rest and never in the repo', meta.private === true && meta.slug === 'alpha' && !ctxRaw.includes('private project notes') && !ctxRaw.includes('src/app.tsx') && JSON.parse(ctxRaw).schema === 'olympus.local-capsule/1', ctxRaw.slice(0, 80));
const listed = lib.listMissionContexts(opts);
expect('MS-8: context list exposes metadata only; open returns the decrypted context', listed.length === 1 && listed[0].id === meta.id && listed[0].title === 'Contexto alpha' && !('content' in listed[0]) && lib.openMissionContext(meta.id, opts)?.content?.includes('private project notes'), JSON.stringify(listed));

const capsule = lib.createAnonymousBenchmarkCapsule('strong passphrase 42', opts);
const capFile = fs.readFileSync(path.join(workspace, 'capsules', `${capsule.id}.olycap`), 'utf8');
expect('MS-9: capsule export is explicit, anonymous and encrypted', capsule.ok && capsule.id.startsWith('cap_') && capFile.includes('AES-256-GCM') && !capFile.includes('alpha') && !capFile.includes('strong passphrase') && !capFile.includes('tokensIn'), capFile.slice(0, 80));
let noSnapshot = null;
try { lib.approveGlobalBenchmarkForMission({ ...opts, workspace: path.join(tmp, 'empty-workspace') }); } catch (e) { noSnapshot = e; }
const approved = lib.approveGlobalBenchmarkForMission(opts);
const approvedRaw = fs.readFileSync(path.join(workspace, 'inbox', 'benchmarks', `${approved.id}.json`), 'utf8');
expect('MS-10: publication requires the explicit approval action and is anonymous', Boolean(noSnapshot) && approved.id.startsWith('BMA-') && approved.candidate.status === 'approved-for-curation' && !approvedRaw.includes('alpha') && !approvedRaw.includes('SECRET') && approvedRaw.includes('MEASURED'), approvedRaw.slice(0, 120));

lib.saveMissionPreferences({ autoBenchmark: false, autoSession: false }, opts);
const skipped = lib.refreshMissionBenchmarks(opts);
expect('MS-11: toggles OFF skip automatic snapshot writes', skipped.global === null && skipped.projects.length === 0 && lib.loadMissionPreferences(opts).autoBenchmark === false, JSON.stringify(skipped));
lib.saveMissionPreferences({ autoBenchmark: true, autoSession: true }, opts);
const status = lib.getMissionStatus(opts);
expect('MS-12: status reports encryption, preferences, private kit state and counts', status.encryption.atRest === 'AES-256-GCM' && status.preferences.autoBenchmark === true && status.kit.name === 'olympus-guide' && status.projects.length === 2 && status.contexts.length === 1 && status.global.events === 4, JSON.stringify({ kit: status.kit, contexts: status.contexts.length }));

// API route: auth guards + real context route writes encrypted
const missionRouteSrc = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/mission/route.ts'), 'utf8');
const contextRouteSrc = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/mission/context/route.ts'), 'utf8');
expect('MS-13: mission API uses auth + no network/passphrase persistence', /export async function GET/.test(missionRouteSrc) && /requireReadAuth\(req\)/.test(missionRouteSrc) && /export async function POST/.test(missionRouteSrc) && /requireAuth\(req\)/.test(missionRouteSrc) && !/fetch\(/.test(missionRouteSrc) && /requireAuth\(req\)/.test(contextRouteSrc) && /private: true/.test(contextRouteSrc), 'route guard missing');
const { POST: postContext } = await import('../src/app/api/olympus/mission/context/route.ts');
const req = new NextRequest('http://127.0.0.1:3737/api/olympus/mission/context', {
  method: 'POST', headers: { host: '127.0.0.1:3737', 'content-type': 'application/json' },
  body: JSON.stringify({ slug: 'beta', title: 'CLI handoff', content: 'from CLI', source: 'cli' }),
});
const res = await postContext(req);
const json = await res.json();
expect('MS-14: context route accepts a local authenticated context and returns private metadata', res.status === 200 && json.ok === true && json.private === true && json.context.slug === 'beta' && !JSON.stringify(json).includes('from CLI'), JSON.stringify(json).slice(0, 200));

// UI + hooks wiring
const settings = fs.readFileSync(path.join(ROOT, 'src/components/olympus/settings-dialog.tsx'), 'utf8');
const bar = fs.readFileSync(path.join(ROOT, 'src/components/olympus/activity-bar.tsx'), 'utf8');
const page = fs.readFileSync(path.join(ROOT, 'src/app/page.tsx'), 'utf8');
const screenStage = fs.readFileSync(path.join(ROOT, 'src/components/olympus/screen-stage.tsx'), 'utf8');
const store = fs.readFileSync(path.join(ROOT, 'src/lib/olympus-store.ts'), 'utf8');
const postRun = fs.readFileSync(path.join(ROOT, 'src/lib/hop-runtime/post-run.ts'), 'utf8');
const action = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/action/route.ts'), 'utf8');
expect('MS-15: Settings has simple Mission & privacy controls with explicit approval button', /data-mission-settings/.test(settings) && /ms\.autoProject/.test(settings) && /ms\.approve/.test(settings) && /ms\.capsuleNote/.test(settings) && /ms\.capsule/.test(settings) && /missionAction\('approve-benchmark'\)/.test(settings) && /ms\.kitOn/.test(settings), 'settings controls missing');
expect('MS-16: full-width secondary stages, create-screen button and split Tab behavior wired', /data-action="create-screen"/.test(bar) && /addCustomScreen/.test(bar) && /group\.setLayout\(\{ left: 0, right: 100 \}\)/.test(page) && /SecondaryStage/.test(page) && /surface === 'screen'/.test(page) && /Tab ·/.test(screenStage) && /data-screen-split/.test(screenStage) && /split-terminal-preview/.test(store), 'screen UI wiring missing');
expect('MS-16b: custom split screens let the user pick 2–4 panes, layout and save presets', /split-custom/.test(store) && /screenPresets/.test(store) && /saveScreenPreset/.test(store) && /applyScreenPreset/.test(store) && /panes\?: ScreenPaneKind\[\]/.test(store) && /custom-split/.test(bar) && /data-split-pane=/.test(bar) && /data-split-layout=/.test(bar) && /data-split-save-preset/.test(bar) && /data-screen-preset=/.test(bar) && /screen\.panes/.test(screenStage) && /data-screen-layout/.test(screenStage), 'custom split builder/presets missing');
expect('MS-17: automatic benchmark refresh hooks campaign end and turn finish', /refreshMissionBenchmarks\(\)/.test(postRun) && /refreshMissionBenchmarks\(\)/.test(action), 'auto hook missing');
const craft = fs.readFileSync(path.join(ROOT, 'scripts/mcp-craft-server.mjs'), 'utf8');
expect('MS-18: olympus-craft exposes olympus_context through local authenticated API', /name: 'olympus_context'/.test(craft) && /\/api\/olympus\/mission\/context/.test(craft) && /OLYMPUS_SESSION_TOKEN/.test(craft) && /Authorization:`Bearer/.test(craft), 'craft context tool missing');

// Real stdio MCP call to a tiny local HTTP server
const captured = [];
const httpServer = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    captured.push({ url: req.url, auth: req.headers.authorization, body: JSON.parse(body || '{}') });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, private: true, context: { id: 'ctx_test', slug: 'alpha', kind: 'project-context' } }));
  });
});
await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
const mcpOut = await new Promise((resolve) => {
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts/mcp-craft-server.mjs')], {
    cwd: ROOT,
    env: { ...process.env, HOME: home, OLYMPUS_APP_PORT: String(httpServer.address().port), OLYMPUS_SESSION_TOKEN: 'test-token', OLYMPUS_CRAFT_MAX_INSTANCES: '99' },
  });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.on('close', () => resolve(out));
  child.stdin.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'olympus_context', arguments: { slug: 'alpha', title: 'CLI', content: 'project context' } } }) + '\n');
});
httpServer.close();
const parsedMcp = JSON.parse(mcpOut.trim().split('\n')[0]);
expect('MS-19: olympus_context stdio call forwards to local API with bearer token and private result', parsedMcp.result?.content?.[0]?.text?.includes('"private":true') && captured[0]?.auth === 'Bearer test-token' && captured[0]?.body?.content === 'project context' && captured[0]?.url === '/api/olympus/mission/context', JSON.stringify(captured[0] || parsedMcp).slice(0, 180));

// v0.1.53 — live multi-subscription limits (fixtures; never real keys).
const subs = await import('../src/lib/subscriptions.ts');
const goParsed = subs.parseGoUsageResponse({
  usage: {
    rolling: { status: 'rate-limited', percent: null, resetsAt: iso(T0 + 3600_000) },
    weekly: { status: 'ok', percent: 16, resetsAt: iso(T0 + 86400_000 * 2) },
    monthly: { status: 'ok', percent: 10, resetsAt: iso(T0 + 86400_000 * 20) },
  },
}, T0);
const gptParsed = subs.parseChatGptUsageResponse({
  plan_type: 'plus',
  rate_limit: {
    primary_window: { used_percent: 100, reset_at: Math.floor((T0 + 3600_000) / 1000), limit_window_seconds: 18000 },
    secondary_window: { used_percent: 16, reset_at: Math.floor((T0 + 86400_000 * 5) / 1000), limit_window_seconds: 604800 },
  },
  credits: { has_credits: false, unlimited: false, balance: '0' },
  rate_limit_reset_credits: { available_count: 0 },
}, T0);
expect('SUB-1: Go parser maps rate-limited rolling to 100% used, weekly/monthly honestly', goParsed.status === 'rate-limited' && goParsed.windows.length === 3 && goParsed.windows[0].usedPct === 100 && goParsed.windows[0].remainingPct === 0 && goParsed.windows[1].usedPct === 16 && goParsed.windows[2].usedPct === 10, JSON.stringify(goParsed));
expect('SUB-2: ChatGPT parser names windows by length, keeps plan, credits and remaining', gptParsed.plan === 'plus' && gptParsed.windows.length === 2 && gptParsed.windows[0].usedPct === 100 && gptParsed.windows[1].usedPct === 16 && gptParsed.credits?.balance === 0 && gptParsed.resetCredits === 0 && gptParsed.status === 'rate-limited', JSON.stringify(gptParsed));
const prevGoKey = process.env.OPENCODE_GO_API_KEY;
const prevGptToken = process.env.CHATGPT_ACCESS_TOKEN;
const prevCreds = process.env.OPENCODE_CREDENTIALS_CONTENT;
const prevAuthContent = process.env.OPENCODE_AUTH_CONTENT;
process.env.OPENCODE_GO_API_KEY = 'test-go-secret';
process.env.CHATGPT_ACCESS_TOKEN = 'test-gpt-secret';
// Hermetic: ignore the host's OpenCode v2 DB / auth.json (real connections).
process.env.OPENCODE_CREDENTIALS_CONTENT = '{}';
process.env.OPENCODE_AUTH_CONTENT = '{}';
subs.resetSubscriptionCache();
const seenAuth = [];
const mockFetch = async (url, init) => {
  seenAuth.push(String(init?.headers?.Authorization || ''));
  const body = String(url).includes('opencode.ai')
    ? { usage: { rolling: { status: 'ok', percent: 4, resetsAt: iso(T0 + 3600_000) }, weekly: { status: 'ok', percent: 12, resetsAt: iso(T0 + 86400_000) }, monthly: { status: 'ok', percent: 9, resetsAt: iso(T0 + 86400_000 * 10) } } }
    : { plan_type: 'plus', rate_limit: { primary_window: { used_percent: 100, reset_at: Math.floor((T0 + 3600_000) / 1000), limit_window_seconds: 18000 }, secondary_window: { used_percent: 16, reset_at: Math.floor((T0 + 86400_000 * 5) / 1000), limit_window_seconds: 604800 } }, credits: { has_credits: false, unlimited: false, balance: '0' } };
  return { ok: true, status: 200, json: async () => body };
};
let snap;
try { snap = await subs.getSubscriptionSnapshot({ now: T0, force: true, fetchImpl: mockFetch }); }
finally {
  if (prevGoKey === undefined) delete process.env.OPENCODE_GO_API_KEY; else process.env.OPENCODE_GO_API_KEY = prevGoKey;
  if (prevGptToken === undefined) delete process.env.CHATGPT_ACCESS_TOKEN; else process.env.CHATGPT_ACCESS_TOKEN = prevGptToken;
  if (prevCreds === undefined) delete process.env.OPENCODE_CREDENTIALS_CONTENT; else process.env.OPENCODE_CREDENTIALS_CONTENT = prevCreds;
  if (prevAuthContent === undefined) delete process.env.OPENCODE_AUTH_CONTENT; else process.env.OPENCODE_AUTH_CONTENT = prevAuthContent;
  subs.resetSubscriptionCache();
}
const snapText = JSON.stringify(snap);
expect('SUB-3: live snapshot combines Go + ChatGPT, uses auth headers only and never leaks tokens', snap.providers[0].status === 'live' && snap.providers[1].status === 'rate-limited' && snap.providers[0].windows[0].usedPct === 4 && snap.providers[1].plan === 'plus' && snap.combined.connected === 2 && snap.combined.worstRemainingPct === 0 && seenAuth.length === 2 && seenAuth.every((h) => h === 'Bearer test-go-secret' || h === 'Bearer test-gpt-secret') && !snapText.includes('test-go-secret') && !snapText.includes('test-gpt-secret'), snapText.slice(0, 220));
const subRoute = fs.readFileSync(path.join(ROOT, 'src/app/api/olympus/subscriptions/route.ts'), 'utf8');
const subLib = fs.readFileSync(path.join(ROOT, 'src/lib/subscriptions.ts'), 'utf8');
const costDash = fs.readFileSync(path.join(ROOT, 'src/components/olympus/cost-dashboard.tsx'), 'utf8');
expect('SUB-4: subscriptions route is read-only/auth and UI respects theme tokens', /export async function GET/.test(subRoute) && /requireReadAuth\(req\)/.test(subRoute) && !/POST|PUT|DELETE/.test(subRoute) && !/console\.log/.test(subLib) && /<SubscriptionLimits/.test(costDash), 'subscription wiring missing');
const subUi = fs.readFileSync(path.join(ROOT, 'src/components/olympus/subscription-limits.tsx'), 'utf8');
expect('SUB-5: subscription card uses theme tokens only (no frozen palette), i18n keys and shows used + free + reset', /bg-olympus-|text-olympus-|border-olympus-/.test(subUi) && !/#[0-9a-fA-F]{6}/.test(subUi) && /limits\.used/.test(subUi) && /limits\.freeLeft/.test(subUi) && /resetAt/.test(subUi), 'theme/privacy UI check failed');

// ai-jail-style optional security profile is documented in roadmap planning (not automatic install)
const guide = fs.readFileSync(path.join(ROOT, 'docs/guide.html'), 'utf8');
expect('MS-20: optional recommended sandbox/security planning is present in Mission data', /ai-jail|sandbox|permission profile/i.test(guide) && /v0\.1\.5[0-9]/.test(guide), 'security plan missing');

console.log(failures === 0 ? '\nmission: all checks passed' : `\nmission: ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
