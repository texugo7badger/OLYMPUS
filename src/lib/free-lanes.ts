/**
 * free-lanes.ts — v0.1.58: pure evaluation of the Study S10 free-lane radar
 * seed (`data/free-lanes.json`, schema `free-lanes@1`).
 *
 * Read-only policy layer: no routing change in v0.1.58. Free lanes are
 * write/QA/eco writers only; judgment is never allowed on a free lane.
 * Expired or stale entries are unknown (not selectable); training unknown is
 * treated as YES; secret data never uses a free lane; internal data only uses
 * training=no lanes; public data may use training lanes with a visible
 * warning. Cloudflare Workers AI is a Tier-A lane (10,000 neurons/day
 * included, resets 00:00 UTC; on Workers Paid, overage bills at $0.011/1k
 * with no provider hard stop — OLYMPUS enforces a local daily budget and
 * fails closed; cache-aware).
 *
 * Pure module (no fs/network/clock/entropy). License: AGPL-3.0-or-later.
 */
export const FREE_LANES_SCHEMA = 'free-lanes@1';
export const FREE_LANE_MAX_AGE_MS = 7 * 86_400_000;

export type FreeLaneTraining = 'yes' | 'no' | 'unknown';
export type FreeLaneDataClass = 'public' | 'internal' | 'secret';
export type FreeLaneConfidence = 'FONTE' | 'VOLATILE' | 'MEASURED' | 'SOURCE';
export type FreeLaneTier = 'A' | 'B' | 'watchlist';
export type FreeLaneRole = 'write' | 'qa' | 'vision' | 'assist' | 'judge-assist';

export interface FreeLaneQuota {
  unit: string;
  day?: number;
  dayWithCredits?: number;
  reset?: string;
  state: 'confirmed' | 'estimated' | 'unknown';
  source: string;
}

export interface FreeLaneEntry {
  id: string;
  provider: string;
  lane: string;
  baseURL: string;
  auth: 'api_key' | 'oauth' | 'none';
  env: string[];
  roles: FreeLaneRole[];
  judgmentAllowed: false;
  quota: FreeLaneQuota;
  training: FreeLaneTraining;
  dataClassMax: 'public' | 'internal';
  jurisdiction: string;
  tos: string;
  provenance: string;
  checkedAt: string;
  expiresAt: string;
  confidence: FreeLaneConfidence;
  probe: { models: boolean; completion1tok: boolean; lastGreen: string | null };
  breaker: { failStreak: number; cooldownUntil: string | null };
  canary: { status: 'pending' | 'passed' | 'failed' | 'shadow'; gateGreenRate: number | null; baselineDelta: number | null };
  escapeHatch: string;
  tier: FreeLaneTier;
  notes: string;
}

export interface FreeLanesDocument {
  schema: typeof FREE_LANES_SCHEMA;
  checkedAtGlobal: string;
  notice: string;
  lanes: FreeLaneEntry[];
}

export interface FreeLaneAssessment {
  id: string;
  usable: boolean;
  reason: string;
  training: 'yes' | 'no';
  trainingRaw: FreeLaneTraining;
  trainingWarning: string | null;
  judgmentAllowed: false;
  dataClass: FreeLaneDataClass;
  canary: FreeLaneEntry['canary']['status'];
  confidence: FreeLaneConfidence;
  tier: FreeLaneTier;
  ageMs: number | null;
}

const ID = /^[a-z0-9][a-z0-9._-]{0,79}$/;
const LANE = /^[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9][A-Za-z0-9._:+-]*)+$/;
const HTTPS = /^https:\/\/[^\s]+$/;
const ISO = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)?$/;
const ROLES = new Set<FreeLaneRole>(['write', 'qa', 'vision', 'assist', 'judge-assist']);
const TRAINING = new Set<FreeLaneTraining>(['yes', 'no', 'unknown']);
const CONFIDENCE = new Set<FreeLaneConfidence>(['FONTE', 'VOLATILE', 'MEASURED', 'SOURCE']);
const TIER = new Set<FreeLaneTier>(['A', 'B', 'watchlist']);
const QUOTA_STATE = new Set(['confirmed', 'estimated', 'unknown']);
const CANARY = new Set(['pending', 'passed', 'failed', 'shadow']);

function validIso(value: unknown): value is string {
  return typeof value === 'string' && ISO.test(value) && Number.isFinite(Date.parse(value));
}

export function validateFreeLanes(input: unknown): string[] {
  const problems: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return ['free lanes must be a JSON object'];
  const doc = input as Partial<FreeLanesDocument>;
  if (doc.schema !== FREE_LANES_SCHEMA) problems.push(`schema must be ${FREE_LANES_SCHEMA}`);
  if (!validIso(doc.checkedAtGlobal)) problems.push('checkedAtGlobal must be an ISO timestamp');
  if (typeof doc.notice !== 'string' || !doc.notice.trim()) problems.push('notice must explain the volatile free-lane policy');
  if (!Array.isArray(doc.lanes)) return [...problems, 'lanes must be an array'];
  if (doc.lanes.length === 0) problems.push('lanes must not be empty');
  if (doc.lanes.length > 200) problems.push('lanes must carry at most 200 entries');
  const ids = new Set<string>();
  const lanes = new Set<string>();
  for (const [index, raw] of doc.lanes.entries()) {
    const e = raw as Partial<FreeLaneEntry> | null;
    const where = `lane[${index}]`;
    if (!e || typeof e !== 'object' || Array.isArray(e)) { problems.push(`${where} must be an object`); continue; }
    if (typeof e.id !== 'string' || !ID.test(e.id)) problems.push(`${where}.id invalid`);
    else if (ids.has(e.id)) problems.push(`${where}.id duplicated`);
    else ids.add(e.id);
    if (typeof e.provider !== 'string' || !e.provider.trim()) problems.push(`${where}.provider required`);
    if (typeof e.lane !== 'string' || !LANE.test(e.lane)) problems.push(`${where}.lane invalid`);
    else if (lanes.has(e.lane)) problems.push(`${where}.lane duplicated`);
    else lanes.add(e.lane);
    if (typeof e.baseURL !== 'string' || !HTTPS.test(e.baseURL)) problems.push(`${where}.baseURL must be https`);
    if (!['api_key', 'oauth', 'none'].includes(String(e.auth))) problems.push(`${where}.auth invalid`);
    if (!Array.isArray(e.env) || e.env.some((v) => typeof v !== 'string' || !/^[A-Z][A-Z0-9_]*$/.test(v))) problems.push(`${where}.env invalid`);
    if (!Array.isArray(e.roles) || e.roles.length === 0 || e.roles.some((r) => !ROLES.has(r as FreeLaneRole))) problems.push(`${where}.roles invalid`);
    // Doctrine invariant: no free lane may ever judge.
    if (e.judgmentAllowed !== false) problems.push(`${where}.judgmentAllowed must be false (judgment is never free)`);
    const q = e.quota;
    if (!q || typeof q !== 'object' || typeof q.unit !== 'string' || !q.unit.trim() || !QUOTA_STATE.has(String(q.state)) || typeof q.source !== 'string' || !q.source.trim()) {
      problems.push(`${where}.quota invalid`);
    } else if (q.day !== undefined && (typeof q.day !== 'number' || !Number.isFinite(q.day) || q.day <= 0)) {
      problems.push(`${where}.quota.day invalid`);
    }
    if (!TRAINING.has(e.training as FreeLaneTraining)) problems.push(`${where}.training must be yes|no|unknown`);
    if (e.dataClassMax !== 'public' && e.dataClassMax !== 'internal') problems.push(`${where}.dataClassMax must be public|internal`);
    if (typeof e.jurisdiction !== 'string' || !e.jurisdiction.trim()) problems.push(`${where}.jurisdiction required`);
    if (typeof e.tos !== 'string' || !e.tos.trim()) problems.push(`${where}.tos required`);
    if (typeof e.provenance !== 'string' || !HTTPS.test(e.provenance)) problems.push(`${where}.provenance must be https`);
    if (!validIso(e.checkedAt)) problems.push(`${where}.checkedAt invalid`);
    if (!validIso(e.expiresAt)) problems.push(`${where}.expiresAt invalid`);
    if (validIso(e.checkedAt) && validIso(e.expiresAt) && Date.parse(e.expiresAt) <= Date.parse(e.checkedAt)) {
      problems.push(`${where}.expiresAt must be after checkedAt`);
    }
    if (!CONFIDENCE.has(e.confidence as FreeLaneConfidence)) problems.push(`${where}.confidence invalid`);
    if (!TIER.has(e.tier as FreeLaneTier)) problems.push(`${where}.tier invalid`);
    if (!e.probe || typeof e.probe.models !== 'boolean' || typeof e.probe.completion1tok !== 'boolean') problems.push(`${where}.probe invalid`);
    if (!e.breaker || typeof e.breaker.failStreak !== 'number' || !Number.isFinite(e.breaker.failStreak) || e.breaker.failStreak < 0) problems.push(`${where}.breaker invalid`);
    if (!e.canary || !CANARY.has(String(e.canary.status))) problems.push(`${where}.canary invalid`);
    if (typeof e.escapeHatch !== 'string' || !e.escapeHatch.trim()) problems.push(`${where}.escapeHatch required`);
    if (typeof e.notes !== 'string') problems.push(`${where}.notes required`);
  }
  return problems;
}

export function effectiveTraining(entry: Pick<FreeLaneEntry, 'training'>): 'yes' | 'no' {
  // Policy default: unknown → treat as YES (never leak by assuming no training).
  return entry.training === 'no' ? 'no' : 'yes';
}

export function trainingWarningFor(entry: FreeLaneEntry): string | null {
  if (effectiveTraining(entry) !== 'yes') return null;
  const raw = entry.training === 'unknown' ? 'unknown (treated as YES)' : 'yes';
  return `Data-training warning: ${entry.provider} lane ${entry.lane} training=${raw} — do not send private code, credentials or customer data. ${entry.jurisdiction}. Source: ${entry.provenance} (checked ${entry.checkedAt}, ${entry.confidence}).`;
}

export function assessFreeLane(entry: FreeLaneEntry, options: { now: number; dataClass?: FreeLaneDataClass }): FreeLaneAssessment {
  const now = options.now;
  const dataClass = options.dataClass ?? 'public';
  const checkedMs = Date.parse(entry.checkedAt);
  const expiresMs = Date.parse(entry.expiresAt);
  const ageMs = Number.isFinite(checkedMs) ? now - checkedMs : null;
  const training = effectiveTraining(entry);
  const base: Omit<FreeLaneAssessment, 'usable' | 'reason'> = {
    id: entry.id,
    training,
    trainingRaw: entry.training,
    trainingWarning: trainingWarningFor(entry),
    judgmentAllowed: false,
    dataClass,
    canary: entry.canary.status,
    confidence: entry.confidence,
    tier: entry.tier,
    ageMs,
  };
  const deny = (reason: string): FreeLaneAssessment => ({ ...base, usable: false, reason });
  if (!Number.isFinite(checkedMs) || !Number.isFinite(expiresMs)) return deny('lane-freshness-invalid');
  if (checkedMs > now) return deny('lane-not-yet-checked');
  if (now > expiresMs || (ageMs !== null && ageMs > FREE_LANE_MAX_AGE_MS)) return deny('lane-expired');
  if (entry.breaker.failStreak >= 3) return deny('lane-breaker-open');
  if (entry.canary.status === 'failed') return deny('lane-canary-failed');
  if (dataClass === 'secret') return deny('data-class-secret-blocked');
  if (dataClass === 'internal' && training !== 'no') return deny('training-blocked-for-internal');
  if (dataClass === 'internal' && entry.dataClassMax !== 'internal') return deny('data-class-max-public');
  return {
    ...base,
    usable: true,
    reason: training === 'yes' ? 'free-lane-fresh-with-training-warning' : 'free-lane-fresh',
  };
}

function scoreOf(entry: FreeLaneEntry): [number, number, number] {
  const gate = typeof entry.canary.gateGreenRate === 'number' ? entry.canary.gateGreenRate : -1;
  const headroom = typeof entry.quota.day === 'number' ? entry.quota.day : 0;
  const trainingFit = entry.training === 'no' ? 1 : 0;
  return [gate, headroom, trainingFit];
}

/** Deterministic rotation order: canary gate-green → quota headroom → training fit → id. */
export function selectFreeLanes(entries: readonly FreeLaneEntry[], options: { now: number; dataClass?: FreeLaneDataClass }): FreeLaneAssessment[] {
  return entries
    .map((entry) => ({ entry, assessment: assessFreeLane(entry, options) }))
    .filter(({ assessment }) => assessment.usable)
    .sort((a, b) => {
      const sa = scoreOf(a.entry);
      const sb = scoreOf(b.entry);
      for (let i = 0; i < sa.length; i++) if (sa[i] !== sb[i]) return sb[i] - sa[i];
      return a.entry.id.localeCompare(b.entry.id);
    })
    .map(({ assessment }) => assessment);
}

export function radarSummaryV2(entries: readonly FreeLaneEntry[], now: number): {
  total: number;
  usablePublic: number;
  usableInternal: number;
  expired: number;
  trainingYes: number;
  trainingUnknown: number;
  tiers: Record<string, number>;
  judgmentAllowed: number;
} {
  const assessments = entries.map((entry) => assessFreeLane(entry, { now, dataClass: 'public' }));
  const internal = entries.map((entry) => assessFreeLane(entry, { now, dataClass: 'internal' }));
  const tiers: Record<string, number> = {};
  for (const entry of entries) tiers[entry.tier] = (tiers[entry.tier] || 0) + 1;
  return {
    total: entries.length,
    usablePublic: assessments.filter((a) => a.usable).length,
    usableInternal: internal.filter((a) => a.usable).length,
    expired: assessments.filter((a) => a.reason === 'lane-expired').length,
    trainingYes: entries.filter((e) => effectiveTraining(e) === 'yes').length,
    trainingUnknown: entries.filter((e) => e.training === 'unknown').length,
    tiers,
    judgmentAllowed: entries.filter((e) => (e.judgmentAllowed as unknown) !== false).length,
  };
}

/** Pure probe plan (opt-in, never called from a walk). */
export function probePlan(entry: FreeLaneEntry): {
  optIn: true;
  allowedInWalks: false;
  modelsUrl: string | null;
  completionUrl: string;
  headers: string[];
  maxCompletionTokens: number | null;
} {
  const base = entry.baseURL.replace(/\/$/, '');
  const headers = entry.env.map((name) => name);
  return {
    optIn: true,
    allowedInWalks: false,
    modelsUrl: entry.probe.models ? `${base}/models` : null,
    completionUrl: `${base}/chat/completions`,
    headers,
    maxCompletionTokens: entry.provider === 'cerebras' ? 2048 : null,
  };
}
