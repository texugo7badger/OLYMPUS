#!/usr/bin/env node
/**
 * v092-runtime.test.mjs — v0.0.92: the autonomy contract.
 *
 * Pins the four defects that kept AIME at 0/21, plus the phone queue and
 * hibernation expiry:
 *   1. the hop prompt now carries the exact deterministic checks (`## Result`);
 *   2. preflight marks artifact-complete hops done without re-running them;
 *   3. auth/no-route lanes stay blocked until an explicit probe;
 *   4. recovery/quarantine budgets are scoped per campaign, not lifetime;
 *   5. an expired hibernation plan is not a plan;
 *   6. a stale `sending` phone claim is requeued.
 *
 * Run: npx tsx scripts/v092-runtime.test.mjs
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-v092-'));
process.env.OLYMPUS_HOME = HOME;

let passed = 0;
function ok(name, fn) {
  try { fn(); console.log('PASS ', name); passed++; }
  catch (e) { console.log('FAIL ', name, '—', e?.message || e); process.exitCode = 1; }
}
const src = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf-8');

const marks = await import(ROOT + '/src/lib/marks-store.ts');
const format = await import(ROOT + '/src/lib/marks-format.ts');
const laneHealth = await import(ROOT + '/src/lib/lane-health.ts');
const hibernation = await import(ROOT + '/src/lib/hibernation.ts');
const recovery = await import(ROOT + '/src/lib/hop-runtime/recovery.ts');
const queue = await import(ROOT + '/src/lib/prompt-queue.ts');
const drain = await import(ROOT + '/src/lib/prompt-queue-drain.ts');
const design = await import(ROOT + '/src/lib/design-skin.ts');
const walk = await import(ROOT + '/src/lib/hop-runtime/walker.ts');
const previewIsolation = await import(ROOT + '/src/lib/preview-isolation.ts');
const goConsole = await import(ROOT + '/src/lib/go-console.ts');
const burn = await import(ROOT + '/src/lib/burn-policy.ts');
const goRead = await import(ROOT + '/src/lib/go-console-read.ts');
const agentModel = await import(ROOT + '/src/lib/agent-model.ts');
const failureClass = await import(ROOT + '/src/lib/hop-runtime/failure-class.ts');
const overnight = await import(ROOT + '/src/lib/hop-runtime/overnight.ts');
const postRun = await import(ROOT + '/src/lib/hop-runtime/post-run.ts');
const strategies = await import(ROOT + '/src/lib/model-strategies.ts');
const costCaps = await import(ROOT + '/src/lib/cost-caps.ts');
const costForecast = await import(ROOT + '/src/lib/hop-runtime/cost-forecast.ts');
const walkReport = await import(ROOT + '/src/lib/hop-runtime/walk-report.ts');
const olympusData = await import(ROOT + '/src/lib/olympus.ts');
const mediaCaps = await import(ROOT + '/src/lib/media-capabilities.ts');
const godNames = await import(ROOT + '/src/lib/god-names.ts');
const activeStrategy = await import(ROOT + '/src/lib/active-strategy.ts');
const costI18n = await import(ROOT + '/src/lib/i18n-cost.ts');
const imageProviders = await import(ROOT + '/src/lib/image-providers.ts');
const intelI18n = await import(ROOT + '/src/lib/i18n-intel.ts');
const activityI18n = await import(ROOT + '/src/lib/i18n-activity.ts');
const surfacesI18n = await import(ROOT + '/src/lib/i18n-surfaces.ts');
const menusI18n = await import(ROOT + '/src/lib/i18n-menus.ts');
const patchI18n = await import(ROOT + '/src/lib/i18n-patch.ts');
const tabUtils = await import(ROOT + '/src/lib/project-tab-utils.ts');
const tasksSheet = await import(ROOT + '/src/lib/tasks-sheet.ts');
const projectStrategies = await import(ROOT + '/src/lib/project-strategies.ts');
const atlasPause = await import(ROOT + '/src/lib/atlas-pause.ts');
const supervisorRuntime = await import(ROOT + '/src/lib/hop-runtime/supervisor.ts');

ok('M1: a mark queue survives on disk and round-trips', () => {
  marks.writeMarks('aime', [{ x: 10, y: 20, page: '/onboarding', instruction: 'tighten the first gesture', viewport: { width: 1440, height: 900 } }]);
  marks.addMark('aime', { x: 30, y: 40, page: '/auth', instruction: 'make the login card quieter' });
  const list = marks.readMarks('aime');
  assert.equal(list.length, 2);
  assert.equal(list[0].page, '/onboarding');
  assert.equal(list[1].instruction, 'make the login card quieter');
  assert.ok(list.every((m) => m.id && m.createdAt));
});

ok('M2: the copy block and the Apollo prompt carry every mark', () => {
  const list = marks.readMarks('aime');
  const md = format.marksMarkdown('aime', list, 'http://127.0.0.1:3038/');
  assert.match(md, /tighten the first gesture/);
  assert.match(md, /make the login card quieter/);
  const prompt = format.marksPrompt('aime', list, 'http://127.0.0.1:3038/', 'apollo');
  assert.match(prompt, /Approve to send to Atlas/);
  assert.match(prompt, /ONE batch/);
});

ok('M3: remove and clear are durable', () => {
  const list = marks.readMarks('aime');
  marks.removeMark('aime', list[0].id);
  assert.equal(marks.readMarks('aime').length, 1);
  marks.clearMarks('aime');
  assert.equal(marks.readMarks('aime').length, 0);
});

ok('M4: the routes expose the durable queue and the Apollo send', () => {
  const route = src('src/app/api/olympus/marks/route.ts');
  const send = src('src/app/api/olympus/marks/send/route.ts');
  assert.match(route, /writeMarks/);
  assert.match(route, /requireAuth/);
  assert.match(send, /enqueuePrompt\(/);
  assert.match(send, /queued: true/);
  assert.match(send, /target: 'apollo'/);
});

ok('H1: the hop prompt carries the exact checks and the ## Result law', () => {
  const walker = src('src/lib/hop-runtime/walker.ts');
  assert.match(walker, /\[HOP VERIFY — the spine runs these deterministically/);
  assert.match(walker, /file-contains/);
  assert.match(walker, /`## Result`/);
});

ok('H2: preflight verifies file gates before re-running the plan', () => {
  const walker = src('src/lib/hop-runtime/walker.ts');
  assert.match(walker, /preflight verified/);
  assert.match(walker, /verifyHopDeterministic\(h, laneRoot\)\.ok/);
});

ok('H3: the systemic breaker no longer stops the whole campaign', () => {
  const walker = src('src/lib/hop-runtime/walker.ts');
  const block = walker.slice(walker.indexOf('attempts >= 4 && parks'), walker.indexOf('attempts >= 4 && parks') + 700);
  assert.doesNotMatch(block, /stopped = true/);
  assert.match(block, /independent hops continue/);
});

ok('H4: quarantine is scoped to the generation', () => {
  const walker = src('src/lib/hop-runtime/walker.ts');
  assert.match(walker, /sameGeneration/);
  assert.match(walker, /opts\.keepQuarantine && sameGeneration/);
});

ok('L1: auth/no-route lanes do not expire on their own', () => {
  const now = Date.now();
  const entries = {
    qwen: { status: 'auth', at: now - 2 * 3_600_000, retryUntil: now - 3_600_000 },
    dead: { status: 'no-route', at: now - 2 * 3_600_000 },
    deep: { status: 'alive', at: now },
  };
  assert.equal(laneHealth.isLaneAvailable('qwen', entries, now), false);
  assert.equal(laneHealth.isLaneAvailable('dead', entries, now), false);
  assert.equal(laneHealth.isLaneAvailable('deep', entries, now), true);
  const chain = laneHealth.laneChain('qwen', ['deep', 'hy3'], entries, now);
  assert.deepEqual(chain, ['deep', 'hy3']);
});

ok('L2: the lane guard is honest in the walker and god-run', () => {
  assert.match(src('src/lib/hop-runtime/walker.ts'), /isLaneAvailable\(lane\)/);
  assert.match(src('src/lib/god-run.ts'), /GO_FALLBACK_MODEL/);
});

ok('R1: legacy recovery rows do not exhaust a new campaign', () => {
  const lane = path.join(HOME, 'lane-aime');
  fs.mkdirSync(lane, { recursive: true });
  fs.writeFileSync(path.join(lane, '.olympus-hop-state.json'), JSON.stringify({ generation: 22, campaignId: 'cmp_new', completed: [] }) + '\n');
  const legacy = Array.from({ length: 6 }, (_, i) => JSON.stringify({ ts: new Date(Date.now() - 7 * 86400_000).toISOString(), hopId: `old-${i}`, action: 'retry' })).join('\n') + '\n';
  fs.writeFileSync(path.join(lane, '.olympus-recovery.jsonl'), legacy);
  assert.equal(recovery.campaignKey(lane), 'cmp_new');
  const decision = recovery.decideRecovery(lane, {
    ts: new Date().toISOString(), hopId: 'onboarding', god: 'athena', status: 'parked',
    reason: 'dispatch-failed:tool-budget', errorClass: 'tool-budget', failureClass: 'tool-budget',
    lane: 'opencode-go/qwen3.7-plus', nextLane: 'opencode-go/deepseek-v4.1-flash',
    artifactsPresent: [], artifactsMissing: [], verdict: 'REPLAN', recommendation: 'narrow', evidence: 'tool budget',
  });
  assert.equal(decision.action, 'retry');
  assert.equal(decision.kind, 'retry-budget');
});

ok('R2: the campaign budget is the window (12 default), not the old 6', () => {
  const lane = path.join(HOME, 'lane-budget');
  fs.mkdirSync(lane, { recursive: true });
  fs.writeFileSync(path.join(lane, '.olympus-hop-state.json'), JSON.stringify({ generation: 22, campaignId: 'cmp_budget', completed: [] }) + '\n');
  const rows = Array.from({ length: 12 }, (_, i) => JSON.stringify({ ts: new Date().toISOString(), campaignId: 'cmp_budget', hopId: `h-${i}`, action: 'retry' })).join('\n') + '\n';
  fs.writeFileSync(path.join(lane, '.olympus-recovery.jsonl'), rows);
  const decision = recovery.decideRecovery(lane, {
    ts: new Date().toISOString(), hopId: 'onboarding', god: 'athena', status: 'parked',
    reason: 'dispatch-failed:tool-budget', errorClass: 'tool-budget', failureClass: 'tool-budget',
    lane: 'opencode-go/deepseek-v4.1-flash', nextLane: null,
    artifactsPresent: [], artifactsMissing: [], verdict: 'REPLAN', recommendation: 'narrow', evidence: 'tool budget',
  });
  assert.equal(decision.action, 'stop');
  assert.match(decision.message, /12\/12/);
});

ok('HIB1: an expired hibernation plan is not a plan', () => {
  const home = path.join(HOME, 'hib');
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(hibernation.hibernationPlanPath(home), JSON.stringify({ active: true, hours: 4, until: new Date(Date.now() - 60_000).toISOString(), autoResume: true, createdAt: new Date().toISOString() }));
  assert.equal(hibernation.readHibernationPlan(home), null);
  const future = hibernation.writeHibernationPlan({ hours: 2, autoResume: true, home });
  assert.ok(future.until);
  assert.ok(hibernation.readHibernationPlan(home));
});

ok('HIB2: the walker treats the window as a ceiling, not a floor', () => {
  const walker = src('src/lib/hop-runtime/walker.ts');
  assert.match(walker, /Math\.min\(24 \* 3600_000, hibLeft\)/);
  assert.match(walker, /isHibernating\(\) \? 0/);
  assert.match(walker, /!opts\.unattended && !isHibernating\(\) && userIsActive\(\)/);
});

ok('Q1: a stale phone claim is requeued', () => {
  const now = Date.now();
  const item = queue.enqueuePrompt('aime', 'retome o walk', now, { source: 'phone', priority: 'high' });
  assert.ok(item?.id);
  queue.markQueueItem(item.id, 'sending', now - 15 * 60_000);
  assert.equal(queue.listQueue().find((i) => i.id === item.id)?.status, 'sending');
  const recovered = drain.reconcileStalePhoneClaims(now);
  assert.ok(recovered.includes(item.id));
  assert.equal(queue.listQueue().find((i) => i.id === item.id)?.status, 'queued');
});

ok('Q2: the server drain is not gated by hibernation and the phone gets 30 min', () => {
  const drainSrc = src('src/lib/prompt-queue-drain.ts');
  assert.doesNotMatch(drainSrc, /if \(!isHibernating\(\)\)/);
  assert.match(drainSrc, /DISPATCH_TIMEOUT_MS = 30 \* 60_000/);
  assert.match(src('src/app/m/page.tsx'), /30 \* 60_000/);
  assert.match(src('src/app/m/studio/page.tsx'), /30 \* 60_000/);
});

ok('S1: a parked hop outranks a live supervisor in the status', () => {
  const context = src('src/lib/campaign-context.ts');
  const runState = src('src/app/api/olympus/run-state/route.ts');
  assert.match(context, /inFlightCount/);
  assert.match(context, /state\?\.parked\s*\n\s*\? 'PARKED'/);
  assert.match(runState, /hopState\?\.inFlight\?\.length \?\? 0/);
  assert.match(runState, /'parked'/);
});

ok('D1: the Athena skin follows the project contract, not a fixed purple', () => {
  const skin = design.skinFromContract({
    tokens: {
      palette: 'night bed #06071A / surface #0C0E28 / elevated #131534; ONE accent #2B4BD8 with the legibility step #6E82F0; rarity tints bronze #B0793F',
      radius: '0 / 2 / 4',
      density: 'comfortable but compact',
      type: '"Inter", sans-serif',
    },
  });
  assert.equal(skin.source, 'contract');
  assert.equal(skin.accent.toLowerCase(), '#2b4bd8');
  assert.equal(skin.surface.toLowerCase(), '#06071a');
  assert.equal(skin.radius, 4);
  assert.match(skin.font || '', /Inter/);
  const neutral = design.skinFromContract({ tokens: {} });
  assert.equal(neutral.source, 'fallback');
});

ok('T1: the tunnel is supervised when the user asked for it', () => {
  const tunnel = src('src/lib/mobile-tunnel.ts');
  assert.match(tunnel, /ensureTunnel/);
  assert.match(tunnel, /desired: true/);
  assert.match(src('src/instrumentation-node.ts'), /ensureTunnel/);
  assert.match(src('src/app/api/olympus/mobile/tunnel/route.ts'), /const status = tunnelStatus\(\)/);
});

ok('PF1: loopback preview URLs move to the isolated 127.0.0.2 site', () => {
  assert.equal(previewIsolation.iframePreviewUrl('http://127.0.0.1:3038/onboarding?x=1'), 'http://127.0.0.2:3038/onboarding?x=1');
  assert.equal(previewIsolation.iframePreviewUrl('http://localhost:3038/'), 'http://127.0.0.2:3038/');
  assert.equal(previewIsolation.iframePreviewUrl('https://example.com/a'), 'https://example.com/a');
});

ok('PF2: the shell isolates the preview and boots progressively', () => {
  const main = src('electron/main.ts');
  const live = src('src/components/olympus/live-preview.tsx');
  const win = src('src/app/preview-window/page.tsx');
  const surface = src('src/components/olympus/preview-surface.tsx');
  const projectPreview = src('src/app/api/olympus/projects/preview/route.ts');
  const liveRoute = src('src/app/api/olympus/live-preview/route.ts');
  const page = src('src/app/page.tsx');
  assert.match(main, /appendSwitch\('site-per-process'\)/);
  assert.match(live, /PreviewSurface/);
  assert.match(win, /PreviewSurface/);
  assert.match(surface, /createElement\('webview'/);
  assert.doesNotMatch(projectPreview, /isolatedPreviewUrl/);
  assert.doesNotMatch(liveRoute, /isolatedPreviewUrl/);
  assert.match(page, /const critical = \[\s*'\/api\/olympus\/health',\s*'\/api\/olympus\/run-state',\s*'\/api\/olympus\/projects',\s*\]/);
  assert.match(page, /const ready = windowLoaded && dataReady/);
  assert.doesNotMatch(page, /const ready = windowLoaded && pendingPanels === 0/);
});

ok('PF3: the preview keeps the REAL origin (cookies), with the webview as the renderer', () => {
  const isolation = src('src/lib/preview-isolation.ts');
  const surface = src('src/components/olympus/preview-surface.tsx');
  const live = src('src/components/olympus/live-preview.tsx');
  const win = src('src/app/preview-window/page.tsx');
  assert.match(isolation, /export function inElectron/);
  assert.match(surface, /inElectron\(\)/);
  assert.match(surface, /webview/);
  // The 127.0.0.2 alias is the login-losing origin; it must not be the
  // surface URL anymore.
  assert.doesNotMatch(live, /iframePreviewUrl/);
  assert.doesNotMatch(win, /state\?\.isolatedUrl/);
  assert.doesNotMatch(win, /iframePreviewUrl/);
});

ok('MK1: marks become ONE durable Apollo terminal queue item (no parallel plan)', () => {
  const send = src('src/app/api/olympus/marks/send/route.ts');
  const terminal = src('src/components/olympus/interactive-terminal.tsx');
  assert.match(send, /enqueuePrompt\(/);
  assert.match(send, /priority: 'high'/);
  assert.match(send, /source: 'markview'/);
  assert.doesNotMatch(send, /startMarkPlan|runGodTurn|appendGodInbox/);
  assert.match(terminal, /priority !== 'high'/);
  assert.ok(!fs.existsSync(path.join(ROOT, 'src/app/api/olympus/marks/plan/route.ts')));
  assert.ok(!fs.existsSync(path.join(ROOT, 'src/components/olympus/god-chat-modal.tsx')));
});

ok('HB3: hibernation stops idle dev servers and prunes the expired window', () => {
  const hibernate = src('src/app/api/olympus/chat/hibernate/route.ts');
  const manager = src('src/lib/dev-server-manager.ts');
  const hib = src('src/lib/hibernation.ts');
  const live = src('src/components/olympus/live-preview.tsx');
  assert.match(hibernate, /list\(\)/);
  assert.match(hibernate, /stop\(server\.slug\)/);
  assert.match(hibernate, /pruneHibernationPlan/);
  assert.match(manager, /rssMB/);
  assert.match(manager, /no probe evidence/);
  assert.match(manager, /security nudge/);
  assert.match(manager, /readPidRssMB/);
  assert.match(hib, /pruneHibernationPlan/);
  assert.match(live, /sendQueueToApollo/);
  assert.match(live, /marks\/send/);
  assert.match(live, /restart/);
});

async function okAsync(name, fn) {
  try { await fn(); console.log('PASS ', name); passed++; }
  catch (e) { console.log('FAIL ', name, '—', e?.message || e); process.exitCode = 1; }
}

await okAsync('P1: a preflight-completed hop cannot leave a phantom park', async () => {
  const lane = fs.mkdtempSync(path.join(HOME, 'lane-preflight-'));
  const plan = {
    version: 1,
    laneRoot: lane,
    hops: [
      { id: 'a', god: 'apollo', prompt: 'a', artifacts: ['a.md'], verify: { review: 'deterministic', checks: ['file-exists:a.md', 'file-contains:a.md::## Result'] } },
      { id: 'b', god: 'apollo', prompt: 'b', artifacts: ['b.md'], after: ['a'], verify: { review: 'deterministic', checks: ['file-exists:b.md', 'file-contains:b.md::## Result'] } },
    ],
  };
  fs.writeFileSync(path.join(lane, 'a.md'), '# a\n\n## Result\n\nAlready complete.\n');
  fs.writeFileSync(path.join(lane, '.olympus-hop-state.json'), JSON.stringify({
    version: 1, generation: 1, completed: [], quarantined: ['a'], inFlight: [],
    parked: { hopId: 'a', reason: 'old-park', ts: new Date().toISOString() },
    updatedAt: new Date().toISOString(),
  }) + '\n');
  const dispatcher = async (hop) => {
    fs.writeFileSync(path.join(lane, `${hop.id}.md`), `# ${hop.id}\n\n## Result\n\nFixture complete.\n`);
    return { ok: true, exitCode: 0, output: 'ok', tokensIn: 1, tokensOut: 1, retriesAbsorbed: 0, exhausted: false };
  };
  const result = await walk.walkPlan({ plan, dispatcher, stateDir: lane, resume: true });
  assert.ok(result.completed.includes('a') && result.completed.includes('b'), JSON.stringify(result));
  assert.equal(result.parked, null);
  const state = JSON.parse(fs.readFileSync(path.join(lane, '.olympus-hop-state.json'), 'utf8'));
  assert.equal(state.parked, null);
  assert.ok(!state.quarantined.includes('a'));
});

ok('PN1: OpenCode 2.6.6 is pinned and the patch-notes surface is wired', () => {
  const pkg = JSON.parse(src('package.json'));
  assert.equal(pkg.dependencies['@opencode/cli'], '2.6.6');
  assert.equal(pkg.dependencies['@opencode/plugin'], '2.6.6');
  const notes = JSON.parse(src('public/patch-notes.json'));
  assert.equal(notes.current, pkg.version);
  assert.equal(notes.opencode.tested, pkg.dependencies['@opencode/cli']);
  assert.match(notes.opencode.gateCommand, /opencode:gate/);
  const component = src('src/components/olympus/patch-notes.tsx');
  assert.match(component, /opencode-update/);
  assert.match(component, /olympus:open-patch-notes/);
  assert.match(component, /patch-notes\.json/);
  assert.match(component, /PatchNotesTeaser/);
  assert.ok(fs.existsSync(path.join(ROOT, 'src/app/patch-notes/page.tsx')));
  assert.match(src('src/components/olympus/olympus-loader.tsx'), /PatchNotesTeaser/);
  assert.match(src('src/components/olympus/status-bar.tsx'), /olympus:open-patch-notes/);
  assert.match(src('src/app/page.tsx'), /PatchNotesOverlay/);
});

ok('PN2: the GO account anchor and the Monday weekly reset are exact', () => {
  assert.equal(goConsole.nextWeeklyReset(Date.parse('2026-11-20T17:26:00Z')), '2026-11-23T00:00:00.000Z');
  assert.equal(goConsole.parsePct('25,5%'), 25.5);
  const anchor = goConsole.normalizeAnchor({
    plan: 'go-plus', monthlyPct: 25, h5Pct: 3, weeklyPct: 8,
    resetAt: '2026-12-05T18:15:00Z', capUsd: 220,
    localSpendMonthUsd: 55, localSpend5hUsd: 1.5, localSpend7dUsd: 8,
    capturedAt: '2026-11-20T17:56:00Z', source: 'manual',
  });
  assert.ok(anchor);
  const w = goConsole.accountWindows({
    anchor,
    spendMonthUsd: 66, spend5hUsd: 2.5, spend7dUsd: 12,
    now: Date.parse('2026-11-20T18:00:00Z'),
  });
  // v0.0.97 — the console's own numbers, never a local-delta adjustment.
  // v0.1.19.1 — only a FRESH anchor (<5 min, inside its cycle) is current.
  assert.equal(w.status, 'fresh');
  assert.equal(w.monthlyPct, 25);
  assert.equal(w.h5Pct, 3);
  assert.equal(w.weeklyPct, 8);
  assert.ok(w.source === 'console' && w.capUsd === 220);
});

ok('PN2b: a stale or expired anchor is never presented as current', () => {
  const anchor = goConsole.normalizeAnchor({
    plan: 'go-plus', monthlyPct: 99, h5Pct: 9, weeklyPct: 45,
    resetAt: '2027-01-01T18:15:00Z', capUsd: 132,
    localSpendMonthUsd: 130, localSpend5hUsd: 3, localSpend7dUsd: 35,
    capturedAt: '2026-12-05T01:53:00Z', source: 'browser',
  });
  assert.ok(anchor);
  // 18h later, still inside the cycle: stale, not current.
  const stale = goConsole.accountWindows({ anchor, spendMonthUsd: 0, spend5hUsd: 0, spend7dUsd: 0, now: Date.parse('2026-12-05T19:53:00Z') });
  assert.equal(stale.status, 'stale');
  assert.equal(stale.monthlyPct, null);
  assert.equal(stale.lastKnownPct, 99);
  // Past the renewal: expired, and the new cycle starts at the reset.
  const expired = goConsole.accountWindows({ anchor, spendMonthUsd: 0, spend5hUsd: 0, spend7dUsd: 0, now: Date.parse('2027-01-02T00:00:00Z') });
  assert.equal(expired.status, 'expired');
  assert.equal(expired.monthlyPct, null);
  assert.equal(expired.lastKnownPct, 99);
  assert.equal(new Date(expired.cycleStartAt).toISOString(), '2027-01-01T18:15:00.000Z');
});

ok('PN3: the burn policy upgrades a behind-pace month and respects model ceilings', () => {
  const decision = burn.chooseBurnRoster({
    policy: { mode: 'burn', targetPct: 95, modelCeilingPct: 85 },
    accountPct: 25, dailyPct: 1.7, daysLeft: 15, h5Pct: 3, weeklyPct: 8,
    models: [{ model: 'kimi-k2.7-code', pctMonth: 2, limitUsd: null }],
    enabledModels: [],
  });
  assert.equal(decision.blocked, null);
  assert.equal(decision.step, 1);
  // v0.1.18 roster — Apollo's quality lane is DeepSeek V4.1 Flash.
  assert.equal(decision.roster.apollo, 'opencode-go/deepseek-v4.1-flash');
  const capped = burn.chooseBurnRoster({
    policy: { mode: 'burn', targetPct: 95, modelCeilingPct: 85 },
    accountPct: 25, dailyPct: 1.7, daysLeft: 15, h5Pct: 3, weeklyPct: 8,
    models: [{ model: 'kimi-k2.7-code', pctMonth: 90, limitUsd: 60 }],
    enabledModels: [],
  });
  assert.notEqual(capped.roster.apollo, 'opencode-go/kimi-k2.7-code');
  assert.equal(burn.chooseBurnRoster({
    policy: { mode: 'off', targetPct: 95, modelCeilingPct: 85 },
    accountPct: 25, dailyPct: 1.7, daysLeft: 15, h5Pct: 3, weeklyPct: 8, models: [],
  }).blocked, 'off');
});

ok('PN4: hibernate v2 gates active turns, keeps a live preview, and restores idle ones', () => {
  const route = src('src/app/api/olympus/chat/hibernate/route.ts');
  assert.match(route, /waitForActiveRuns/);
  assert.match(route, /keepPreview/);
  assert.match(route, /hibernation-devservers\.json/);
  const main = src('electron/main.ts');
  assert.match(main, /readCloseToHibernate/);
  assert.match(main, /restoreHibernatedDevServers/);
  assert.match(main, /if \(errorCode === -3\) return;/);
  assert.match(main, /if \(hibernating\) return;\n    app\.quit\(\);/);
  assert.match(main, /postJson\('\/api\/olympus\/chat\/hibernate', \{ waitMs: 60_000, forceFree \}, 70_000\)/);
  const prefs = JSON.parse(src('package.json'));
  assert.match(prefs.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
});

ok('PN5: the hibernate HUD collapses to a compact strip from a real button', () => {
  const widget = src('src/app/m/widget/page.tsx');
  const main = src('electron/main.ts');
  assert.match(widget, /olympus:hud-compact/);
  assert.match(widget, /setCompact/);
  assert.match(widget, /Minimize2/);
  assert.ok(fs.existsSync(path.join(ROOT, 'electron', 'hud-preload.ts')));
  assert.match(main, /hud-preload\.js/);
  assert.match(main, /setHudCompact/);
  assert.match(main, /compact \? 340 : 420/);
  assert.match(main, /compact \? 190 : 720/);
});

ok('PN6: the GO console frame parser reads both snapshots exactly', () => {
  const a = goRead.parseGoConsoleText(
    '41% Go Plus usage · Renews Dec 5 · On pace for 82% 5-hour window Resets in 3h 27m 71% used Weekly Resets in 2d 2h 40% used Monthly Resets in 15d 1h 41% used',
    Date.parse('2026-11-20T16:16:00Z'),
  );
  assert.ok(a);
  assert.equal(a.monthlyPct, 41); assert.equal(a.h5Pct, 71); assert.equal(a.weeklyPct, 40);
  assert.equal(a.resetAt, '2026-12-05T18:15:00.000Z');
  const b = goRead.parseGoConsoleText(
    'Monthly 44% used\nGo Plus usage · Renews Dec 5 · On pace for 87%\n5-hour window Resets in 3h 21m 86% used\nWeekly Resets in 2d 2h 46% used',
    Date.parse('2026-11-20T16:30:00Z'),
  );
  assert.ok(b); assert.equal(b.monthlyPct, 44); assert.equal(b.h5Pct, 86); assert.equal(b.weeklyPct, 46);
});

ok('PN7: a stale anchor pauses upgrades; rolling 86 steps down; rolling 100 is a quota hit', () => {
  const base = {
    policy: { mode: 'burn', targetPct: 95, modelCeilingPct: 85 },
    accountPct: 41, dailyPct: 2.7, daysLeft: 14, h5Pct: 71, weeklyPct: 40,
    models: [], enabledModels: [],
  };
  assert.equal(burn.chooseBurnRoster({ ...base, anchorAgeMs: 10 * 60_000 }).blocked, 'stale-anchor');
  const down = burn.chooseBurnRoster({ ...base, anchorAgeMs: 1000, h5Pct: 86 });
  assert.equal(down.step, -1);
  assert.equal(down.blocked, null);
  const hit = burn.chooseBurnRoster({ ...base, anchorAgeMs: 1000, h5Pct: 100, rollingResetAt: '2026-11-20T20:00:00Z' });
  assert.equal(hit.blocked, 'quota-hit');
  assert.equal(hit.resumeAt, '2026-11-20T20:00:00Z');
});

ok('PN8: the unverified qwen lane is guarded to the verified GO fallback', () => {
  assert.equal(agentModel.isUnverifiedQwenLane('opencode-go/qwen3.7-plus'), true);
  assert.equal(agentModel.guardedModelForGod('athena', 'opencode-go/qwen3.7-plus'), 'opencode-go/deepseek-v4.1-flash');
  assert.equal(agentModel.guardedModelForGod('athena', 'opencode-go/kimi-k2.7-code'), 'opencode-go/kimi-k2.7-code');
  assert.match(src('src/app/api/olympus/action/route.ts'), /guardedModelForGod/);
  assert.match(src('src/components/olympus/custom-frames.tsx'), /parseGoConsoleText/);
  assert.match(src('src/components/olympus/custom-frames.tsx'), /olympus:go-console-synced/);
  const panel = src('src/components/olympus/burn-panel.tsx');
  assert.match(panel, /hardPressure/);
  assert.match(panel, /mode\.id === 'burn' \|\| mode\.id === 'pace'/);
  assert.match(src('src/lib/go-console.ts'), /monthlyPct: fresh \? anchor\.monthlyPct : null/);
  const consoleRoute = src('src/app/api/olympus/go-usage/console/route.ts');
  assert.match(consoleRoute, /peekUsageSnapshot/);
  assert.doesNotMatch(consoleRoute, /getUsageSnapshot/);
  assert.match(src('src/lib/hop-runtime/walker.ts'), /readGoConsoleAnchor/);
  assert.match(src('src/lib/hop-runtime/walker.ts'), /anchor\.h5Pct >= 100/);
});


ok('PN9: the GO limit is a quota WAIT, not an unknown stop', () => {
  assert.equal(failureClass.classifyDispatchFailure({ errorClass: 'provider.go-limit', error: 'OpenCode Go 5 hour usage limit reached' }), 'provider-quota');
  assert.equal(failureClass.classifyDispatchFailure({ errorClass: 'provider.quota', error: 'quota exceeded' }), 'provider-quota');
  assert.equal(failureClass.classifyDispatchFailure({ errorClass: 'provider.auth', error: 'OpenCode Go requires an API key' }), 'provider-auth');
  assert.equal(failureClass.classifyDispatchFailure({ errorClass: 'provider.no-route', error: 'model not found' }), 'provider-route');
  assert.equal(failureClass.classifyParkReason('blocked-dependencies', '2 blocked by qa-art-fit'), 'blocked-dependencies');
  assert.equal(failureClass.classifyParkReason('verify-failed', 'MISSING Overall: PASS'), 'verify-failed');
  assert.equal(failureClass.classifyParkReason('tool-budget', 'hop-tool-budget-exceeded'), 'tool-budget');
  const rec = src('src/lib/hop-runtime/recovery.ts');
  assert.match(rec, /case 'provider-quota'/);
  assert.match(rec, /wait-quota/);
  assert.match(rec, /blocked-dependencies/);
});

ok('PN10: the digest counts state-completed hops (6/10, not 4/10)', () => {
  const plan = { hops: [
    { id: 'a', god: 'athena', artifacts: [] }, { id: 'b', god: 'dionysus', artifacts: [] },
  ] };
  const rows = [{ ts: '2026-11-21T00:00:00Z', hop: 'a', god: 'athena', status: 'completed', durationMs: 1, tokensIn: 1, tokensOut: 1 }];
  const digest = overnight.buildOvernightDigest({
    slug: 'aime', laneRoot: '/tmp/aime', plan, rows,
    state: { completed: ['a', 'b'], quarantined: ['qa-x'], parks: {} },
    autoApproved: false, resumeAttempts: 0,
    startedAt: '2026-11-21T00:00:00Z', finishedAt: '2026-11-21T01:00:00Z',
  });
  assert.match(digest, /Completed: 2\/2/);
  assert.match(digest, /Quarantined dependencies: qa-x/);
});

ok('PN11: the terminal meter and the Logs workspace are wired', () => {
  const meter = src('src/app/api/olympus/go-usage/meter/route.ts');
  assert.match(meter, /peekUsageSnapshot/);
  assert.doesNotMatch(meter, /getUsageSnapshot/);
  assert.match(src('src/components/olympus/interactive-terminal.tsx'), /UsageMeter/);
  const logs = src('src/app/api/olympus/logs/route.ts');
  assert.match(logs, /buildLogsPayload/);
  // v0.1.45 — the dock is data-driven; Logs lives in the More grid.
  assert.match(src('src/components/olympus/activity-bar.tsx'), /id: 'logs'/);
  assert.match(src('src/components/olympus/logs-dashboard.tsx'), /HopsTable/);
  assert.match(src('src/lib/logs-index.ts'), /parksByClass/);
  assert.match(src('src/lib/hop-runtime/walker.ts'), /parkMap/);
  assert.match(src('src/lib/hop-runtime/walker.ts'), /retryHopIds/);
  assert.match(src('src/lib/hop-runtime/post-run.ts'), /recoverBlockedDependencies/);
  assert.match(src('src/lib/atlas-warden.ts'), /retryHopIds/);
  assert.match(src('src/lib/hop-runtime/supervisor.ts'), /retry-hops/);
});


ok('PN12: a blocked gate recovers its quarantined dependencies, not the gate', () => {
  const lane = path.join(HOME, 'lane-blocked');
  fs.mkdirSync(lane, { recursive: true });
  const plan = { hops: [
    { id: 'impl', god: 'athena', artifacts: [] },
    { id: 'qa-a', god: 'dionysus', artifacts: [], after: ['impl'] },
    { id: 'qa-b', god: 'dionysus', artifacts: [], after: ['impl'] },
    { id: 'gate', god: 'athena', artifacts: [], after: ['qa-a', 'qa-b'] },
  ] };
  fs.writeFileSync(path.join(lane, 'dispatch-plan.json'), JSON.stringify(plan));
  fs.writeFileSync(path.join(lane, '.olympus-hop-state.json'), JSON.stringify({
    version: 1, generation: 1, campaignId: 'cmp_blocked',
    completed: ['impl'], quarantined: ['qa-a', 'qa-b'],
    parked: { hopId: 'gate', reason: 'blocked-dependencies', errorClass: 'blocked-dependencies', failureClass: 'blocked-dependencies', kind: 'blocked', ts: new Date().toISOString() },
    parks: {
      'qa-a': { hopId: 'qa-a', reason: 'dispatch-failed:tool-budget', errorClass: 'tool-budget', failureClass: 'tool-budget', kind: 'parked', ts: new Date().toISOString() },
      'qa-b': { hopId: 'qa-b', reason: 'verify-failed', errorClass: 'verify-failed', failureClass: 'verify-failed', kind: 'parked', ts: new Date().toISOString() },
      gate: { hopId: 'gate', reason: 'blocked-dependencies', failureClass: 'blocked-dependencies', kind: 'blocked', ts: new Date().toISOString() },
    },
    updatedAt: new Date().toISOString(),
  }));
  const result = postRun.recoverBlockedDependencies(lane, plan);
  assert.deepEqual(result.ids.sort(), ['qa-a', 'qa-b']);
  assert.equal(result.waitMs, 0);
  const red = src('src/lib/hop-runtime/post-run.ts');
  assert.match(red, /retryHopIds: dep\.ids/);
  assert.match(red, /recoverBlockedDependencies/);
});

ok('PN13: the brain keeps its full cloud (no silent auto-lean regression)', () => {
  const brain = src('src/components/olympus/brain-atlas-3d.tsx');
  assert.doesNotMatch(brain, /autoLean/);
  assert.match(brain, /'background', 'haze', 'cloud', 'edges', 'nodes', 'signals', 'labels'/);
  assert.match(brain, /'background', 'cloud', 'edges', 'nodes', 'labels'/);
  assert.match(brain, /idleAutoRotate: opts\.perfPreset !== 'batterySaver'/);
  assert.match(brain, /addEventListener\('pointerup', up, true\)/);
  assert.match(brain, /pauseWhenIdle: opts\.perfPreset === 'batterySaver'/);
  assert.match(brain, /pauseWhenIdle: perfPreset === 'batterySaver'/);
  assert.doesNotMatch(brain, /setEnabledPassesForTest\(new Set\(\[[^\]]*'compass'/);
  // The stale v0.1.4 local build carried the old autoLean chunk; the source
  // guard is the contract a future build must satisfy.
  assert.doesNotMatch(brain, /Auto · lean/);
});

ok('PN14: minimize keeps the window; closing quits by default (v0.1.29)', () => {
  const main = src('electron/main.ts');
  assert.match(main, /olympus:window-minimize[\s\S]{0,120}mainWindow\?\.minimize\(\)/);
  // v0.1.29 — CLOSE MEANS CLOSE. Hibernate is an explicit opt-in; X quits.
  assert.match(main, /readCloseToHibernate\(\)[\s\S]{0,120}void hibernateNow\(\)/);
  const prefs = src('src/lib/power-prefs.ts');
  assert.match(prefs, /closeToHibernate: false/);
  assert.match(prefs, /autoHibernateOnLock: false/);
});

ok('PN15: v0.1.20 plan-aware GO tiers, ZEN caps and custom editing', () => {
  const entries = strategies.strategyEntries();
  const ids = entries.map((e) => e.id);
  // v0.1.48 — the picker exposes exactly the three policy modes in order:
  // ECO / BALANCED / BURN. Legacy/internal lanes still resolve a saved state
  // but are never visible buttons.
  assert.deepEqual(ids, ['go-eco', 'go-balanced', 'go-ultra']);
  assert.deepEqual(entries.map((e) => e.label), ['ECO', 'BALANCED', 'BURN']);
  assert.equal(ids.includes('go-budget'), false);
  assert.equal(ids.includes('go-quality'), false);
  assert.ok(strategies.LLM_STRATEGIES['go-budget']);
  assert.ok(strategies.LLM_STRATEGIES['go-quality']);
  const go = strategies.resolveStrategyGods('go-balanced', 'go');
  const plus = strategies.resolveStrategyGods('go-balanced', 'go-plus');
  assert.equal(go.hephaestus, 'opencode-go/deepseek-v4.1-flash');
  assert.equal(plus.hephaestus, 'opencode-go/deepseek-v4.1-flash');
  assert.notEqual(go.prometheus, plus.prometheus);
  const zen = strategies.LLM_STRATEGIES['zen-balanced'];
  assert.ok(zen.caps?.monthlyUsd > 0 && zen.caps?.monthlyTokens > 0);
  assert.ok(strategies.LLM_STRATEGIES['zen-max-quality'].caps.monthlyUsd > zen.caps.monthlyUsd);
  assert.ok(strategies.LLM_STRATEGIES['zen-budget'].caps.monthlyUsd < zen.caps.monthlyUsd);
  assert.match(src('src/app/api/olympus/strategy/custom/route.ts'), /export async function PUT/);
  assert.match(src('src/app/api/olympus/strategy/custom/route.ts'), /export async function DELETE/);
  assert.match(src('src/components/olympus/strategy-builder.tsx'), /method: editSlug \? 'PUT' : 'POST'/);
  assert.match(src('src/lib/cost-caps.ts'), /strategyCaps/);
  assert.match(src('scripts/apply-strategy.js'), /BUILTIN_STRATEGIES_GO_PLUS/);
  // The strategy ceiling is merged with the user's cap; the stricter wins.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-caps-'));
  try {
    fs.writeFileSync(path.join(tmp, 'strategy.json'), JSON.stringify({ strategy: 'zen-budget' }));
    fs.writeFileSync(path.join(tmp, 'cost-caps.json'), JSON.stringify({ global: { monthlyUsd: 1000 } }));
    const merged = costCaps.readCostCaps(tmp);
    assert.equal(merged.strategy, 'zen-budget');
    assert.equal(merged.global.monthlyUsd, 50);
    assert.equal(merged.global.monthlyTokens, 60_000_000);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

ok('PN16: v0.1.21 multi-attachments, marks-to-chat and the file ledger', () => {
  const terminal = src('src/components/olympus/interactive-terminal.tsx');
  assert.match(terminal, /pendingAttachments/);
  assert.match(terminal, /olympus:mark-attached/);
  assert.match(terminal, /marksPrompt/);
  assert.match(terminal, /SafeCampaignReportCard/);
  assert.match(terminal, /multiple\s*\n\s*accept="image\//);
  assert.doesNotMatch(terminal, /setPendingImage\(/);
  const preview = src('src/components/olympus/live-preview.tsx');
  assert.match(preview, /olympus:mark-attached/);
  assert.match(preview, /markCaptureMode/);
  assert.match(preview, /misc\.video6s/);
  assert.match(src('src/app/api/olympus/marks/assets/route.ts'), /screenshot-\$\{fileStamp/);
  assert.match(src('src/lib/hop-runtime/post-run.ts'), /collectCampaignFiles/);
  assert.match(src('src/lib/hop-runtime/post-run.ts'), /laneRoot: opts\.laneRoot/);
  assert.ok(fs.existsSync(path.join(ROOT, 'src/components/olympus/campaign-report-card.tsx')));

  // The file ledger on a real temporary git lane: A/M/D, with a line delta.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-walk-'));
  try {
    execSync('git init -q && git config user.email t@example.com && git config user.name t && printf "one\\n" > keep.txt && printf "gone\\n" > delete.txt && git add . && git commit -qm init', { cwd: dir, shell: '/bin/bash' });
    fs.writeFileSync(path.join(dir, 'keep.txt'), 'one\ntwo\n');
    fs.rmSync(path.join(dir, 'delete.txt'));
    fs.writeFileSync(path.join(dir, 'new.txt'), 'new\n');
    const files = walkReport.collectCampaignFiles(dir);
    const summary = walkReport.summarizeCampaignFiles(files);
    assert.equal(summary.added, 1);
    assert.equal(summary.modified, 1);
    assert.equal(summary.deleted, 1);
    const keep = files.find((f) => f.path === 'keep.txt');
    assert.equal(keep.status, 'M');
    assert.equal(keep.added, 1);
    assert.match(walkReport.renderFilesMarkdown(files), /## Files changed/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

ok('PN17: Cost, Settings and the applied config show the same GO Plus map', () => {
  const applied = JSON.parse(src('opencode.json'));
  const summary = olympusData.costSummary({ sinceMs: 0 });
  const gods = ['apollo', 'atlas', 'hephaestus', 'athena', 'artemis', 'dionysus', 'hermes', 'persephone', 'prometheus', 'callimachus'];
  for (const god of gods) {
    const row = summary.costs.find((c) => c.god === god);
    assert.ok(row, `Cost is missing the ${god} row`);
    assert.equal(row.model, applied.agent[god].model, `${god}: Cost must show the applied model`);
  }
  // v0.1.25 — the test follows the ACTIVE plan-aware strategy instead of
  // assuming GO Balanced (the app is allowed to apply go-budget after a
  // campaign). Exactly one GO map must match the applied config.
  const matching = ['go-eco', 'go-budget', 'go-balanced', 'go-quality', 'go-ultra'].filter((id) => {
    const map = strategies.resolveStrategyGods(id, 'go-plus');
    return map && gods.every((god) => map[god] === applied.agent[god].model);
  });
  assert.ok(matching.length >= 1, `the applied config must match a GO strategy (got ${matching.join(', ') || 'none'})`);
  const settings = strategies.resolveStrategyGods(matching[0], 'go-plus');
  assert.equal(settings.hephaestus, applied.agent.hephaestus.model);
  assert.equal(settings.prometheus, applied.agent.prometheus.model);
});

ok('PN18: v0.1.22 interview, forecast and live logs are wired', () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'src/app/api/olympus/interview/route.ts')));
  assert.ok(fs.existsSync(path.join(ROOT, 'src/lib/hop-runtime/cost-forecast.ts')));
  const card = src('src/components/olympus/apollo-interview-card.tsx');
  assert.match(card, /pre-plan estimate/);
  assert.match(card, /independent/);
  const term = src('src/components/olympus/interactive-terminal.tsx');
  assert.match(term, /ApolloInterviewCard/);
  assert.match(term, /\[OLYMPUS-INTERVIEW\]/);
  assert.match(term, /independentRef/);
  const logs = src('src/components/olympus/logs-dashboard.tsx');
  assert.match(logs, /new EventSource\('\/api\/olympus\/hops\/stream'\)/);
  assert.match(logs, /\}, 900\)/);
  const forecast = src('src/lib/hop-runtime/cost-forecast.ts');
  assert.match(forecast, /forecastWalk/);
  assert.match(forecast, /actualWalkCost/);
  assert.match(src('src/lib/olympus.ts'), /cfg\?\.agent\?\.\[c\.god\]\?\.model/);
});

ok('PN19: a malformed campaign report cannot take the terminal down', () => {
  const forecast = src('src/lib/hop-runtime/cost-forecast.ts');
  assert.match(forecast, /finiteCost/);
  assert.match(forecast, /unpricedRows/);
  const card = src('src/components/olympus/campaign-report-card.tsx');
  assert.match(card, /function money/);
  assert.match(card, /function count/);
  assert.match(card, /class ReportBoundary/);
  assert.match(card, /SafeCampaignReportCard/);
  const terminal = src('src/components/olympus/interactive-terminal.tsx');
  assert.match(terminal, /SafeCampaignReportCard/);
});

// Async regression: an unknown lane is counted, never priced as NaN/null.
try {
  const unknown = await costForecast.actualWalkCost([{ lane: 'not-a-real-model', tokensIn: 10, tokensOut: 5 }]);
  assert.ok(Number.isFinite(unknown.usd), 'unknown lane must produce a finite usd');
  assert.equal(unknown.usd, 0);
  assert.equal(unknown.unpricedRows, 1);
  console.log('PASS  PN19b: actualWalkCost keeps unknown lanes finite and unpriced');
} catch (e) {
  console.error('FAIL  PN19b: actualWalkCost must never emit NaN/null —', e.message);
  process.exitCode = 1;
}

ok('PN20: v0.1.24 media matrix, hardware tiers and growth guardrails', () => {
  const local24 = mediaCaps.recommendMediaLane(24, true, false);
  assert.equal(local24.lane, 'local');
  assert.match(local24.model, /FLUX/i);
  const local8 = mediaCaps.recommendMediaLane(8, true, false);
  assert.equal(local8.lane, 'local');
  assert.match(local8.model, /SDXL/i);
  assert.equal(mediaCaps.recommendMediaLane(null, false, true).lane, 'byok');
  assert.equal(mediaCaps.recommendMediaLane(null, false, false).lane, 'free');
  const byId = Object.fromEntries(mediaCaps.MEDIA_MODALITIES.map((m) => [m.id, m]));
  assert.equal(byId.image.status, 'real');
  assert.equal(byId.cad.status, 'not-yet');
  assert.equal(byId.games.status, 'pilot');
  assert.equal(byId.marketing.status, 'pilot');
  assert.ok(mediaCaps.MEDIA_GUARDRAILS.some((g) => g.id === 'no-spend'));
  // AMD GPUs report VRAM in sysfs; a fake card proves the parser and the
  // honest unknown path without depending on this machine's hardware.
  const vramDir = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-vram-'));
  fs.mkdirSync(path.join(vramDir, 'card0', 'device'), { recursive: true });
  fs.writeFileSync(path.join(vramDir, 'card0', 'device', 'mem_info_vram_total'), String(8 * 1024 ** 3));
  assert.equal(mediaCaps.readAmdVramGb(vramDir), 8);
  assert.equal(mediaCaps.readAmdVramGb(path.join(vramDir, 'missing')), null);
  fs.rmSync(vramDir, { recursive: true, force: true });
  assert.ok(fs.existsSync(path.join(ROOT, 'src/app/api/olympus/media/route.ts')));
  assert.ok(fs.existsSync(path.join(ROOT, 'src/app/api/olympus/media/pack/route.ts')));
  assert.match(src('src/app/api/olympus/media/pack/route.ts'), /MAX_PROMPTS = 4/);
  assert.match(src('src/components/olympus/atelier-panel.tsx'), /media & growth/);
  assert.match(src('src/components/olympus/atelier-panel.tsx'), /generate pack/);
});

ok('PN21: Arabic is first-class in the language, studio-chat, converse and god-name paths', () => {
  assert.match(src('src/app/api/olympus/language/route.ts'), /'ar'/);
  assert.match(src('src/app/api/olympus/studio/chat/route.ts'), /ar: \{/);
  assert.match(src('src/app/api/olympus/studio/chat/route.ts'), /'ar'[^\]]*\] as Lang/);
  assert.match(src('src/app/api/olympus/studio/converse/route.ts'), /ar: \{ name: 'Arabic'/);
  assert.equal(godNames.godDisplayName('apollo', 'ar'), 'أبولو');
  assert.match(godNames.godDomainText('athena', 'ar'), /الواجهة/);
});

ok('PN22: one active strategy everywhere, the statusbar cost comparison, and localized cost tiers', () => {
  // The server law: strategy.json is read by the auth card and the Settings
  // route, so Settings, Cost, the interview and the statusbar agree.
  assert.match(src('src/app/api/olympus/auth/status/route.ts'), /readStrategyState/);
  assert.match(src('src/app/api/olympus/providers/gods/route.ts'), /readStrategyState\(\)\.strategy/);
  // The client law: one hook/label; Settings syncs the store, Cost labels it,
  // and the statusbar chip uses the same source.
  assert.equal(activeStrategy.strategyLabel('go-eco'), 'ECO');
  assert.equal(activeStrategy.strategyLabel('go-balanced'), 'BALANCED');
  assert.equal(activeStrategy.strategyLabel('go-ultra'), 'BURN');
  assert.match(src('src/lib/active-strategy.ts'), /useActiveStrategy/);
  assert.match(src('src/components/olympus/status-bar.tsx'), /StatusCostChip/);
  // v0.1.60 — automatic routing: the status chip opens the real Cost surface
  // and shows step/list without a manual strategy label.
  assert.match(src('src/components/olympus/status-cost-chip.tsx'), /setSurface\('cost'\)/);
  assert.match(src('src/components/olympus/status-cost-chip.tsx'), /cost\.stepCost/);
  assert.match(src('src/components/olympus/status-cost-chip.tsx'), /cost\.listValue/);
  assert.doesNotMatch(src('src/components/olympus/status-cost-chip.tsx'), /useActiveStrategy/);
  assert.match(src('src/components/olympus/cost-dashboard.tsx'), /SubscriptionLimits/);
  assert.doesNotMatch(src('src/components/olympus/cost-dashboard.tsx'), /GoUsageBar|GoForecastChart|BurnPanel/);
  assert.match(src('src/components/olympus/provider-settings.tsx'), /setLlmStrategy\(d\.strategy/);
  // GO Ultra is the "extreme" cost tier; every language says it locally.
  assert.match(src('src/lib/model-strategies.ts'), /label: 'GO Ultra'/);
  assert.match(src('src/lib/model-strategies.ts'), /estCostPerDay: 'extreme'/);
  assert.equal(costI18n.costTierLabel('extreme', 'pt-BR'), 'extremo');
  assert.equal(costI18n.costTierLabel('extreme', 'ar'), 'أقصى');
  // The Apollo interview reads the user's language and localizes its own copy.
  assert.match(src('src/components/olympus/apollo-interview-card.tsx'), /useLanguage/);
  assert.match(src('src/components/olympus/apollo-interview-card.tsx'), /const TEXT: Record<string, InterviewText>/);
  assert.match(src('src/components/olympus/apollo-interview-card.tsx'), /txt\.recommends\(strategyLabel\(recommended\)\)/);
});

ok('PN23: stack tiles and the Parthenon/brain follow the theme instead of hardcoded white', () => {
  // The stack tile is theme-aware; the shelf no longer hides most stacks.
  assert.doesNotMatch(src('src/components/olympus/stack-icon.tsx'), /bg-white\/95/);
  assert.match(src('src/components/olympus/stack-icon.tsx'), /color-mix\(in srgb, #ffffff 72%, var\(--olympus-panel\)\)/);
  assert.match(src('src/components/olympus/stack-icon.tsx'), /max = 32/);
  assert.match(src('src/components/olympus/project-switcher.tsx'), /max=\{32\}/);
  // The Parthenon uses theme vars + localized status + real hover/focus.
  assert.match(src('src/components/olympus/god-panel.tsx'), /var\(--olympus-green\)/);
  assert.match(src('src/components/olympus/god-panel.tsx'), /statusLabel\(s\.status, language\)/);
  assert.match(src('src/components/olympus/god-panel.tsx'), /focus-visible:ring-olympus-gold/);
  // The light-theme brain nodes are deepened toward the ink (0.52).
  assert.match(src('src/lib/brain-atlas-palette.ts'), /mixHex\(hex, fg, 0\.52\)/);
});

ok('PN24: ComfyUI local and Muapi BYOK are real ladder rungs, honest before a key/server', () => {
  const ids = imageProviders.IMAGE_MODELS.map((m) => m.id);
  assert.ok(ids.includes('local/comfyui'));
  assert.ok(ids.includes('byok/muapi-flux-schnell'));
  assert.ok(ids.includes('byok/muapi-nano-banana'));
  // Availability is keyed by the live server, never assumed.
  const noComfy = imageProviders.availableImageModels({}, { comfyui: false });
  const withComfy = imageProviders.availableImageModels({}, { comfyui: true });
  assert.equal(noComfy.find((m) => m.id === 'local/comfyui').available, false);
  assert.equal(withComfy.find((m) => m.id === 'local/comfyui').available, true);
  assert.equal(noComfy.find((m) => m.id === 'byok/muapi-flux-dev').available, false);
  assert.equal(imageProviders.availableImageModels({ muapi: 'x' }, {}).find((m) => m.id === 'byok/muapi-flux-dev').available, true);
  // The ComfyUI workflow is a real KSampler graph, and the Muapi endpoints map.
  const wf = imageProviders.buildComfyWorkflow({ prompt: 'a laurel', width: 768, height: 512, checkpoint: 'sd_xl_base_1.0.safetensors' });
  assert.equal(wf['3'].class_type, 'KSampler');
  assert.equal(wf['4'].class_type, 'CheckpointLoaderSimple');
  assert.equal(wf['9'].class_type, 'SaveImage');
  assert.equal(wf['5'].inputs.width, 768);
  assert.equal(wf['5'].inputs.height, 512);
  assert.equal(imageProviders.buildMuapiRequest('byok/muapi-flux-schnell', { prompt: 'x' }).endpoint, 'flux-schnell-image');
  assert.equal(imageProviders.buildMuapiRequest('byok/muapi-nano-banana', { prompt: 'x' }).endpoint, 'nano-banana');
  // The single-request builder refuses the submit+poll lanes honestly.
  assert.throws(() => imageProviders.buildGenerationRequest('local/comfyui', { prompt: 'x', keys: {} }), /submit \+ poll/);
  assert.match(src('src/app/api/olympus/atelier/generate/route.ts'), /generateImage/);
  assert.match(src('src/app/api/olympus/media/pack/route.ts'), /generateImage/);
  assert.match(src('src/components/olympus/api-config-dialog.tsx'), /MUAPI_KEY/);
});

ok('PN25: God Intelligence and Recent Activity are localized in all nine languages', () => {
  const langs = ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko'];
  for (const lang of langs) {
    const i = intelI18n.intelText(lang);
    const a = activityI18n.activityText(lang);
    assert.ok(i && typeof i.title === 'string' && i.title.length > 2, `intel ${lang}`);
    assert.ok(a && typeof a.title === 'string' && a.title.length > 2, `activity ${lang}`);
  }
  assert.notEqual(intelI18n.intelText('pt-BR').title, intelI18n.intelText('en').title);
  assert.match(intelI18n.intelText('ar').title, /[\u0600-\u06ff]/);
  assert.match(activityI18n.activityText('pt-BR').empty, /atividade/i);
  assert.match(intelI18n.intelText('ko').title, /[\uac00-\ud7af]/);
  assert.match(src('src/components/olympus/god-intelligence-dashboard.tsx'), /useLanguage/);
  assert.match(src('src/components/olympus/god-intelligence-dashboard.tsx'), /intelText\(language\)/);
  assert.match(src('src/components/olympus/activity-timeline.tsx'), /useLanguage/);
  assert.match(src('src/components/olympus/activity-timeline.tsx'), /activityText\(language\)/);
  assert.match(src('src/components/olympus/activity-timeline.tsx'), /timeAgo\(ep\.ts, language\)/);
});

ok('PN26: the image ladder exposes quality, cost AND time; the interview has all nine locales', () => {
  assert.ok(imageProviders.IMAGE_MODELS.length >= 11);
  for (const m of imageProviders.IMAGE_MODELS) {
    assert.ok(typeof m.timeHint === 'string' && m.timeHint.length > 1, `${m.id} timeHint`);
  }
  assert.match(src('src/components/olympus/atelier-panel.tsx'), /timeHint/);
  assert.match(src('src/app/api/olympus/atelier/models/route.ts'), /timeHint/);
  const interview = src('src/components/olympus/apollo-interview-card.tsx');
  for (const lang of ["en:", "'pt-BR':", "es:", "fr:", "de:", "ja:", "zh:", "ar:", "ko:"]) {
    assert.ok(interview.includes(lang), `interview locale ${lang}`);
  }
  assert.match(interview, /start: 'Começar'/);
  assert.match(interview, /start: 'ابدأ'/);
});


ok('PN27: the Arabic language card is anchored inside its card (no clip over the icon)', () => {
  const svg = src('public/diagrams/languages.svg');
  assert.match(svg, /Noto Sans Arabic/);
  assert.match(svg, /text-anchor="start"[^>]*>العربية/);
  assert.doesNotMatch(svg, /direction="rtl">العربية/);
});


ok('PN28: one English core-flow infographic is linked from every README', () => {
  const langs = ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko'];
  const version = (JSON.parse(src('package.json'))).version;
  const svgPath = 'public/diagrams/core-flow-en.svg';
  assert.ok(fs.existsSync(path.join(ROOT, svgPath)), svgPath);
  assert.match(src(svgPath), new RegExp(`v${version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), `${svgPath} stamp`);
  for (const lang of langs) {
    const readme = lang === 'en' ? 'README.md' : `README.${lang}.md`;
    assert.match(src(readme), /core-flow-en\.svg/, `${readme} links the English diagram`);
    if (lang !== 'en') {
      assert.ok(!fs.existsSync(path.join(ROOT, `public/diagrams/core-flow-${lang}.svg`)), `no localized core-flow-${lang}.svg`);
    }
  }
  // The README section titles stay localized text; the drawing does not.
  const labels = JSON.parse(src('scripts/core-flow-labels.json'));
  for (const lang of langs) assert.ok(labels[lang]?.title, `labels ${lang}`);
});


ok('PN29: the v0.1.25 high-traffic surfaces are localized in nine languages', () => {
  const langs = ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko'];
  const enKeys = Object.keys(surfacesI18n.SURFACE_DICTS.en).sort();
  for (const lang of langs) {
    const dict = surfacesI18n.SURFACE_DICTS[lang];
    assert.ok(dict, `surface ${lang}`);
    assert.deepEqual(Object.keys(dict).sort(), enKeys, `surface keys ${lang}`);
    for (const key of enKeys) assert.ok(String(dict[key]).length > 1, `${lang} ${key}`);
  }
  assert.match(src('src/components/olympus/provider-settings.tsx'), /surface\.noStrategy/);
  assert.match(src('src/components/olympus/status-bar.tsx'), /surface\.patchNotes/);
  assert.match(src('src/components/olympus/god-panel.tsx'), /surface\.chatApollo/);
  assert.match(src('src/components/olympus/settings-dialog.tsx'), /surface\.decorativeOff/);
  assert.match(src('src/components/olympus/notification-center.tsx'), /surface\.learnDetail/);
});


ok('PN30: Patch notes and every dashboard menu are localized in nine languages', () => {
  const langs = ['en', 'pt-BR', 'es', 'fr', 'de', 'ja', 'zh', 'ar', 'ko'];
  for (const [name, dicts] of [['patch', patchI18n.PATCH_DICTS], ['menu', menusI18n.MENU_DICTS]]) {
    const enKeys = Object.keys(dicts.en).sort();
    assert.ok(enKeys.length > 20, `${name} key count`);
    for (const lang of langs) {
      const dict = dicts[lang];
      assert.ok(dict, `${name} ${lang}`);
      assert.deepEqual(Object.keys(dict).sort(), enKeys, `${name} keys ${lang}`);
      for (const key of enKeys) assert.ok(String(dict[key]).length > 1, `${name} ${lang} ${key}`);
    }
  }
  assert.match(src('src/components/olympus/patch-notes.tsx'), /t\('patch\.title'/);
  assert.match(src('src/components/olympus/patch-notes.tsx'), /t\('patch\.whatChanged'/);
  assert.match(src('src/components/olympus/craft-apps-panel.tsx'), /menu\.refresh/);
  assert.match(src('src/components/olympus/mcp-config-panel.tsx'), /menu\.probeAll/);
  assert.match(src('src/components/olympus/logs-dashboard.tsx'), /menu\.projectLane/);
  assert.match(src('src/components/olympus/live-preview.tsx'), /menu\.previewTitle/);
  assert.match(src('src/components/olympus/vault-summary.tsx'), /menu\.vaultTitle/);
  assert.match(src('src/components/olympus/benchmarks-panel.tsx'), /menu\.benchmarksTitle/);
  assert.match(src('src/components/olympus/custom-frames.tsx'), /menu\.customFramesTitle/);
  assert.match(src('src/components/olympus/task-sheet-modal.tsx'), /menu\.close/);
});

ok('PN31: Atlas reads the effective model from the strategy/burn, never a hardcoded HY3', () => {
  const parthenon = src('src/components/olympus/parthenon-command.tsx');
  const mobile = src('src/components/olympus/mobile-parthenon.tsx');
  assert.doesNotMatch(parthenon, />HY3</);
  assert.doesNotMatch(mobile, />HY3</);
  assert.match(parthenon, /warden\?\.model/);
  assert.match(mobile, /warden\?\.model/);
  assert.match(src('src/lib/effective-models.ts'), /readBurnDecision\(\)/);
  assert.match(src('src/lib/effective-models.ts'), /source: burnActive/);
  assert.match(src('src/app/api/olympus/providers/gods/route.ts'), /effectiveModels: projectModels/);
  assert.match(src('src/app/api/olympus/atlas/warden/route.ts'), /getEffectiveModels\(\)/);
  assert.match(src('src/app/api/olympus/atlas/warden/route.ts'), /model: atlasModel/);
  assert.match(src('src/components/olympus/settings-dialog.tsx'), /surface\.policy/);
  assert.match(src('src/components/olympus/provider-settings.tsx'), /surface\.modelsFromBurn/);
});

ok('PN32: a fresh 5h cycle plans with quality and only execution steps down', () => {
  const base = {
    policy: { mode: 'reserve', targetPct: 70, modelCeilingPct: 85 },
    accountPct: 6, dailyPct: 25, daysLeft: 30, h5Pct: 2, weeklyPct: 14,
    models: [], enabledModels: [],
  };
  const normal = burn.chooseBurnRoster(base);
  assert.equal(normal.blocked, null);
  assert.equal(normal.step, 0);
  assert.equal(normal.roster.apollo, 'opencode-go/deepseek-v4.1-flash');
  assert.equal(normal.roster.atlas, 'opencode-go/hy4-flash');
  const pressured = burn.chooseBurnRoster({ ...base, h5Pct: 70 });
  assert.equal(pressured.step, -1);
  assert.equal(pressured.roster.apollo, 'opencode-go/deepseek-v4.1-flash');
  assert.equal(pressured.roster.atlas, 'opencode-go/hy4-flash');
  assert.equal(pressured.roster.athena, 'opencode-go/glm-5.3-flash');
  const opening = burn.chooseBurnRoster({
    ...base,
    policy: { mode: 'burn', targetPct: 95, modelCeilingPct: 85 },
  });
  assert.equal(opening.step, 1);
  assert.equal(opening.roster.apollo, 'opencode-go/deepseek-v4.1-flash');
  assert.equal(opening.roster.hephaestus, 'opencode-go/deepseek-v4.1-flash');
  assert.equal(opening.roster.dionysus, 'opencode-go/hy4-flash');
  const closed = burn.chooseBurnRoster({
    ...base,
    policy: { mode: 'burn', targetPct: 95, modelCeilingPct: 85 },
    weeklyPct: 80,
  });
  assert.equal(closed.step, -1);
});


ok('PN33: the Optimization hop variant persists and the env still wins', () => {
  assert.equal(walk.resolveHopVariant({ OLYMPUS_HOP_VARIANT: 'low' }), 'low');
  assert.equal(walk.resolveHopVariant({ OLYMPUS_HOP_VARIANT: 'bogus' }), null);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-hop-variant-'));
  assert.equal(walk.writeHopVariantPreference('low', tmp), 'low');
  assert.equal(walk.readHopVariantPreference(tmp), 'low');
  assert.equal(walk.writeHopVariantPreference('standard', tmp), null);
  assert.equal(walk.readHopVariantPreference(tmp), null);
  assert.match(src('src/app/api/olympus/hop-variant/route.ts'), /writeHopVariantPreference/);
  assert.doesNotMatch(src('src/components/olympus/settings-dialog.tsx'), /HopVariantControl/);
  assert.match(src('src/lib/hop-runtime/walker.ts'), /resolveWalkHopVariant\(\)/);
});

ok('PN34: Brain v2 is a measured, model-free scorecard with evidence', () => {
  const brainScript = src('scripts/brain-v2.mjs');
  assert.match(brainScript, /OLYMPUS_REPORTS_DIR/, 'reports can be isolated from maintainer data');
  const fixtureVault = path.join(HOME, 'brain-v2-fixture');
  const reportsDir = path.join(HOME, 'brain-v2-output');
  const seedDir = path.join(fixtureVault, '05_Auto_Learning/instincts/apollo/seed');
  const knowledgeDir = path.join(fixtureVault, '04_Knowledge/references');
  fs.mkdirSync(seedDir, { recursive: true });
  fs.mkdirSync(knowledgeDir, { recursive: true });
  fs.writeFileSync(path.join(seedDir, 'fixture.md'), '---\nconfidence: 0.9\nquick_circuit: true\n---\nA safe fixture.\n');
  fs.writeFileSync(path.join(knowledgeDir, 'fixture.md'), 'A safe reference fixture.\n');
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/brain-v2.mjs')], {
    cwd: ROOT,
    env: { ...process.env, OLYMPUS_VAULT: fixtureVault, OLYMPUS_REPORTS_DIR: reportsDir },
    stdio: 'pipe',
  });
  const report = JSON.parse(fs.readFileSync(path.join(reportsDir, 'brain-v2.json'), 'utf8'));
  assert.equal(report.version, '2.0');
  assert.equal(report.counts?.active, 1, 'fixture active count');
  assert.equal(report.counts?.projectMemory, 0, 'fixture project count');
  assert.equal(report.counts?.quickCircuits, 1, 'fixture quick count');
  assert.ok(report.context?.totalTokens > 0, 'context weight');
  assert.equal(report.confidence?.average, 0.9, 'confidence');
  assert.ok(report.retrieval && 'ok' in report.retrieval, 'retrieval');
  assert.ok(fs.existsSync(path.join(reportsDir, 'brain-v2.md')), 'markdown report');
  const pkg = JSON.parse(src('package.json'));
  assert.equal(pkg.scripts['brain:v2'], 'node scripts/brain-v2.mjs');
  assert.match(src('src/app/api/olympus/brain/v2/route.ts'), /reports.*brain-v2\.json/);
  assert.match(src('src/components/olympus/brain-v2-card.tsx'), /brain\.v2Title/);
  assert.match(src('src/components/olympus/settings-dialog.tsx'), /BrainV2Card/);
});


ok('PN35: project tabs isolate a terminal and an OpenCode conversation per project', () => {
  const tab = (slug, name) => ({ id: slug, project: { slug, name } });
  let tabs = tabUtils.upsertProjectTab([], tab('aime', 'AIME'));
  tabs = tabUtils.upsertProjectTab(tabs, tab('vitrine', 'Vitrine'));
  tabs = tabUtils.upsertProjectTab(tabs, tab('aime', 'AIME 2'));
  assert.equal(tabs.length, 2, 'upsert dedupes by slug');
  assert.equal(tabs[0].project.name, 'AIME 2', 'upsert refreshes in place');
  assert.equal(tabUtils.nextActiveTabId(tabs, 'vitrine'), 'aime', 'left neighbour wins');
  assert.equal(tabUtils.nextActiveTabId(tabs, 'aime'), 'vitrine', 'the remaining tab wins');
  assert.deepEqual(tabUtils.parseProjectTabsState('not json'), { tabs: [], active: null });
  assert.equal(tabUtils.parseProjectTabsState(JSON.stringify({ tabs, active: 'vitrine' })).active, 'vitrine');
  assert.equal(tabUtils.parseProjectTabsState(JSON.stringify({ tabs: [{ id: 'x' }], active: 'x' })).tabs.length, 0, 'half-tabs are rejected');

  const store = src('src/lib/olympus-store.ts');
  assert.match(store, /projectTabs: ProjectTab\[\]/);
  assert.match(store, /hydrateProjectTabs/);
  assert.match(store, /upsertProjectTab/);
  assert.match(store, /closeProjectTab/);
  assert.match(store, /setProjectTabBusy/);

  const bar = src('src/components/olympus/project-tabs.tsx');
  assert.match(bar, /hydrate\(\)/);
  assert.match(bar, /setActiveProjectTab/);
  assert.match(bar, /tabs\.closeRunning/);
  assert.match(bar, /\{tab\.project\.slug\}/);
  assert.doesNotMatch(bar, /tab\.project\.name \|\| tab\.project\.slug/);
  const page = src('src/app/page.tsx');
  assert.match(page, /<ProjectTabs \/>/);
  assert.match(page, /terminalTabs\.map/);
  assert.match(page, /<InteractiveTerminal project=\{tab\.project\} active=\{visible\}/);
  const term = src('src/components/olympus/interactive-terminal.tsx');
  assert.match(term, /project\?: ProjectNote/);
  assert.match(term, /restoreConversationId\(projectSlug\)/);
  assert.match(term, /conversationKey/);
  assert.match(term, /activeRef\.current/);
  assert.match(term, /setProjectTabBusy\(projectSlug, submitting\)/);
  assert.doesNotMatch(term, /const activeProject = useOlympus\(s => s\.activeProject\)/);
});


ok('PN36: a project name is always the folder name (aime, never AIME)', () => {
  const pc = src('src/lib/project-context.ts');
  assert.match(pc, /name: entry\.name/, 'listProjects uses the folder');
  assert.match(pc, /name: slug/, 'getProject/createProject use the slug');
  assert.match(pc, /'olympus\.projectName': slug/);
  assert.match(pc, /name: \$\{slug\}/);
  assert.doesNotMatch(pc, /'olympus\.projectName': input\.name/);
  const tabs = src('src/components/olympus/project-tabs.tsx');
  assert.doesNotMatch(tabs, /tab\.project\.name \|\| tab\.project\.slug/);
  const bridge = src('src/components/olympus/editor-bridge-panel.tsx');
  assert.doesNotMatch(bridge, /activeProject\.name/);
  const preview = src('src/components/olympus/live-preview.tsx');
  assert.doesNotMatch(preview, /activeProject\.name/);
});

ok('PN37: the Parthenon Atlas header follows the light theme', () => {
  const parthenon = src('src/components/olympus/parthenon-command.tsx');
  const mobile = src('src/components/olympus/mobile-parthenon.tsx');
  assert.doesNotMatch(parthenon, /#080B12/);
  assert.doesNotMatch(mobile, /#080B12/);
  assert.match(parthenon, /bg-olympus-bg/);
  assert.match(parthenon, /from-olympus-bg/);
  assert.match(mobile, /from-olympus-bg/);
});

ok('PN38: the legacy conversation is a one-time migration, never shared by a second tab', () => {
  const term = src('src/components/olympus/interactive-terminal.tsx');
  assert.match(term, /CONVERSATION_MIGRATED_KEY/);
  assert.match(term, /olympus-conversation-migrated/);
  assert.match(term, /setItem\(CONVERSATION_MIGRATED_KEY, '1'\)/);
  assert.match(term, /restoreConversationId\(projectSlug\)/);
  assert.match(term, /conversationKey\(slug\)/);
  assert.match(term, /CONVERSATION_OWNER_KEY/);
  assert.match(term, /owner !== slug/);
  assert.doesNotMatch(term, /if \(slug\) window\.localStorage\.setItem\(ACTIVE_CONVERSATION_KEY, id\)/);
});


ok('PN39: each tab has its own Parthenon (lane, warden and Atlas decision)', () => {
  const panel = src('src/components/olympus/god-panel.tsx');
  assert.match(panel, /projectSlug\?: string \| null/);
  assert.match(panel, /projectPath\?: string \| null/);
  assert.match(panel, /lane=\$\{encodeURIComponent\(projectPath\)\}/);
  assert.match(panel, /projectSlug=\{projectSlug \?\? detectedProjectSlug\}/);
  assert.match(panel, /active=\{active\}/);
  const command = src('src/components/olympus/parthenon-command.tsx');
  assert.match(command, /atlas\/warden\$\{qs\}/);
  assert.match(command, /slug=\$\{encodeURIComponent\(projectSlug\)\}/);
  assert.match(command, /if \(!active\) return;/);
  const route = src('src/app/api/olympus/atlas/warden/route.ts');
  assert.match(route, /searchParams\.get\('slug'\)/);
  assert.match(route, /lanes\.filter\(\(lane\) => lane\.slug === slugParam\)/);
  assert.match(route, /decision: state\.decision\?\.slug === slugParam \? state\.decision : null/);
  const term = src('src/components/olympus/interactive-terminal.tsx');
  assert.match(term, /projectSlug=\{projectSlug\} projectPath=\{activeProject\?\.path \?\? null\} active=\{active\}/);
});


ok('PN40: an explicit lane with no plan is empty, never the newest campaign', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'olympus-lanes-'));
  const aime = path.join(tmp, 'aime');
  const smoke = path.join(tmp, 'tab-smoke');
  fs.mkdirSync(aime, { recursive: true });
  fs.mkdirSync(smoke, { recursive: true });
  fs.writeFileSync(path.join(aime, 'dispatch-plan.json'), JSON.stringify({ version: 1, laneRoot: aime, hops: [] }));
  const sheet = tasksSheet.buildTasksSheet({ lane: smoke, projectsDir: tmp, feedPath: path.join(tmp, 'feed.jsonl'), now: Date.now() });
  assert.equal(sheet.project, 'tab-smoke', 'the explicit project owns the sheet');
  assert.equal(sheet.lane, smoke);
  assert.equal((sheet.tasks || []).length, 0, 'no AIME task leaks into an empty lane');
  const pinned = tasksSheet.buildTasksSheet({ lane: aime, projectsDir: tmp, feedPath: path.join(tmp, 'feed.jsonl'), now: Date.now() });
  assert.equal(pinned.project, 'aime');
});


ok('PN41: each project owns its strategy (AIME budget, 7badger quality)', () => {
  // v0.1.27 — Quality is behind the Budget-only guard; this test exercises
  // the per-project quality map, so it explicitly unlocks the guard first.
  fs.writeFileSync(path.join(process.env.OLYMPUS_HOME, 'budget-guard.json'), JSON.stringify({ mode: 'open', allowBalanced: true }));
  projectStrategies.clearProjectStrategy('aime');
  projectStrategies.clearProjectStrategy('7badger');
  assert.ok(projectStrategies.writeProjectStrategy('aime', 'go-budget'));
  assert.ok(projectStrategies.writeProjectStrategy('7badger', 'go-quality'));
  assert.equal(projectStrategies.projectModelForGod('aime', 'hephaestus'), 'opencode-go/deepseek-v4.1-flash');
  assert.equal(projectStrategies.projectModelForGod('7badger', 'hephaestus'), 'opencode-go/deepseek-v4.1-flash');
  assert.equal(projectStrategies.projectModelForGod('aime', 'athena'), 'opencode-go/glm-5.3-flash');
  assert.equal(projectStrategies.projectModelForGod('7badger', 'athena'), 'opencode-go/glm-5.3-flash');
  assert.ok(projectStrategies.writeProjectStrategy('aime', 'go-budget', { overrides: { apollo: 'opencode-go/glm-5.3-flash' } }));
  assert.equal(projectStrategies.projectModelForGod('aime', 'apollo'), 'opencode-go/glm-5.3-flash');
  assert.equal(projectStrategies.projectModelForGod('7badger', 'apollo'), 'opencode-go/deepseek-v4.1-flash');
  const walker = src('src/lib/hop-runtime/walker.ts');
  assert.match(walker, /projectModelForGod\(basename\(ctx\.laneRoot\)/);
  const action = src('src/app/api/olympus/action/route.ts');
  assert.match(action, /projectModelForGod\(turnProject/);
  const providers = src('src/app/api/olympus/providers/gods/route.ts');
  assert.match(providers, /searchParams\.get\('project'\)/);
  assert.match(providers, /writeProjectStrategy\(project/);
  // v0.1.60 — Settings no longer edits per-god models; the project-scoped
  // strategy plumbing still lives in the legacy Provider Settings + APIs.
  assert.match(src('src/components/olympus/provider-settings.tsx'), /project: projectSlug \|\| undefined/);
});

ok('PN42: pause is persistent, kills the process group and blocks the warden', () => {
  atlasPause.setPaused('aime', 'test pause');
  assert.equal(atlasPause.isPaused('aime'), true);
  assert.equal(atlasPause.pauseReason('aime'), 'test pause');
  const blocked = supervisorRuntime.startDetachedWalk({ slug: 'aime', laneRoot: path.join(ROOT, '.next') });
  assert.equal(blocked.ok, false);
  assert.match(String(blocked.reason), /paused-by-user/);
  atlasPause.clearPaused('aime');
  assert.equal(atlasPause.isPaused('aime'), false);
  const supervisor = src('src/lib/hop-runtime/supervisor.ts');
  assert.match(supervisor, /killProcessGroup\(pid, 'SIGTERM'\)/);
  assert.match(supervisor, /killProcessGroup\(pid, 'SIGKILL'\)/);
  assert.match(supervisor, /readWalkLock\(view\.state\.laneRoot\)/);
  const warden = src('src/lib/atlas-warden.ts');
  assert.match(warden, /if \(isPaused\(slug\)\)/);
  assert.match(warden, /clearPaused\(slug\)/);
  const route = src('src/app/api/olympus/walk/supervisor/route.ts');
  assert.match(route, /setPaused\(slug/);
  assert.match(route, /clearPaused\(slug\)/);
});


ok('PN43: reopening OLYMPUS restores the shell, never a preview-only window', () => {
  const main = src('electron/main.ts');
  assert.match(main, /url\.includes\('\/preview-window'\)/);
  assert.match(main, /if \(!mainWindow\) createWindow\(\);/);
  assert.match(main, /mainWindow\.isMinimized\(\)\) mainWindow\.restore\(\)/);
  assert.doesNotMatch(main, /app\.on\('activate', \(\) => \{\s*if \(BrowserWindow\.getAllWindows\(\)\.length === 0\) createWindow\(\);/);
});


ok('PN44: the interview is project-scoped and reprices when the strategy changes', () => {
  const api = src('src/app/api/olympus/interview/route.ts');
  assert.match(api, /effectiveProjectStrategy/);
  assert.match(api, /body\?\.strategy/);
  assert.match(api, /forecastStrategy/);
  assert.match(api, /recommended = 'go-eco'/);
  const card = src('src/components/olympus/apollo-interview-card.tsx');
  assert.match(card, /projectSlug\?: string \| null/);
  assert.match(card, /project: projectSlug \|\| undefined, strategy/);
  assert.match(card, /perHop/);
  assert.match(card, /perHop\.toFixed\(2\)/);
  const term = src('src/components/olympus/interactive-terminal.tsx');
  assert.match(term, /strategy: choice\.strategy, project: projectSlug/);
  assert.match(term, /<ApolloInterviewCard projectSlug=\{projectSlug\}/);
});

ok('PN45: Balanced and Budget stay on >=4k request lanes; Quality drops Kimi', () => {
  const allowed = new Set([
    'opencode-go/deepseek-v4.1-flash',
    'opencode-go/hy4-flash',
    'opencode-go/hy4',
    'opencode-go/glm-5.3-flash',
    'opencode-go/mimo-v2.6-flash',
    'opencode-go/mimo-v2.6-pro',
    'opencode-go/gpt-6-luna',
    'opencode-go/hy4-preview',
  ]);
  for (const id of ['go-budget', 'go-balanced']) {
    const cfg = strategies.LLM_STRATEGIES[id];
    for (const [god, model] of Object.entries({ ...cfg.gods, ...(cfg.godsGoPlus ?? {}) })) {
      assert.ok(allowed.has(model), `${id}.${god} uses ${model} (below the 4k request bar)`);
    }
  }
  const quality = strategies.LLM_STRATEGIES['go-quality'];
  for (const model of Object.values({ ...quality.gods, ...(quality.godsGoPlus ?? {}) })) {
    assert.notEqual(model, 'opencode-go/kimi-k3.1-pro', 'Kimi must not be a Quality default');
  }
  assert.match(src('src/lib/burn-policy.ts'), /hy4-flash/);
  assert.match(src('src/lib/burn-policy.ts'), /gpt-6-luna/);
});


ok('PN46: Qwen stays out until the Go Anthropic route works; DeepSeek Pro is not a default', () => {
  for (const id of ['go-budget', 'go-balanced', 'go-quality']) {
    const cfg = strategies.LLM_STRATEGIES[id];
    const all = { ...cfg.gods, ...(cfg.godsGoPlus ?? {}) };
    for (const model of Object.values(all)) {
      assert.notEqual(model, 'opencode-go/qwen3.8-flash', `${id}: Qwen must not be a default until the 401 is fixed`);
      assert.notEqual(model, 'opencode-go/deepseek-v4-pro', `${id}: V4 Pro is low-request; Flash is the parallel default`);
    }
    assert.equal(all.athena, 'opencode-go/glm-5.3-flash', `${id}: GLM is the working frontend lane`);
  }
  const doc = src('CHANGELOG.md');
  assert.match(doc, /Qwen3\.8 Flash/);
  assert.match(doc, /401 OpenCode Go requires an API key/);
  assert.match(doc, /DeepSeek V4\.1 Flash 1017/);
});

console.log(`\nv092-runtime: ${passed} passed${process.exitCode ? ', failures' : ', all green'}.`);
