/**
 * mission-benchmarks.ts — v0.1.53: private automatic benchmarks, encrypted
 * context import and explicit-only Mission submission.
 *
 * Everything written here lives under <vault>/07_Reviews/mission and is
 * encrypted at rest with a local AES-256-GCM key (~/.olympus/mission.key,
 * 0600). Nothing is sent to the network; publication to the public guide or
 * an exchange capsule only happens when the user clicks an explicit action.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getVaultRoot } from './vault-root';
import { readLaneFile, resolveProjectLane } from './project-lane';
import { getBenchmarkStats, loadBenchmarkConfig } from './benchmarks';
import { readLedgerRows } from './cost-caps';

export interface MissionPreferences {
  autoBenchmark: boolean;
  autoSession: boolean;
}

export interface ProjectBenchmarkSnapshot {
  schema: 'olympus.project-benchmark/1';
  slug: string;
  generatedAt: string;
  events: number;
  completed: number;
  parked: number;
  failed: number;
  completionRate: number | null;
  projectHopPairs: number;
  withTokens: number;
  tokenCoveragePct: number | null;
  tokensIn: number;
  tokensOut: number;
  durationP50Ms: number | null;
  durationP95Ms: number | null;
  spendUsd: null;
  tag: 'MEASURED';
  privacy: 'local-encrypted';
}

export interface SessionBenchmarkSnapshot {
  schema: 'olympus.session-benchmark/1';
  generatedAt: string;
  sessionLabel: string | null;
  sessionStartedAt: string | null;
  dispatches: number;
  dispatchSuccessRate: number | null;
  dispatchSpendUsd: number | null;
  dispatchTokens: number;
  dispatchAvgDurationMs: number | null;
  projectsTotal: number;
  projectsWithTelemetry: number;
  events: number;
  completed: number;
  parked: number;
  failed: number;
  completionRate: number | null;
  projectHopPairs: number;
  withTokens: number;
  tokenCoveragePct: number | null;
  tokensIn: number;
  tokensOut: number;
  durationP50Ms: number | null;
  durationP95Ms: number | null;
  telemetrySpendUsd: null;
  sourceSha256: string;
  tag: 'MEASURED';
  privacy: 'local-encrypted';
}

export interface MissionPaths {
  home?: string;
  vaultRoot?: string;
  workspace?: string;
}

function homeBase(opts: MissionPaths = {}) {
  return opts.home || process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
function vaultBase(opts: MissionPaths = {}) {
  return opts.vaultRoot || getVaultRoot();
}
export function missionWorkspace(opts: MissionPaths = {}) {
  return opts.workspace || process.env.OLYMPUS_MISSION_DIR || path.join(vaultBase(opts), '07_Reviews', 'mission');
}
function prefFile(opts: MissionPaths = {}) {
  return path.join(homeBase(opts), 'mission-preferences.json');
}
function keyFile(opts: MissionPaths = {}) {
  return path.join(homeBase(opts), 'mission.key');
}
export function missionKitMarker(opts: MissionPaths = {}) {
  return path.join(homeBase(opts), 'guide-kit.json');
}

export function loadMissionPreferences(opts: MissionPaths = {}): MissionPreferences {
  try {
    const raw = JSON.parse(fs.readFileSync(prefFile(opts), 'utf8'));
    return {
      autoBenchmark: raw.autoBenchmark !== false,
      autoSession: raw.autoSession !== false,
    };
  } catch {
    return { autoBenchmark: true, autoSession: true };
  }
}
export function saveMissionPreferences(patch: Partial<MissionPreferences>, opts: MissionPaths = {}): MissionPreferences {
  const next = {
    ...loadMissionPreferences(opts),
    ...(typeof patch.autoBenchmark === 'boolean' ? { autoBenchmark: patch.autoBenchmark } : {}),
    ...(typeof patch.autoSession === 'boolean' ? { autoSession: patch.autoSession } : {}),
  };
  const file = prefFile(opts);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
  return next;
}

function localKey(opts: MissionPaths = {}): Buffer {
  const file = keyFile(opts);
  try {
    const buf = fs.readFileSync(file);
    if (buf.length === 32) return buf;
    throw new Error('invalid local mission key');
  } catch (e: any) {
    if (e?.code !== 'ENOENT') throw e;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const key = crypto.randomBytes(32);
  fs.writeFileSync(file, key, { mode: 0o600 });
  return key;
}

export interface LocalEnvelope {
  schema: 'olympus.local-capsule/1';
  alg: 'AES-256-GCM';
  iv: string;
  tag: string;
  ciphertext: string;
}
export function sealLocal(payload: unknown, opts: MissionPaths = {}): LocalEnvelope {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', localKey(opts), iv, { authTagLength: 16 });
  const plain = JSON.stringify(payload);
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return {
    schema: 'olympus.local-capsule/1', alg: 'AES-256-GCM',
    iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}
export function openLocal<T = unknown>(envelope: LocalEnvelope, opts: MissionPaths = {}): T {
  if (!envelope || envelope.schema !== 'olympus.local-capsule/1' || envelope.alg !== 'AES-256-GCM') throw new Error('invalid local envelope');
  const decipher = crypto.createDecipheriv('aes-256-gcm', localKey(opts), Buffer.from(envelope.iv, 'base64'), { authTagLength: 16 });
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  const plain = Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, 'base64')), decipher.final()]).toString('utf8');
  return JSON.parse(plain) as T;
}

function ensurePrivateDirs(opts: MissionPaths = {}) {
  const base = missionWorkspace(opts);
  for (const dir of ['benchmarks/projects', 'contexts', 'capsules', 'inbox/benchmarks']) {
    fs.mkdirSync(path.join(base, dir), { recursive: true, mode: 0o700 });
  }
  return base;
}
function writeEncrypted(rel: string, payload: unknown, opts: MissionPaths = {}) {
  const base = ensurePrivateDirs(opts);
  const file = path.join(base, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(sealLocal(payload, opts))}\n`, { mode: 0o600 });
  fs.renameSync(tmp, file);
  try { fs.chmodSync(file, 0o600); } catch { /* Windows */ }
  return file;
}
function readEncrypted<T>(file: string, opts: MissionPaths = {}): T | null {
  try { return openLocal<T>(JSON.parse(fs.readFileSync(file, 'utf8')), opts); }
  catch { return null; }
}
function sha256(value: string | Buffer) {
  return crypto.createHash('sha256').update(value).digest('hex');
}
function finiteNonNeg(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}
function rank(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))];
}

interface TelemetryRow { ts: number; hop: string; status: string; durationMs: number | null; tokensIn: number | null; tokensOut: number | null; }

function aggregateRows(rows: TelemetryRow[], slug?: string) {
  const completed = rows.filter((r) => r.status === 'completed').length;
  const parked = rows.filter((r) => r.status.startsWith('parked')).length;
  const failed = rows.length - completed - parked;
  const durations = rows.map((r) => r.durationMs).filter((n): n is number => n !== null).sort((a, b) => a - b);
  const withTokens = rows.filter((r) => r.tokensIn !== null && r.tokensOut !== null);
  const tokensIn = withTokens.reduce((n, r) => n + (r.tokensIn ?? 0), 0);
  const tokensOut = withTokens.reduce((n, r) => n + (r.tokensOut ?? 0), 0);
  return {
    ...(slug ? { slug } : {}),
    events: rows.length,
    completed, parked, failed,
    completionRate: rows.length ? Math.round((completed / rows.length) * 10000) / 10000 : null,
    projectHopPairs: new Set(rows.map((r) => `${slug ?? ''}:${r.hop}`)).size,
    withTokens: withTokens.length,
    tokenCoveragePct: rows.length ? Math.round((withTokens.length / rows.length) * 10000) / 100 : null,
    tokensIn, tokensOut,
    durationP50Ms: rank(durations, 0.5),
    durationP95Ms: rank(durations, 0.95),
  };
}

function readTelemetryForLane(lane: string): { rows: TelemetryRow[]; hash: string } {
  let raw: string;
  try { raw = readLaneFile(lane, '.olympus-hop-telemetry.jsonl'); }
  catch (e: any) { if (e?.code === 'ENOENT') return { rows: [], hash: '' }; throw e; }
  const rows: TelemetryRow[] = [];
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line);
      const ts = Date.parse(r?.ts);
      if (!Number.isFinite(ts) || typeof r?.status !== 'string') continue;
      rows.push({
        ts, hop: String(r.hop ?? ''), status: r.status,
        durationMs: finiteNonNeg(r.durationMs),
        tokensIn: finiteNonNeg(r.tokensIn), tokensOut: finiteNonNeg(r.tokensOut),
      });
    } catch { /* torn line */ }
  }
  return { rows, hash: sha256(raw) };
}

export interface MissionBenchmarkSet {
  global: SessionBenchmarkSnapshot | null;
  projects: ProjectBenchmarkSnapshot[];
  files: string[];
}

export function readMissionBenchmarks(opts: MissionPaths = {}): { global: SessionBenchmarkSnapshot | null; projects: ProjectBenchmarkSnapshot[] } {
  const base = missionWorkspace(opts);
  const global = readEncrypted<SessionBenchmarkSnapshot>(path.join(base, 'benchmarks', 'global.olycap'), opts);
  const projects: ProjectBenchmarkSnapshot[] = [];
  try {
    for (const name of fs.readdirSync(path.join(base, 'benchmarks', 'projects')).filter((n) => n.endsWith('.olycap')).sort()) {
      const snap = readEncrypted<ProjectBenchmarkSnapshot>(path.join(base, 'benchmarks', 'projects', name), opts);
      if (snap) projects.push(snap);
    }
  } catch { /* no projects yet */ }
  return { global, projects };
}

export function refreshMissionBenchmarks(opts: MissionPaths & { now?: number; force?: boolean; projectSlug?: string } = {}): MissionBenchmarkSet {
  const prefs = loadMissionPreferences(opts);
  if (!opts.force && !prefs.autoBenchmark && !prefs.autoSession) return { global: null, projects: [], files: [] };
  const now = opts.now ?? Date.now();
  const iso = new Date(now).toISOString();
  const vault = vaultBase(opts);
  const projectsDir = path.join(vault, '02_Projects');
  let dirs: fs.Dirent[] = [];
  try { dirs = fs.readdirSync(projectsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).sort((a, b) => a.name.localeCompare(b.name)); } catch { /* no vault */ }
  const snapshots: ProjectBenchmarkSnapshot[] = [];
  const hashes: string[] = [];
  const allRows: TelemetryRow[] = [];
  let projectsWithTelemetry = 0;
  for (const dir of dirs) {
    if (opts.projectSlug && dir.name !== opts.projectSlug) continue;
    const resolved = resolveProjectLane(vault, dir.name);
    if (!resolved.ok) continue;
    let telemetry: { rows: TelemetryRow[]; hash: string };
    try { telemetry = readTelemetryForLane(resolved.lane); } catch { continue; }
    if (telemetry.rows.length === 0) continue;
    projectsWithTelemetry++;
    hashes.push(telemetry.hash);
    allRows.push(...telemetry.rows);
    const agg = aggregateRows(telemetry.rows, dir.name);
    const snapshot: ProjectBenchmarkSnapshot = {
      schema: 'olympus.project-benchmark/1', generatedAt: iso, ...agg,
      spendUsd: null, tag: 'MEASURED', privacy: 'local-encrypted',
    } as ProjectBenchmarkSnapshot;
    snapshots.push(snapshot);
    if (opts.force || prefs.autoBenchmark) writeEncrypted(path.join('benchmarks', 'projects', `${dir.name}.olycap`), snapshot, opts);
  }
  let global: SessionBenchmarkSnapshot | null = null;
  if (!opts.projectSlug) {
    let stats: ReturnType<typeof getBenchmarkStats> | null = null;
    try { stats = getBenchmarkStats(100_000); } catch { /* no log */ }
    const config = (() => { try { return loadBenchmarkConfig(); } catch { return { sessionLabel: undefined, sessionStartedAt: undefined }; } })();
    const agg = aggregateRows(allRows);
    const dispatches = stats?.total_dispatches ?? 0;
    // Session spend is MEASURED from ledger rows inside the explicit session
    // window when that boundary exists; without evidence it stays unknown.
    let dispatchSpendUsd: number | null = null;
    const since = config.sessionStartedAt ? Date.parse(config.sessionStartedAt) : NaN;
    if (Number.isFinite(since)) {
      try {
        const ledger = readLedgerRows(opts.home);
        const rows = ledger.filter((r) => {
          const ts = Date.parse(String(r.ts ?? ''));
          return Number.isFinite(ts) && ts >= since && typeof r.spend_estimated_usd === 'number' && Number.isFinite(r.spend_estimated_usd) && r.spend_estimated_usd >= 0;
        });
        if (rows.length > 0) dispatchSpendUsd = Math.round(rows.reduce((n, r) => n + (r.spend_estimated_usd ?? 0), 0) * 1e6) / 1e6;
      } catch { /* unknown */ }
    }
    global = {
      schema: 'olympus.session-benchmark/1',
      generatedAt: iso,
      sessionLabel: config.sessionLabel ?? null,
      sessionStartedAt: config.sessionStartedAt ?? null,
      dispatches,
      dispatchSuccessRate: dispatches > 0 ? Math.round((stats?.success_rate ?? 0) * 10000) / 10000 : null,
      dispatchSpendUsd,
      dispatchTokens: stats?.total_tokens ?? 0,
      dispatchAvgDurationMs: dispatches > 0 ? Math.round((stats?.avg_duration_ms ?? 0) * 100) / 100 : null,
      projectsTotal: dirs.length,
      projectsWithTelemetry,
      ...agg,
      telemetrySpendUsd: null,
      sourceSha256: sha256(hashes.sort().join('')),
      tag: 'MEASURED',
      privacy: 'local-encrypted',
    };
    if (opts.force || prefs.autoSession) writeEncrypted(path.join('benchmarks', 'global.olycap'), global, opts);
    const files = [
      ...(fs.existsSync(path.join(missionWorkspace(opts), 'benchmarks', 'global.olycap')) ? [path.join('benchmarks', 'global.olycap')] : []),
      ...snapshots.map((s) => path.join('benchmarks', 'projects', `${s.slug}.olycap`)),
    ];
    return { global, projects: snapshots, files };
  }
  return { global: null, projects: snapshots, files: snapshots.map((s) => path.join('benchmarks', 'projects', `${s.slug}.olycap`)) };
}

export interface MissionContextMeta {
  id: string; slug: string; title: string | null; createdAt: string; bytes: number; fileCount: number;
  kind: 'project-context';
}
export function saveMissionContext(input: { slug: string; title?: string; content: unknown; files?: unknown[]; source?: string }, opts: MissionPaths & { now?: number } = {}): MissionContextMeta & { path: string; private: true } {
  if (!input || typeof input.slug !== 'string' || !/^[a-zA-Z0-9._-]{1,128}$/.test(input.slug) || input.slug.includes('..')) throw new Error('invalid slug');
  if (input.content === undefined || input.content === null) throw new Error('content is required');
  const payload = {
    schema: 'olympus.project-context/1',
    slug: input.slug,
    title: typeof input.title === 'string' ? input.title.slice(0, 200) : null,
    source: typeof input.source === 'string' ? input.source.slice(0, 80) : 'external-cli',
    createdAt: new Date(opts.now ?? Date.now()).toISOString(),
    content: typeof input.content === 'string' ? input.content.slice(0, 256 * 1024) : input.content,
    files: Array.isArray(input.files) ? input.files.slice(0, 200) : [],
  };
  const text = JSON.stringify(payload);
  if (Buffer.byteLength(text, 'utf8') > 512 * 1024) throw new Error('context too large');
  const id = `ctx_${new Date(opts.now ?? Date.now()).toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)}_${crypto.randomBytes(4).toString('hex')}`;
  const file = writeEncrypted(path.join('contexts', `${id}.olycap`), payload, opts);
  return { id, slug: input.slug, title: payload.title, createdAt: payload.createdAt, bytes: Buffer.byteLength(text, 'utf8'), fileCount: payload.files.length, kind: 'project-context', path: path.relative(missionWorkspace(opts), file).split(path.sep).join('/'), private: true };
}
export function listMissionContexts(opts: MissionPaths = {}): MissionContextMeta[] {
  const base = missionWorkspace(opts);
  const out: MissionContextMeta[] = [];
  try {
    for (const name of fs.readdirSync(path.join(base, 'contexts')).filter((n) => n.endsWith('.olycap')).sort().reverse().slice(0, 100)) {
      const data = readEncrypted<any>(path.join(base, 'contexts', name), opts);
      if (!data) continue;
      out.push({
        id: name.slice(0, -'.olycap'.length), slug: String(data.slug ?? ''), title: data.title ?? null,
        createdAt: String(data.createdAt ?? ''), bytes: Buffer.byteLength(JSON.stringify(data.content ?? '')),
        fileCount: Array.isArray(data.files) ? data.files.length : 0, kind: 'project-context',
      });
    }
  } catch { /* no contexts */ }
  return out;
}
export function openMissionContext(id: string, opts: MissionPaths = {}) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new Error('invalid context id');
  const base = missionWorkspace(opts);
  return readEncrypted<any>(path.join(base, 'contexts', `${id}.olycap`), opts);
}

export function createAnonymousBenchmarkCapsule(passphrase: string, opts: MissionPaths & { now?: number } = {}) {
  if (typeof passphrase !== 'string' || passphrase.length < 8) throw new Error('passphrase must be at least 8 characters');
  refreshMissionBenchmarks({ ...opts, force: true });
  const { global } = readMissionBenchmarks(opts);
  if (!global) throw new Error('no benchmark snapshot yet');
  const payload = {
    schema: 'olympus.benchmark-capsule/1',
    scope: 'global',
    generatedAt: global.generatedAt,
    projectsWithTelemetry: global.projectsWithTelemetry,
    events: global.events, completed: global.completed, parked: global.parked,
    completionRate: global.completionRate, tokenCoveragePct: global.tokenCoveragePct,
    tokensIn: global.tokensIn, tokensOut: global.tokensOut,
    durationP50Ms: global.durationP50Ms, durationP95Ms: global.durationP95Ms,
    dispatches: global.dispatches, dispatchSuccessRate: global.dispatchSuccessRate,
    tag: 'MEASURED',
  };
  const plain = JSON.stringify(payload);
  const digest = sha256(plain);
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(passphrase, salt, 150000, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const capsule = {
    schema: 'olympus.capsule/1', alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iterations: 150000,
    digestAlg: 'SHA-256', digest, salt: salt.toString('base64'), iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64'),
    createdAt: new Date(opts.now ?? Date.now()).toISOString(),
  };
  const id = `cap_${sha256(ciphertext.toString('base64') + capsule.tag + digest).slice(0, 16)}`;
  const base = ensurePrivateDirs(opts);
  const file = path.join(base, 'capsules', `${id}.olycap`);
  fs.writeFileSync(file, `${JSON.stringify({ id, capsule })}\n`, { mode: 0o600 });
  return { ok: true, id, path: `07_Reviews/mission/capsules/${id}.olycap`, digest, bytes: Buffer.byteLength(plain, 'utf8') };
}

export function approveGlobalBenchmarkForMission(opts: MissionPaths & { now?: number } = {}) {
  const { global } = readMissionBenchmarks(opts);
  if (!global) throw new Error('no global benchmark snapshot yet');
  const id = `BMA-${global.generatedAt.slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}`;
  const candidate = {
    schema: 'olympus.candidate/1', kind: 'benchmark', id, status: 'approved-for-curation',
    createdAt: new Date(opts.now ?? Date.now()).toISOString(),
    note: 'Explicitly approved by the user in Settings; anonymous aggregate only, not canonical.',
    record: {
      ts: global.generatedAt.slice(0, 10), source: 'local-auto', build: 'C', cat: 'code',
      n: global.events, method: 'automatic local telemetry aggregate',
      metrics: {
        events: global.events, completionRate: global.completionRate,
        tokenCoveragePct: global.tokenCoveragePct, tokensIn: global.tokensIn, tokensOut: global.tokensOut,
        durationP50Ms: global.durationP50Ms, durationP95Ms: global.durationP95Ms,
        dispatches: global.dispatches, dispatchSuccessRate: global.dispatchSuccessRate,
      },
      tag: 'MEASURED',
    },
  };
  const base = ensurePrivateDirs(opts);
  const file = path.join(base, 'inbox', 'benchmarks', `${id}.json`);
  fs.writeFileSync(file, `${JSON.stringify(candidate, null, 2)}\n`, { mode: 0o600 });
  return { ok: true, id, path: `07_Reviews/mission/inbox/benchmarks/${id}.json`, candidate };
}

export function getMissionStatus(opts: MissionPaths = {}) {
  const prefs = loadMissionPreferences(opts);
  try { localKey(opts); } catch { /* status is still honest */ }
  const { global, projects } = readMissionBenchmarks(opts);
  const contexts = listMissionContexts(opts);
  let kitEnabled = false;
  let kitVersion: string | null = null;
  try {
    const marker = JSON.parse(fs.readFileSync(missionKitMarker(opts), 'utf8'));
    kitEnabled = marker?.enabled === true;
    kitVersion = typeof marker?.version === 'string' ? marker.version : null;
  } catch { /* not installed */ }
  const hasKey = (() => { try { return fs.statSync(keyFile(opts)).isFile(); } catch { return false; } })();
  return {
    ok: true, readOnly: false,
    privacy: 'local-encrypted; no automatic network publication',
    encryption: { atRest: 'AES-256-GCM', keyFile: '~/.olympus/mission.key', localKeyPresent: hasKey },
    preferences: prefs,
    kit: { name: 'olympus-guide', installed: kitEnabled, enabled: kitEnabled, version: kitVersion, mcp: 'olympus-guide' },
    global, projects, contexts,
  };
}
