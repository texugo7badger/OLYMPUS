/**
 * free-lanes-canary.ts — v0.1.64: Free-lanes canary R3, Build F (free),
 * opt-in free continuation and DEGRADAÇÃO blocks.
 *
 * Pure policy: no fs/network/clock. Free lanes are write/QA/eco writers only;
 * judgment is never free. The canary passes only with explicit consent, a
 * passing data-class gate, at least one sample and gate-green within 2pp of
 * the baseline. All-dead or failed lanes park — never fall back to paid.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
export const CANARY_SCHEMA = 'olympus.free-lanes-canary/1';
export const DEGRADATION_SCHEMA = 'olympus.degradation/1';
export const CANARY_BASELINE_TOLERANCE_PP = 2;

export type FreeDataClass = 'public' | 'internal' | 'secret';
export type FreeTraining = 'yes' | 'no' | 'unknown';

export interface CanaryConsent {
  granted: boolean;
  grantedAt?: string;
  scope?: 'free-canary' | 'free-continuation';
  revokedAt?: string;
}

export interface CanaryInput {
  optIn: boolean;
  consent: CanaryConsent;
  laneId: string;
  dataClass: FreeDataClass;
  training: FreeTraining;
  samples: number;
  gateGreenRate: number | null;
  baselineRate: number | null;
  killSwitch?: boolean;
  allLanesDead?: boolean;
}

export interface CanaryVerdict {
  schema: typeof CANARY_SCHEMA;
  status: 'passed' | 'failed' | 'pending' | 'blocked';
  laneId: string;
  consentOk: boolean;
  dataClassOk: boolean;
  gateGreenOk: boolean;
  deltaPp: number | null;
  trainingWarning: string | null;
  paidCalls: 0;
  next: 'continue-free' | 'park-never-paid';
  reason: string;
}

export interface DegradationBlock {
  schema: typeof DEGRADATION_SCHEMA;
  degraded: true;
  reason: string;
  cause: string;
  fallback: 'park' | 'free-only' | 'local-only';
  paidCalls: 0;
  at: string;
}

function dataClassGate(dataClass: FreeDataClass, training: FreeTraining): { ok: boolean; reason: string } {
  if (dataClass === 'secret') return { ok: false, reason: 'secret-data-never-uses-free-lanes' };
  if (dataClass === 'internal' && training !== 'no') return { ok: false, reason: 'internal-data-requires-training-no' };
  return { ok: true, reason: 'data-class-ok' };
}

export function evaluateCanaryR3(input: CanaryInput): CanaryVerdict {
  const consentOk = Boolean(input.optIn && input.consent?.granted && !input.consent?.revokedAt);
  const gate = dataClassGate(input.dataClass, input.training);
  const trainingWarning = input.dataClass === 'public' && input.training !== 'no'
    ? 'public data on a free lane: provider may train on inputs'
    : null;
  const base: Omit<CanaryVerdict, 'status' | 'reason'> = {
    schema: CANARY_SCHEMA,
    laneId: String(input.laneId || 'unknown'),
    consentOk,
    dataClassOk: gate.ok,
    gateGreenOk: false,
    deltaPp: null as number | null,
    trainingWarning,
    paidCalls: 0 as const,
    next: 'park-never-paid' as const,
  };
  if (input.killSwitch) return { ...base, status: 'blocked', reason: 'kill-switch' };
  if (input.allLanesDead) return { ...base, status: 'blocked', reason: 'all-free-lanes-dead-park-never-paid' };
  if (!consentOk) return { ...base, status: 'blocked', reason: 'consent-required' };
  if (!gate.ok) return { ...base, status: 'blocked', reason: gate.reason };
  if (!Number.isFinite(input.samples) || input.samples < 1 || input.gateGreenRate == null || input.baselineRate == null) {
    return { ...base, status: 'pending', reason: 'canary-pending-no-measured-sample' };
  }
  const deltaPp = Number(((input.gateGreenRate - input.baselineRate) * 100).toFixed(2));
  const gateGreenOk = deltaPp >= -CANARY_BASELINE_TOLERANCE_PP;
  return {
    ...base,
    status: gateGreenOk ? 'passed' : 'failed',
    gateGreenOk,
    deltaPp,
    next: gateGreenOk ? 'continue-free' : 'park-never-paid',
    reason: gateGreenOk ? 'canary-green-within-2pp' : 'canary-below-baseline-by-more-than-2pp',
  };
}

export function buildDegradationBlock(input: {
  reason: string;
  cause: string;
  fallback?: DegradationBlock['fallback'];
  at?: string;
}): DegradationBlock {
  return {
    schema: DEGRADATION_SCHEMA,
    degraded: true,
    reason: String(input.reason || 'degraded'),
    cause: String(input.cause || 'unknown'),
    fallback: input.fallback ?? 'park',
    paidCalls: 0,
    at: input.at ?? new Date().toISOString(),
  };
}

export function canaryKillSwitch(env: Record<string, string | undefined> = process.env): boolean {
  return env.OLYMPUS_FREE_CANARY_KILL === '1' || env.OLYMPUS_FREE_CANARY === '0';
}
