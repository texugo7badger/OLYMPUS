/**
 * go-ledger-cache.ts — v0.1.12: the small, request-safe GO usage cache.
 *
 * The heavy incremental ledger (go-ledger.ts) writes this file atomically.
 * Routes read only this compact file: per-plan usage, no raw rows, no scan.
 * The type-only import keeps the dependency one-way (go-usage → cache).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { GoPlan, GoUsage } from './go-usage';

const CACHE_VERSION = 2;

export interface LedgerUsage {
  usage: GoUsage;
  generatedAt: string;
  ledgerRows: number;
  catalogSource: 'live' | 'cache' | 'fallback';
  catalogModels: number;
  since: number;
}

export interface LedgerUsageCache {
  version: number;
  generatedAt: string;
  ledgerRows: number;
  catalogSource: 'live' | 'cache' | 'fallback';
  catalogModels: number;
  since: number;
  plans: Partial<Record<GoPlan, GoUsage>>;
}

export function usageCacheFile(): string {
  const home = process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
  return path.join(home, 'go-usage-cache.json');
}

export function readLedgerUsage(plan: GoPlan): LedgerUsage | null {
  let cached: LedgerUsageCache | null = null;
  try { cached = JSON.parse(fs.readFileSync(usageCacheFile(), 'utf-8')) as LedgerUsageCache; } catch { return null; }
  if (!cached || cached.version !== CACHE_VERSION) return null;
  const usage = cached.plans?.[plan];
  if (!usage) return null;
  return {
    usage,
    generatedAt: cached.generatedAt,
    ledgerRows: cached.ledgerRows,
    catalogSource: cached.catalogSource,
    catalogModels: cached.catalogModels,
    since: cached.since,
  };
}

export function touchLedgerUsageCache(): boolean {
  try {
    const file = usageCacheFile();
    const cached = JSON.parse(fs.readFileSync(file, 'utf-8')) as LedgerUsageCache;
    if (!cached || cached.version !== CACHE_VERSION) return false;
    cached.generatedAt = new Date().toISOString();
    writeLedgerUsageCache(cached);
    return true;
  } catch { return false; }
}

export function ledgerCacheAgeMs(): number | null {
  try {
    const cached = JSON.parse(fs.readFileSync(usageCacheFile(), 'utf-8')) as LedgerUsageCache;
    const at = Date.parse(cached.generatedAt);
    return Number.isFinite(at) ? Math.max(0, Date.now() - at) : null;
  } catch { return null; }
}

export function writeLedgerUsageCache(cache: LedgerUsageCache): void {
  try {
    const file = usageCacheFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cache), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch { /* a cache write must never break the caller */ }
}

export const LEDGER_CACHE_VERSION = CACHE_VERSION;
