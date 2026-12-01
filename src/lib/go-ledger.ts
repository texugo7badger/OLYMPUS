/**
 * go-ledger.ts — v0.1.12: the GO spend ledger, off the request path.
 *
 * The v0.1.11 hotfix stopped the 812 MB scan from blocking `/go-usage`, but the
 * local attribution still only refreshed when some other surface paid for the
 * scan. This module owns an incremental, chunked ledger:
 *
 *   - SQLite rows are read by rowid in small batches, backwards only far
 *     enough to cover the current subscription month, then forward by rowid.
 *   - `cost.jsonl` is read from the last byte offset (or in 1 MB chunks on the
 *     first pass), never re-parsed whole.
 *   - The compact result (per-plan usage, no raw rows) is written atomically
 *     to `~/.olympus/go-usage-cache.json`; the request path only reads that
 *     small file.
 *   - The heavy pass yields between batches, so the Next event loop and
 *     `/api/olympus/health` stay responsive while it runs.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { isMemoryPressure } from './memory-pressure';
import {
  aggregate,
  dbPaths,
  loadCatalog,
  readGoPlanStart,
  spendFromCostLine,
  spendFromMessage,
  type CatalogModel,
  type GoPlan,
  type GoSpendRow,
} from './go-usage';
import {
  LEDGER_CACHE_VERSION,
  ledgerCacheAgeMs as readLedgerCacheAgeMs,
  readLedgerUsage,
  touchLedgerUsageCache,
  writeLedgerUsageCache,
  type LedgerUsageCache,
} from './go-ledger-cache';

const CACHE_VERSION = LEDGER_CACHE_VERSION;
const DEBUG = process.env.OLYMPUS_LEDGER_DEBUG === '1';
function mark(label: string, started: number): void {
  if (DEBUG) console.log(`[go-ledger] ${label} ${(performance.now() - started).toFixed(0)}ms`);
}
const COMPACT_TTL_MS = 300_000;
const LOCK_STALE_MS = 30 * 60_000;
const MAX_CACHE_AGE_MS = 45 * 24 * 3600_000;

interface DbState { maxRowid: number; backfillDone: boolean }
interface JsonlState { offset: number; size: number }

export interface LedgerCache {
  version: number;
  generatedAt: string;
  since: number;
  catalogSource: 'live' | 'cache' | 'fallback';
  catalogModels: number;
  rows: GoSpendRow[];
  dbs: Record<string, DbState>;
  jsonl: JsonlState;
}

function home(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
function ledgerFile(): string { return path.join(home(), 'go-ledger-cache.json'); }
function lockFile(): string { return path.join(home(), 'go-ledger.lock'); }

function loadBetterSqlite(): any | null {
  try {
    const req = createRequire(path.join(process.cwd(), 'package.json'));
    return req('better-sqlite3');
  } catch {
    try { return require('better-sqlite3'); } catch { return null; }
  }
}

function readJson<T>(file: string): T | null {
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')) as T; } catch { return null; }
}

function writeAtomic(file: string, value: unknown): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch { /* a cache write must never break the caller */ }
}

function tick(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function monthStart(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}

function sinceFor(now: number): number {
  return Math.min(monthStart(now), readGoPlanStart(now));
}

function pidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}

function acquireLock(): boolean {
  const now = Date.now();
  const existing = readJson<{ pid: number; at: number }>(lockFile());
  if (existing) {
    const fresh = Number.isFinite(existing.at) && now - existing.at < LOCK_STALE_MS;
    if (fresh && pidAlive(existing.pid)) return false;
    try { fs.unlinkSync(lockFile()); } catch { /* raced */ }
  }
  try {
    fs.mkdirSync(home(), { recursive: true });
    fs.writeFileSync(lockFile(), JSON.stringify({ pid: process.pid, at: now }), { mode: 0o600, flag: 'wx' });
    return true;
  } catch {
    return false;
  }
}

function releaseLock(): void {
  try { fs.unlinkSync(lockFile()); } catch { /* already gone */ }
}

function emptyCache(since: number): LedgerCache {
  return {
    version: CACHE_VERSION,
    generatedAt: new Date(0).toISOString(),
    since,
    catalogSource: 'fallback',
    catalogModels: 0,
    rows: [],
    dbs: {},
    jsonl: { offset: 0, size: 0 },
  };
}

function rowKey(row: GoSpendRow): string {
  return row.key ?? `${row.model}:${Math.round(row.ts / 5000)}:${row.input}:${row.output}:${row.cacheRead}:${row.cacheWrite}`;
}

function mergeRows(existing: GoSpendRow[], added: GoSpendRow[]): GoSpendRow[] {
  const byKey = new Map<string, GoSpendRow>();
  for (const row of existing) byKey.set(rowKey(row), row);
  for (const row of added) byKey.set(rowKey(row), row);
  const cutoff = Date.now() - MAX_CACHE_AGE_MS;
  return [...byKey.values()].filter((r) => Number.isFinite(r.ts) && r.ts >= cutoff).sort((a, b) => a.ts - b.ts);
}

async function scanDb(
  dbPath: string,
  database: any,
  table: string,
  catalog: Map<string, CatalogModel>,
  cache: LedgerCache,
  since: number,
): Promise<GoSpendRow[]> {
  const out: GoSpendRow[] = [];
  const max = Number(database.prepare(`SELECT max(rowid) AS m FROM ${table}`).get()?.m ?? 0);
  if (!Number.isFinite(max) || max <= 0) return out;
  const state = cache.dbs[dbPath];
  if (!state?.backfillDone) {
    // First pass: use the `time_created` index to find only the rowids in the
    // current subscription window, then fetch their blobs in small rowid
    // ranges. This reads the window once instead of the whole 800 MB, and it
    // is correct even when rowid order and time_created disagree.
    let cursor = 0;
    while (cursor < max) {
      const sliceStarted = performance.now();
      const ids = database.prepare(
        `SELECT rowid AS rowid FROM ${table} WHERE time_created >= ? AND rowid > ? ORDER BY rowid ASC LIMIT 200`,
      ).all(since, cursor) as Array<{ rowid: number }>;
      if (!ids.length) break;
      const min = ids[0].rowid;
      const last = ids[ids.length - 1].rowid;
      // Fetch exactly the qualifying rowids. A rowid range would also read
      // every non-Go row between them (the 2.8s health stall this replaces).
      const marks = ids.map((row) => '?').join(',');
      const batch = database.prepare(
        `SELECT rowid AS rowid, data, time_created FROM ${table} WHERE rowid IN (${marks}) ORDER BY rowid ASC`,
      ).all(...ids.map((row) => row.rowid)) as Array<{ rowid: number; data: string; time_created: number }>;
      for (let i = 0; i < batch.length; i++) {
        const row = batch[i];
        const spend = spendFromMessage(dbPath, row.rowid, row.data, Number(row.time_created), catalog);
        if (spend) out.push({ ...spend, key: `${dbPath}:${row.rowid}` });
        if (i > 0 && i % 40 === 0) await tick();
      }
      cursor = last;
      const sliceMs = performance.now() - sliceStarted;
      if (DEBUG && sliceMs > 150) console.log(`[go-ledger] slow backfill slice ${sliceMs.toFixed(0)}ms rows=${batch.length} range=${min}-${last}`);
      await tick();
    }
    cache.dbs[dbPath] = { maxRowid: max, backfillDone: true };
  } else {
    // Incremental pass: only new rowids since the last run.
    let cursor = Math.max(1, state.maxRowid + 1);
    while (cursor <= max) {
      const sliceStarted = performance.now();
      const batch = database.prepare(
        `SELECT rowid AS rowid, data, time_created FROM ${table} WHERE rowid >= ? AND rowid <= ? ORDER BY rowid ASC LIMIT 200`,
      ).all(cursor, max) as Array<{ rowid: number; data: string; time_created: number }>;
      if (!batch.length) break;
      for (let i = 0; i < batch.length; i++) {
        const row = batch[i];
        if (Number(row.time_created) < since) continue;
        const spend = spendFromMessage(dbPath, row.rowid, row.data, Number(row.time_created), catalog);
        if (spend) out.push({ ...spend, key: `${dbPath}:${row.rowid}` });
        if (i > 0 && i % 40 === 0) await tick();
      }
      cursor = batch[batch.length - 1].rowid + 1;
      const sliceMs = performance.now() - sliceStarted;
      if (DEBUG && sliceMs > 150) console.log(`[go-ledger] slow forward slice ${sliceMs.toFixed(0)}ms rows=${batch.length}`);
      await tick();
    }
    cache.dbs[dbPath] = { maxRowid: max, backfillDone: true };
  }
  return out;
}

async function scanJsonl(catalog: Map<string, CatalogModel>, cache: LedgerCache, since: number): Promise<GoSpendRow[]> {
  const file = path.join(home(), 'metrics', 'cost.jsonl');
  let stat: fs.Stats;
  try { stat = fs.statSync(file); } catch { return []; }
  if (!stat.isFile() || stat.size <= 0) return [];
  const previous = cache.jsonl;
  const start = previous && previous.offset > 0 && stat.size >= previous.offset ? previous.offset : 0;
  const end = stat.size;
  if (end <= start) return [];
  const out: GoSpendRow[] = [];
  const handle = await fs.promises.open(file, 'r');
  try {
    const chunk = Buffer.alloc(1024 * 1024);
    let position = start;
    let partial = '';
    while (position < end) {
      const want = Math.min(chunk.length, end - position);
      const chunkStarted = performance.now();
      const { bytesRead } = await handle.read(chunk, 0, want, position);
      if (bytesRead <= 0) break;
      position += bytesRead;
      const text = partial + chunk.subarray(0, bytesRead).toString('utf-8');
      const lines = text.split('\n');
      partial = lines.pop() ?? '';
      for (const line of lines) {
        const spend = spendFromCostLine(line, catalog, since);
        if (spend) out.push({ ...spend, key: `${spend.model}:${Math.round(spend.ts / 5000)}:${spend.input}:${spend.output}:${spend.cacheRead}:${spend.cacheWrite}` });
      }
      const chunkMs = performance.now() - chunkStarted;
      if (DEBUG && chunkMs > 150) console.log(`[go-ledger] slow jsonl chunk ${chunkMs.toFixed(0)}ms bytes=${bytesRead}`);
      await tick();
    }
    if (partial.trim()) {
      const spend = spendFromCostLine(partial, catalog, since);
      if (spend) out.push({ ...spend, key: `${spend.model}:${Math.round(spend.ts / 5000)}:${spend.input}:${spend.output}:${spend.cacheRead}:${spend.cacheWrite}` });
    }
  } finally {
    await handle.close().catch(() => { /* gone */ });
  }
  cache.jsonl = { offset: end, size: end };
  return out;
}

/**
 * One incremental pass. Never call this on the request path: the caller is
 * `ensureLedgerRefresh()`, which returns immediately.
 */
export async function refreshLedger(force = false): Promise<void> {
  if (!acquireLock()) return;
  try {
    const now = Date.now();
    const since = sinceFor(now);
    let cache = readJson<LedgerCache>(ledgerFile());
    if (!cache || cache.version !== CACHE_VERSION || !Array.isArray(cache.rows)) cache = emptyCache(since);
    // A new subscription month starts earlier than the cached window: rebuild.
    if (since < cache.since - 3600_000) cache = emptyCache(since);
    cache.since = Math.min(cache.since || since, since);

    let phase = performance.now();
    const catalog = await loadCatalog();
    mark('catalog', phase);
    const added: GoSpendRow[] = [];
    const Database = loadBetterSqlite();
    phase = performance.now();
    if (Database) {
      for (const dbPath of dbPaths()) {
        try { if (!fs.existsSync(dbPath)) continue; } catch { continue; }
        let database: any = null;
        try {
          database = new Database(dbPath, { readonly: true, timeout: 2500 });
          const hasV2 = !!database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='session_message'").get();
          const table = hasV2 ? 'session_message' : 'message';
          added.push(...await scanDb(dbPath, database, table, catalog.models, cache, since));
        } catch { /* a locked/absent DB must not hide the others */ }
        finally { try { database?.close(); } catch { /* gone */ } }
      }
    }
    mark('db scan', phase);
    phase = performance.now();
    added.push(...await scanJsonl(catalog.models, cache, since));
    mark('jsonl scan', phase);
    // No new spend: keep the compact graph fresh without re-merging and
    // rewriting the 12 MB row cache or re-aggregating three plans. The
    // anchored chart only needs a new timestamp; the numbers did not change.
    if (added.length === 0 && cache.rows.length > 0 && readLedgerUsage('go-plus')) {
      touchLedgerUsageCache();
      mark('no new rows', phase);
      return;
    }
    phase = performance.now();
    cache.rows = mergeRows(cache.rows, added);
    mark('merge', phase);
    phase = performance.now();
    cache.generatedAt = new Date().toISOString();
    cache.catalogSource = catalog.source;
    cache.catalogModels = catalog.models.size;
    writeAtomic(ledgerFile(), cache);
    mark('write ledger', phase);
    phase = performance.now();

    const usage: LedgerUsageCache = {
      version: CACHE_VERSION,
      generatedAt: cache.generatedAt,
      ledgerRows: cache.rows.length,
      catalogSource: cache.catalogSource,
      catalogModels: cache.catalogModels,
      since,
      plans: {},
    };
    for (const plan of ['go', 'go-plus', 'go-teams'] as GoPlan[]) {
      const started = performance.now();
      usage.plans[plan] = aggregate(cache.rows, plan, now, readGoPlanStart(now));
      mark(`aggregate ${plan}`, started);
      await tick();
    }
    writeLedgerUsageCache(usage);
    mark('write usage', phase);
  } finally {
    releaseLock();
  }
}

let inflight: Promise<void> | null = null;
let lastAttempt = 0;

/**
 * Fire-and-forget refresh. The route calls this and answers from the compact
 * cache immediately; health never waits for it.
 */
export function ensureLedgerRefresh(maxAgeMs = COMPACT_TTL_MS): void {
  if (inflight) return;
  // v0.1.14 — a background attribution refresh must not compete with a
  // swapping host or an active hop. The last compact cache stays authoritative.
  if (isMemoryPressure()) return;
  const age = readLedgerCacheAgeMs();
  if (age != null && age >= 0 && age < maxAgeMs) return;
  if (Date.now() - lastAttempt < 5_000) return;
  lastAttempt = Date.now();
  // Defer the first synchronous stretch until after the request (and its
  // response) has had a turn. The scan itself yields between 40-row slices.
  inflight = new Promise<void>((resolve) => {
    setImmediate(() => {
      refreshLedger(false)
        .catch(() => { /* keep the last good cache */ })
        .finally(() => { inflight = null; resolve(); });
    });
  });
}
