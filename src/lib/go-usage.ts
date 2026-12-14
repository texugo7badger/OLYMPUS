/**
 * go-usage.ts — v0.0.81: the GO / GO Plus / GO Teams consumption ledger.
 *
 * The plan's limits are PER MODEL (5h = 20% of the monthly limit, week = 50%,
 * month = 100%). The console is authoritative; this module measures the local
 * OpenCode ledger and prices each assistant turn with the PUBLIC Go catalog
 * (`https://opencode.ai/inference/go/v1/models`), which already carries the
 * cache prices, the long-context overrides and the DeepSeek peak multiplier.
 *
 * Honesty rules:
 *   - never invent a limit for a model the plan table does not name;
 *   - never present a fake 0% when the DB is unreadable (`unknown: true`);
 *   - the console remains the source of truth; Extra Usage may bill PAYG.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { accountWindows, goCycleStart, nextWeeklyReset, readGoConsoleAnchor } from './go-console';
import { readLedgerUsage } from './go-ledger-cache';
import { atomicWriteJson, withFileLock } from './atomic-json';

export type GoPlan = 'go' | 'go-plus' | 'go-teams';
export type GoWindow = 'h5' | 'd7' | 'month';

/** Monthly USD limits, synced from the live GO catalogue (2026-12-04). */
export const GO_LIMITS: Record<GoPlan, Record<string, number>> = {
  go: {
    'glm-5.3-flash': 60, 'glm-5.3': 200, 'glm-5.4': 15,
    'kimi-k3.1-pro': 60, 'kimi-k3': 15,
    'longcat-2.5': 60, 'step-5': 15,
    'mimo-v2.6-flash': 60, 'mimo-v2.6-pro': 15,
    'minimax-m3.1-flash': 20, 'minimax-m3': 60,
    'qwen4-max': 15, 'qwen3.8-max': 15, 'qwen3.8-flash': 30, 'qwen3.7-plus': 60,
    'deepseek-v4.1-flash': 100, 'deepseek-v4-pro': 15,
    hy4: 60, 'hy4-flash': 100, 'hy4-preview': 30, hy3: 60,
    'grok-4.7': 15, 'gpt-6-luna': 15, 'gpt-5.6-luna': 15,
    'claude-haiku-5-5': 15, 'gemini-4-argon': 15,
  },
  'go-plus': {
    'glm-5.3-flash': 180, 'glm-5.3': 400, 'glm-5.4': 60,
    'kimi-k3.1-pro': 120, 'kimi-k3': 60,
    'longcat-2.5': 240, 'step-5': 60,
    'mimo-v2.6-flash': 120, 'mimo-v2.6-pro': 60,
    'minimax-m3.1-flash': 80, 'minimax-m3': 180,
    'qwen4-max': 60, 'qwen3.8-max': 60, 'qwen3.8-flash': 90, 'qwen3.7-plus': 180,
    'deepseek-v4.1-flash': 200, 'deepseek-v4-pro': 60,
    hy4: 240, 'hy4-flash': 200, 'hy4-preview': 120, hy3: 240,
    'grok-4.7': 60, 'gpt-6-luna': 60, 'gpt-5.6-luna': 60,
    'claude-haiku-5-5': 60, 'gemini-4-argon': 60,
  },
  'go-teams': {
    'glm-5.3-flash': 65, 'glm-5.3': 205, 'glm-5.4': 20,
    'kimi-k3.1-pro': 65, 'kimi-k3': 20,
    'longcat-2.5': 65, 'step-5': 20,
    'mimo-v2.6-flash': 65, 'mimo-v2.6-pro': 20,
    'minimax-m3.1-flash': 25, 'minimax-m3': 65,
    'qwen4-max': 20, 'qwen3.8-max': 20, 'qwen3.8-flash': 35, 'qwen3.7-plus': 65,
    'deepseek-v4.1-flash': 105, 'deepseek-v4-pro': 20,
    hy4: 65, 'hy4-flash': 105, 'hy4-preview': 35, hy3: 65,
    'grok-4.7': 20, 'gpt-6-luna': 20, 'gpt-5.6-luna': 20,
    'claude-haiku-5-5': 20, 'gemini-4-argon': 20,
  },
};

/** A small offline fallback for the core lanes; the live catalog wins. */
const FALLBACK_COST: Record<string, CatalogModel['cost']> = {
  'deepseek-v4.1-flash': {
    text: { input: { price: 0.15, cache: { read: 0.003 } }, output: { price: 0.6 } },
    multipliers: [{ when: { utc_days: { in: ['mon', 'tue', 'wed', 'thu', 'fri'] }, any: [{ all: [{ utc_hours: { gte: '01:00' } }, { utc_hours: { lt: '04:00' } }] }, { all: [{ utc_hours: { gte: '06:00' } }, { utc_hours: { lt: '10:00' } }] }] }, factor: 2 }],
  },
  'qwen3.7-plus': {
    text: {
      input: { price: 0.4, cache: { read: 0.04, write: 0.5 }, overrides: [{ when: { context: { gt: 256000 } }, price: 1.2, cache: { read: 0.12, write: 1.5 } }] },
      output: { price: 1.6, overrides: [{ when: { context: { gt: 256000 } }, price: 4.8 }] },
    },
  },
  'kimi-k2.7-code': { text: { input: { price: 0.95, cache: { read: 0.19 } }, output: { price: 4.0 } } },
  hy3: { text: { input: { price: 0.14, cache: { read: 0.035 } }, output: { price: 0.58 } } },
  'minimax-m3': { text: { input: { price: 0.3, cache: { read: 0.06 } }, output: { price: 1.2 } } },
  'claude-haiku-5-5': { text: { input: { price: 0.1, cache: { read: 0.01, write: 0.125 } }, output: { price: 0.5 } } },
  'gemini-4-argon': { text: { input: { price: 4.0, cache: { read: 0.2 } }, output: { price: 20.0 } } },
  'gpt-6-luna': { text: { input: { price: 0.1, cache: { read: 0.01, write: 0.125 } }, output: { price: 0.5 } } },
  'kimi-k3': { text: { input: { price: 3.0, cache: { read: 0.3, write: 3.0 } }, output: { price: 15.0 } } },
  'kimi-k3.1-pro': { text: { input: { price: 2.0, cache: { read: 0.2, write: 2.0 } }, output: { price: 10.0 } } },
  'glm-5.4': { text: { input: { price: 1.4, cache: { read: 0.26 } }, output: { price: 4.4 } } },
  'qwen4-max': { text: { input: { price: 1.5, cache: { read: 0.075, write: 1.875 } }, output: { price: 4.5 } } },
  hy4: { text: { input: { price: 0.834, cache: { read: 0.042 } }, output: { price: 2.501 } } },
  'hy4-flash': { text: { input: { price: 0.07, cache: { read: 0.003 } }, output: { price: 0.281 } } },
  'step-5': { text: { input: { price: 1.0, cache: { read: 0.1 } }, output: { price: 2.7 } } },
  'longcat-2.5': { text: { input: { price: 0.3, cache: { read: 0.006, write: 0 } }, output: { price: 1.2 } } },
};

export interface CatalogModel {
  id: string;
  cost?: {
    text?: {
      input?: { price?: number; cache?: { read?: number; write?: number }; overrides?: Array<{ when?: { context?: { gt?: number } }; price?: number; cache?: { read?: number; write?: number } }> };
      output?: { price?: number; overrides?: Array<{ when?: { context?: { gt?: number } }; price?: number }> };
    };
    multipliers?: Array<{ when?: MultiplierWhen; factor?: number }>;
  };
}

interface MultiplierWhen {
  utc_days?: { in?: string[] };
  any?: Array<{ all?: Array<{ utc_hours?: { gte?: string; lt?: string } }> }>;
}

export interface GoSpendRow {
  /** Cache identity (db path + rowid, or JSONL model+time+token key). */
  key?: string;
  ts: number;
  model: string;
  input: number;
  output: number;
  reasoning: number;
  cacheRead: number;
  cacheWrite: number;
  cost: number;
}

export interface ModelUsage {
  model: string;
  spend5h: number;
  spend7d: number;
  spendMonth: number;
  limit: number | null;
  pct5h: number | null;
  pct7d: number | null;
  pctMonth: number | null;
  projectedDays: number | null;
}

export interface GoForecastPoint {
  ts: string;
  /** Cumulative monthly usage at this point, as a % of the model's limit. */
  pct: number;
}

export interface GoForecast {
  model: string;
  currentPct: number;
  /** The measured burn: current % / elapsed days. */
  dailyPct: number;
  /** Current + daily burn × the days left before the renewal. */
  projectedPct: number;
  /** When the forecast crosses 100%, or null when it stays under. */
  hitAt: string | null;
  resetAt: string;
  periodStart: string;
  points: GoForecastPoint[];
}

export interface GoAccountUsage {
  /** Account-wide percentages; null when no console anchor exists. */
  monthlyPct: number | null;
  h5Pct: number | null;
  weeklyPct: number | null;
  spendMonthUsd: number;
  spend5hUsd: number;
  spend7dUsd: number;
  /** Spend since the current Monday 00:00 UTC (console weekly window). */
  spendWeekUsd: number;
  capUsd: number | null;
  source: 'console' | 'mixed' | 'local';
  /** v0.1.19.1 — current, stale (>5 min), expired (past reset) or missing. */
  status: 'missing' | 'fresh' | 'stale' | 'expired';
  lastKnownPct: number | null;
  lastKnownAt: string | null;
  anchorAt: string | null;
  anchorAgeMs: number | null;
  weeklyResetAt: string;
  rollingResetAt: string | null;
  resetAt: string | null;
  /** Start of the billing cycle the console anchor belongs to. */
  cycleStartAt: string | null;
  requests: number | null;
  tokens: number | null;
  modelMix: Array<{ model: string; pct: number }>;
  /** The account-level forecast (all models), not the binding-model one. */
  forecast: GoForecast | null;
}

export interface GoUsage {
  plan: GoPlan;
  models: ModelUsage[];
  windows: Record<GoWindow, { pct: number | null; model: string | null; resetAt: string | null }>;
  /** v0.0.96 — account-wide truth (console anchor + local delta). */
  account: GoAccountUsage;
  binding: { model: string; window: GoWindow; pct: number } | null;
  /** v0.0.89 — the monthly forecast for the binding model (local ledger). */
  forecast: GoForecast | null;
  source: 'local-ledger' | 'unavailable';
  periodStart: string;
  updatedAt: string;
  note: string;
}

const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function hhmm(d: Date): string {
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

export function matchesWhen(when: MultiplierWhen | undefined, ts: number): boolean {
  if (!when) return false;
  const d = new Date(ts);
  const day = DAY_NAMES[d.getUTCDay()];
  if (when.utc_days?.in && !when.utc_days.in.includes(day)) return false;
  const t = hhmm(d);
  const any = when.any ?? [];
  if (any.length === 0) return true;
  for (const group of any) {
    const all = group.all ?? [];
    if (all.every((c) => {
      const gte = c.utc_hours?.gte;
      const lt = c.utc_hours?.lt;
      return (!gte || t >= gte) && (!lt || t < lt);
    })) return true;
  }
  return false;
}

function priceFor(entry: CatalogModel | undefined, context: number, ts: number): { input: number; output: number; cacheRead: number; cacheWrite: number; factor: number } {
  const text = entry?.cost?.text;
  if (!text) return { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, factor: 1 };
  let input = Number(text.input?.price ?? 0);
  let output = Number(text.output?.price ?? 0);
  let cacheRead = Number(text.input?.cache?.read ?? 0);
  let cacheWrite = Number(text.input?.cache?.write ?? 0);
  for (const o of text.input?.overrides ?? []) {
    if (context > Number(o.when?.context?.gt ?? Infinity)) {
      input = Number(o.price ?? input);
      cacheRead = Number(o.cache?.read ?? cacheRead);
      cacheWrite = Number(o.cache?.write ?? cacheWrite);
    }
  }
  for (const o of text.output?.overrides ?? []) {
    if (context > Number(o.when?.context?.gt ?? Infinity)) output = Number(o.price ?? output);
  }
  let factor = 1;
  for (const m of entry?.cost?.multipliers ?? []) {
    if (matchesWhen(m.when, ts)) factor = Number(m.factor ?? factor);
  }
  return { input, output, cacheRead, cacheWrite, factor };
}

/** Price one assistant turn. Pure; the test uses it directly. */
export function priceTurn(entry: CatalogModel | undefined, tokens: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number }, ts: number): number {
  const input = Number(tokens.input ?? 0);
  const output = Number(tokens.output ?? 0);
  const cacheRead = Number(tokens.cacheRead ?? 0);
  const cacheWrite = Number(tokens.cacheWrite ?? 0);
  const context = input + cacheRead + cacheWrite;
  const p = priceFor(entry, context, ts);
  const cost = p.input * input / 1e6 + p.output * output / 1e6 + p.cacheRead * cacheRead / 1e6 + p.cacheWrite * cacheWrite / 1e6;
  return Math.max(0, cost * p.factor);
}

function monthStart(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

function todayStart(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

/** Add calendar months, keeping the subscription day (Nov 5 → Dec 5). */
function addMonths(ts: number, n: number): number {
  const d = new Date(ts);
  const day = d.getUTCDate();
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.getTime();
}

/** The subscription period containing `now` and its renewal instant. */
function currentPeriod(now: number, start: number): { start: number; reset: number } {
  let s = Math.max(0, start);
  // The plan can run for years; one step per month is bounded by the row
  // ledger, so a simple loop is clearer than calendar arithmetic.
  for (let i = 0; i < 240 && addMonths(s, 1) <= now; i++) s = addMonths(s, 1);
  return { start: s, reset: addMonths(s, 1) };
}

/**
 * The forecast is deliberately simple and honest: a linear burn of the
 * measured monthly percentage over the elapsed subscription days. It never
 * invents a daily history the ledger does not have; the points are the actual
 * cumulative spend per completed day, and the last point is the measured
 * current percentage.
 */
/** Bound the chart payload: 57k ledger rows must not become 57k SVG points. */
export function downsampleForecastPoints(points: GoForecastPoint[], max = 240): GoForecastPoint[] {
  if (points.length <= max) return points;
  const step = Math.ceil(points.length / max);
  const out: GoForecastPoint[] = [];
  for (let i = 0; i < points.length; i += step) out.push(points[i]);
  const last = points[points.length - 1];
  if (out[out.length - 1]?.ts !== last.ts) out.push(last);
  return out;
}

export function buildGoForecast(
  rows: GoSpendRow[],
  model: ModelUsage,
  periodStart: number,
  resetAt: number,
  now = Date.now(),
): GoForecast {
  const limit = Number(model.limit ?? 0);
  const currentPct = Math.max(0, Number(model.pctMonth ?? 0));
  const elapsedDays = Math.max(1 / 24, (now - periodStart) / 86400_000);
  const dailyPct = currentPct / elapsedDays;
  const remainingDays = Math.max(0, (resetAt - now) / 86400_000);
  const projectedPct = Math.min(999, currentPct + dailyPct * remainingDays);
  const hitTs = currentPct >= 100
    ? now
    : dailyPct > 0
      ? now + ((100 - currentPct) / dailyPct) * 86400_000
      : Infinity;
  const hitAt = Number.isFinite(hitTs) && hitTs <= resetAt ? new Date(hitTs).toISOString() : null;
  // The points are the ACTUAL cumulative spend at each ledger row (never a
  // synthetic daily interpolation). The last point is the measured current %.
  const modelRows = rows
    .filter((r) => r.model === model.model && r.ts >= periodStart && r.ts <= now)
    .sort((a, b) => a.ts - b.ts);
  const points: GoForecastPoint[] = [{ ts: new Date(periodStart).toISOString(), pct: 0 }];
  let cumulative = 0;
  for (const r of modelRows) {
    cumulative += r.cost;
    points.push({ ts: new Date(r.ts).toISOString(), pct: limit > 0 ? Math.min(999, (cumulative / limit) * 100) : 0 });
  }
  points.push({ ts: new Date(now).toISOString(), pct: currentPct });
  return {
    model: model.model,
    currentPct,
    dailyPct,
    projectedPct,
    hitAt,
    resetAt: new Date(resetAt).toISOString(),
    periodStart: new Date(periodStart).toISOString(),
    points: downsampleForecastPoints(points),
  };
}

/**
 * v0.0.96 — the account forecast. Unlike buildGoForecast, it sums EVERY
 * model's ledger rows (the console's monthly % is account-wide), anchored at
 * the console percentage and capped by the plan-wide cap.
 */
export function buildAccountForecast(
  rows: GoSpendRow[],
  currentPct: number,
  capUsd: number | null,
  periodStart: number,
  resetAt: number,
  now = Date.now(),
): GoForecast {
  const elapsedDays = Math.max(1 / 24, (now - periodStart) / 86400_000);
  const dailyPct = Math.max(0, currentPct) / elapsedDays;
  const remainingDays = Math.max(0, (resetAt - now) / 86400_000);
  const projectedPct = Math.min(999, Math.max(0, currentPct) + dailyPct * remainingDays);
  const points: GoForecastPoint[] = [{ ts: new Date(periodStart).toISOString(), pct: 0 }];
  const inPeriod = rows.filter((r) => r.ts >= periodStart && r.ts <= now).sort((a, b) => a.ts - b.ts);
  let cumulative = 0;
  for (const r of inPeriod) {
    cumulative += r.cost;
    points.push({ ts: new Date(r.ts).toISOString(), pct: capUsd && capUsd > 0 ? Math.min(999, (cumulative / capUsd) * 100) : 0 });
  }
  points.push({ ts: new Date(now).toISOString(), pct: currentPct });
  const hitTs = currentPct >= 100
    ? now
    : dailyPct > 0
      ? now + ((100 - currentPct) / dailyPct) * 86400_000
      : Infinity;
  return {
    model: 'account',
    currentPct,
    dailyPct,
    projectedPct,
    hitAt: Number.isFinite(hitTs) && hitTs <= resetAt ? new Date(hitTs).toISOString() : null,
    resetAt: new Date(resetAt).toISOString(),
    periodStart: new Date(periodStart).toISOString(),
    points: downsampleForecastPoints(points),
  };
}

export function aggregate(rows: GoSpendRow[], plan: GoPlan, now = Date.now(), startedAt?: number): GoUsage {
  const limits = GO_LIMITS[plan] ?? GO_LIMITS['go-plus'];
  // The console's renewal instant is the billing truth: a cycle that renews
  // on Jan 1 starts on Dec 1, not on the day the user first configured the
  // plan (the stale Nov 5 `startedAt` that kept the old month alive). The
  // local `startedAt` is only the fallback when no anchor exists.
  const anchor = readGoConsoleAnchor();
  const anchorResetMs = anchor ? Date.parse(anchor.resetAt) : NaN;
  const anchoredStart = Number.isFinite(anchorResetMs) && anchorResetMs > 0
    ? goCycleStart(anchorResetMs, now)
    : null;
  const periodStart = Math.max(0, anchoredStart ?? startedAt ?? todayStart(now));
  const period = currentPeriod(now, periodStart);
  const windows = {
    h5: Math.max(now - 5 * 3600_000, periodStart),
    d7: Math.max(now - 7 * 86400_000, periodStart),
    // The month is the SUBSCRIPTION month (Nov 5 → Dec 5), not the calendar
    // month (the image's "Renews Dec 5" is the consumer-facing truth).
    month: period.start,
  };
  const byModel = new Map<string, GoSpendRow[]>();
  for (const r of rows) {
    if (!byModel.has(r.model)) byModel.set(r.model, []);
    byModel.get(r.model)!.push(r);
  }
  const models: ModelUsage[] = [];
  for (const [model, list] of byModel) {
    const sum = (since: number) => list.filter((r) => r.ts >= since).reduce((s, r) => s + r.cost, 0);
    const spend5h = sum(windows.h5);
    const spend7d = sum(windows.d7);
    const spendMonth = sum(windows.month);
    const limit = limits[model] ?? null;
    // The console shows each window against ITS OWN allowance: 5h = 20% of
    // the monthly limit, week = 50%, month = 100%.
    const pct = (spend: number, factor: number) => limit && limit > 0 ? Math.min(999, (spend / (limit * factor)) * 100) : null;
    const elapsedDays = Math.max(1 / 24, (now - windows.month) / 86400_000);
    const projectedDays = limit && spendMonth > 0 ? Math.max(0, (limit - spendMonth) / (spendMonth / elapsedDays)) : null;
    models.push({ model, spend5h, spend7d, spendMonth, limit, pct5h: pct(spend5h, 0.20), pct7d: pct(spend7d, 0.50), pctMonth: pct(spendMonth, 1), projectedDays });
  }
  models.sort((a, b) => (b.pctMonth ?? -1) - (a.pctMonth ?? -1));

  const maxFor = (key: 'pct5h' | 'pct7d' | 'pctMonth') => {
    const row = [...models].filter((m) => m[key] != null).sort((a, b) => (b[key] ?? 0) - (a[key] ?? 0))[0];
    return row ? { pct: row[key] as number, model: row.model } : { pct: null, model: null };
  };
  const h5 = maxFor('pct5h');
  const d7 = maxFor('pct7d');
  const mo = maxFor('pctMonth');
  const oldest = (since: number) => rows.filter((r) => r.ts >= since).reduce((min, r) => Math.min(min, r.ts), Infinity);
  const h5Oldest = oldest(windows.h5);
  const d7Oldest = oldest(windows.d7);

  const bindingCandidates: Array<{ model: string; window: GoWindow; pct: number }> = [];
  for (const m of models) {
    if (m.pct5h != null) bindingCandidates.push({ model: m.model, window: 'h5', pct: m.pct5h });
    if (m.pct7d != null) bindingCandidates.push({ model: m.model, window: 'd7', pct: m.pct7d });
    if (m.pctMonth != null) bindingCandidates.push({ model: m.model, window: 'month', pct: m.pctMonth });
  }
  bindingCandidates.sort((a, b) => b.pct - a.pct);

  const monthly = [...models]
    .filter((m) => m.pctMonth != null && m.limit != null && m.limit > 0)
    .sort((a, b) => (b.pctMonth ?? -1) - (a.pctMonth ?? -1))[0] ?? null;
  const forecast = monthly
    ? buildGoForecast(rows, monthly, period.start, period.reset, now)
    : null;

  // v0.0.96 — the account-wide truth. The console anchor is the top line;
  // the local ledger supplies the delta and the per-model attribution.
  const spendMonthUsd = models.reduce((sum, m) => sum + (m.spendMonth || 0), 0);
  const spend5hUsd = models.reduce((sum, m) => sum + (m.spend5h || 0), 0);
  const spend7dUsd = models.reduce((sum, m) => sum + (m.spend7d || 0), 0);
  const weekStart = Date.parse(nextWeeklyReset(now)) - 7 * 86400_000;
  const spendWeekUsd = rows.filter((r) => r.ts >= weekStart).reduce((sum, r) => sum + r.cost, 0);
  const aw = accountWindows({ anchor, spendMonthUsd, spend5hUsd, spend7dUsd, spendWeekUsd }, now);
  const cycleRows = rows.filter((r) => r.ts >= period.start);
  const accountForecast = aw.monthlyPct != null && aw.capUsd
    ? buildAccountForecast(rows, aw.monthlyPct, aw.capUsd, period.start, period.reset, now)
    : null;
  const tokenShare = (() => {
    if (anchor?.modelMix?.length && aw.status !== 'expired') return anchor.modelMix;
    const byModel = new Map<string, number>();
    for (const r of rows) {
      if (r.ts < period.start) continue;
      byModel.set(r.model, (byModel.get(r.model) ?? 0) + r.input + r.output + r.cacheRead + r.cacheWrite);
    }
    const total = [...byModel.values()].reduce((sum, n) => sum + n, 0);
    return [...byModel.entries()]
      .filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([model, n]) => ({ model, pct: total > 0 ? Math.round((n / total) * 1000) / 10 : 0 }));
  })();
  const account: GoAccountUsage = {
    monthlyPct: aw.monthlyPct,
    h5Pct: aw.h5Pct,
    weeklyPct: aw.weeklyPct,
    spendMonthUsd,
    spend5hUsd,
    spend7dUsd,
    spendWeekUsd,
    capUsd: aw.capUsd,
    source: aw.source,
    status: aw.status,
    lastKnownPct: aw.lastKnownPct,
    lastKnownAt: aw.lastKnownAt,
    anchorAt: aw.anchorAt,
    anchorAgeMs: aw.anchorAgeMs,
    weeklyResetAt: aw.weeklyResetAt || nextWeeklyReset(now),
    rollingResetAt: aw.rollingResetAt ?? null,
    resetAt: aw.status === 'expired' ? new Date(period.reset).toISOString() : (anchor?.resetAt ?? new Date(period.reset).toISOString()),
    cycleStartAt: aw.cycleStartAt ?? new Date(period.start).toISOString(),
    requests: aw.status === 'expired' ? cycleRows.length : (anchor?.requests ?? rows.length),
    tokens: aw.status === 'expired' ? cycleRows.reduce((sum, r) => sum + r.input + r.output + r.cacheRead + r.cacheWrite, 0) : (anchor?.tokens ?? rows.reduce((sum, r) => sum + r.input + r.output + r.cacheRead + r.cacheWrite, 0)),
    modelMix: tokenShare,
    forecast: accountForecast,
  };

  return {
    plan,
    models,
    account,
    windows: {
      h5: { ...h5, resetAt: Number.isFinite(h5Oldest) ? new Date(h5Oldest + 5 * 3600_000).toISOString() : null },
      d7: { ...d7, resetAt: Number.isFinite(d7Oldest) ? new Date(d7Oldest + 7 * 86400_000).toISOString() : null },
      month: { ...mo, resetAt: new Date(period.reset).toISOString() },
    },
    binding: bindingCandidates[0] ?? null,
    forecast,
    source: rows.length > 0 ? 'local-ledger' : 'unavailable',
    periodStart: new Date(periodStart).toISOString(),
    updatedAt: new Date(now).toISOString(),
    note: 'Measured locally from OpenCode message tokens × the public Go catalog; 5h/week are % of each window allowance (20%/50% of the monthly limit). The forecast is a linear burn from the local ledger; the console is authoritative and Extra Usage may bill PAYG.',
  };
}

// ── Plan persistence ──────────────────────────────────────────────────────

function home(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

export function readGoPlan(): GoPlan {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(home(), 'go-plan.json'), 'utf-8'));
    if (raw?.plan === 'go' || raw?.plan === 'go-plus' || raw?.plan === 'go-teams') return raw.plan;
  } catch { /* default */ }
  return 'go-plus';
}

export function readGoPlanStart(now = Date.now()): number {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(home(), 'go-plan.json'), 'utf-8'));
    const t = Date.parse(raw?.startedAt);
    if (Number.isFinite(t) && t > 0) return t;
  } catch { /* default */ }
  return todayStart(now);
}

export function writeGoPlan(plan: GoPlan, startedAt?: number): void {
  try {
    fs.mkdirSync(home(), { recursive: true });
    const file = path.join(home(), 'go-plan.json');
    // v0.1.49 — same lock as policy.ts syncPolicyHashToGoPlan + atomic write;
    // re-read prev INSIDE the lock so plan/startedAt/policy do not clobber.
    withFileLock(`${file}.lock`, () => {
      const prev = (() => { try { return JSON.parse(fs.readFileSync(file, 'utf-8')); } catch { return {}; } })();
      const start = startedAt ?? (Date.parse(prev?.startedAt) || todayStart(Date.now()));
      // v0.1.48 — preserve the policy/builds hash record written by policy.ts.
      atomicWriteJson(file, { ...prev, plan, startedAt: new Date(start).toISOString(), updatedAt: new Date().toISOString() }, { mode: 0o600 });
    });
  } catch { /* best effort */ }
}

// ── Catalog (live + 24h cache + offline fallback) ─────────────────────────

const CATALOG_URL = 'https://opencode.ai/inference/go/v1/models';
const CATALOG_TTL_MS = 24 * 3600_000;

export async function loadCatalog(): Promise<{ models: Map<string, CatalogModel>; source: 'live' | 'cache' | 'fallback' }> {
  const file = path.join(home(), 'go-models.json');
  try {
    const cached = JSON.parse(fs.readFileSync(file, 'utf-8'));
    if (cached?.fetchedAt && Date.now() - Number(cached.fetchedAt) < CATALOG_TTL_MS && Array.isArray(cached?.data)) {
      return { models: new Map((cached.data as CatalogModel[]).map((m) => [m.id, m])), source: 'cache' };
    }
  } catch { /* fetch */ }
  try {
    const r = await fetch(CATALOG_URL, { headers: { 'User-Agent': 'olympus-go-usage/1.0' }, cache: 'no-store' });
    if (r.ok) {
      const d = await r.json();
      const data = Array.isArray(d?.data) ? d.data as CatalogModel[] : [];
      if (data.length > 0) {
        try { fs.writeFileSync(file, JSON.stringify({ fetchedAt: Date.now(), data }, null, 0) + '\n', { mode: 0o600 }); } catch { /* cache best effort */ }
        return { models: new Map(data.map((m) => [m.id, m])), source: 'live' };
      }
    }
  } catch { /* offline */ }
  const fallback = new Map<string, CatalogModel>();
  for (const [id, cost] of Object.entries(FALLBACK_COST)) fallback.set(id, { id, cost });
  return { models: fallback, source: 'fallback' };
}

// ── Local ledger ───────────────────────────────────────────────────────────

export function dbPaths(): string[] {
  return [
    process.env.OPENCODE_DATA_DIR ? path.join(process.env.OPENCODE_DATA_DIR, 'opencode.db') : '',
    path.join(os.homedir(), '.local', 'share', 'opencode', 'opencode.db'),
    path.join(os.homedir(), '.olympus', 'hop-data', 'opencode', 'opencode.db'),
    path.join(os.homedir(), '.olympus', 'opencode', 'opencode.db'),
    path.join(os.homedir(), '.config', 'opencode', 'opencode.db'),
  ].filter(Boolean);
}

/** Parse one OpenCode message row into a priced Go spend row. */
export function spendFromMessage(
  dbPath: string,
  rowid: number,
  data: string,
  timeCreated: number,
  catalog: Map<string, CatalogModel>,
): GoSpendRow | null {
  let d: any;
  try { d = JSON.parse(data); } catch { return null; }
  // v0.0.87 — the hop-data DB writes the flat v1 shape
  // (`providerID`, `modelID`); the global v2 DB writes `model`.
  // Reading only `d.model.providerID` skipped every AIME hop row.
  const provider = typeof d?.model?.providerID === 'string' ? d.model.providerID
    : typeof d?.providerID === 'string' ? d.providerID : '';
  if (provider !== 'opencode-go') return null;
  const model = typeof d?.model?.id === 'string' ? d.model.id
    : typeof d?.modelID === 'string' ? d.modelID : '';
  if (!model || !d?.tokens || typeof d.tokens !== 'object') return null;
  const out = Number(d.tokens.output ?? 0);
  const input = Number(d.tokens.input ?? 0);
  const cacheRead = Number(d.tokens.cache?.read ?? 0);
  const cacheWrite = Number(d.tokens.cache?.write ?? 0);
  if (out + input + cacheRead + cacheWrite <= 0) return null;
  const ts = Number(d?.time?.completed ?? d?.time?.streamed ?? timeCreated) || timeCreated;
  const cost = Number(d?.cost) > 0 ? Number(d.cost) : priceTurn(catalog.get(model), { input, output: out, cacheRead, cacheWrite }, ts);
  return { ts, model, input, output: out, reasoning: Number(d.tokens.reasoning ?? 0), cacheRead, cacheWrite, cost };
}

/** Parse one step-finish row from the app's own cost.jsonl ledger. */
export function spendFromCostLine(
  line: string,
  catalog: Map<string, CatalogModel>,
  since: number,
): GoSpendRow | null {
  let r: any;
  try { r = JSON.parse(line); } catch { return null; }
  if (r?.tool !== '_step-finish_') return null;
  const fullModel = String(r.model || '');
  if (!fullModel.startsWith('opencode-go/')) return null;
  const model = fullModel.slice('opencode-go/'.length);
  const ts = Date.parse(r.ts) || 0;
  if (!ts || ts < since) return null;
  const input = Number(r.input_tokens ?? 0);
  const out = Number(r.output_tokens ?? 0);
  const cacheRead = Number(r.cached_tokens ?? 0);
  const cacheWrite = Number(r.cache_write_tokens ?? 0);
  if (input + out + cacheRead + cacheWrite <= 0) return null;
  const cost = Number(r.spend_usd) > 0 ? Number(r.spend_usd) : priceTurn(catalog.get(model), { input, output: out, cacheRead, cacheWrite }, ts);
  return { ts, model, input, output: out, reasoning: Number(r.reasoning_tokens ?? 0), cacheRead, cacheWrite, cost };
}

/** Read the OpenCode message ledger (global + the hop-lane DB) and price
 *  every Go assistant turn. The AIME walk writes to the hop-data DB; reading
 *  only the chat DB undercounted the 5h window. */
export function readSpendRows(catalog: Map<string, CatalogModel>, now = Date.now()): GoSpendRow[] {
  let Database: any = null;
  try { Database = require('better-sqlite3'); } catch { return []; }
  const rows: GoSpendRow[] = [];
  const seen = new Set<string>();
  // Include the current subscription month even when it began last month.
  const since = Math.min(monthStart(now), readGoPlanStart(now));
  for (const dbPath of dbPaths()) {
    try { if (!fs.existsSync(dbPath)) continue; } catch { continue; }
    try {
      const db = new Database(dbPath, { readonly: true, timeout: 2500 });
      try {
        const hasV2 = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='session_message'").get();
        const table = hasV2 ? 'session_message' : 'message';
        const list = db.prepare(`SELECT rowid as rowid, data, time_created FROM ${table} WHERE time_created >= ? AND data LIKE '%opencode-go%' ORDER BY time_created DESC LIMIT 50000`).all(since) as Array<{ rowid: number; data: string; time_created: number }>;
        for (const row of list) {
          const spend = spendFromMessage(dbPath, row.rowid, row.data, row.time_created, catalog);
          if (!spend) continue;
          const key = `${dbPath}:${row.rowid}`;
          if (seen.has(key)) continue;
          seen.add(key);
          rows.push(spend);
        }
      } finally { db.close(); }
    } catch { /* a locked/absent DB must not hide the others */ }
  }
  // v0.0.87 — the app's own step-finish ledger carries the interactive
  // sessions (the v2 DB has no per-message tokens). Merge it, deduping the
  // rows the hop-data DB already reported (same model + ~5s + token pair).
  try {
    const ledger = path.join(home(), 'metrics', 'cost.jsonl');
    const lines = fs.readFileSync(ledger, 'utf-8').trim().split('\n').slice(-60_000);
    for (const line of lines) {
      const spend = spendFromCostLine(line, catalog, since);
      if (!spend) continue;
      const key = `${spend.model}:${Math.round(spend.ts / 5000)}:${spend.input}:${spend.output}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push(spend);
    }
  } catch { /* no ledger is not a crash */ }
  return rows;
}

// ── Shared usage snapshot (v0.0.96) ───────────────────────────────────────
// The Cost dashboard asks three surfaces (bar, forecast, burn) at the same
// time. Before this cache each one scanned the 57k-row ledger independently,
// locking SQLite and making a 6–9s scan into 20s+. One in-flight promise,
// 120s TTL, shared by every route.
//
// v0.0.97 — peekUsageSnapshot() lets the GO frame sync read an ALREADY
// resolved snapshot without starting a cold scan at boot. The first frame
// sync used to trigger the 57k-row scan and block the event loop for ~2 min
// (the burn route timed out); the console percentages are the graph, so the
// sync now falls back to the previous anchor's local attribution instead.

interface UsageSnapshot {
  usage: GoUsage;
  catalogSource: 'live' | 'cache' | 'fallback';
  catalogModels: number;
  ledgerRows: number;
  fetchedAt: string;
  /** v0.1.12 — age of the background ledger pass (null when never run). */
  ledgerAgeMs?: number | null;
  /** True while the first background pass is still warming the ledger. */
  warming?: boolean;
}

let snapshotCache: { at: number; plan: GoPlan; promise: Promise<UsageSnapshot>; value?: UsageSnapshot } | null = null;

/** A resolved, fresh snapshot — never starts a scan. */
export function peekUsageSnapshot(plan: GoPlan): UsageSnapshot | null {
  if (!snapshotCache || snapshotCache.plan !== plan) return null;
  if (Date.now() - snapshotCache.at >= 120_000) return null;
  return snapshotCache.value ?? null;
}

export async function getUsageSnapshot(plan: GoPlan, force = false): Promise<UsageSnapshot> {
  if (!force && snapshotCache && snapshotCache.plan === plan && Date.now() - snapshotCache.at < 120_000) {
    return snapshotCache.promise;
  }
  const promise = (async () => {
    const catalog = await loadCatalog();
    const rows = readSpendRows(catalog.models);
    const usage = aggregate(rows, plan, Date.now(), readGoPlanStart());
    return {
      usage,
      catalogSource: catalog.source,
      catalogModels: catalog.models.size,
      ledgerRows: rows.length,
      fetchedAt: new Date().toISOString(),
    };
  })();
  const entry: { at: number; plan: GoPlan; promise: Promise<UsageSnapshot>; value?: UsageSnapshot } = { at: Date.now(), plan, promise };
  snapshotCache = entry;
  promise.then((v) => { if (snapshotCache === entry) { entry.value = v; entry.at = Date.now(); } }).catch(() => { /* the getter reports it */ });
  try { return await promise; } catch (e) { snapshotCache = null; throw e; }
}

/**
 * v0.1.11 — the P0 fast path. The anchor is the console truth; the local
 * ledger is only attribution. This returns in milliseconds and NEVER scans
 * the 812 MB OpenCode DB on the Next request thread.
 */
/**
 * v0.1.16 — overlay the LIVE console anchor on a cached attribution snapshot.
 * The compact cache may be minutes old; the account percentage must not be.
 * Only the account line + the final forecast point are rewritten; the local
 * per-model attribution stays exactly as measured.
 */
export function overlayLiveAnchor(usage: GoUsage, now = Date.now()): GoUsage {
  const anchor = readGoConsoleAnchor();
  if (!anchor) return usage;
  const aw = accountWindows({
    anchor,
    spendMonthUsd: usage.account.spendMonthUsd,
    spend5hUsd: usage.account.spend5hUsd,
    spend7dUsd: usage.account.spend7dUsd,
    spendWeekUsd: usage.account.spendWeekUsd,
    now,
  });
  const account: GoAccountUsage = {
    ...usage.account,
    monthlyPct: aw.monthlyPct,
    h5Pct: aw.h5Pct,
    weeklyPct: aw.weeklyPct,
    capUsd: aw.capUsd ?? usage.account.capUsd,
    source: aw.source,
    status: aw.status,
    lastKnownPct: aw.lastKnownPct,
    lastKnownAt: aw.lastKnownAt,
    cycleStartAt: aw.cycleStartAt ?? usage.account.cycleStartAt,
    anchorAt: aw.anchorAt,
    anchorAgeMs: aw.anchorAgeMs,
    weeklyResetAt: aw.weeklyResetAt || usage.account.weeklyResetAt,
    rollingResetAt: aw.rollingResetAt ?? usage.account.rollingResetAt,
    resetAt: aw.monthlyResetAt ?? usage.account.resetAt,
  };
  const raw = usage.account.forecast;
  if (raw && Number.isFinite(Number(raw.currentPct)) && aw.monthlyPct != null) {
    const start = Date.parse(raw.periodStart);
    const reset = Date.parse(account.resetAt ?? raw.resetAt);
    const currentPct = Math.max(0, Number(aw.monthlyPct));
    const elapsedDays = Number.isFinite(start) ? Math.max(1 / 24, (now - start) / 86400_000) : 1;
    const remainingDays = Number.isFinite(reset) ? Math.max(0, (reset - now) / 86400_000) : 0;
    const dailyPct = currentPct / elapsedDays;
    const projectedPct = Math.min(999, currentPct + dailyPct * remainingDays);
    const points = Array.isArray(raw.points) ? raw.points.filter((p) => Number.isFinite(Date.parse(p.ts)) && Number.isFinite(Number(p.pct))) : [];
    const last = points[points.length - 1];
    const livePoint = { ts: new Date(now).toISOString(), pct: currentPct };
    if (!last || Date.parse(last.ts) < now - 1_000) points.push(livePoint);
    else points[points.length - 1] = livePoint;
    account.forecast = {
      ...raw,
      currentPct,
      dailyPct,
      projectedPct,
      hitAt: currentPct >= 100 ? new Date(now).toISOString() : (dailyPct > 0 && Number.isFinite(reset) && now + ((100 - currentPct) / dailyPct) * 86400_000 <= reset ? new Date(now + ((100 - currentPct) / dailyPct) * 86400_000).toISOString() : null),
      resetAt: account.resetAt ?? raw.resetAt,
      points,
    };
  } else if (aw.monthlyPct != null) {
    // v0.1.20 — the compact cache may have been written while the anchor was
    // stale (no forecast). A fresh anchor can still produce the honest linear
    // forecast from the cycle dates; never leave the panel blank just because
    // the cached snapshot predates the sync.
    const start = Date.parse(String(usage.account.cycleStartAt ?? ''));
    const reset = Date.parse(String(account.resetAt ?? ''));
    const currentPct = Math.max(0, Number(aw.monthlyPct));
    if (Number.isFinite(start) && Number.isFinite(reset) && reset > now) {
      const elapsedDays = Math.max(1 / 24, (now - start) / 86400_000);
      const remainingDays = Math.max(0, (reset - now) / 86400_000);
      const dailyPct = currentPct / elapsedDays;
      const projectedPct = Math.min(999, currentPct + dailyPct * remainingDays);
      const hitAt = currentPct >= 100
        ? new Date(now).toISOString()
        : (dailyPct > 0 && now + ((100 - currentPct) / dailyPct) * 86400_000 <= reset
          ? new Date(now + ((100 - currentPct) / dailyPct) * 86400_000).toISOString()
          : null);
      const points = [
        { ts: new Date(start).toISOString(), pct: 0 },
        { ts: new Date(now).toISOString(), pct: currentPct },
      ];
      if (remainingDays > 0) points.push({ ts: new Date(reset).toISOString(), pct: projectedPct });
      account.forecast = {
        model: 'account',
        currentPct,
        dailyPct,
        projectedPct,
        hitAt,
        resetAt: new Date(reset).toISOString(),
        periodStart: new Date(start).toISOString(),
        points,
      };
    } else {
      account.forecast = null;
    }
  } else {
    // A stale/expired anchor has no current percentage, so the old forecast
    // is not a prediction any more. Clear it instead of letting a 99%-era
    // projection survive the reset.
    account.forecast = null;
  }
  return { ...usage, account };
}

export function getFastUsageSnapshot(plan: GoPlan = readGoPlan()): UsageSnapshot {
  const now = Date.now();
  // v0.1.12 — the compact cache is written by the chunked background ledger.
  // Reading it is small and synchronous; the heavy pass never runs here.
  const cached = readLedgerUsage(plan);
  if (cached) {
    return {
      usage: overlayLiveAnchor(cached.usage, now),
      catalogSource: cached.catalogSource,
      catalogModels: cached.catalogModels,
      ledgerRows: cached.ledgerRows,
      fetchedAt: cached.generatedAt,
      ledgerAgeMs: Math.max(0, now - (Date.parse(cached.generatedAt) || now)),
      warming: false,
    };
  }
  const usage = aggregate([], plan, now, readGoPlanStart(now));
  return {
    usage,
    catalogSource: 'cache',
    catalogModels: 0,
    ledgerRows: 0,
    fetchedAt: new Date(now).toISOString(),
    ledgerAgeMs: null,
    warming: true,
  };
}
