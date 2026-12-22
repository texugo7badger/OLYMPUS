/**
 * /api/olympus/dev — v0.2.11: owner-only developer workflow for the `olympus`
 * project (daily/weekly background passes, overnight big updates, dev → main).
 *
 * GET  ?slug=olympus  → owner/scope, config, state, schedule, branch snapshot.
 * POST { action, slug } → claim-owner, update-config, enable/disable loop,
 *   start/stop-loop, run-now, request/approve/deny-astra, start/stop-overnight,
 *   promote (reviewed dev → main PR).
 *
 * Auth-gated and scoped: any other project slug is refused; non-owners never
 * receive the private config/state. No PAYG/BURN is ever selected here.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import {
  approveAstraPermission,
  createAstraPermissionRequest,
  denyAstraPermission,
  readAstraPermissionDoc,
} from '@/lib/astra-permission';
import {
  DEV_PROJECT_SLUG,
  DEV_SHIFT_KINDS,
  DEV_WORKFLOW_UNIT,
  astraEstimateFor,
  astraPermissionMessage,
  canUseDevWorkflow,
  createAstraRequest,
  decideAstraRequest,
  devExecutionPolicy,
  devReadyMessage,
  devWorkflowPolicy,
  evaluateDevPromotion,
  isAstraApproved,
  isDevShiftKind,
  isOvernightWindow,
  nextOvernightAt,
  nextShiftAt,
  ownerRepoMatches,
  requiresAstraPermission,
  type AstraRequest,
  type DevShiftKind,
  type DevUpdaterRequest,
} from '@/lib/olympus-dev';
import {
  devDir,
  findDevRepoRoot,
  isDevOwner,
  notifyDevOwner,
  pidAlive,
  readDevConfig,
  readDevState,
  readOwnerMarker,
  readRepoBranch,
  readRepoRemote,
  readRepoSnapshot,
  updateDevState,
  writeDevConfig,
  writeOwnerMarker,
  writeUpdaterRequest,
} from '@/lib/olympus-dev-store';
import { readLanguage } from '@/lib/desktop-notify';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_CACHE_HEADERS });
}

function scope(slug: string): { ok: true; slug: string } | { ok: false; res: NextResponse } {
  const clean = String(slug || '').trim().toLowerCase();
  if (!clean) return { ok: false, res: json({ ok: false, error: 'slug is required' }, 400) };
  const verdict = canUseDevWorkflow({ projectSlug: clean, owner: true });
  if (!verdict.allowed) {
    return { ok: false, res: json({ ok: false, error: verdict.reason, scope: DEV_PROJECT_SLUG }, 403) };
  }
  return { ok: true, slug: clean };
}

function ownerOnly() {
  return json({ ok: false, error: 'the dev workflow is available only to the local OLYMPUS owner', owner: false }, 403);
}

function repoScript(repoRoot: string | null, name: string): string | null {
  if (!repoRoot) return null;
  const script = path.join(repoRoot, 'scripts', name);
  return fs.existsSync(script) ? script : null;
}

function spawnLoop(repoRoot: string, script: string): { ok: boolean; pid?: number; error?: string } {
  try {
    const child = spawn(process.execPath, ['--import', 'tsx', script, '--headless'], {
      cwd: repoRoot,
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, OLYMPUS_DEV_WORKFLOW: '1' },
    });
    child.unref();
    return { ok: true, pid: child.pid };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

function spawnShift(repoRoot: string, script: string, kind: DevShiftKind): { ok: boolean; pid?: number; error?: string } {
  try {
    const child = spawn(process.execPath, ['--import', 'tsx', script, '--once', '--kind', kind], {
      cwd: repoRoot,
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, OLYMPUS_DEV_WORKFLOW: '1' },
    });
    child.unref();
    return { ok: true, pid: child.pid };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

function stopUnit(unit: string): boolean {
  try {
    execFileSync('systemctl', ['--user', 'stop', unit], { timeout: 15_000, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function killPid(pid: number | null | undefined): boolean {
  if (!pidAlive(pid)) return false;
  try { process.kill(Number(pid), 'SIGTERM'); return true; } catch { return false; }
}

/** Stop the background loop with a bounded grace period, then escalate. */
async function stopLoopPid(pid: number | null | undefined): Promise<boolean> {
  const n = Number(pid);
  if (!Number.isFinite(n) || n <= 0 || !pidAlive(n)) return false;
  try { process.kill(n, 'SIGTERM'); } catch { return false; }
  for (let i = 0; i < 30; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (!pidAlive(n)) return true;
  }
  try { process.kill(n, 'SIGKILL'); } catch { /* already gone */ }
  await new Promise((resolve) => setTimeout(resolve, 100));
  return true;
}

function language(): string {
  return readLanguage();
}

function pendingAstra(requests: AstraRequest[]): AstraRequest | null {
  return [...requests].reverse().find((r) => r.status === 'pending') ?? null;
}

function linkedSharedAstraId(requestId: string): string {
  return `dev:${requestId}`;
}

function ensureLinkedSharedAstra(request: AstraRequest) {
  return createAstraPermissionRequest({
    id: linkedSharedAstraId(request.id),
    task: request.task,
    phase: 'plan',
    reason: request.reason,
    calls: request.estimate.calls,
    tokensIn: request.estimate.estimatedTokensIn,
    tokensOut: request.estimate.estimatedTokensOut,
  });
}

function linkedSharedGrantActive(request: AstraRequest, now: number): boolean {
  const doc = readAstraPermissionDoc(undefined, now);
  const shared = doc.requests.find((r) => r.id === linkedSharedAstraId(request.id));
  return Boolean(shared && shared.status === 'approved' && shared.expiresAt && Date.parse(shared.expiresAt) > now && !shared.estimate.payg);
}

function approvedAstra(requests: AstraRequest[], now = Date.now()): AstraRequest | null {
  return [...requests].reverse().find((r) => isAstraApproved(r, now) || linkedSharedGrantActive(r, now)) ?? null;
}

function nightShiftStatePath(): string {
  return path.join(os.homedir(), '.olympus', 'night-shift', 'olympus', 'state.json');
}

function readNightShiftState(): any {
  try { return JSON.parse(fs.readFileSync(nightShiftStatePath(), 'utf-8')); } catch { return null; }
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const rawSlug = String(req.nextUrl.searchParams.get('slug') || '').trim();
  const scoped = scope(rawSlug);
  if (!scoped.ok) return scoped.res;

  const owner = isDevOwner();
  const policy = devWorkflowPolicy();
  const repoRoot = findDevRepoRoot();
  if (!owner) {
    const remote = repoRoot ? readRepoRemote(repoRoot) : null;
    const claimable = Boolean(repoRoot && ownerRepoMatches(remote || ''));
    return json({ ok: true, available: false, owner: false, claimable, scope: scoped.slug, policy });
  }

  const config = readDevConfig();
  const state = readDevState();
  const now = Date.now();
  const next = nextShiftAt(config, now);
  const pending = pendingAstra(state.astraRequests);
  const approved = approvedAstra(state.astraRequests, now);
  const snapshot = repoRoot ? readRepoSnapshot(repoRoot) : null;
  const remote = repoRoot ? readRepoRemote(repoRoot) : null;
  const loopAlive = pidAlive(state.pid);
  const nightState = readNightShiftState();

  return json({
    ok: true,
    available: true,
    owner: true,
    scope: scoped.slug,
    policy,
    config,
    state: {
      ...state,
      loopAlive,
      astraRequests: state.astraRequests.slice(-10),
    },
    repo: repoRoot && snapshot ? {
      found: true,
      branch: snapshot.branch ?? readRepoBranch(repoRoot),
      head: snapshot.head,
      dirty: snapshot.dirty,
      commitsAhead: snapshot.commitsAhead,
      files: snapshot.files.slice(0, 60),
      version: snapshot.version,
      verified: ownerRepoMatches(remote || ''),
    } : { found: false, branch: null, verified: false },
    schedule: {
      now: new Date(now).toISOString(),
      nextRunAt: new Date(next.at).toISOString(),
      nextKind: next.kind,
      nextOvernightAt: new Date(nextOvernightAt(config, now)).toISOString(),
      overnightOpen: isOvernightWindow(config, now),
      execution: devExecutionPolicy(config.cadence === 'weekly' ? 'weekly' : 'daily'),
    },
    astra: {
      pending,
      approved,
      estimateOvernight: astraEstimateFor('overnight-plan', { hours: config.overnight.hours, maxHops: config.overnight.maxHops }),
      estimateWeekly: astraEstimateFor('weekly-plan'),
    },
    overnight: {
      unit: 'olympus-night-olympus',
      state: nightState,
      alive: pidAlive(Number(nightState?.pid)),
    },
    unit: DEV_WORKFLOW_UNIT,
  });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return json({ ok: false, error: 'invalid JSON' }, 400); }
  const rawSlug = String(body?.slug || req.nextUrl.searchParams.get('slug') || '').trim();
  const scoped = scope(rawSlug);
  if (!scoped.ok) return scoped.res;
  const action = String(body?.action || '');

  if (action === 'claim-owner') {
    if (body?.confirm !== true) {
      return json({ ok: false, error: 'explicit owner confirmation is required', code: 'confirm-required' }, 400);
    }
    const repoRoot = findDevRepoRoot();
    if (!repoRoot) return json({ ok: false, error: 'the olympus git checkout was not found on this machine' }, 409);
    const remote = readRepoRemote(repoRoot);
    if (process.env.OLYMPUS_DEV_OWNER !== '1' && !ownerRepoMatches(remote || '')) {
      return json({ ok: false, error: 'this checkout is not the owner OLYMPUS repository' }, 403);
    }
    writeOwnerMarker(repoRoot);
    const config = readDevConfig();
    writeDevConfig(config);
    let loop: { ok: boolean; pid?: number; error?: string } | null = null;
    if (config.enabled) {
      const state = readDevState();
      if (!pidAlive(state.pid)) {
        const script = repoScript(repoRoot, 'olympus-dev-shift.ts');
        if (script) loop = spawnLoop(repoRoot, script);
      }
    }
    return json({ ok: true, owner: true, claimed: true, repoRoot, config, loop });
  }

  if (!isDevOwner()) return ownerOnly();
  const repoRoot = findDevRepoRoot();

  if (action === 'update-config') {
    const patch = body?.patch && typeof body.patch === 'object' ? body.patch : body?.config && typeof body.config === 'object' ? body.config : {};
    const config = writeDevConfig({ ...readDevConfig(), ...patch, overnight: { ...readDevConfig().overnight, ...(patch.overnight || {}) }, economy: { ...readDevConfig().economy, ...(patch.economy || {}) }, promotion: { ...readDevConfig().promotion, ...(patch.promotion || {}) }, tests: { ...readDevConfig().tests, ...(patch.tests || {}) } });
    return json({ ok: true, config });
  }

  if (action === 'enable' || action === 'disable' || action === 'start-loop' || action === 'stop-loop') {
    const current = readDevConfig();
    const enable = action === 'enable' || action === 'start-loop';
    const config = writeDevConfig({ ...current, enabled: enable });
    const state = readDevState();
    if (!enable) {
      const unitStopped = stopUnit(DEV_WORKFLOW_UNIT);
      const killed = await stopLoopPid(state.pid);
      updateDevState({ pid: null, loopStartedAt: null, heartbeatAt: new Date().toISOString() });
      return json({ ok: true, config, stopped: unitStopped || killed, loopAlive: pidAlive(state.pid) });
    }
    if (pidAlive(state.pid)) return json({ ok: true, config, loopAlive: true, alreadyRunning: true });
    const script = repoScript(repoRoot, 'olympus-dev-shift.ts');
    if (!script) return json({ ok: false, error: 'scripts/olympus-dev-shift.ts not found in the olympus checkout' }, 500);
    const loop = spawnLoop(repoRoot!, script);
    return json({ ok: loop.ok, config, loop, error: loop.error });
  }

  if (action === 'run-now') {
    const kind: DevShiftKind = isDevShiftKind(body?.kind) ? body.kind : 'daily';
    const script = repoScript(repoRoot, 'olympus-dev-shift.ts');
    if (!script) return json({ ok: false, error: 'scripts/olympus-dev-shift.ts not found in the olympus checkout' }, 500);
    const run = spawnShift(repoRoot!, script, kind);
    return json({ ok: run.ok, kind, run, error: run.error }, run.ok ? 200 : 500);
  }

  if (action === 'request-astra') {
    const kind = body?.kind === 'weekly-plan' || body?.kind === 'overnight-plan' || body?.kind === 'manual' ? body.kind : 'manual';
    const config = readDevConfig();
    const state = readDevState();
    const existing = pendingAstra(state.astraRequests);
    if (existing) return json({ ok: true, request: existing, existing: true });
    const request = createAstraRequest({
      kind,
      task: String(body?.task || (kind === 'overnight-plan' ? 'Planejar a próxima atualização grande do OLYMPUS' : kind === 'weekly-plan' ? 'Planejar a semana de desenvolvimento do OLYMPUS' : 'Planejamento OLYMPUS')),
      reason: String(body?.reason || 'Astra planning requires owner permission before execution.'),
      estimate: astraEstimateFor(kind, { hours: config.overnight.hours, maxHops: config.overnight.maxHops }),
    });
    updateDevState({ astraRequests: [...state.astraRequests, request].slice(-30) });
    ensureLinkedSharedAstra(request);
    const msg = astraPermissionMessage({ kind, task: request.task }, language());
    notifyDevOwner('design', msg.title, msg.body, 'astra-permission');
    return json({ ok: true, request });
  }

  if (action === 'approve-astra' || action === 'deny-astra') {
    const state = readDevState();
    const id = typeof body?.id === 'string' ? body.id : '';
    if (action === 'approve-astra' && (!id || body?.confirm !== true)) {
      return json({ ok: false, error: 'the request id and explicit approval are required' }, 400);
    }
    const target = id
      ? state.astraRequests.find((r) => r.id === id)
      : pendingAstra(state.astraRequests);
    if (!target) return json({ ok: false, error: 'no matching Astra request' }, 404);
    if (target.status !== 'pending') return json({ ok: false, error: `request is already ${target.status}` }, 409);
    const decided = decideAstraRequest(target, action === 'approve-astra' ? 'approved' : 'denied');
    const next = state.astraRequests.map((r) => (r.id === target.id ? decided : r));
    updateDevState({ astraRequests: next });
    const sharedId = linkedSharedAstraId(target.id);
    if (action === 'approve-astra') {
      const shared = ensureLinkedSharedAstra(target);
      const ttlMs = decided.expiresAt ? Math.max(60_000, Date.parse(decided.expiresAt) - Date.now()) : undefined;
      if (shared.status !== 'approved') approveAstraPermission(sharedId, { ttlMs, decidedBy: 'dev-owner' });
    } else {
      const pendingShared = readAstraPermissionDoc().requests.find((r) => r.id === sharedId && r.status === 'pending');
      if (pendingShared) denyAstraPermission(sharedId);
    }
    return json({ ok: true, request: decided, sharedRequestId: sharedId });
  }

  if (action === 'start-overnight') {
    const config = readDevConfig();
    if (!config.overnight.enabled) return json({ ok: false, error: 'overnight updates are disabled in the dev workflow config' }, 409);
    const state = readDevState();
    let request = approvedAstra(state.astraRequests);
    if (!request && requiresAstraPermission('overnight') && config.overnight.requireAstraApproval) {
      let pending = pendingAstra(state.astraRequests);
      if (!pending) {
        pending = createAstraRequest({
          kind: 'overnight-plan',
          task: 'Planejar e executar a próxima atualização grande do OLYMPUS durante a madrugada',
          reason: 'Overnight big update requires Astra planning permission first.',
          estimate: astraEstimateFor('overnight-plan', { hours: config.overnight.hours, maxHops: config.overnight.maxHops }),
        });
        updateDevState({ astraRequests: [...state.astraRequests, pending].slice(-30) });
        ensureLinkedSharedAstra(pending);
        const msg = astraPermissionMessage({ kind: pending.kind, task: pending.task }, language());
        notifyDevOwner('design', msg.title, msg.body, 'astra-permission');
      }
      return json({
        ok: false,
        error: 'astra-permission-required',
        code: 'astra-permission-required',
        request: pending,
        estimate: pending.estimate,
      }, 409);
    }
    const script = repoScript(repoRoot, 'night-shift.ts');
    if (!script) return json({ ok: false, error: 'scripts/night-shift.ts not found in the olympus checkout' }, 500);
    try {
      const child = spawn(process.execPath, [
        '--import', 'tsx', script,
        '--slug', 'olympus', '--lane', repoRoot!,
        '--hours', String(config.overnight.hours),
        '--max-hops', String(config.overnight.maxHops),
        '--headless',
      ], {
        cwd: repoRoot!,
        detached: true,
        stdio: 'ignore',
        env: { ...process.env, OLYMPUS_NIGHT_SHIFT: '1' },
      });
      child.unref();
      return json({ ok: true, launched: true, unit: 'olympus-night-olympus', launcherPid: child.pid, hours: config.overnight.hours, maxHops: config.overnight.maxHops, astraRequestId: request?.id ?? null });
    } catch (e: any) {
      return json({ ok: false, error: e?.message || String(e) }, 500);
    }
  }

  if (action === 'stop-overnight') {
    const stopped = stopUnit('olympus-night-olympus');
    const night = readNightShiftState();
    const killed = killPid(Number(night?.pid));
    return json({ ok: true, stopped: stopped || killed });
  }

  if (action === 'promote') {
    if (!repoRoot) return json({ ok: false, error: 'the olympus git checkout was not found' }, 409);
    const state = readDevState();
    const config = readDevConfig();
    const snap = readRepoSnapshot(repoRoot);
    const validation = state.lastValidation;
    const testsGreen = Boolean(validation?.ok && validation?.commit === snap.head);
    const change = {
      files: snap.files,
      commitsAhead: snap.commitsAhead,
      versionChanged: snap.files.includes('VERSION'),
      changelogChanged: snap.files.includes('CHANGELOG.md'),
    };
    const verdict = evaluateDevPromotion({
      branch: snap.branch || '',
      target: 'main',
      testsGreen,
      clean: snap.dirty === 0,
      reviewed: body?.reviewed === true,
      commitsAhead: snap.commitsAhead,
      change,
      updaterChannel: 'stable-channel',
    });
    if (!verdict.ready || !verdict.canMerge) {
      return json({ ok: false, error: verdict.reason, verdict, snapshot: { branch: snap.branch, head: snap.head, dirty: snap.dirty, commitsAhead: snap.commitsAhead, testsGreen } }, 409);
    }
    let prUrl: string | null = null;
    if (body?.createPr === true) {
      try {
        const existing = execFileSync('gh', ['pr', 'list', '--head', 'dev', '--base', 'main', '--state', 'open', '--json', 'number,url'], {
          cwd: repoRoot, encoding: 'utf-8', timeout: 20_000, stdio: ['ignore', 'pipe', 'ignore'],
        });
        const rows = JSON.parse(existing || '[]');
        if (Array.isArray(rows) && rows[0]?.url) {
          prUrl = String(rows[0].url);
        } else {
          const title = `Release ${snap.version || ''}`.trim();
          const out = execFileSync('gh', ['pr', 'create', '--base', 'main', '--head', 'dev', '--title', title, '--body', 'Validated in background on dev by the OLYMPUS owner dev workflow. Required checks must pass before merge.'], {
            cwd: repoRoot, encoding: 'utf-8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'],
          }).trim();
          prUrl = out.split('\n').filter(Boolean).pop() || null;
        }
      } catch (e: any) {
        return json({ ok: false, error: `gh pr failed: ${String(e?.stderr || e?.message || e).slice(0, 400)}`, verdict }, 500);
      }
    }
    return json({ ok: true, verdict, prUrl, snapshot: { branch: snap.branch, head: snap.head, version: snap.version } });
  }

  if (action === 'mark-updater-check') {
    const state = readDevState();
    const snap = repoRoot ? readRepoSnapshot(repoRoot) : null;
    if (!state.ready || !snap) return json({ ok: false, error: 'no validated dev ready state' }, 409);
    const request: DevUpdaterRequest = {
      schema: 'olympus.dev-updater-request/1',
      requestedAt: new Date().toISOString(),
      version: snap.version || state.ready.version,
      commit: state.ready.commit,
      channel: 'stable',
      action: 'check',
      autoInstall: false,
    };
    writeUpdaterRequest(request);
    const msg = devReadyMessage({ version: request.version, commit: request.commit }, language());
    notifyDevOwner('ready', msg.title, msg.body, 'dev-ready');
    return json({ ok: true, request });
  }

  return json({
    ok: false,
    error: `unknown action '${action}'`,
    actions: ['claim-owner', 'update-config', 'enable', 'disable', 'start-loop', 'stop-loop', 'run-now', 'request-astra', 'approve-astra', 'deny-astra', 'start-overnight', 'stop-overnight', 'promote', 'mark-updater-check'],
  }, 400);
}
