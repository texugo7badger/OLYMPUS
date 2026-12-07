/**
 * cost-caps.ts — v0.0.72: the spend brake.
 *
 * The campaign deadline already bounds TIME; nothing bounded MONEY. This
 * module reads the same ledger the cost panel reads and answers one question
 * before a hop launches: is this campaign still inside the user's budget?
 *
 * The cap is evaluated on the LIST VALUE (`spend_estimated_usd`) because a
 * subscription reports a $0 invoice while still consuming a quota — the
 * brake must see the quota, not the invoice. When no cap is configured the
 * walk is unlimited (the default: caps are opt-in, a cap file or env vars).
 *
 * Config (`~/.olympus/cost-caps.json`, all fields optional):
 *   {
 *     "global": {
 *       "fiveHourUsd": 5,  "weeklyUsd": 50,  "monthlyUsd": 150,
 *       "fiveHourTokens": 5000000, "weeklyTokens": 50000000, "monthlyTokens": 200000000
 *     }
 *   }
 *
 * Env overrides: OLYMPUS_CAP_5H_USD, OLYMPUS_CAP_WEEKLY_USD,
 * OLYMPUS_CAP_MONTHLY_USD, OLYMPUS_CAP_5H_TOKENS, OLYMPUS_CAP_WEEKLY_TOKENS,
 * OLYMPUS_CAP_MONTHLY_TOKENS.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LLM_STRATEGIES } from './model-strategies';

export interface CostWindowCaps {
  fiveHourUsd?: number;
  weeklyUsd?: number;
  monthlyUsd?: number;
  fiveHourTokens?: number;
  weeklyTokens?: number;
  monthlyTokens?: number;
}

export interface CostCaps {
  /** A cap file, a strategy ceiling or an env var exists. */
  enabled: boolean;
  global: CostWindowCaps;
  /** v0.1.20 — the active strategy and the ceilings it declares. */
  strategy?: string;
  strategyCaps?: CostWindowCaps;
  /**
   * v0.1.28 — a FORWARD allowance. Only rows after this ISO instant count, so
   * a user who already spent 77% of the month can set a remaining budget
   * without the past spend immediately tripping the cap.
   */
  since?: string;
  /**
   * v0.0.84 — per-model caps (issue #277). The GO plan's buckets are
   * workspace-wide per MODEL, not per API key, so a global cap cannot see the
   * bucket that is actually hot. Keys match by exact id or suffix: a cap for
   * `qwen3.7-plus` also matches the ledger's `opencode-go/qwen3.7-plus`.
   */
  models: Record<string, CostWindowCaps>;
}

export interface CostLedgerRow {
  ts: string;
  /** The lane/model that produced the row (e.g. opencode-go/qwen3.7-plus). */
  model?: string;
  spend_estimated_usd?: number;
  spend_usd?: number;
  input_tokens?: number;
  output_tokens?: number;
}

export interface CostWindowUsage {
  spendUsd: number;
  tokens: number;
  rows: number;
}

export type CostCapVerdict =
  | { ok: true; enabled: boolean }
  | {
      ok: false;
      /** `5h` | `weekly` | `monthly` */
      window: '5h' | 'weekly' | 'monthly';
      /** v0.0.84 — set when a per-model cap fired, not the global one. */
      model?: string;
      usedUsd: number;
      capUsd: number | null;
      usedTokens: number;
      capTokens: number | null;
      reason: string;
    };

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function homeDir(home?: string): string {
  return home || process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

function num(value: unknown): number | undefined {
  const n = typeof value === 'string' ? Number(value) : typeof value === 'number' ? value : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function parseWindows(g: any): CostWindowCaps {
  return {
    fiveHourUsd: num(g?.fiveHourUsd),
    weeklyUsd: num(g?.weeklyUsd),
    monthlyUsd: num(g?.monthlyUsd),
    fiveHourTokens: num(g?.fiveHourTokens),
    weeklyTokens: num(g?.weeklyTokens),
    monthlyTokens: num(g?.monthlyTokens),
  };
}

function hasAnyCap(c: CostWindowCaps): boolean {
  return Object.values(c).some((v) => typeof v === 'number');
}

const CAP_KEYS: Array<keyof CostWindowCaps> = [
  'fiveHourUsd', 'weeklyUsd', 'monthlyUsd',
  'fiveHourTokens', 'weeklyTokens', 'monthlyTokens',
];

/** Both ceilings apply; the stricter one wins. */
function mergeCaps(a: CostWindowCaps, b: CostWindowCaps): CostWindowCaps {
  const out: CostWindowCaps = {};
  for (const k of CAP_KEYS) {
    const vals = [a[k], b[k]].filter((v): v is number => typeof v === 'number');
    if (vals.length) out[k] = Math.min(...vals);
  }
  return out;
}

/**
 * v0.1.20 — strategy ceilings. ZEN is PAYG, so the tier itself declares the
 * monthly/weekly/5h brake; a custom strategy may declare its own. The file
 * ceilings remain the user's explicit override.
 */
function readStrategyCaps(home?: string): { strategy: string; caps: CostWindowCaps } {
  let strategy = '';
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(homeDir(home), 'strategy.json'), 'utf-8'));
    strategy = String(raw?.strategy ?? '');
  } catch {
    // v0.1.28 — the CLI apply writes active-strategy.json; Settings writes
    // strategy.json. Read both so a go-eco apply cannot leave the walker
    // uncapped because the canonical file was absent.
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(homeDir(home), 'active-strategy.json'), 'utf-8'));
      strategy = String(raw?.strategy ?? '');
    } catch { /* no strategy file */ }
  }
  let caps: CostWindowCaps = {};
  try {
    if (strategy.startsWith('custom-')) {
      const raw = JSON.parse(fs.readFileSync(path.join(homeDir(home), 'custom-strategies.json'), 'utf-8'));
      caps = parseWindows(raw?.[strategy]?.caps ?? {});
    } else if (strategy && (LLM_STRATEGIES as Record<string, any>)[strategy]?.caps) {
      caps = parseWindows((LLM_STRATEGIES as Record<string, any>)[strategy].caps);
    }
  } catch { /* no caps = no strategy ceiling */ }
  return { strategy, caps };
}

/** Read the caps file + env. Never throws: a broken file is "no caps". */
export function readCostCaps(home?: string): CostCaps {
  let global: CostWindowCaps = {};
  let models: Record<string, CostWindowCaps> = {};
  let since: string | undefined;
  try {
    const file = path.join(homeDir(home), 'cost-caps.json');
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
    global = parseWindows(raw?.global ?? raw ?? {});
    if (typeof raw?.since === 'string' && Number.isFinite(Date.parse(raw.since))) since = raw.since;
    if (raw?.models && typeof raw.models === 'object' && !Array.isArray(raw.models)) {
      for (const [id, cap] of Object.entries(raw.models)) {
        const parsed = parseWindows(cap);
        if (hasAnyCap(parsed)) models[String(id)] = parsed;
      }
    }
  } catch { /* no file = no caps */ }

  // v0.1.20 — the active strategy's own ceiling. It is a default, not a
  // replacement: the stricter of the file and the strategy wins.
  const strategyInfo = readStrategyCaps(home);
  global = mergeCaps(global, strategyInfo.caps);

  const env = process.env;
  global = {
    fiveHourUsd: num(env.OLYMPUS_CAP_5H_USD) ?? global.fiveHourUsd,
    weeklyUsd: num(env.OLYMPUS_CAP_WEEKLY_USD) ?? global.weeklyUsd,
    monthlyUsd: num(env.OLYMPUS_CAP_MONTHLY_USD) ?? global.monthlyUsd,
    fiveHourTokens: num(env.OLYMPUS_CAP_5H_TOKENS) ?? global.fiveHourTokens,
    weeklyTokens: num(env.OLYMPUS_CAP_WEEKLY_TOKENS) ?? global.weeklyTokens,
    monthlyTokens: num(env.OLYMPUS_CAP_MONTHLY_TOKENS) ?? global.monthlyTokens,
  };
  const enabled = hasAnyCap(global) || hasAnyCap(strategyInfo.caps) || Object.keys(models).length > 0;
  return { enabled, global, strategy: strategyInfo.strategy, strategyCaps: strategyInfo.caps, models, ...(since ? { since } : {}) };
}

/** Read the ledger, cached by mtime — the walker may ask once per hop. */
let ledgerCache: { file: string; mtimeMs: number; rows: CostLedgerRow[] } | null = null;
export function readLedgerRows(home?: string): CostLedgerRow[] {
  const file = path.join(homeDir(home), 'metrics', 'cost.jsonl');
  let mtimeMs = 0;
  try { mtimeMs = fs.statSync(file).mtimeMs; } catch { return []; }
  if (ledgerCache && ledgerCache.file === file && ledgerCache.mtimeMs === mtimeMs) return ledgerCache.rows;
  const rows: CostLedgerRow[] = [];
  try {
    const raw = fs.readFileSync(file, 'utf-8');
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      try { rows.push(JSON.parse(line) as CostLedgerRow); } catch { /* torn line */ }
    }
  } catch { /* unreadable = empty */ }
  ledgerCache = { file, mtimeMs, rows };
  return rows;
}

/** Usage inside one window, computed from the ledger's list value. */
export function windowUsage(rows: CostLedgerRow[], windowMs: number, now = Date.now()): CostWindowUsage {
  const since = now - windowMs;
  let spendUsd = 0;
  let tokens = 0;
  let count = 0;
  for (const row of rows) {
    const ts = Date.parse(String(row.ts ?? ''));
    if (!Number.isFinite(ts) || ts < since) continue;
    count += 1;
    spendUsd += Number(row.spend_estimated_usd) || 0;
    tokens += (Number(row.input_tokens) || 0) + (Number(row.output_tokens) || 0);
  }
  return { spendUsd: Number(spendUsd.toFixed(4)), tokens, rows: count };
}

function exceeded(
  window: '5h' | 'weekly' | 'monthly',
  usage: CostWindowUsage,
  capUsd: number | undefined,
  capTokens: number | undefined,
  model?: string,
): CostCapVerdict | null {
  const usdHit = typeof capUsd === 'number' && usage.spendUsd >= capUsd;
  const tokHit = typeof capTokens === 'number' && usage.tokens >= capTokens;
  if (!usdHit && !tokHit) return null;
  const parts: string[] = [];
  if (usdHit) parts.push(`$${usage.spendUsd.toFixed(2)} of $${capUsd!.toFixed(2)} list value`);
  if (tokHit) parts.push(`${usage.tokens.toLocaleString('en-US')} of ${capTokens!.toLocaleString('en-US')} tokens`);
  return {
    ok: false,
    window,
    ...(model ? { model } : {}),
    usedUsd: usage.spendUsd,
    capUsd: typeof capUsd === 'number' ? capUsd : null,
    usedTokens: usage.tokens,
    capTokens: typeof capTokens === 'number' ? capTokens : null,
    reason: `cost-cap-exceeded:${window}${model ? `[${model}]` : ''} — ${parts.join(' and ')}; raise the cap or wait for the window to roll`,
  };
}

const WINDOWS: Array<['5h' | 'weekly' | 'monthly', number]> = [
  ['5h', 5 * HOUR],
  ['weekly', 7 * DAY],
  ['monthly', 30 * DAY],
];

function evaluateWindows(
  caps: CostWindowCaps,
  rows: CostLedgerRow[],
  now: number,
  model?: string,
): CostCapVerdict | null {
  for (const [name, ms] of WINDOWS) {
    const capUsd = name === '5h' ? caps.fiveHourUsd : name === 'weekly' ? caps.weeklyUsd : caps.monthlyUsd;
    const capTokens = name === '5h' ? caps.fiveHourTokens : name === 'weekly' ? caps.weeklyTokens : caps.monthlyTokens;
    if (typeof capUsd !== 'number' && typeof capTokens !== 'number') continue;
    const verdict = exceeded(name, windowUsage(rows, ms, now), capUsd, capTokens, model);
    if (verdict) return verdict;
  }
  return null;
}

/**
 * A configured model key matches an exact id or a path suffix:
 * `qwen3.7-plus` matches `opencode-go/qwen3.7-plus`; a full id matches itself.
 */
function modelMatches(rowModel: unknown, capKey: string): boolean {
  const id = String(rowModel ?? '').trim();
  if (!id) return false;
  return id === capKey || id.endsWith(`/${capKey}`) || id.includes(capKey);
}

/**
 * The brake. Evaluated tightest-window-first so the reason names the window
 * that actually stopped the walk. A disabled cap set is always `ok`.
 */
export function evaluateCostCaps(
  rows: CostLedgerRow[],
  caps: CostCaps = readCostCaps(),
  now = Date.now(),
): CostCapVerdict {
  if (!caps.enabled) return { ok: true, enabled: false };
  // v0.1.28 — a forward allowance starts counting at `since`; the spend
  // before the user enabled the cap is history, not this budget.
  if (caps.since) {
    const sinceMs = Date.parse(caps.since);
    if (Number.isFinite(sinceMs)) rows = rows.filter((r) => {
      const t = Date.parse(String(r?.ts ?? ''));
      return Number.isFinite(t) && t >= sinceMs;
    });
  }
  const globalHit = evaluateWindows(caps.global, rows, now);
  if (globalHit) return globalHit;
  // v0.0.84 — the per-model buckets are the ones the GO plan actually meters.
  for (const [id, cap] of Object.entries(caps.models ?? {})) {
    const scoped = rows.filter((r) => modelMatches(r.model, id));
    const hit = evaluateWindows(cap, scoped, now, id);
    if (hit) return hit;
  }
  return { ok: true, enabled: true };
}

/** Convenience for the walker: read the ledger + evaluate in one call. */
export function checkCostCaps(home?: string, now = Date.now()): CostCapVerdict {
  const caps = readCostCaps(home);
  if (!caps.enabled) return { ok: true, enabled: false };
  return evaluateCostCaps(readLedgerRows(home), caps, now);
}

/** The caps, as the UI/route prints them (never a silent zero). */
export function describeCaps(caps: CostCaps, rows: CostLedgerRow[], now = Date.now()) {
  if (caps.since) {
    const sinceMs = Date.parse(caps.since);
    if (Number.isFinite(sinceMs)) rows = rows.filter((r) => {
      const t = Date.parse(String(r?.ts ?? ''));
      return Number.isFinite(t) && t >= sinceMs;
    });
  }
  const usage = {
    fiveHour: windowUsage(rows, 5 * HOUR, now),
    weekly: windowUsage(rows, 7 * DAY, now),
    monthly: windowUsage(rows, 30 * DAY, now),
  };
  return { enabled: caps.enabled, caps: caps.global, models: caps.models ?? {}, usage };
}
