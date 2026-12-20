/**
 * callimachus-2026.ts — v0.1.90: Callimachus composite score, daily discovery,
 * post-canary quick-circuits, benchmark intake and price ledger (pure).
 *
 *   - compositeScore: one 0..100 score combining quality (50%), cost (20%),
 *     latency (15%) and success rate (15%).
 *   - dailyDiscovery: deterministic one-per-day pick from the candidate pool
 *     seeded by the UTC date; discoveries stay quarantined until approved.
 *   - quickCircuitAfterCanary: a quick circuit only opens after the canary
 *     passed AND evidence reaches the sample/confidence floors.
 *   - normalizeBenchmarkRow: validates opt-in benchmark rows (provenance,
 *     measured tag, no secrets) before intake.
 *   - price ledger: normalize and compare per-1M-token prices with provenance,
 *     checkedAt, confidence and expiry; stale entries are flagged.
 *
 * Pure module — no I/O.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

export const CALLIMACHUS_2026_SCHEMA = 'olympus.callimachus-2026/1';

export interface CompositeInput {
  quality: number;   // 0..1
  costUsd: number;   // per slice/request
  latencyMs: number;
  successRate: number; // 0..1
  costCeilingUsd?: number;
  latencyCeilingMs?: number;
}

export interface CompositeResult {
  score: number; // 0..100
  parts: { quality: number; cost: number; latency: number; success: number };
  band: 'excellent' | 'good' | 'fair' | 'poor';
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));
}

export function compositeScore(input: CompositeInput): CompositeResult {
  const quality = clamp01(input.quality);
  const success = clamp01(input.successRate);
  const costCeiling = Math.max(0.000001, Number(input.costCeilingUsd ?? 0.05));
  const latencyCeiling = Math.max(1, Number(input.latencyCeilingMs ?? 30_000));
  const cost = 1 - clamp01(Math.max(0, Number(input.costUsd) || 0) / costCeiling);
  const latency = 1 - clamp01(Math.max(0, Number(input.latencyMs) || 0) / latencyCeiling);
  const raw = quality * 0.5 + cost * 0.2 + latency * 0.15 + success * 0.15;
  const score = Math.round(raw * 1000) / 10;
  const band = score >= 85 ? 'excellent' : score >= 70 ? 'good' : score >= 50 ? 'fair' : 'poor';
  return {
    score,
    parts: { quality: Math.round(quality * 100), cost: Math.round(cost * 100), latency: Math.round(latency * 100), success: Math.round(success * 100) },
    band,
  };
}

export interface DiscoveryCandidate {
  id: string;
  title: string;
  category?: string;
  score?: number;
  source?: string;
}

export interface DailyDiscovery {
  date: string;       // YYYY-MM-DD (UTC)
  seed: number;
  pick: DiscoveryCandidate;
  quarantined: true;
  approved: false;
  alternatives: string[];
}

function utcDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}

function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic daily discovery: same date + pool => same pick. */
export function dailyDiscovery(candidates: DiscoveryCandidate[], now = new Date()): DailyDiscovery | null {
  const pool = (candidates || []).filter((c) => c && typeof c.id === 'string' && typeof c.title === 'string');
  if (pool.length === 0) return null;
  const date = utcDate(now);
  const sorted = [...pool].sort((a, b) => a.id.localeCompare(b.id));
  const seed = hashString(`${date}:${sorted.map((c) => c.id).join('|')}`);
  const pick = sorted[seed % sorted.length];
  return {
    date,
    seed,
    pick,
    quarantined: true,
    approved: false,
    alternatives: sorted.filter((c) => c.id !== pick.id).map((c) => c.id),
  };
}

export interface QuickCircuitInput {
  canaryStatus: 'pending' | 'passed' | 'failed' | 'shadow';
  samples: number;
  confidence: number; // 0..1
}

export interface QuickCircuitVerdict {
  allowed: boolean;
  reason: string;
  floor: { samples: number; confidence: number };
}

export const QUICK_CIRCUIT_FLOORS = { samples: 5, confidence: 0.85 };

/** Post-canary quick-circuits: only after canary passed and evidence is solid. */
export function quickCircuitAfterCanary(input: QuickCircuitInput): QuickCircuitVerdict {
  const floor = { ...QUICK_CIRCUIT_FLOORS };
  if (input?.canaryStatus !== 'passed') return { allowed: false, reason: `canary status is ${input?.canaryStatus ?? 'unknown'} — quick circuits need a passed canary`, floor };
  if ((Number(input.samples) || 0) < floor.samples) return { allowed: false, reason: `only ${Number(input.samples) || 0} sample(s); need at least ${floor.samples}`, floor };
  if ((Number(input.confidence) || 0) < floor.confidence) return { allowed: false, reason: `confidence ${(Number(input.confidence) || 0).toFixed(2)} below ${floor.confidence}`, floor };
  return { allowed: true, reason: 'canary passed and evidence clears the floors', floor };
}

export interface BenchmarkRowInput {
  project?: string;
  god?: string;
  model?: string;
  outcome?: string;
  durationMs?: number;
  tokens?: number;
  provenance?: string;
  tag?: string;
  ts?: string;
}

export interface BenchmarkRow {
  project: string;
  god: string;
  model: string;
  outcome: 'pass' | 'fail' | 'parked';
  durationMs: number;
  tokens: number;
  provenance: string;
  tag: 'MEASURED';
  ts: string;
}

export interface IntakeResult<T> {
  ok: boolean;
  row?: T;
  problems: string[];
}

/** Validate an opt-in benchmark row before intake. */
export function normalizeBenchmarkRow(input: BenchmarkRowInput): IntakeResult<BenchmarkRow> {
  const problems: string[] = [];
  const outcome = String(input?.outcome || '').toLowerCase();
  if (!['pass', 'fail', 'parked'].includes(outcome)) problems.push('outcome must be pass | fail | parked');
  if (!String(input?.god || '').trim()) problems.push('god is required');
  if (!String(input?.model || '').trim()) problems.push('model is required');
  if (!/^https?:\/\//.test(String(input?.provenance || ''))) problems.push('provenance must be an http(s) URL');
  if (input?.tag && input.tag !== 'MEASURED') problems.push('benchmark rows must carry the MEASURED tag');
  const durationMs = Number(input?.durationMs);
  const tokens = Number(input?.tokens);
  if (!Number.isFinite(durationMs) || durationMs < 0) problems.push('durationMs must be >= 0');
  if (!Number.isFinite(tokens) || tokens < 0) problems.push('tokens must be >= 0');
  if (problems.length) return { ok: false, problems };
  return {
    ok: true,
    problems: [],
    row: {
      project: String(input?.project || 'global').slice(0, 80),
      god: String(input.god).slice(0, 40),
      model: String(input.model).slice(0, 120),
      outcome: outcome as BenchmarkRow['outcome'],
      durationMs,
      tokens,
      provenance: String(input.provenance),
      tag: 'MEASURED',
      ts: input?.ts && Number.isFinite(Date.parse(input.ts)) ? new Date(input.ts).toISOString() : new Date().toISOString(),
    },
  };
}

export interface PriceEntryInput {
  provider: string;
  model: string;
  inputPerMUsd: number;
  outputPerMUsd: number;
  provenance: string;
  checkedAt: string;
  confidence?: 'FONTE' | 'MEASURED' | 'SOURCE' | 'VOLATILE';
  ttlDays?: number;
}

export interface PriceEntry {
  provider: string;
  model: string;
  inputPerMUsd: number;
  outputPerMUsd: number;
  provenance: string;
  checkedAt: string;
  confidence: 'FONTE' | 'MEASURED' | 'SOURCE' | 'VOLATILE';
  ttlDays: number;
}

export function normalizePriceEntry(input: PriceEntryInput, now = Date.now()): IntakeResult<PriceEntry> {
  const problems: string[] = [];
  if (!String(input?.provider || '').trim()) problems.push('provider is required');
  if (!String(input?.model || '').trim()) problems.push('model is required');
  if (!Number.isFinite(input?.inputPerMUsd) || input.inputPerMUsd < 0) problems.push('inputPerMUsd must be >= 0');
  if (!Number.isFinite(input?.outputPerMUsd) || input.outputPerMUsd < 0) problems.push('outputPerMUsd must be >= 0');
  if (!/^https?:\/\//.test(String(input?.provenance || ''))) problems.push('provenance must be an http(s) URL');
  const checked = Date.parse(String(input?.checkedAt || ''));
  if (!Number.isFinite(checked)) problems.push('checkedAt must be an ISO timestamp');
  if (Number.isFinite(checked) && checked > now + 60_000) problems.push('checkedAt cannot be in the future');
  const conf = input?.confidence ?? 'SOURCE';
  if (!['FONTE', 'MEASURED', 'SOURCE', 'VOLATILE'].includes(conf)) problems.push('confidence must be FONTE | MEASURED | SOURCE | VOLATILE');
  const ttl = Number(input?.ttlDays ?? 7);
  if (!Number.isFinite(ttl) || ttl <= 0) problems.push('ttlDays must be > 0');
  if (problems.length) return { ok: false, problems };
  return {
    ok: true,
    problems: [],
    row: {
      provider: String(input.provider).trim().slice(0, 60),
      model: String(input.model).trim().slice(0, 120),
      inputPerMUsd: input.inputPerMUsd,
      outputPerMUsd: input.outputPerMUsd,
      provenance: String(input.provenance),
      checkedAt: new Date(checked).toISOString(),
      confidence: conf as PriceEntry['confidence'],
      ttlDays: ttl,
    },
  };
}

export interface PriceLedgerRow extends PriceEntry {
  stale: boolean;
  costPer1MBlendedUsd: number;
}

/** Compare/flag a price ledger: blended 3:1 input:output price + stale flag. */
export function priceLedgerRow(entry: PriceEntry, now = Date.now()): PriceLedgerRow {
  const ageDays = Math.max(0, (now - Date.parse(entry.checkedAt)) / 86_400_000);
  return {
    ...entry,
    stale: ageDays > entry.ttlDays,
    costPer1MBlendedUsd: Math.round((entry.inputPerMUsd * 0.75 + entry.outputPerMUsd * 0.25) * 1000) / 1000,
  };
}

export function sortPriceLedger(entries: PriceEntry[], now = Date.now()): PriceLedgerRow[] {
  return entries.map((e) => priceLedgerRow(e, now)).sort((a, b) => Number(a.stale) - Number(b.stale) || a.costPer1MBlendedUsd - b.costPer1MBlendedUsd);
}

export function callimachus2026Config() {
  return {
    schema: CALLIMACHUS_2026_SCHEMA,
    compositeWeights: { quality: 0.5, cost: 0.2, latency: 0.15, success: 0.15 },
    quickCircuitFloors: { ...QUICK_CIRCUIT_FLOORS },
    discovery: 'one deterministic pick per UTC day, quarantined until approved',
    benchmarkIntake: 'opt-in rows with provenance URL and MEASURED tag',
    priceLedger: 'per-1M-token prices with provenance, checkedAt, confidence and TTL; stale entries flagged',
  };
}
