/**
 * benchmark-engine.ts — v0.1.58: pure benchmark aggregation for history import.
 *
 * Keeps two denominators separate and never mixes them:
 *   - EVENT metrics: hop telemetry rows (`.olympus-hop-telemetry.jsonl`);
 *   - CAMPAIGN metrics: project walk state snapshots (`.olympus-hop-state.json`).
 * Every import carries a source fingerprint (SHA-256 of the sorted source
 * hashes) and explicit token coverage. Spend stays null unless measured
 * evidence exists; nothing here invents money or quota numbers.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { createHash } from 'node:crypto';

export const BENCHMARK_IMPORT_SCHEMA = 'olympus.benchmark-import/1';

export interface HopHistoryInput {
  schema?: string;
  sourceSha256?: string;
  events: number;
  completed: number;
  parked: number;
  projectHopPairs?: number;
  withTokens: number;
  tokensIn: number;
  tokensOut: number;
  goEvents?: number;
  openaiEvents?: number;
  invalidRows: number;
  durationCount?: number;
  p50Ms?: number | null;
  p95Ms?: number | null;
  measured?: { projects?: number; files?: number; first?: string | null; last?: string | null };
}

export interface CampaignStateInput {
  slug: string;
  stateSha256?: string;
  completed?: unknown[];
  parked?: unknown;
  inFlight?: unknown[];
}

export interface EventMetrics {
  unit: 'event';
  events: number;
  completed: number;
  parked: number;
  completionRate: number | null;
  tokensIn: number;
  tokensOut: number;
  tokensTotal: number;
  tokenCoveragePct: number | null;
  goEvents: number;
  openaiEvents: number;
  invalidRows: number;
  durationCount: number;
  p50Ms: number | null;
  p95Ms: number | null;
  projects: number;
  files: number;
  first: string | null;
  last: string | null;
}

export interface CampaignMetrics {
  unit: 'campaign';
  campaigns: number;
  completedHops: number;
  inFlightHops: number;
  parkedCampaigns: number;
  averageCompletedHops: number | null;
}

export interface BenchmarkImport {
  schema: typeof BENCHMARK_IMPORT_SCHEMA;
  sourceFingerprint: string;
  eventMetrics: EventMetrics;
  campaignMetrics: CampaignMetrics;
  tokenCoveragePct: number | null;
  spendUsd: null;
  tags: string[];
  status: 'historical-candidate';
  caveats: string[];
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** SHA-256 over sorted `name:sha256(content)` pairs (order-independent). */
export function fingerprintSources(sources: ReadonlyArray<{ name: string; content: string }>): string {
  const rows = sources
    .map((s) => `${String(s.name)}:${sha256(String(s.content))}`)
    .sort();
  return sha256(rows.join('\n'));
}

export function eventMetricsFromHistory(history: HopHistoryInput): EventMetrics {
  const events = Math.max(0, Number(history?.events) || 0);
  const completed = Math.max(0, Number(history?.completed) || 0);
  const parked = Math.max(0, Number(history?.parked) || 0);
  const withTokens = Math.max(0, Number(history?.withTokens) || 0);
  const tokensIn = Math.max(0, Number(history?.tokensIn) || 0);
  const tokensOut = Math.max(0, Number(history?.tokensOut) || 0);
  const durationCount = Math.max(0, Number(history?.durationCount) || 0);
  return {
    unit: 'event',
    events,
    completed,
    parked,
    completionRate: events > 0 ? completed / events : null,
    tokensIn,
    tokensOut,
    tokensTotal: tokensIn + tokensOut,
    tokenCoveragePct: events > 0 ? (withTokens / events) * 100 : null,
    goEvents: Math.max(0, Number(history?.goEvents) || 0),
    openaiEvents: Math.max(0, Number(history?.openaiEvents) || 0),
    invalidRows: Math.max(0, Number(history?.invalidRows) || 0),
    durationCount,
    p50Ms: typeof history?.p50Ms === 'number' ? history.p50Ms : null,
    p95Ms: typeof history?.p95Ms === 'number' ? history.p95Ms : null,
    projects: Math.max(0, Number(history?.measured?.projects) || 0),
    files: Math.max(0, Number(history?.measured?.files) || 0),
    first: history?.measured?.first ?? null,
    last: history?.measured?.last ?? null,
  };
}

export function campaignMetricsFromStates(states: ReadonlyArray<CampaignStateInput>): CampaignMetrics {
  let completedHops = 0;
  let inFlightHops = 0;
  let parkedCampaigns = 0;
  for (const state of states) {
    completedHops += Array.isArray(state.completed) ? state.completed.length : 0;
    inFlightHops += Array.isArray(state.inFlight) ? state.inFlight.length : 0;
    if (state.parked !== null && state.parked !== undefined) parkedCampaigns += 1;
  }
  const campaigns = states.length;
  return {
    unit: 'campaign',
    campaigns,
    completedHops,
    inFlightHops,
    parkedCampaigns,
    averageCompletedHops: campaigns > 0 ? completedHops / campaigns : null,
  };
}

export function buildBenchmarkImport(input: {
  history: HopHistoryInput;
  states?: ReadonlyArray<CampaignStateInput>;
  sources?: ReadonlyArray<{ name: string; content: string }>;
}): BenchmarkImport {
  const eventMetrics = eventMetricsFromHistory(input.history);
  const campaignMetrics = campaignMetricsFromStates(input.states || []);
  const sourceFingerprint = fingerprintSources(input.sources || [
    { name: 'hop-history', content: JSON.stringify({ sourceSha256: input.history.sourceSha256 || '', ...input.history }) },
    ...(input.states || []).map((s) => ({ name: `state:${s.slug}`, content: JSON.stringify(s) })),
  ]);
  return {
    schema: BENCHMARK_IMPORT_SCHEMA,
    sourceFingerprint,
    eventMetrics,
    campaignMetrics,
    tokenCoveragePct: eventMetrics.tokenCoveragePct,
    spendUsd: null,
    tags: ['MEASURED', 'SOURCE'],
    status: 'historical-candidate',
    caveats: [
      'Event metrics count hop telemetry rows; campaign metrics count project walk-state snapshots. They are separate denominators and are never summed.',
      'Token coverage is withTokens / events; missing token rows stay unknown, never zero.',
      'spendUsd is null: no measured invoice evidence is imported by this engine.',
    ],
  };
}
