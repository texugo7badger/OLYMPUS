/**
 * lap-odometer.ts — v0.1.51: P1-2 per-lap / per-hop odometer.
 *
 * Pure core `computeLapOdometer` (no fs, network, Date.now() or Math.random())
 * plus a read-only server reader `readLapOdometer(laneRoot)`.
 *
 * Honesty rules:
 *   - the cycle window is [first hop start, last hop settle]; total spend is
 *     the sum of ledger `spend_estimated_usd` rows inside that window, tagged
 *     MEASURED (USD canonical);
 *   - per-hop cost is an ALLOCATION by token share and is tagged DESIGN-MATH,
 *     never MEASURED; hops without token counts have allocatedSpendUsd=null;
 *   - if there is no telemetry, there is no cycle: spendUsd is null, never a
 *     fabricated $0;
 *   - ledger rows outside the window are ignored; decisions are counted only
 *     inside the window;
 *   - telemetry fields like reasoning / outputTail / prompts never leave the
 *     reader (only hop/god/lane/status/tokens/duration/retries/errorClass).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { readLaneFile } from './project-lane';
import path from 'node:path';
import { readLedgerRows } from './cost-caps';
import { readDecisionLedger } from './decision-ledger';

export const ODOMETER_SCHEMA = 'olympus-odometer/1';

export interface OdometerTelemetryRow {
  ts: string;
  hop: string;
  god?: string;
  lane?: string;
  tokensIn?: number | null;
  tokensOut?: number | null;
  durationMs?: number;
  status?: string;
  retriesAbsorbed?: number;
  errorClass?: string | null;
}

export interface OdometerCostRow {
  ts: string;
  model?: string;
  spend_estimated_usd?: number;
  input_tokens?: number;
  output_tokens?: number;
}

export interface OdometerDecisionRow {
  ts: string;
  kind?: string;
  blocked?: boolean;
  chosen?: string | null;
}

export interface LapOdometerInput {
  lane?: string | null;
  generation?: number | null;
  telemetry: OdometerTelemetryRow[];
  costRows?: OdometerCostRow[];
  decisions?: OdometerDecisionRow[];
  now?: number;
  /** Optional tolerance around the cycle window (ms). Default 0. */
  graceMs?: number;
}

export type OdometerTag = 'MEASURED' | 'DESIGN-MATH' | 'NONE';

export interface OdometerHop {
  hop: string;
  god: string | null;
  lane: string | null;
  status: string;
  kind: 'completed' | 'parked' | 'failed';
  settledAt: string;
  startMs: number;
  durationMs: number;
  tokensIn: number | null;
  tokensOut: number | null;
  tokens: number | null;
  tokensTag: OdometerTag;
  retriesAbsorbed: number;
  sharePct: number | null;
  allocatedSpendUsd: number | null;
  allocatedSpendTag: 'DESIGN-MATH' | null;
  errorClass: string | null;
}

export interface LapOdometer {
  schema: typeof ODOMETER_SCHEMA;
  lane: string | null;
  generation: number | null;
  generatedAt: string;
  cycle: { startMs: number; endMs: number; start: string; end: string } | null;
  totals: {
    hops: number;
    completed: number;
    parked: number;
    failed: number;
    retriesAbsorbed: number;
    durationMs: number;
    tokensIn: number;
    tokensOut: number;
    totalTokens: number;
    tokensTag: OdometerTag;
    spendUsd: number | null;
    costTag: OdometerTag;
    costWindowRows: number;
    decisions: number;
    blockedDecisions: number;
  };
  hops: OdometerHop[];
  unallocatedSpendUsd: number | null;
  unallocatedSpendTag: 'DESIGN-MATH' | null;
  decisions: { count: number; blocked: number };
  evidenceTags: OdometerTag[];
}

function finiteNonNeg(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function roundUsd(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

function roundPct(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

function decisionList(rows: OdometerDecisionRow[] | undefined): Array<{ ts: number; blocked: boolean }> {
  const out: Array<{ ts: number; blocked: boolean }> = [];
  for (const row of rows ?? []) {
    const ts = Date.parse(String(row?.ts ?? ''));
    if (!Number.isFinite(ts)) continue;
    out.push({ ts, blocked: row?.blocked === true });
  }
  return out;
}

/** Pure cycle odometer. Same inputs ⇒ same output (clock injected via `now`). */
export function computeLapOdometer(input: LapOdometerInput): LapOdometer {
  const now = typeof input.now === 'number' && Number.isFinite(input.now) ? input.now : 0;
  const graceMs = Math.max(0, finiteNonNeg(input.graceMs) ?? 0);
  const normalized = (Array.isArray(input.telemetry) ? input.telemetry : [])
    .map((row) => {
      const tsMs = Date.parse(String(row?.ts ?? ''));
      if (!Number.isFinite(tsMs)) return null;
      const durationMs = finiteNonNeg(row?.durationMs) ?? 0;
      return { row, tsMs, startMs: tsMs - durationMs, durationMs };
    })
    .filter((x): x is { row: OdometerTelemetryRow; tsMs: number; startMs: number; durationMs: number } => Boolean(x))
    .sort((a, b) => a.tsMs - b.tsMs);

  const base: LapOdometer = {
    schema: ODOMETER_SCHEMA,
    lane: input.lane ?? null,
    generation: typeof input.generation === 'number' && Number.isFinite(input.generation) ? input.generation : null,
    generatedAt: new Date(now).toISOString(),
    cycle: null,
    totals: {
      hops: 0, completed: 0, parked: 0, failed: 0, retriesAbsorbed: 0, durationMs: 0,
      tokensIn: 0, tokensOut: 0, totalTokens: 0, tokensTag: 'NONE',
      spendUsd: null, costTag: 'NONE', costWindowRows: 0, decisions: 0, blockedDecisions: 0,
    },
    hops: [],
    unallocatedSpendUsd: null,
    unallocatedSpendTag: null,
    decisions: { count: 0, blocked: 0 },
    evidenceTags: [],
  };
  if (normalized.length === 0) return base;

  const startMs = Math.min(...normalized.map((x) => x.startMs));
  const endMs = Math.max(...normalized.map((x) => x.tsMs));
  const windowStart = startMs - graceMs;
  const windowEnd = endMs + graceMs;

  let spendUsd = 0;
  let costWindowRows = 0;
  for (const row of input.costRows ?? []) {
    const ts = Date.parse(String(row?.ts ?? ''));
    if (!Number.isFinite(ts) || ts < windowStart || ts > windowEnd) continue;
    const usd = finiteNonNeg(row?.spend_estimated_usd);
    if (usd === null) continue;
    spendUsd += usd;
    costWindowRows += 1;
  }
  spendUsd = roundUsd(spendUsd);

  const hopsWithTokens: Array<{ hop: OdometerHop; tokens: number | null }> = [];
  let totalTokens = 0;
  let anyTokens = false;
  let tokensIn = 0;
  let tokensOut = 0;
  let durationSum = 0;
  let retries = 0;
  let completed = 0;
  let parked = 0;
  let failed = 0;

  for (const item of normalized) {
    const row = item.row;
    const status = String(row.status ?? 'unknown');
    const kind: OdometerHop['kind'] = status.startsWith('completed') ? 'completed' : status.startsWith('parked') ? 'parked' : 'failed';
    if (kind === 'completed') completed += 1;
    else if (kind === 'parked') parked += 1;
    else failed += 1;
    const tIn = finiteNonNeg(row.tokensIn);
    const tOut = finiteNonNeg(row.tokensOut);
    const tokens = tIn !== null || tOut !== null ? (tIn ?? 0) + (tOut ?? 0) : null;
    if (tokens !== null) {
      anyTokens = true;
      totalTokens += tokens;
      tokensIn += tIn ?? 0;
      tokensOut += tOut ?? 0;
    }
    durationSum += item.durationMs;
    retries += finiteNonNeg(row.retriesAbsorbed) ?? 0;
    const hop: OdometerHop = {
      hop: String(row.hop ?? ''),
      god: row.god ?? null,
      lane: row.lane ?? null,
      status,
      kind,
      settledAt: new Date(item.tsMs).toISOString(),
      startMs: item.startMs,
      durationMs: item.durationMs,
      tokensIn: tIn,
      tokensOut: tOut,
      tokens,
      tokensTag: tokens !== null ? 'MEASURED' : 'NONE',
      retriesAbsorbed: finiteNonNeg(row.retriesAbsorbed) ?? 0,
      sharePct: null,
      allocatedSpendUsd: null,
      allocatedSpendTag: null,
      errorClass: row.errorClass ?? null,
    };
    hopsWithTokens.push({ hop, tokens });
  }

  // Round cumulative boundaries, never individual shares. The final
  // boundary is exactly the measured integer micro-USD total.
  const micros = Math.round(spendUsd * 1e6);
  let allocated = 0;
  let cumulative = 0;
  for (const { hop, tokens } of hopsWithTokens) {
    if (tokens !== null && totalTokens > 0) {
      const share = tokens / totalTokens;
      hop.sharePct = roundPct(share * 100);
      if (!costWindowRows) continue;
      cumulative += tokens;
      const boundary = Math.round(micros * (cumulative / totalTokens));
      hop.allocatedSpendUsd = (boundary - allocated) / 1e6;
      hop.allocatedSpendTag = 'DESIGN-MATH';
      allocated = boundary;
    }
  }
  const unallocated = costWindowRows ? (micros - allocated) / 1e6 : null;

  const decisionTimes = decisionList(input.decisions).filter((d) => d.ts >= windowStart && d.ts <= windowEnd);
  const blockedDecisions = decisionTimes.filter((d) => d.blocked).length;

  const evidenceTags: OdometerTag[] = ['MEASURED'];
  if (anyTokens) evidenceTags.push('DESIGN-MATH');

  return {
    schema: ODOMETER_SCHEMA,
    lane: input.lane ?? null,
    generation: base.generation,
    generatedAt: base.generatedAt,
    cycle: {
      startMs,
      endMs,
      start: new Date(startMs).toISOString(),
      end: new Date(endMs).toISOString(),
    },
    totals: {
      hops: normalized.length,
      completed,
      parked,
      failed,
      retriesAbsorbed: retries,
      durationMs: durationSum,
      tokensIn,
      tokensOut,
      totalTokens,
      tokensTag: anyTokens ? 'MEASURED' : 'NONE',
      spendUsd: costWindowRows ? spendUsd : null,
      costTag: costWindowRows ? 'MEASURED' : 'NONE',
      costWindowRows,
      decisions: decisionTimes.length,
      blockedDecisions,
    },
    hops: hopsWithTokens.map((x) => x.hop),
    unallocatedSpendUsd: unallocated,
    unallocatedSpendTag: costWindowRows ? 'DESIGN-MATH' : null,
    decisions: { count: decisionTimes.length, blocked: blockedDecisions },
    evidenceTags,
  };
}

export interface ReadLapOdometerOptions {
  home?: string;
  now?: number;
  graceMs?: number;
}

/** Read-only server reader for one lane. Never exposes prompts/reasoning. */
export function readLapOdometer(laneRoot: string, opts: ReadLapOdometerOptions = {}): LapOdometer {
  const telemetry: OdometerTelemetryRow[] = [];
  try {
    const raw = readLaneFile(laneRoot, '.olympus-hop-telemetry.jsonl');
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      try {
        const r = JSON.parse(line);
        if (!r || typeof r !== 'object') continue;
        telemetry.push({
          ts: String(r.ts ?? ''),
          hop: String(r.hop ?? ''),
          god: typeof r.god === 'string' ? r.god : undefined,
          lane: typeof r.lane === 'string' ? r.lane : undefined,
          tokensIn: typeof r.tokensIn === 'number' ? r.tokensIn : null,
          tokensOut: typeof r.tokensOut === 'number' ? r.tokensOut : null,
          durationMs: typeof r.durationMs === 'number' ? r.durationMs : 0,
          status: typeof r.status === 'string' ? r.status : 'unknown',
          retriesAbsorbed: typeof r.retriesAbsorbed === 'number' ? r.retriesAbsorbed : 0,
          errorClass: typeof r.errorClass === 'string' ? r.errorClass.slice(0, 120) : null,
        });
      } catch { /* torn line ignored */ }
    }
  } catch { /* no telemetry yet */ }

  let generation: number | null = null;
  try {
    const state = JSON.parse(readLaneFile(laneRoot, '.olympus-hop-state.json'));
    if (typeof state?.generation === 'number' && Number.isFinite(state.generation)) generation = state.generation;
  } catch { /* no state */ }

  const costRows: OdometerCostRow[] = readLedgerRows(opts.home).map((r) => ({
    ts: String(r.ts ?? ''),
    model: r.model,
    spend_estimated_usd: r.spend_estimated_usd,
    input_tokens: r.input_tokens,
    output_tokens: r.output_tokens,
  }));
  let decisions: OdometerDecisionRow[] = [];
  try {
    decisions = readDecisionLedger({ home: opts.home, limit: 1000 }).entries.map((e) => ({
      ts: e.ts, kind: e.kind, blocked: e.blocked, chosen: e.chosen,
    }));
  } catch { /* ledger unavailable */ }

  return computeLapOdometer({
    lane: path.basename(laneRoot),
    generation,
    telemetry,
    costRows,
    decisions,
    now: opts.now ?? Date.now(),
    graceMs: opts.graceMs,
  });
}
