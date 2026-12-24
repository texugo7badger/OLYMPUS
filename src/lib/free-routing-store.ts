/**
 * free-routing-store.ts — v0.2.11: server assembly of free-routing candidates,
 * provider availability and quota evidence.
 *
 * Combines data/free-lanes.json (canary, training, quota, roles) with
 * prices/free-radar.json (dynamic :free entries), the Free toggle + consent
 * store, subscription connection evidence and local per-provider usage from
 * the OpenCode ledger. Cloudflare Workers AI is always blocked here until a
 * zero-overage provider limit can be verified. Evaluation itself is pure in
 * free-routing.ts.
 *
 * Server-only. License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { readFreeLanes } from './free-lanes-store';
import { readFreeRadar } from './free-api-radar-store';
import { freeActivationStatus, type FreeActivationStatus } from './strategy-controls';
import {
  freePolicyForPhase,
  selectFreeCandidates,
  type FreeCandidateGateInput,
  type FreeRouteCandidate,
  type FreeRouteDataClass,
  type FreeRouteMode,
  type FreeRoutePhase,
  type FreeSelection,
} from './free-routing';
import { resolveSubscriptionAuth } from './subscriptions';
import { CLOUDFLARE_DISPATCH_BLOCK } from './cloudflare-quota';
import { cloudflareDbPaths, utcDayBounds } from './cloudflare-usage';
import { readFreeLanesOwnerOverride } from './owner-consents';

/** Map the Study S10 free-lane ids to the real OpenCode model ids. */
export const CLOUDFLARE_OPENCODE_MODELS: Record<string, string> = {
  'cloudflare-deepseek-v4.1-flash': 'cloudflare-workers-ai/@cf/deepseek-ai/deepseek-v4.1-flash-1214',
  'cloudflare-glm-5.3-flash': 'cloudflare-workers-ai/@cf/zai-org/glm-5.3',
  'cloudflare-kimi-k2.7-code': 'cloudflare-workers-ai/@cf/moonshotai/kimi-k2.7-code',
  'cloudflare-gpt-oss-120b': 'cloudflare-workers-ai/@cf/openai/gpt-oss-120b',
  'cloudflare-qwen3.8-27b': 'cloudflare-workers-ai/@cf/qwen/qwen3.8-27b',
};

export function loadFreeCandidates(root?: string): FreeRouteCandidate[] {
  const lanes = readFreeLanes(root).doc?.lanes ?? [];
  const radar = readFreeRadar(root).doc?.entries ?? [];
  const out: FreeRouteCandidate[] = [];
  const seen = new Set<string>();
  for (const lane of lanes) {
    const model = CLOUDFLARE_OPENCODE_MODELS[lane.id] ?? lane.lane;
    if (seen.has(model)) continue;
    seen.add(model);
    out.push({
      id: lane.id,
      model,
      lane: lane.lane,
      provider: lane.provider,
      tier: lane.tier,
      training: lane.training,
      canary: lane.canary.status,
      roles: lane.roles,
      quota: { unit: lane.quota.unit, day: lane.quota.day, state: lane.quota.state },
      checkedAt: lane.checkedAt,
      expiresAt: lane.expiresAt,
      gateGreenRate: lane.canary.gateGreenRate,
      failStreak: lane.breaker.failStreak,
      source: 'free-lanes',
    });
  }
  for (const entry of radar) {
    if (seen.has(entry.lane)) continue;
    seen.add(entry.lane);
    out.push({
      id: entry.id,
      model: entry.lane,
      lane: entry.lane,
      provider: entry.provider,
      tier: 'B',
      training: entry.trainingOnData ? 'yes' : 'no',
      canary: 'pending',
      roles: ['write', 'qa'],
      quota: null,
      checkedAt: entry.checkedAt,
      expiresAt: entry.expiresAt,
      gateGreenRate: null,
      failStreak: 0,
      source: 'free-radar',
    });
  }
  return out;
}

export interface FreeUsageRead {
  ok: boolean;
  reason: string | null;
  byProvider: Record<string, { tokens: number; requests: number }>;
  dbFiles: number;
}

/**
 * Read today's (UTC) assistant-message usage per provider from the local
 * OpenCode ledger. Missing/unreadable evidence returns ok=false; callers must
 * then leave quota usage unknown and fail closed.
 */
export function readFreeProviderUsage(now = Date.now(), opts: { dbPaths?: readonly string[] } = {}): FreeUsageRead {
  const bounds = utcDayBounds(now);
  const paths = (opts.dbPaths ?? cloudflareDbPaths()).filter(Boolean);
  const existing: string[] = [];
  for (const file of paths) {
    try { if (fs.existsSync(file)) existing.push(file); } catch { /* unreadable path */ }
  }
  if (existing.length === 0) return { ok: false, reason: 'usage-ledger-unavailable', byProvider: {}, dbFiles: 0 };
  let Database: any;
  try {
    const require = createRequire(import.meta.url);
    Database = require('better-sqlite3');
  } catch {
    return { ok: false, reason: 'usage-ledger-unavailable', byProvider: {}, dbFiles: 0 };
  }
  const byProvider: Record<string, { tokens: number; requests: number }> = {};
  let dbFiles = 0;
  for (const file of existing) {
    let db: any = null;
    try {
      db = new Database(file, { readonly: true, fileMustExist: true, timeout: 2500 });
      const hasV2 = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='session_message'").get();
      const hasV1 = !hasV2 && !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='message'").get();
      if (!hasV2 && !hasV1) return { ok: false, reason: 'usage-ledger-schema-missing', byProvider: {}, dbFiles: 0 };
      const sql = hasV2
        ? "SELECT data FROM session_message WHERE time_created >= ? AND time_created < ? AND type = 'assistant'"
        : "SELECT data FROM message WHERE time_created >= ? AND time_created < ?";
      const rows = db.prepare(sql).all(bounds.start, bounds.end) as Array<{ data: string }>;
      dbFiles++;
      for (const row of rows) {
        let d: any;
        try { d = JSON.parse(row.data); } catch { return { ok: false, reason: 'usage-ledger-corrupt-row', byProvider: {}, dbFiles: 0 }; }
        if (hasV1 && typeof d?.role === 'string' && d.role !== 'assistant') continue;
        const provider = typeof d?.model?.providerID === 'string' ? d.model.providerID
          : typeof d?.providerID === 'string' ? d.providerID : '';
        if (!provider || provider === 'cloudflare-workers-ai') continue;
        const entry = byProvider[provider] ?? { tokens: 0, requests: 0 };
        const input = Math.max(0, Number(d?.tokens?.input ?? 0) || 0);
        const output = Math.max(0, Number(d?.tokens?.output ?? 0) || 0);
        const cacheRead = Math.max(0, Number(d?.tokens?.cache?.read ?? 0) || 0);
        const cacheWrite = Math.max(0, Number(d?.tokens?.cache?.write ?? 0) || 0);
        entry.tokens += input + output + cacheRead + cacheWrite;
        entry.requests += 1;
        byProvider[provider] = entry;
      }
    } catch {
      return { ok: false, reason: 'usage-ledger-unreadable', byProvider: {}, dbFiles: 0 };
    } finally {
      try { db?.close(); } catch { /* already closed */ }
    }
  }
  if (dbFiles === 0) return { ok: false, reason: 'usage-ledger-unavailable', byProvider: {}, dbFiles: 0 };
  return { ok: true, reason: null, byProvider, dbFiles };
}

export interface FreeProviderAvailability {
  providersAvailable: Record<string, boolean>;
  quotaUsed: Record<string, number>;
  reasons: Record<string, string>;
}

export function freeProviderAvailability(candidates: readonly FreeRouteCandidate[], now: number = Date.now()): FreeProviderAvailability {
  const providersAvailable: Record<string, boolean> = {};
  const quotaUsed: Record<string, number> = {};
  const reasons: Record<string, string> = {};
  let auth: ReturnType<typeof resolveSubscriptionAuth> | null = null;
  try { auth = resolveSubscriptionAuth(); } catch { auth = null; }
  const usage = readFreeProviderUsage(now);

  const providers = new Set(candidates.map((c) => c.provider));
  for (const provider of providers) {
    let available = false;
    let reason = 'provider-credential-missing';
    if (provider === 'cloudflare') {
      reason = CLOUDFLARE_DISPATCH_BLOCK;
    } else if (provider === 'openrouter') {
      available = Boolean(auth?.extras.openrouter.key);
      reason = available ? 'openrouter-connected' : 'openrouter-credential-missing';
    } else if (provider === 'nvidia') {
      available = Boolean(auth?.extras.nvidia.key);
      reason = available ? 'nvidia-connected' : 'nvidia-credential-missing';
    } else if (provider === 'opencode-zen' || provider === 'opencode') {
      available = Boolean(auth?.extras.opencodeFree.connected);
      reason = available ? 'opencode-connected' : 'opencode-credential-missing';
    } else if (provider === 'opencode-go') {
      available = Boolean(auth?.go.key);
      reason = available ? 'opencode-go-connected' : 'opencode-go-credential-missing';
    } else {
      // Other providers: an env credential declared by the seed unlocks them.
      const envNames = new Set<string>();
      // The caller passes candidates without env lists; the canonical env
      // names live in data/free-lanes.json and are checked by the known map.
      const knownEnv: Record<string, string[]> = {
        groq: ['GROQ_API_KEY'], cerebras: ['CEREBRAS_API_KEY'],
        zai: ['ZAI_API_KEY', 'Z_AI_API_KEY'], 'google-gemini': ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
        mistral: ['MISTRAL_API_KEY'], modelscope: ['MODELSCOPE_API_KEY'],
        longcat: ['LONGCAT_API_KEY'], sambanova: ['SAMBANOVA_API_KEY'],
        'github-copilot': ['GITHUB_TOKEN', 'GH_TOKEN'],
      };
      for (const name of knownEnv[provider] ?? []) envNames.add(name);
      available = [...envNames].some((name) => Boolean(process.env[name]));
      reason = available ? 'provider-env-connected' : 'provider-credential-missing';
    }
    providersAvailable[provider] = available;
    reasons[provider] = reason;
  }
  if (usage.ok) {
    for (const candidate of candidates) {
      if (candidate.provider === 'cloudflare' || !candidate.quota) continue;
      const u = usage.byProvider[candidate.provider] ?? { tokens: 0, requests: 0 };
      if (candidate.quota.unit === 'tokens') quotaUsed[candidate.model] = u.tokens;
      else if (candidate.quota.unit === 'requests' || candidate.quota.unit === 'calls') quotaUsed[candidate.model] = u.requests;
    }
  }
  return { providersAvailable, quotaUsed, reasons };
}

export interface FreeRoutingOptions {
  now?: number;
  phase: FreeRoutePhase;
  mode: FreeRouteMode;
  minimal?: boolean;
  dataClass?: FreeRouteDataClass;
  root?: string;
  home?: string;
}

export interface FreeRoutingState {
  status: FreeActivationStatus;
  selection: FreeSelection;
  availability: FreeProviderAvailability;
  candidates: FreeRouteCandidate[];
}

export function resolveFreeRouting(opts: FreeRoutingOptions): FreeRoutingState {
  const now = opts.now ?? Date.now();
  const status = freeActivationStatus(now, opts.home);
  const ownerOverride = readFreeLanesOwnerOverride(now, opts.home);
  const candidates = loadFreeCandidates(opts.root);
  // Owner-authorized DeepSeek free from the OpenCode Zen catalog: injected
  // only when the explicit local override is present, so default fail-closed
  // behavior and the shipped seed counts remain unchanged.
  if (ownerOverride.granted && !candidates.some((c) => c.model === 'opencode/deepseek-v4.1-flash-free')) {
    candidates.push({
      id: 'opencode-deepseek-v4.1-flash-free',
      model: 'opencode/deepseek-v4.1-flash-free',
      lane: 'opencode/deepseek-v4.1-flash-free',
      provider: 'opencode-zen',
      tier: 'A',
      training: 'unknown',
      canary: 'pending',
      roles: ['write', 'qa'],
      quota: { unit: 'unknown', state: 'estimated' },
      checkedAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 7 * 86_400_000).toISOString(),
      gateGreenRate: null,
      failStreak: 0,
      source: 'free-radar',
    });
  }
  const availability = freeProviderAvailability(candidates, now);
  const input: FreeCandidateGateInput = {
    now,
    phase: opts.phase,
    mode: opts.mode,
    freeActive: status.active,
    minimal: opts.minimal,
    dataClass: opts.dataClass,
    providersAvailable: availability.providersAvailable,
    quotaUsed: availability.quotaUsed,
    ownerOverride,
  };
  const selection = selectFreeCandidates(candidates, input);
  return { status, selection, availability, candidates };
}

/** Best eligible free model for this phase/mode, or null with the policy reason. */
export function bestFreeModelFor(opts: FreeRoutingOptions): {
  model: string | null;
  reason: string;
  trainingWarning: string | null;
  state: FreeRoutingState;
} {
  const now = opts.now ?? Date.now();
  // Fast path: when Free is off or the mode/phase policy does not allow free,
  // do not touch credentials/ledgers at all.
  const status = freeActivationStatus(now, opts.home);
  const policy = freePolicyForPhase({ mode: opts.mode, freeActive: status.active, phase: opts.phase, minimal: opts.minimal });
  if (!policy.allowed) {
    return {
      model: null,
      reason: policy.reason,
      trainingWarning: null,
      state: {
        status,
        selection: { policy, candidates: [], usable: [], chosen: null, blockedReasons: {} },
        availability: { providersAvailable: {}, quotaUsed: {}, reasons: {} },
        candidates: [],
      },
    };
  }
  const state = resolveFreeRouting({ ...opts, now });
  const chosen = state.selection.chosen;
  if (chosen) {
    return { model: chosen.candidate.model, reason: chosen.reason, trainingWarning: chosen.trainingWarning, state };
  }
  return {
    model: null,
    reason: state.selection.policy.allowed
      ? (Object.values(state.selection.blockedReasons)[0] || 'free-no-eligible-candidate')
      : state.selection.policy.reason,
    trainingWarning: null,
    state,
  };
}
