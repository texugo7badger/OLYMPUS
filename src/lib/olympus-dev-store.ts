/**
 * olympus-dev-store.ts — v0.2.11: private persistence for the olympus dev workflow.
 *
 * Everything lives under `<OLYMPUS_HOME>/dev-workflow/` (mode 0600 files, 0700
 * dir) and is only read by the owner-gated API and the background worker.
 * Public surfaces never receive these paths or the self-development copy.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import {
  DEFAULT_DEV_CONFIG,
  DEV_PROJECT_SLUG,
  normalizeDevConfig,
  parseOwnerMarker,
  type AstraRequest,
  type DevUpdaterRequest,
  type DevWorkflowConfig,
  type OwnerMarker,
} from './olympus-dev';
import { appendDesktopNotify, type NotifyType } from './desktop-notify';
import { getVaultRoot } from './vault-root';

export interface DevValidationState {
  at: string;
  ok: boolean;
  skipped?: boolean;
  branch: string | null;
  commit: string | null;
  durationMs: number;
  output: string;
}

export interface DevReadyState {
  at: string;
  version: string;
  commit: string;
  important: boolean;
  notified: boolean;
  updaterRequested: boolean;
}

export interface DevRunState {
  kind: 'collect' | 'daily' | 'weekly' | 'overnight';
  startedAt: string;
  endedAt: string;
  ok: boolean;
  summary: string;
  reportPath: string | null;
}

export interface DevWorkflowState {
  version: 1;
  pid: number | null;
  unit: string | null;
  loopStartedAt: string | null;
  heartbeatAt: string | null;
  lastRun: DevRunState | null;
  lastValidation: DevValidationState | null;
  ready: DevReadyState | null;
  reports: string[];
  astraRequests: AstraRequest[];
  /** ISO timestamps of the last handled schedule slot per kind. */
  marks: { daily?: string; weekly?: string; overnight?: string };
  updatedAt: string;
}

export function emptyDevState(): DevWorkflowState {
  return {
    version: 1,
    pid: null,
    unit: null,
    loopStartedAt: null,
    heartbeatAt: null,
    lastRun: null,
    lastValidation: null,
    ready: null,
    reports: [],
    astraRequests: [],
    marks: {},
    updatedAt: new Date().toISOString(),
  };
}

export function devHome(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

export function devDir(): string {
  return path.join(devHome(), 'dev-workflow');
}

export function devConfigPath(): string {
  return path.join(devDir(), 'config.json');
}

export function devStatePath(): string {
  return path.join(devDir(), 'state.json');
}

export function devOwnerPath(): string {
  return path.join(devDir(), 'owner.json');
}

export function devReportsDir(): string {
  return path.join(devDir(), 'reports');
}

export function devUpdaterRequestPath(): string {
  return path.join(devDir(), 'updater-request.json');
}

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
}

function readJson(file: string): any {
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')); } catch { return null; }
}

function writeJson(file: string, value: unknown): void {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { encoding: 'utf-8', mode: 0o600 });
  fs.renameSync(tmp, file);
  try { fs.chmodSync(file, 0o600); } catch { /* best effort */ }
}

export function readDevConfig(): DevWorkflowConfig {
  return normalizeDevConfig(readJson(devConfigPath()) ?? DEFAULT_DEV_CONFIG);
}

export function writeDevConfig(config: unknown): DevWorkflowConfig {
  const normalized = normalizeDevConfig(config);
  writeJson(devConfigPath(), normalized);
  return normalized;
}

export function readDevState(): DevWorkflowState {
  const raw = readJson(devStatePath());
  if (!raw || typeof raw !== 'object') return emptyDevState();
  const base = emptyDevState();
  return {
    ...base,
    ...raw,
    reports: Array.isArray(raw.reports) ? raw.reports.map(String).slice(-10) : [],
    astraRequests: Array.isArray(raw.astraRequests)
      ? raw.astraRequests.filter((r: any) => r && typeof r === 'object' && typeof r.id === 'string').slice(-30)
      : [],
    marks: raw.marks && typeof raw.marks === 'object' ? raw.marks : {},
    lastRun: raw.lastRun && typeof raw.lastRun === 'object' ? raw.lastRun : null,
    lastValidation: raw.lastValidation && typeof raw.lastValidation === 'object' ? raw.lastValidation : null,
    ready: raw.ready && typeof raw.ready === 'object' ? raw.ready : null,
  };
}

export function writeDevState(state: DevWorkflowState): DevWorkflowState {
  const next: DevWorkflowState = {
    ...emptyDevState(),
    ...state,
    reports: Array.isArray(state.reports) ? state.reports.map(String).slice(-10) : [],
    astraRequests: Array.isArray(state.astraRequests) ? state.astraRequests.slice(-30) : [],
    marks: state.marks && typeof state.marks === 'object' ? state.marks : {},
    updatedAt: new Date().toISOString(),
  };
  writeJson(devStatePath(), next);
  return next;
}

export function updateDevState(patch: Partial<DevWorkflowState>): DevWorkflowState {
  const current = readDevState();
  return writeDevState({ ...current, ...patch });
}

export function readOwnerMarker(): { marker: OwnerMarker; present: boolean } {
  const raw = readJson(devOwnerPath());
  const parsed = parseOwnerMarker(raw);
  return {
    marker: {
      owner: parsed.owner,
      projectSlug: DEV_PROJECT_SLUG,
      repoRoot: parsed.repoRoot,
      claimedAt: parsed.claimedAt,
    },
    present: Boolean(raw),
  };
}

export function writeOwnerMarker(repoRoot: string): OwnerMarker {
  const marker: OwnerMarker = {
    owner: true,
    projectSlug: DEV_PROJECT_SLUG,
    repoRoot: path.resolve(repoRoot),
    claimedAt: new Date().toISOString(),
  };
  writeJson(devOwnerPath(), marker);
  return marker;
}

/**
 * Local owner gate: explicit env override or the private owner marker. Other
 * installs do not have the marker, so the dev workflow stays invisible there.
 */
export function isDevOwner(): boolean {
  if (process.env.OLYMPUS_DEV_OWNER === '1') return true;
  if (process.env.OLYMPUS_DEV_OWNER === '0') return false;
  return readOwnerMarker().marker.owner;
}

export function findDevRepoRoot(): string | null {
  const candidates: string[] = [];
  if (process.env.OLYMPUS_DEV_REPO) candidates.push(process.env.OLYMPUS_DEV_REPO);
  const marker = readOwnerMarker().marker;
  if (marker.repoRoot) candidates.push(marker.repoRoot);
  candidates.push(process.cwd());
  try { candidates.push(path.join(getVaultRoot(), '02_Projects', DEV_PROJECT_SLUG)); } catch { /* no vault */ }
  for (const candidate of candidates) {
    try {
      if (candidate && fs.existsSync(path.join(candidate, '.git'))) return path.resolve(candidate);
    } catch { /* next */ }
  }
  return null;
}

function git(root: string, args: string[], timeout = 3_000): string | null {
  try {
    return execFileSync('git', ['-C', root, ...args], {
      encoding: 'utf-8',
      timeout,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

export function readRepoRemote(root: string): string | null {
  return git(root, ['config', '--get', 'remote.origin.url'], 2_000);
}

export function readRepoBranch(root: string): string | null {
  return git(root, ['rev-parse', '--abbrev-ref', 'HEAD'], 2_000);
}

export function readRepoSnapshot(root: string): {
  branch: string | null;
  head: string | null;
  dirty: number;
  commitsAhead: number;
  files: string[];
  version: string;
} {
  const branch = readRepoBranch(root);
  const head = git(root, ['rev-parse', '--short', 'HEAD'], 2_000);
  const status = git(root, ['status', '--porcelain'], 3_000) || '';
  const dirty = status ? status.split('\n').filter(Boolean).length : 0;
  let commitsAhead = 0;
  let files: string[] = [];
  for (const base of ['main', 'origin/main']) {
    const count = git(root, ['rev-list', '--count', `${base}..HEAD`], 3_000);
    if (count != null && /^\d+$/.test(count)) {
      commitsAhead = Number(count);
      const diff = git(root, ['diff', '--name-only', `${base}...HEAD`], 4_000) || '';
      files = diff.split('\n').map((s) => s.trim()).filter(Boolean);
      break;
    }
  }
  let version = '';
  try { version = fs.readFileSync(path.join(root, 'VERSION'), 'utf-8').trim(); } catch { /* no VERSION */ }
  return { branch, head, dirty, commitsAhead, files, version };
}

export function notifyDevOwner(type: NotifyType, title: string, body: string, status?: string): boolean {
  return appendDesktopNotify({ type, title, body, slug: DEV_PROJECT_SLUG, ...(status ? { status } : {}) });
}

export function writeUpdaterRequest(request: DevUpdaterRequest): void {
  writeJson(devUpdaterRequestPath(), request);
}

export function readUpdaterRequest(): DevUpdaterRequest | null {
  const raw = readJson(devUpdaterRequestPath());
  return raw && typeof raw === 'object' ? raw as DevUpdaterRequest : null;
}

export function pidAlive(pid: number | null | undefined): boolean {
  const n = Number(pid);
  if (!Number.isFinite(n) || n <= 0) return false;
  try { process.kill(n, 0); return true; } catch (e: any) { return e?.code === 'EPERM'; }
}

export function writeReport(kind: string, report: Record<string, unknown>): { path: string; file: string } {
  const dir = devReportsDir();
  ensureDir(dir);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = `${stamp}-${kind}.json`;
  const full = path.join(dir, file);
  writeJson(full, report);
  const state = readDevState();
  const reports = [...state.reports.filter((r) => r !== file), file].slice(-10);
  updateDevState({ reports });
  return { path: full, file };
}

/**
 * Boot/watchdog helper: start the private dev loop when this is the owner
 * install and the workflow is enabled. Idempotent (pid check).
 */
export function ensureDevLoopRunning(): { started: boolean; pid?: number; reason: string } {
  if (!isDevOwner()) return { started: false, reason: 'not the owner install' };
  const config = readDevConfig();
  if (!config.enabled) return { started: false, reason: 'dev workflow disabled' };
  const state = readDevState();
  if (pidAlive(state.pid)) return { started: false, pid: state.pid ?? undefined, reason: 'loop already running' };
  const repoRoot = findDevRepoRoot();
  if (!repoRoot) return { started: false, reason: 'olympus git checkout not found' };
  const script = path.join(repoRoot, 'scripts', 'olympus-dev-shift.ts');
  if (!fs.existsSync(script)) return { started: false, reason: 'olympus-dev-shift.ts not found in checkout' };
  try {
    const child = spawn(process.execPath, ['--import', 'tsx', script], {
      cwd: repoRoot,
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, OLYMPUS_DEV_WORKFLOW: '1' },
    });
    child.unref();
    return { started: true, pid: child.pid, reason: 'spawned background dev loop' };
  } catch (e: any) {
    return { started: false, reason: e?.message || String(e) };
  }
}
