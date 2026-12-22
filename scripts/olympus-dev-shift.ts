#!/usr/bin/env tsx
/**
 * olympus-dev-shift.ts — v0.2.11: background developer loop for the `olympus`
 * project only (owner installs).
 *
 * The loop keeps a light heartbeat, runs the daily/weekly economical pass,
 * collects logs / performance / buckets, validates `dev` in the background,
 * asks the owner before any Astra planning, and only notifies the stable
 * updater when an important validated change is ready. It never touches
 * `main` and never installs an update by itself.
 *
 * Usage:
 *   tsx scripts/olympus-dev-shift.ts                 # background loop
 *   tsx scripts/olympus-dev-shift.ts --once --kind collect|daily|weekly|overnight
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  DEV_PROJECT_SLUG,
  astraEstimateFor,
  astraPermissionMessage,
  createAstraRequest,
  devReadyMessage,
  evaluateDevPromotion,
  isAstraApproved,
  isOvernightWindow,
  isShiftDue,
  lastDailyAt,
  lastShiftAt,
  updaterRequestFor,
  type AstraRequest,
  type DevShiftKind,
  type DevWorkflowConfig,
} from '../src/lib/olympus-dev';
import {
  findDevRepoRoot,
  isDevOwner,
  notifyDevOwner,
  pidAlive,
  readDevConfig,
  readDevState,
  readRepoSnapshot,
  updateDevState,
  writeReport,
  writeUpdaterRequest,
  type DevWorkflowState,
} from '../src/lib/olympus-dev-store';
import { readLanguage, readDesktopNotifications } from '../src/lib/desktop-notify';
import { astraPermissionStatus } from '../src/lib/astra-permission';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function arg(name: string): string | null {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : null;
}

const ONCE = process.argv.includes('--once');
const KIND = (arg('kind') || 'daily') as DevShiftKind;
const INTERVAL_MS = Math.max(5_000, Number(arg('interval-ms')) || 30_000);

function language(): string {
  return readLanguage();
}

function readNightShiftState(): any {
  try {
    return JSON.parse(fs.readFileSync(path.join(os.homedir(), '.olympus', 'night-shift', 'olympus', 'state.json'), 'utf-8'));
  } catch {
    return null;
  }
}

function tailFile(file: string, lines = 20): string[] {
  try {
    const raw = fs.readFileSync(file, 'utf-8');
    return raw.split('\n').filter(Boolean).slice(-lines).map((line) => line.slice(0, 400));
  } catch {
    return [];
  }
}

function collectSnapshot(repoRoot: string, config: DevWorkflowConfig): Record<string, unknown> {
  const snap = readRepoSnapshot(repoRoot);
  const night = readNightShiftState();
  const notifications = readDesktopNotifications(10).map((n) => ({ ts: n.ts, type: n.type, title: n.title }));
  return {
    schema: 'olympus.dev-collect/1',
    collectedAt: new Date().toISOString(),
    project: DEV_PROJECT_SLUG,
    repo: snap,
    performance: {
      totalMemMb: Math.round(os.totalmem() / 1_048_576),
      freeMemMb: Math.round(os.freemem() / 1_048_576),
      loadAvg: os.loadavg().map((n) => Math.round(n * 100) / 100),
      uptimeSec: Math.round(os.uptime()),
      processRssMb: Math.round(process.memoryUsage().rss / 1_048_576),
    },
    buckets: {
      reports: readDevState().reports.slice(-10),
      nightShift: night ? { status: night.status, completed: night.completed, total: night.total, updatedAt: night.updatedAt } : null,
      notifications,
      nightLogTail: tailFile(path.join(os.homedir(), '.olympus', 'night-shift', 'olympus', 'night-shift.log'), 12),
    },
    config: { cadence: config.cadence, tier: config.economy.tier, collect: config.economy.collect },
  };
}

function ensureAstraRequest(
  kind: 'weekly-plan' | 'overnight-plan',
  config: DevWorkflowConfig,
  state: DevWorkflowState,
  reason: string,
): { request: AstraRequest; created: boolean } {
  const pending = [...state.astraRequests].reverse().find((r) => r.status === 'pending');
  if (pending) return { request: pending, created: false };
  const request = createAstraRequest({
    kind,
    task: kind === 'overnight-plan'
      ? 'Planejar e executar a próxima atualização grande do OLYMPUS durante a madrugada'
      : 'Planejar a semana de desenvolvimento do OLYMPUS',
    reason,
    estimate: astraEstimateFor(kind, { hours: config.overnight.hours, maxHops: config.overnight.maxHops }),
  });
  updateDevState({ astraRequests: [...state.astraRequests, request].slice(-30) });
  const msg = astraPermissionMessage({ kind, task: request.task }, language());
  notifyDevOwner('design', msg.title, msg.body, 'astra-permission');
  return { request, created: true };
}

function approvedAstra(state: DevWorkflowState, now = Date.now()): AstraRequest | null {
  const grant = astraPermissionStatus(now).grant;
  return [...state.astraRequests].reverse().find((r) =>
    isAstraApproved(r, now) || (grant?.id === `dev:${r.id}` && !grant.estimate.payg)) ?? null;
}

function runValidation(
  repoRoot: string,
  config: DevWorkflowConfig,
  signal?: AbortSignal,
): Promise<{ ok: boolean; output: string; durationMs: number; skipped?: boolean }> {
  const started = Date.now();
  if (!config.tests.enabled) return Promise.resolve({ ok: false, skipped: true, output: 'tests disabled in dev workflow config', durationMs: 0 });
  const tscBin = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
  if (!fs.existsSync(tscBin)) return Promise.resolve({ ok: false, skipped: true, output: 'typescript is not installed in the olympus checkout', durationMs: 0 });
  if (signal?.aborted) return Promise.resolve({ ok: false, output: 'validation aborted before start', durationMs: 0 });

  return new Promise((resolve) => {
    const child = spawn(process.execPath, [tscBin, '--noEmit', '--pretty', 'false'], {
      cwd: repoRoot,
      env: { ...process.env, OLYMPUS_DEV_WORKFLOW: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    let killTimer: NodeJS.Timeout | null = null;

    const finish = (ok: boolean, output: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (killTimer) clearTimeout(killTimer);
      signal?.removeEventListener('abort', onAbort);
      resolve({ ok, output: output.slice(-4_000), durationMs: Date.now() - started });
    };
    const onAbort = () => {
      try { child.kill('SIGTERM'); } catch { /* already gone */ }
      killTimer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } }, 1_000);
      killTimer.unref?.();
    };
    const timeout = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGKILL'); } catch { /* gone */ }
    }, config.tests.timeoutMs);
    timeout.unref?.();
    signal?.addEventListener('abort', onAbort, { once: true });

    child.stdout?.on('data', (chunk) => { stdout += String(chunk); });
    child.stderr?.on('data', (chunk) => { stderr += String(chunk); });
    child.on('error', (e: any) => {
      finish(false, [stdout, stderr, e?.message || String(e), 'tsc failed'].filter(Boolean).join('\n'));
    });
    child.on('close', (code) => {
      if (signal?.aborted) return finish(false, [stdout, stderr, 'validation aborted by shutdown signal'].filter(Boolean).join('\n'));
      if (timedOut) return finish(false, [stdout, stderr, `tsc timed out after ${config.tests.timeoutMs}ms`].filter(Boolean).join('\n'));
      if (code === 0) return finish(true, 'tsc --noEmit passed');
      finish(false, [stdout, stderr].filter(Boolean).join('\n') || `tsc failed (exit ${code ?? 'unknown'})`);
    });
  });
}

async function runDaily(
  repoRoot: string,
  config: DevWorkflowConfig,
  kind: 'collect' | 'daily' | 'weekly',
  signal?: AbortSignal,
): Promise<{ ok: boolean; summary: string; reportFile: string }> {
  const collected = collectSnapshot(repoRoot, config);
  const { file } = writeReport(kind, collected);

  if (kind === 'collect') {
    return { ok: true, summary: 'collected logs, performance and buckets', reportFile: file };
  }

  let astraId: string | null = null;
  if (kind === 'weekly') {
    const state = readDevState();
    const approved = approvedAstra(state);
    if (!approved) {
      const { request, created } = ensureAstraRequest('weekly-plan', config, state, 'Weekly planning needs owner permission for Astra before it runs.');
      return {
        ok: false,
        summary: created ? 'weekly planning waiting for Astra permission' : 'weekly planning still waiting for Astra permission',
        reportFile: file,
      };
    }
    astraId = approved.id;
  }

  const validation = await runValidation(repoRoot, config, signal);
  const snap = readRepoSnapshot(repoRoot);
  const at = new Date().toISOString();
  updateDevState({
    lastValidation: {
      at,
      ok: validation.ok,
      ...(validation.skipped ? { skipped: true } : {}),
      branch: snap.branch,
      commit: snap.head,
      durationMs: validation.durationMs,
      output: validation.output,
    },
  });

  let summary = validation.ok
    ? `${kind} validation passed (${snap.branch || '?'}@${snap.head || '?'})`
    : `${kind} validation failed${validation.skipped ? ' (skipped)' : ''}`;

  if (validation.ok) {
    const change = {
      files: snap.files,
      commitsAhead: snap.commitsAhead,
      versionChanged: snap.files.includes('VERSION'),
      changelogChanged: snap.files.includes('CHANGELOG.md'),
    };
    const verdict = evaluateDevPromotion({
      branch: snap.branch || '',
      testsGreen: true,
      clean: snap.dirty === 0,
      commitsAhead: snap.commitsAhead,
      change,
      updaterChannel: 'stable-channel',
    });
    if (verdict.ready) {
      const prev = readDevState().ready;
      const already = prev && prev.commit === snap.head && prev.notified;
      if (!already) {
        const version = snap.version || '0.0.0';
        const request = updaterRequestFor({ version, commit: snap.head || '' });
        writeUpdaterRequest(request);
        updateDevState({
          ready: {
            at,
            version,
            commit: snap.head || '',
            important: true,
            notified: true,
            updaterRequested: true,
          },
        });
        const msg = devReadyMessage({ version, commit: snap.head || '' }, language());
        notifyDevOwner('ready', msg.title, msg.body, 'dev-ready');
        summary += ' — important change ready for the stable updater; owner notified';
      } else {
        summary += ' — ready state already notified for this commit';
      }
    } else {
      summary += ` — not promoted yet: ${verdict.reason}`;
    }
  }

  const report = {
    ...collected,
    validation: { ...validation, at, branch: snap.branch, commit: snap.head },
    astraRequestId: astraId,
    summary,
  };
  const second = writeReport(`${kind}-result`, report);
  return { ok: validation.ok, summary, reportFile: second.file };
}

function launchOvernight(repoRoot: string, config: DevWorkflowConfig, astra: AstraRequest): { ok: boolean; summary: string; pid?: number } {
  const night = readNightShiftState();
  if (night && pidAlive(Number(night.pid)) && night.status === 'running') {
    return { ok: true, summary: 'overnight night-shift already running' };
  }
  const script = path.join(repoRoot, 'scripts', 'night-shift.ts');
  if (!fs.existsSync(script)) return { ok: false, summary: 'scripts/night-shift.ts not found' };
  try {
    const child = spawn(process.execPath, [
      '--import', 'tsx', script,
      '--slug', 'olympus', '--lane', repoRoot,
      '--hours', String(config.overnight.hours),
      '--max-hops', String(config.overnight.maxHops),
      '--headless',
    ], {
      cwd: repoRoot,
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, OLYMPUS_NIGHT_SHIFT: '1', OLYMPUS_DEV_WORKFLOW: '1' },
    });
    child.unref();
    return { ok: true, summary: `overnight big update launched (astra request ${astra.id})`, pid: child.pid };
  } catch (e: any) {
    return { ok: false, summary: `overnight launch failed: ${e?.message || String(e)}` };
  }
}

async function runOnce(
  kind: DevShiftKind,
  repoRoot: string,
  config: DevWorkflowConfig,
  signal?: AbortSignal,
): Promise<{ ok: boolean; summary: string; reportFile?: string }> {
  const startedAt = new Date().toISOString();
  let result: { ok: boolean; summary: string; reportFile?: string };

  if (kind === 'collect' || kind === 'daily' || kind === 'weekly') {
    result = await runDaily(repoRoot, config, kind, signal);
  } else if (kind === 'overnight') {
    const state = readDevState();
    const approved = approvedAstra(state);
    if (!approved) {
      const { request, created } = ensureAstraRequest('overnight-plan', config, state, 'Overnight big update requires Astra planning permission first.');
      const { file } = writeReport('overnight', {
        schema: 'olympus.dev-collect/1',
        collectedAt: startedAt,
        kind: 'overnight',
        waitingForAstra: request.id,
        created,
      });
      result = { ok: false, summary: created ? 'overnight waiting for Astra permission' : 'overnight still waiting for Astra permission', reportFile: file };
    } else {
      const launched = launchOvernight(repoRoot, config, approved);
      const { file } = writeReport('overnight', {
        schema: 'olympus.dev-collect/1',
        collectedAt: startedAt,
        kind: 'overnight',
        astraRequestId: approved.id,
        launched,
      });
      result = { ok: launched.ok, summary: launched.summary, reportFile: file };
    }
  } else {
    result = { ok: false, summary: `unknown kind ${String(kind)}` };
  }

  updateDevState({
    lastRun: {
      kind,
      startedAt,
      endedAt: new Date().toISOString(),
      ok: result.ok,
      summary: result.summary,
      reportPath: result.reportFile ?? null,
    },
  });
  return result;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function loop(): Promise<number> {
  if (!isDevOwner()) {
    console.error('olympus-dev-shift: owner marker required (private dev workflow)');
    return 1;
  }
  const repoRoot = findDevRepoRoot();
  if (!repoRoot) {
    console.error('olympus-dev-shift: olympus git checkout not found');
    return 1;
  }
  let stopping = false;
  const abort = new AbortController();
  const stop = () => { stopping = true; abort.abort(); };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);

  updateDevState({
    pid: process.pid,
    loopStartedAt: new Date().toISOString(),
    heartbeatAt: new Date().toISOString(),
  });

  let busy = false;
  while (!stopping) {
    const config = readDevConfig();
    if (!config.enabled) break;
    updateDevState({ heartbeatAt: new Date().toISOString() });
    if (!busy) {
      busy = true;
      try {
        const now = Date.now();
        const state = readDevState();
        const lastShift = lastShiftAt(config, now);
        const mark = state.marks[lastShift.kind];
        if (isShiftDue(mark, lastShift.at)) {
          updateDevState({ marks: { ...state.marks, [lastShift.kind]: new Date().toISOString() } });
          await runOnce(lastShift.kind, repoRoot, config, abort.signal);
        }
        if (!stopping && config.overnight.enabled && isOvernightWindow(config, now)) {
          const fresh = readDevState();
          const slot = lastDailyAt(now, config.overnight.startHour);
          if (isShiftDue(fresh.marks.overnight, slot)) {
            updateDevState({ marks: { ...fresh.marks, overnight: new Date().toISOString() } });
            const approved = approvedAstra(fresh, now);
            if (approved) {
              launchOvernight(repoRoot, config, approved);
            } else {
              ensureAstraRequest('overnight-plan', config, fresh, 'Overnight big update requires Astra planning permission first.');
            }
          }
        }
      } catch (e: any) {
        try {
          writeReport('loop-error', { at: new Date().toISOString(), error: String(e?.message || e).slice(0, 600) });
        } catch { /* best effort */ }
      } finally {
        busy = false;
      }
    }
    const deadline = Date.now() + INTERVAL_MS;
    while (!stopping && Date.now() < deadline) await sleep(Math.min(1_000, deadline - Date.now()));
  }

  const current = readDevState();
  if (current.pid === process.pid) updateDevState({ pid: null, loopStartedAt: null, heartbeatAt: new Date().toISOString() });
  return 0;
}

async function main(): Promise<number> {
  if (ONCE) {
    if (!isDevOwner()) {
      console.error('olympus-dev-shift: owner marker required (private dev workflow)');
      return 1;
    }
    const repoRoot = findDevRepoRoot();
    if (!repoRoot) {
      console.error('olympus-dev-shift: olympus git checkout not found');
      return 1;
    }
    const result = await runOnce(KIND, repoRoot, readDevConfig());
    console.log(JSON.stringify({ kind: KIND, ...result }));
    return result.ok ? 0 : 1;
  }
  return loop();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => {
    process.exitCode = code;
    // The background loop must not linger on a stray handle after shutdown.
    if (!ONCE) process.exit(code);
  }).catch((e) => {
    console.error('olympus-dev-shift:', e?.message || e);
    process.exitCode = 1;
    if (!ONCE) process.exit(1);
  });
}

export { runOnce, collectSnapshot, REPO };
