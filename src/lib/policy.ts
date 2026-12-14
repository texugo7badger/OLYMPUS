/**
 * policy.ts — v0.1.48: declarative policy + builds + reproducible hash.
 *
 * `olympus.json` and `builds/*.json` are the versioned policy layer:
 *   - schema + version are checked, never guessed;
 *   - every build is validated before it can be saved or installed;
 *   - the canonical hashes are written to ~/.olympus/go-plan.json;
 *   - a build that requires a missing subscription is refused.
 *
 * Server-only (reads files). Pure helpers are exported for tests.
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { POLICY_MODES, POLICY_STRATEGY_IDS, normalizeStrategyId } from './policy-modes';
import { checkLlmAuth } from './llm-auth';
import { atomicWriteJson, withFileLock } from './atomic-json';

export const POLICY_SCHEMA = 'olympus.policy/1';
export const POLICY_VERSION = 1;
export const BUILD_SCHEMA = 'olympus.build/1';
export const BUILD_VERSION = 1;

export const KNOWN_SUBSCRIPTIONS = ['go', 'go_plus', 'chatgpt_plus', 'zen', 'local'] as const;
export type SubscriptionId = typeof KNOWN_SUBSCRIPTIONS[number];

export interface BurnPolicyConfig {
  defaultEnabled: boolean;
  requireConfirmation: boolean;
  sessionCeilingUsd: number;
  sessionMinutes: number;
  maxSessionCeilingUsd: number;
  maxSessionMinutes: number;
  killSwitch: boolean;
  neverBypassCaps: boolean;
}

export interface OlympusPolicy {
  schema: string;
  version: number;
  updatedAt?: string;
  strategies: {
    visible: Array<{ key: string; id: string; label: string; aliases: string[] }>;
    internalOnly?: string[];
  };
  burn: BurnPolicyConfig;
  budget: {
    planPct: number;
    writePct: number;
    reviewPct: number;
    breakerPct: number;
    hardCapAuthority?: string;
  };
  cleanInstall: {
    build: string;
    gods: number;
    demigods: number;
    mcp: number;
    skills: number;
    inheritsDevLane: boolean;
    market: string;
  };
  builds: {
    dir: string;
    schema: string;
    requireSubscriptionMatch: boolean;
    editableByUser?: boolean;
  };
  hash?: { algorithm: string; canonical: string; recordedIn: string };
}

export interface PolicyBuild {
  schema: string;
  version: number;
  id: string;
  name: string;
  base: 'A' | 'B' | 'C' | 'D';
  strategy: string;
  requires: string[];
  clean?: boolean;
  agents?: { gods: number; demigods: number };
  mcp: { enabled: string[] };
  skills: { enabled: string[] };
  instincts?: { seed: string[] };
  optIn?: Record<string, unknown>;
  note?: string;
}

export interface BuildRecord {
  file: string;
  build: PolicyBuild | null;
  hash: string | null;
  valid: boolean;
  problems: string[];
}

export interface PolicyBundle {
  policy: OlympusPolicy;
  builds: BuildRecord[];
  policyHash: string;
  buildsHash: string;
  buildHashes: Record<string, string>;
  hash: string;
}

export interface PolicyGoPlanRecord {
  schema: string;
  version: number;
  policyHash: string;
  buildsHash: string;
  buildHashes: Record<string, string>;
  hash: string;
  syncedAt: string;
}

const BUILD_KEYS = new Set([
  'schema', 'version', 'id', 'name', 'base', 'strategy', 'requires', 'clean',
  'agents', 'mcp', 'skills', 'instincts', 'optIn', 'note',
]);

function policyRoot(root?: string): string {
  return root || process.env.OLYMPUS_ROOT || process.cwd();
}

export function policyHome(home?: string): string {
  return home || process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

/** Deterministic JSON: object keys sorted recursively, arrays kept in order. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export function sha256Hex(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Validate the declarative policy. Returns a list of human problems. */
export function validatePolicy(input: unknown): string[] {
  const problems: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return ['policy must be a JSON object'];
  const p = input as Partial<OlympusPolicy>;
  if (p.schema !== POLICY_SCHEMA) problems.push(`schema must be ${POLICY_SCHEMA}`);
  if (p.version !== POLICY_VERSION) problems.push(`version must be ${POLICY_VERSION}`);
  const visible = p.strategies?.visible;
  if (!Array.isArray(visible) || visible.length !== 3) {
    problems.push('strategies.visible must carry exactly 3 modes');
  } else {
    for (const mode of POLICY_MODES) {
      const got = visible.find((v) => v && v.key === mode.key);
      if (!got) { problems.push(`missing visible strategy ${mode.key}`); continue; }
      if (got.id !== mode.id) problems.push(`strategy ${mode.key} id must be ${mode.id}`);
      if (got.label !== mode.label) problems.push(`strategy ${mode.key} label must be ${mode.label}`);
      if (!Array.isArray(got.aliases) || got.aliases.length === 0) problems.push(`strategy ${mode.key} needs aliases`);
    }
  }
  const burn = p.burn;
  if (!burn || typeof burn !== 'object') problems.push('burn config missing');
  else {
    if (burn.defaultEnabled !== false) problems.push('burn.defaultEnabled must be false');
    if (burn.requireConfirmation !== true) problems.push('burn.requireConfirmation must be true');
    if (burn.neverBypassCaps !== true) problems.push('burn.neverBypassCaps must be true');
    if (!finite(burn.sessionCeilingUsd) || burn.sessionCeilingUsd <= 0) problems.push('burn.sessionCeilingUsd must be > 0');
    if (!finite(burn.maxSessionCeilingUsd) || burn.maxSessionCeilingUsd < (burn.sessionCeilingUsd ?? Infinity)) problems.push('burn.maxSessionCeilingUsd must be >= sessionCeilingUsd');
    if (!finite(burn.sessionMinutes) || burn.sessionMinutes <= 0) problems.push('burn.sessionMinutes must be > 0');
    if (!finite(burn.maxSessionMinutes) || burn.maxSessionMinutes < (burn.sessionMinutes ?? Infinity)) problems.push('burn.maxSessionMinutes must be >= sessionMinutes');
    if (typeof burn.killSwitch !== 'boolean') problems.push('burn.killSwitch must be boolean');
  }
  const budget = p.budget;
  if (!budget || !finite(budget.planPct) || !finite(budget.writePct) || !finite(budget.reviewPct)) {
    problems.push('budget percentages missing');
  } else if (Math.abs(budget.planPct + budget.writePct + budget.reviewPct - 100) > 1e-9) {
    problems.push('budget plan/write/review percentages must sum to 100');
  } else if (budget.planPct !== 15 || budget.writePct !== 55 || budget.reviewPct !== 30) {
    problems.push('budget reserve must remain 15/55/30');
  }
  if (!budget || budget.breakerPct !== 80) problems.push('budget.breakerPct must remain 80');
  const clean = p.cleanInstall;
  if (!clean || typeof clean !== 'object') problems.push('cleanInstall config missing');
  else {
    if (clean.build !== 'builds/clean.json') problems.push('cleanInstall.build must be builds/clean.json');
    if (clean.mcp !== 0 || clean.skills !== 0) problems.push('clean install must declare 0 MCP / 0 skills');
    if (clean.inheritsDevLane !== false) problems.push('clean install must not inherit the dev lane');
    if (clean.market !== 'lazy-opt-in') problems.push('clean install market must be lazy-opt-in');
  }
  const builds = p.builds;
  if (!builds || builds.dir !== 'builds' || builds.schema !== BUILD_SCHEMA) problems.push('builds config must point at builds/ with schema olympus.build/1');
  return problems;
}

export function readPolicy(root?: string): OlympusPolicy {
  const file = path.join(policyRoot(root), 'olympus.json');
  let parsed: unknown;
  try { parsed = JSON.parse(fs.readFileSync(file, 'utf-8')); } catch (e: any) {
    throw new Error(`olympus.json unreadable at ${file}: ${e?.message || e}`);
  }
  const problems = validatePolicy(parsed);
  if (problems.length) throw new Error(`olympus.json invalid: ${problems.join('; ')}`);
  return parsed as OlympusPolicy;
}

/** Validate one build. Strict whitelist: a build is policy data, never code. */
export function validatePolicyBuild(input: unknown): string[] {
  const problems: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return ['build must be a JSON object'];
  const b = input as Partial<PolicyBuild> & Record<string, unknown>;
  for (const key of Object.keys(b)) {
    if (!BUILD_KEYS.has(key)) problems.push(`unknown field: ${key}`);
  }
  if (b.schema !== BUILD_SCHEMA) problems.push(`schema must be ${BUILD_SCHEMA}`);
  if (b.version !== BUILD_VERSION) problems.push(`version must be ${BUILD_VERSION}`);
  if (typeof b.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(b.id)) problems.push('id must be lowercase slug (a-z0-9-)');
  if (typeof b.name !== 'string' || !b.name.trim() || b.name.length > 120) problems.push('name must be 1..120 chars');
  if (!['A', 'B', 'C', 'D'].includes(String(b.base))) problems.push('base must be A, B, C or D');
  const canonicalStrategy = normalizeStrategyId(b.strategy);
  if (!POLICY_STRATEGY_IDS.includes(canonicalStrategy as typeof POLICY_STRATEGY_IDS[number])) {
    problems.push(`strategy must normalize to one of ${POLICY_STRATEGY_IDS.join(', ')}`);
  }
  if (canonicalStrategy === 'go-ultra') problems.push('builds cannot install BURN implicitly; BURN is session-only');
  if (!Array.isArray(b.requires) || b.requires.some((r) => typeof r !== 'string' || !KNOWN_SUBSCRIPTIONS.includes(r as SubscriptionId))) {
    problems.push(`requires must be an array of known subscriptions (${KNOWN_SUBSCRIPTIONS.join(', ')})`);
  } else if (new Set(b.requires).size !== b.requires.length) {
    problems.push('requires must not contain duplicates');
  }
  if (b.clean !== undefined && typeof b.clean !== 'boolean') problems.push('clean must be boolean');
  const mcpEnabled = b.mcp?.enabled;
  if (!Array.isArray(mcpEnabled) || mcpEnabled.length !== 0) problems.push('mcp.enabled must be empty (clean install; Market is opt-in)');
  const skillsEnabled = b.skills?.enabled;
  if (!Array.isArray(skillsEnabled) || skillsEnabled.length !== 0) problems.push('skills.enabled must be empty (clean install; Market is opt-in)');
  if (b.instincts !== undefined) {
    const seed = b.instincts?.seed;
    if (!Array.isArray(seed) || seed.length > 5 || seed.some((s) => typeof s !== 'string' || !s.trim())) {
      problems.push('instincts.seed must be at most 5 non-empty strings');
    }
  }
  if (b.agents !== undefined) {
    if (!b.agents || !finite(b.agents.gods) || !finite(b.agents.demigods)) problems.push('agents must carry gods and demigods numbers');
  }
  if (b.note !== undefined && (typeof b.note !== 'string' || b.note.length > 1000)) problems.push('note must be <=1000 chars');
  return problems;
}

export function buildHash(build: unknown): string {
  return sha256Hex(canonicalJson(build));
}

/** Read builds/*.json sorted by filename and report validity per file. */
export function readBuildRecords(root?: string): BuildRecord[] {
  const dir = path.join(policyRoot(root), 'builds');
  let files: string[] = [];
  try {
    files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  } catch { return []; }
  return files.map((file) => {
    const full = path.join(dir, file);
    try {
      const parsed = JSON.parse(fs.readFileSync(full, 'utf-8'));
      const problems = validatePolicyBuild(parsed);
      return {
        file,
        build: problems.length ? (parsed as PolicyBuild) : (parsed as PolicyBuild),
        hash: problems.length ? null : buildHash(parsed),
        valid: problems.length === 0,
        problems,
      };
    } catch (e: any) {
      return { file, build: null, hash: null, valid: false, problems: [`unreadable JSON: ${e?.message || e}`] };
    }
  });
}

export function computePolicyBundle(root?: string): PolicyBundle {
  const policy = readPolicy(root);
  const builds = readBuildRecords(root);
  const policyHash = sha256Hex(canonicalJson(policy));
  const valid = builds.filter((b) => b.valid && b.build && b.hash).sort((a, b) => a.file.localeCompare(b.file));
  const buildHashes: Record<string, string> = {};
  const map: Record<string, PolicyBuild> = {};
  for (const rec of valid) {
    buildHashes[rec.file] = rec.hash as string;
    map[rec.file] = rec.build as PolicyBuild;
  }
  const buildsHash = sha256Hex(canonicalJson(map));
  const hash = sha256Hex(`${policyHash}:${buildsHash}`);
  return { policy, builds, policyHash, buildsHash, buildHashes, hash };
}

export function goPlanFile(home?: string): string {
  return path.join(policyHome(home), 'go-plan.json');
}

export function readPolicyGoPlanRecord(home?: string): (PolicyGoPlanRecord & { plan?: string; startedAt?: string; updatedAt?: string }) | null {
  try {
    const raw = JSON.parse(fs.readFileSync(goPlanFile(home), 'utf-8'));
    if (!raw?.policy || typeof raw.policy.hash !== 'string') return null;
    return { ...raw.policy, plan: raw.plan, startedAt: raw.startedAt, updatedAt: raw.updatedAt };
  } catch { return null; }
}

/** Write the canonical policy/build hashes into ~/.olympus/go-plan.json.
 *  Existing plan/startedAt/extra fields are preserved. */
export function syncPolicyHashToGoPlan(opts: { home?: string; root?: string; now?: number } = {}): PolicyGoPlanRecord {
  const bundle = computePolicyBundle(opts.root);
  const file = goPlanFile(opts.home);
  const now = opts.now ?? Date.now();
  const record: PolicyGoPlanRecord = {
    schema: POLICY_SCHEMA,
    version: POLICY_VERSION,
    policyHash: bundle.policyHash,
    buildsHash: bundle.buildsHash,
    buildHashes: bundle.buildHashes,
    hash: bundle.hash,
    syncedAt: new Date(now).toISOString(),
  };
  // v0.1.49 — lock + atomic write: re-read the plan file INSIDE the lock so a
  // concurrent writeGoPlan() cannot be lost.
  withFileLock(`${file}.lock`, () => {
    let prev: Record<string, unknown> = {};
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) prev = raw;
    } catch { /* first run */ }
    const plan = prev.plan === 'go' || prev.plan === 'go-teams' || prev.plan === 'go-plus' ? prev.plan : 'go-plus';
    const next = {
      ...prev,
      plan,
      ...(typeof prev.startedAt === 'string' ? { startedAt: prev.startedAt } : {}),
      updatedAt: new Date(now).toISOString(),
      policy: record,
    };
    atomicWriteJson(file, next, { mode: 0o600 });
  });
  return record;
}

// ── user-editable builds ────────────────────────────────────────────────────

export function userBuildsDir(home?: string): string {
  return path.join(policyHome(home), 'builds');
}

export function listUserBuilds(home?: string): BuildRecord[] {
  const dir = userBuildsDir(home);
  let files: string[] = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'installed.json').sort(); } catch { return []; }
  return files.map((file) => {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf-8'));
      const problems = validatePolicyBuild(parsed);
      return { file, build: parsed as PolicyBuild, hash: problems.length ? null : buildHash(parsed), valid: problems.length === 0, problems };
    } catch (e: any) {
      return { file, build: null, hash: null, valid: false, problems: [`unreadable JSON: ${e?.message || e}`] };
    }
  });
}

export function saveUserBuild(input: unknown, opts: { home?: string } = {}): { ok: boolean; build?: PolicyBuild; hash?: string; problems?: string[]; error?: string } {
  const problems = validatePolicyBuild(input);
  if (problems.length) return { ok: false, problems, error: `invalid build: ${problems.join('; ')}` };
  const build = input as PolicyBuild;
  const dir = userBuildsDir(opts.home);
  try {
    fs.mkdirSync(dir, { recursive: true });
    atomicWriteJson(path.join(dir, `${build.id}.json`), build, { mode: 0o600 });
    return { ok: true, build, hash: buildHash(build) };
  } catch (e: any) {
    return { ok: false, error: `could not save build: ${e?.message || e}` };
  }
}

// ── subscription detection + install gate ───────────────────────────────────

/** Which subscriptions are present right now. Explicit ~/.olympus/subscriptions.json
 *  (or OLYMPUS_SUBSCRIPTIONS) covers non-OpenCode wallets like ChatGPT Plus. */
export function detectInstalledSubscriptions(opts: { home?: string } = {}): string[] {
  const set = new Set<string>();
  try {
    const auth = checkLlmAuth();
    if (auth.go) set.add('go');
    if (auth.zen) set.add('zen');
  } catch { /* auth unreadable = no detected provider */ }
  try {
    const raw = JSON.parse(fs.readFileSync(goPlanFile(opts.home), 'utf-8'));
    if (set.has('go') && (raw?.plan === 'go-plus' || raw?.plan === 'go-teams')) set.add('go_plus');
  } catch { /* no plan file */ }
  const add = (value: unknown) => {
    const id = String(value).trim().toLowerCase();
    if (KNOWN_SUBSCRIPTIONS.includes(id as SubscriptionId)) set.add(id);
  };
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(policyHome(opts.home), 'subscriptions.json'), 'utf-8'));
    if (Array.isArray(raw)) raw.forEach(add);
    else if (raw && typeof raw === 'object') {
      if (Array.isArray(raw.subscriptions)) raw.subscriptions.forEach(add);
      for (const [k, v] of Object.entries(raw)) if (v === true) add(k);
    }
  } catch { /* optional file */ }
  const env = process.env.OLYMPUS_SUBSCRIPTIONS;
  if (env) env.split(',').forEach(add);
  return [...set].sort();
}

export interface BuildInstallResult {
  ok: boolean;
  code?: 'MISSING_SUBSCRIPTION' | 'INVALID_BUILD' | 'BUILD_NOT_FOUND' | 'WRITE_FAILED';
  id?: string;
  hash?: string;
  missing?: string[];
  error?: string;
  installed?: { id: string; hash: string; strategy: string; requires: string[]; installedAt: string };
}

/** Install a build only when its validation passes AND every required
 *  subscription is present. A missing subscription refuses the install. */
export function installPolicyBuild(
  id: string,
  opts: { root?: string; home?: string; available?: string[]; now?: number } = {},
): BuildInstallResult {
  const shipped = readBuildRecords(opts.root).filter((r) => r.valid && r.build);
  const user = listUserBuilds(opts.home).filter((r) => r.valid && r.build);
  const record = [...shipped, ...user].find((r) => r.build?.id === id);
  if (!record || !record.build) {
    return { ok: false, code: 'BUILD_NOT_FOUND', id, error: `build "${id}" not found or invalid` };
  }
  const problems = validatePolicyBuild(record.build);
  if (problems.length) return { ok: false, code: 'INVALID_BUILD', id, error: `invalid build: ${problems.join('; ')}` };
  const available = opts.available ?? detectInstalledSubscriptions({ home: opts.home });
  const missing = record.build.requires.filter((sub) => !available.includes(sub));
  if (missing.length) {
    return {
      ok: false,
      code: 'MISSING_SUBSCRIPTION',
      id,
      missing,
      error: `build "${id}" requires ${missing.join(', ')} — subscription missing; install refused`,
    };
  }
  const installed = {
    id,
    hash: record.hash ?? buildHash(record.build),
    strategy: normalizeStrategyId(record.build.strategy),
    requires: [...record.build.requires],
    installedAt: new Date(opts.now ?? Date.now()).toISOString(),
  };
  try {
    const dir = userBuildsDir(opts.home);
    fs.mkdirSync(dir, { recursive: true });
    atomicWriteJson(path.join(dir, 'installed.json'), installed, { mode: 0o600 });
  } catch (e: any) {
    return { ok: false, code: 'WRITE_FAILED', id, error: `could not record install: ${e?.message || e}` };
  }
  return { ok: true, id, hash: installed.hash, installed };
}
