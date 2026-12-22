/**
 * provider-registry.ts — v0.1.46: one versioned registry for subscriptions,
 * plans and their quota windows.
 *
 * Everything that changes weekly lives in versioned DATA (`prices/providers.json`),
 * never in code. The registry is honest by construction:
 *   - every plan carries one of three states: confirmed | estimated | unknown;
 *   - a missing or stale source degrades to `unknown`, never to unlimited;
 *   - a window with no declared numeric limit is `unknown`, not free;
 *   - USD is canonical; numbers are finite and non-negative or null.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const PROVIDER_REGISTRY_SCHEMA = 'olympus-provider-registry/1';
export const STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
export const QUOTA_WINDOWS = ['h5', 'd7', 'month'] as const;

export type EntitlementState = 'confirmed' | 'estimated' | 'unknown';
export type QuotaWindow = (typeof QUOTA_WINDOWS)[number];
export type NumberTag = 'MEASURED' | 'VERIFIED' | 'SOURCE' | 'SEED' | 'DESIGN-MATH' | 'LOCAL';
export type ProviderKind = 'subscription' | 'api' | 'local';

export interface ProviderSource {
  url: string;
  fetchedAt: string;
  tag: NumberTag;
}

export interface ProviderWindow {
  limitUsd?: number | null;
  limitTokens?: number | null;
  state?: EntitlementState;
  source?: ProviderSource | null;
}

export interface ProviderPlan {
  id: string;
  label: string;
  priceUsd: number | null;
  billingPeriod: string;
  state: EntitlementState;
  source: ProviderSource | null;
  windows: Partial<Record<QuotaWindow, ProviderWindow>>;
  limits?: Record<string, number | null>;
}

export interface ProviderEntry {
  id: string;
  label: string;
  kind: ProviderKind;
  plans: ProviderPlan[];
}

export interface ProviderRegistry {
  schema: typeof PROVIDER_REGISTRY_SCHEMA;
  updatedAt: string;
  hash: string;
  providers: ProviderEntry[];
}

export interface ResolvedWindow {
  state: EntitlementState;
  limitUsd: number | null;
  limitTokens: number | null;
  source: ProviderSource | null;
  reason: string | null;
}

const TAGS = new Set<NumberTag>(['MEASURED', 'VERIFIED', 'SOURCE', 'SEED', 'DESIGN-MATH', 'LOCAL']);
const KINDS = new Set<ProviderKind>(['subscription', 'api', 'local']);

function finiteOrNull(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function validIso(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function normalizeState(value: unknown): EntitlementState {
  return value === 'confirmed' || value === 'estimated' ? value : 'unknown';
}

function normalizeTag(value: unknown): NumberTag {
  return typeof value === 'string' && TAGS.has(value as NumberTag) ? (value as NumberTag) : 'SOURCE';
}

export function normalizeSource(value: unknown): ProviderSource | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const url = typeof raw.url === 'string' ? raw.url.trim() : '';
  const fetchedAt = validIso(raw.fetchedAt);
  if (!url || !fetchedAt) return null;
  return { url, fetchedAt, tag: normalizeTag(raw.tag) };
}

/** Deterministic JSON for hashing: object keys sorted, arrays preserved. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(obj[key])}`).join(',')}}`;
}

export function hashRegistry(registry: Omit<ProviderRegistry, 'hash'> | ProviderRegistry): string {
  const { hash: _hash, ...body } = registry as ProviderRegistry;
  return `sha256:${createHash('sha256').update(stableStringify(body)).digest('hex')}`;
}

function normalizeWindow(value: unknown): ProviderWindow | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const window: ProviderWindow = {
    limitUsd: finiteOrNull(raw.limitUsd),
    limitTokens: finiteOrNull(raw.limitTokens),
  };
  if (raw.state !== undefined) window.state = normalizeState(raw.state);
  const source = normalizeSource(raw.source);
  if (source) window.source = source;
  return window;
}

function normalizePlan(value: unknown): ProviderPlan | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;
  const windows: Partial<Record<QuotaWindow, ProviderWindow>> = {};
  if (raw.windows && typeof raw.windows === 'object') {
    for (const windowName of QUOTA_WINDOWS) {
      const normalized = normalizeWindow((raw.windows as Record<string, unknown>)[windowName]);
      if (normalized) windows[windowName] = normalized;
    }
  }
  const limits: Record<string, number | null> = {};
  if (raw.limits && typeof raw.limits === 'object') {
    for (const [key, limit] of Object.entries(raw.limits as Record<string, unknown>)) {
      limits[key] = finiteOrNull(limit);
    }
  }
  return {
    id,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : id,
    priceUsd: finiteOrNull(raw.priceUsd),
    billingPeriod: typeof raw.billingPeriod === 'string' && raw.billingPeriod.trim() ? raw.billingPeriod.trim() : 'month',
    state: normalizeState(raw.state),
    source: normalizeSource(raw.source),
    windows,
    ...(Object.keys(limits).length > 0 ? { limits } : {}),
  };
}

function normalizeProvider(value: unknown): ProviderEntry | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;
  const plans = Array.isArray(raw.plans) ? raw.plans.map(normalizePlan).filter((plan): plan is ProviderPlan => Boolean(plan)) : [];
  const kind = typeof raw.kind === 'string' && KINDS.has(raw.kind as ProviderKind) ? (raw.kind as ProviderKind) : 'subscription';
  return {
    id,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : id,
    kind,
    plans,
  };
}

export function defaultRegistryPath(): string {
  if (process.env.OLYMPUS_REGISTRY_PATH) return process.env.OLYMPUS_REGISTRY_PATH;
  const fromRoot = path.join(process.env.OLYMPUS_ROOT || process.cwd(), 'prices', 'providers.json');
  const fromCwd = path.join(process.cwd(), 'prices', 'providers.json');
  // Packaged Electron sets OLYMPUS_ROOT to the mount root while the Next
  // server runs in resources/next-standalone. Find the registry in either.
  for (const candidate of [fromRoot, fromCwd]) {
    try { if (fs.existsSync(candidate)) return candidate; } catch { /* try next */ }
  }
  return fromRoot;
}

/** Parse + verify a registry payload. Malformed or tampered data throws. */
export function parseProviderRegistry(raw: unknown): ProviderRegistry {
  if (!raw || typeof raw !== 'object') throw new Error('provider registry must be a JSON object');
  const data = raw as Record<string, unknown>;
  if (data.schema !== PROVIDER_REGISTRY_SCHEMA) {
    throw new Error(`provider registry schema mismatch: expected ${PROVIDER_REGISTRY_SCHEMA}`);
  }
  if (!Array.isArray(data.providers)) throw new Error('provider registry providers[] is required');
  const updatedAt = validIso(data.updatedAt) || new Date(0).toISOString();
  const providers = data.providers.map(normalizeProvider).filter((provider): provider is ProviderEntry => Boolean(provider));
  const expectedHash = typeof data.hash === 'string' ? data.hash : '';
  if (!expectedHash) throw new Error('provider registry hash is required');
  const body = { schema: PROVIDER_REGISTRY_SCHEMA, updatedAt, providers } as Omit<ProviderRegistry, 'hash'>;
  const actualHash = hashRegistry(body);
  if (actualHash !== expectedHash) throw new Error('provider registry hash mismatch');
  return { ...body, hash: actualHash };
}

export function loadProviderRegistry(filePath: string = defaultRegistryPath()): ProviderRegistry {
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return parseProviderRegistry(raw);
}

/** Build a hash-valid registry for fixtures or weekly data refreshes. */
export function buildProviderRegistry(providers: ProviderEntry[], updatedAt: string = new Date().toISOString()): ProviderRegistry {
  const normalized = providers.map(normalizeProvider).filter((provider): provider is ProviderEntry => Boolean(provider));
  const at = validIso(updatedAt) || new Date().toISOString();
  const body = { schema: PROVIDER_REGISTRY_SCHEMA, updatedAt: at, providers: normalized } as Omit<ProviderRegistry, 'hash'>;
  return { ...body, hash: hashRegistry(body) };
}

/**
 * Resolve one window of one plan at `now`. The result is always explicit:
 * confirmed/estimated only when a fresh source and a numeric limit exist;
 * everything else is unknown with a reason.
 */
export function resolvePlanWindow(plan: ProviderPlan, windowName: QuotaWindow, now: number = Date.now()): ResolvedWindow {
  const declared = plan.windows?.[windowName];
  const baseState = normalizeState(declared?.state ?? plan.state);
  if (baseState === 'unknown') {
    return { state: 'unknown', limitUsd: null, limitTokens: null, source: null, reason: 'state-unknown' };
  }
  const source = normalizeSource(declared?.source ?? plan.source);
  if (!source) {
    return { state: 'unknown', limitUsd: null, limitTokens: null, source: null, reason: 'source-missing' };
  }
  const fetchedMs = Date.parse(source.fetchedAt);
  const age = now - fetchedMs;
  if (!Number.isFinite(age) || age > STALE_AFTER_MS || age < -5 * 60 * 1000) {
    return { state: 'unknown', limitUsd: null, limitTokens: null, source, reason: 'source-stale' };
  }
  const limitUsd = finiteOrNull(declared?.limitUsd);
  const limitTokens = finiteOrNull(declared?.limitTokens);
  if (limitUsd === null && limitTokens === null) {
    return { state: 'unknown', limitUsd: null, limitTokens: null, source, reason: 'no-limit-declared' };
  }
  return { state: baseState, limitUsd, limitTokens, source, reason: null };
}

export function listPlans(registry: ProviderRegistry): Array<{ provider: ProviderEntry; plan: ProviderPlan }> {
  const out: Array<{ provider: ProviderEntry; plan: ProviderPlan }> = [];
  for (const provider of registry.providers) {
    for (const plan of provider.plans) out.push({ provider, plan });
  }
  return out;
}
