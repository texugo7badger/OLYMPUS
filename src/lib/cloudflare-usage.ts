/**
 * cloudflare-usage.ts — v0.2.11: local UTC-day neuron accounting for
 * Cloudflare Workers AI.
 *
 * Verified facts (2026-12-22):
 *  - Workers AI includes 10,000 neurons/day on Free and Paid Workers plans,
 *    resetting at 00:00 UTC.
 *  - On Workers Paid, usage beyond the included allocation bills at
 *    $0.011 per 1,000 neurons ($11 / 1M). A $5 Workers Paid subscription does
 *    NOT cap Workers AI; Cloudflare has no provider-side hard stop for direct
 *    Workers AI and metering lags.
 *  - The Workers AI-scoped token cannot read account billing or analytics.
 *
 * Therefore OLYMPUS keeps its own conservative UTC-day budget from the local
 * OpenCode per-message ledger (assistant messages carry `tokens` and
 * `model.providerID`, so per-day attribution is exact). We reserve a safety
 * margin for metering lag/in-flight turns and a per-hop reserve so one more
 * dispatch can never push the day over the free allocation. Missing or
 * unreadable evidence fails closed.
 *
 * This is a local guard, not a provider guarantee. Never describe Workers AI
 * as a "hard ceiling" or "never bills".
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

export const CLOUDFLARE_DAILY_NEURON_LIMIT = 10_000;
/** Reserved for metering lag and in-flight turns that are not in the ledger yet. */
export const CLOUDFLARE_SAFETY_MARGIN_NEURONS = 1_500;
/** Minimum remaining effective budget required before another dispatch is allowed. */
export const CLOUDFLARE_HOP_RESERVE_NEURONS = 2_000;
export const CLOUDFLARE_OVERAGE_USD_PER_1K_NEURONS = 0.011;
export const CLOUDFLARE_OVERAGE_NOTE =
  'Workers AI includes 10,000 neurons/day (resets 00:00 UTC). On Workers Paid, usage beyond the included allocation bills at $0.011 per 1,000 neurons; Cloudflare has no hard stop. OLYMPUS records a local estimate and blocks Workers AI dispatch until a zero-overage limit is verified.';

export interface CloudflareNeuronRates {
  inputPerMillion: number;
  cachedInputPerMillion: number;
  outputPerMillion: number;
}

/**
 * Measured Workers AI neuron rates for the routed model (matches the Dec 22
 * ledger cost exactly: 27,273/M input, 545/M cached input, 109,091/M output).
 * Other catalog models use the same conservative rate until measured; any
 * unmatched model id is reported in `unknownModels`.
 */
export const CLOUDFLARE_NEURON_RATES: Record<string, CloudflareNeuronRates> = {
  '@cf/deepseek-ai/deepseek-v4.1-flash-1214': { inputPerMillion: 27_273, cachedInputPerMillion: 545, outputPerMillion: 109_091 },
  '@cf/zai-org/glm-5.3': { inputPerMillion: 27_273, cachedInputPerMillion: 545, outputPerMillion: 109_091 },
  '@cf/openai/gpt-oss-120b': { inputPerMillion: 27_273, cachedInputPerMillion: 545, outputPerMillion: 109_091 },
  '@cf/qwen/qwen3.8-27b': { inputPerMillion: 27_273, cachedInputPerMillion: 545, outputPerMillion: 109_091 },
};
const CONSERVATIVE_NEURON_RATES: CloudflareNeuronRates = {
  inputPerMillion: 27_273,
  cachedInputPerMillion: 545,
  outputPerMillion: 109_091,
};

export interface UtcDayBounds {
  day: string;
  start: number;
  end: number;
  resetAt: string;
}

/** UTC-day boundaries (Workers AI free allocation resets at 00:00 UTC). */
export function utcDayBounds(now = Date.now()): UtcDayBounds {
  const d = new Date(now);
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const end = start + 86_400_000;
  return { day: new Date(start).toISOString().slice(0, 10), start, end, resetAt: new Date(end).toISOString() };
}

export function normalizeCloudflareModelId(raw: string): string {
  const trimmed = String(raw || '').trim();
  return trimmed.startsWith('cloudflare-workers-ai/') ? trimmed.slice('cloudflare-workers-ai/'.length) : trimmed;
}

export interface CloudflareMessageTokens {
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
}

export function neuronsForCloudflareMessage(
  model: string,
  tokens: CloudflareMessageTokens,
): { model: string; neurons: number; knownModel: boolean } {
  const id = normalizeCloudflareModelId(model);
  const known = Object.prototype.hasOwnProperty.call(CLOUDFLARE_NEURON_RATES, id);
  const rates = known ? CLOUDFLARE_NEURON_RATES[id] : CONSERVATIVE_NEURON_RATES;
  const input = Math.max(0, Number(tokens.input ?? 0) || 0);
  const output = Math.max(0, Number(tokens.output ?? 0) || 0);
  const cacheRead = Math.max(0, Number(tokens.cacheRead ?? 0) || 0);
  const cacheWrite = Math.max(0, Number(tokens.cacheWrite ?? 0) || 0);
  const raw =
    (input / 1_000_000) * rates.inputPerMillion +
    (cacheRead / 1_000_000) * rates.cachedInputPerMillion +
    ((output + cacheWrite) / 1_000_000) * rates.outputPerMillion;
  return { model: id, neurons: raw > 0 ? Math.ceil(raw) : 0, knownModel: known };
}

/** OpenCode SQLite ledgers that can hold Workers AI assistant messages. */
export function cloudflareDbPaths(): string[] {
  const paths: string[] = [];
  if (process.env.OPENCODE_DATA_DIR) paths.push(path.join(process.env.OPENCODE_DATA_DIR, 'opencode.db'));
  const dataHome = process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share');
  paths.push(
    path.join(dataHome, 'opencode', 'opencode.db'),
    path.join(os.homedir(), '.olympus', 'hop-data', 'opencode', 'opencode.db'),
    path.join(os.homedir(), '.olympus', 'opencode', 'opencode.db'),
    path.join(os.homedir(), '.config', 'opencode', 'opencode.db'),
  );
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of paths) {
    const key = path.resolve(p);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

export interface CloudflareDailyUsage {
  ok: boolean;
  reason: string | null;
  day: string;
  dayStart: string;
  resetAt: string;
  usedNeurons: number;
  messages: number;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
  listCostUsd: number;
  unknownModels: string[];
  dbFiles: number;
  source: 'opencode-ledger' | 'unavailable';
}

function emptyUsage(now: number, reason: string): CloudflareDailyUsage {
  const bounds = utcDayBounds(now);
  return {
    ok: false,
    reason,
    day: bounds.day,
    dayStart: new Date(bounds.start).toISOString(),
    resetAt: bounds.resetAt,
    usedNeurons: 0,
    messages: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedInputTokens: 0,
    cacheWriteTokens: 0,
    listCostUsd: 0,
    unknownModels: [],
    dbFiles: 0,
    source: 'unavailable',
  };
}

export interface ReadCloudflareUsageOptions {
  dbPaths?: readonly string[];
}

/**
 * Sum today's (UTC) Workers AI neurons from every readable OpenCode ledger.
 * Any existing ledger that cannot be opened/parsed fails the whole read
 * closed, because an undercount would look like available budget.
 */
export function readCloudflareDailyUsage(now = Date.now(), opts: ReadCloudflareUsageOptions = {}): CloudflareDailyUsage {
  const bounds = utcDayBounds(now);
  const paths = (opts.dbPaths ?? cloudflareDbPaths()).filter(Boolean);
  const existing: string[] = [];
  for (const file of paths) {
    try { if (fs.existsSync(file)) existing.push(file); } catch { /* unreadable path */ }
  }
  if (existing.length === 0) return emptyUsage(now, 'usage-ledger-unavailable');

  let Database: any;
  try {
    const require = createRequire(import.meta.url);
    Database = require('better-sqlite3');
  } catch {
    return emptyUsage(now, 'usage-ledger-unavailable');
  }

  let usedNeurons = 0;
  let messages = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cachedInputTokens = 0;
  let cacheWriteTokens = 0;
  const unknownModels = new Set<string>();
  let dbFiles = 0;

  for (const file of existing) {
    let db: any = null;
    try {
      db = new Database(file, { readonly: true, fileMustExist: true, timeout: 2500 });
      const hasV2 = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='session_message'").get();
      const hasV1 = !hasV2 && !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='message'").get();
      if (!hasV2 && !hasV1) return emptyUsage(now, 'usage-ledger-schema-missing');
      const sql = hasV2
        ? "SELECT data FROM session_message WHERE time_created >= ? AND time_created < ? AND type = 'assistant' AND data LIKE '%cloudflare-workers-ai%'"
        : "SELECT data FROM message WHERE time_created >= ? AND time_created < ? AND data LIKE '%cloudflare-workers-ai%'";
      const rows = db.prepare(sql).all(bounds.start, bounds.end) as Array<{ data: string }>;
      dbFiles++;
      for (const row of rows) {
        let d: any;
        try { d = JSON.parse(row.data); } catch { return emptyUsage(now, 'usage-ledger-corrupt-row'); }
        const provider = typeof d?.model?.providerID === 'string' ? d.model.providerID
          : typeof d?.providerID === 'string' ? d.providerID : '';
        if (provider !== 'cloudflare-workers-ai') continue;
        if (hasV1 && typeof d?.role === 'string' && d.role !== 'assistant') continue;
        const model = typeof d?.model?.id === 'string' ? d.model.id
          : typeof d?.modelID === 'string' ? d.modelID : '';
        if (!model || !d?.tokens || typeof d.tokens !== 'object') continue;
        const input = Math.max(0, Number(d.tokens.input ?? 0) || 0);
        const output = Math.max(0, Number(d.tokens.output ?? 0) || 0);
        const cacheRead = Math.max(0, Number(d.tokens.cache?.read ?? 0) || 0);
        const cacheWrite = Math.max(0, Number(d.tokens.cache?.write ?? 0) || 0);
        if (input + output + cacheRead + cacheWrite <= 0) continue;
        const priced = neuronsForCloudflareMessage(model, { input, output, cacheRead, cacheWrite });
        if (!priced.knownModel) unknownModels.add(priced.model);
        usedNeurons += priced.neurons;
        messages++;
        inputTokens += input;
        outputTokens += output;
        cachedInputTokens += cacheRead;
        cacheWriteTokens += cacheWrite;
      }
    } catch {
      return emptyUsage(now, 'usage-ledger-unreadable');
    } finally {
      try { db?.close(); } catch { /* already closed */ }
    }
  }

  if (dbFiles === 0) return emptyUsage(now, 'usage-ledger-unavailable');
  return {
    ok: true,
    reason: null,
    day: bounds.day,
    dayStart: new Date(bounds.start).toISOString(),
    resetAt: bounds.resetAt,
    usedNeurons,
    messages,
    inputTokens,
    outputTokens,
    cachedInputTokens,
    cacheWriteTokens,
    listCostUsd: Math.round((usedNeurons * CLOUDFLARE_OVERAGE_USD_PER_1K_NEURONS / 1000) * 1_000_000) / 1_000_000,
    unknownModels: [...unknownModels].sort(),
    dbFiles,
    source: 'opencode-ledger',
  };
}

export interface CloudflareBudgetState {
  limitNeurons: number;
  effectiveNeurons: number;
  safetyMarginNeurons: number;
  hopReserveNeurons: number;
  usedNeurons: number | null;
  /** Free allocation still available before the 10k limit (clamped at 0). */
  remainingFreeNeurons: number | null;
  /** Effective budget left after the safety margin (clamped at 0). */
  remainingNeurons: number | null;
  /** Effective budget left minus the per-hop reserve (clamped at 0). */
  usableRemainingNeurons: number | null;
  usedPct: number | null;
  listCostUsd: number | null;
  resetAt: string;
  day: string;
  messages: number | null;
  unknownModels: string[];
  ledgerOk: boolean;
  ledgerReason: string | null;
  source: 'opencode-ledger' | 'unavailable';
}

export function buildCloudflareBudget(usage: CloudflareDailyUsage): CloudflareBudgetState {
  const effective = CLOUDFLARE_DAILY_NEURON_LIMIT - CLOUDFLARE_SAFETY_MARGIN_NEURONS;
  if (!usage.ok) {
    return {
      limitNeurons: CLOUDFLARE_DAILY_NEURON_LIMIT,
      effectiveNeurons: effective,
      safetyMarginNeurons: CLOUDFLARE_SAFETY_MARGIN_NEURONS,
      hopReserveNeurons: CLOUDFLARE_HOP_RESERVE_NEURONS,
      usedNeurons: null,
      remainingFreeNeurons: null,
      remainingNeurons: null,
      usableRemainingNeurons: null,
      usedPct: null,
      listCostUsd: null,
      resetAt: usage.resetAt,
      day: usage.day,
      messages: null,
      unknownModels: [],
      ledgerOk: false,
      ledgerReason: usage.reason,
      source: 'unavailable',
    };
  }
  const used = usage.usedNeurons;
  return {
    limitNeurons: CLOUDFLARE_DAILY_NEURON_LIMIT,
    effectiveNeurons: effective,
    safetyMarginNeurons: CLOUDFLARE_SAFETY_MARGIN_NEURONS,
    hopReserveNeurons: CLOUDFLARE_HOP_RESERVE_NEURONS,
    usedNeurons: used,
    remainingFreeNeurons: Math.max(0, CLOUDFLARE_DAILY_NEURON_LIMIT - used),
    remainingNeurons: Math.max(0, effective - used),
    usableRemainingNeurons: Math.max(0, effective - used - CLOUDFLARE_HOP_RESERVE_NEURONS),
    usedPct: Math.round((used / CLOUDFLARE_DAILY_NEURON_LIMIT) * 1000) / 10,
    listCostUsd: usage.listCostUsd,
    resetAt: usage.resetAt,
    day: usage.day,
    messages: usage.messages,
    unknownModels: usage.unknownModels,
    ledgerOk: true,
    ledgerReason: null,
    source: usage.source,
  };
}

/** Pure local-budget assessment: reports headroom; dispatch still needs a verified zero-overage limit. */
export function evaluateCloudflareBudgetState(
  budget: CloudflareBudgetState,
): { state: 'available' | 'exhausted' | 'unknown'; reason: string } {
  if (!budget.ledgerOk || budget.usedNeurons == null) {
    return { state: 'unknown', reason: budget.ledgerReason || 'usage-ledger-unavailable' };
  }
  if (budget.usedNeurons >= budget.limitNeurons) return { state: 'exhausted', reason: 'daily-neuron-limit-reached' };
  if (budget.usedNeurons >= budget.effectiveNeurons) return { state: 'exhausted', reason: 'daily-budget-safety-margin-reached' };
  if (budget.usableRemainingNeurons == null || budget.usableRemainingNeurons <= 0) return { state: 'exhausted', reason: 'daily-budget-hop-reserve' };
  return { state: 'available', reason: 'workers-ai-budget-ok' };
}

export function formatCloudflareNeurons(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}
