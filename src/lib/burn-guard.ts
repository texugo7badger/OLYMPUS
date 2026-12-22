/**
 * burn-guard.ts — v0.1.48: BURN is explicit, session-scoped and guarded.
 *
 * Policy defaults live in olympus.json (`burn` block). Runtime state lives in
 * ~/.olympus/burn-guard.json. The law:
 *   - default OFF (`defaultEnabled: false`);
 *   - activation requires explicit confirmation (`confirm: true`);
 *   - a session has a USD ceiling and expires;
 *   - a kill switch blocks activation until explicitly reset;
 *   - BURN never bypasses cost-caps / the Budget Broker — this guard only
 *     decides whether the strategy itself is allowed right now;
 *   - stored legacy ids never activate BURN implicitly.
 *
 * Server-only (reads files). License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';
import { readPolicy, policyHome, type BurnPolicyConfig } from './policy';
import { normalizeStrategyId, isBurnStrategy } from './policy-modes';
import { readLedgerRows } from './cost-caps';
import { atomicWriteJson, withFileLock } from './atomic-json';

export const BURN_STRATEGY_ID = 'go-ultra';
export const BURN_FALLBACK_STRATEGY = 'go-balanced';

export interface BurnGuardState {
  version: number;
  active: boolean;
  confirmed: boolean;
  confirmedAt: string | null;
  expiresAt: string | null;
  minutes: number;
  sessionCeilingUsd: number;
  killSwitch: boolean;
  confirmedBy: string | null;
  updatedAt: string | null;
}

export interface BurnGuardStatus {
  active: boolean;
  allowed: boolean;
  confirmed: boolean;
  expired: boolean;
  killSwitch: boolean;
  blockedReason: 'not-confirmed' | 'expired' | 'session-ceiling' | 'kill-switch' | null;
  confirmedAt: string | null;
  expiresAt: string | null;
  minutes: number;
  sessionCeilingUsd: number;
  spentUsd: number;
  remainingUsd: number;
  remainingMs: number | null;
  policy: BurnPolicyConfig;
}

export interface BurnGuardOptions {
  home?: string;
  root?: string;
  now?: number;
  policy?: BurnPolicyConfig;
  /** v0.1.51 — lock patience override (tests use a short fail-closed probe). */
  lockTimeoutMs?: number;
  lockRetryMs?: number;
}

function lockOptions(opts: BurnGuardOptions): { timeoutMs?: number; retryMs?: number } {
  return {
    ...(typeof opts.lockTimeoutMs === 'number' ? { timeoutMs: opts.lockTimeoutMs } : {}),
    ...(typeof opts.lockRetryMs === 'number' ? { retryMs: opts.lockRetryMs } : {}),
  };
}

export function burnGuardFile(home?: string): string {
  return path.join(policyHome(home), 'burn-guard.json');
}

function burnPolicy(opts: BurnGuardOptions = {}): BurnPolicyConfig {
  return opts.policy ?? readPolicy(opts.root).burn;
}

function finitePositive(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

function stateFromFile(opts: BurnGuardOptions, policy: BurnPolicyConfig): BurnGuardState {
  const base: BurnGuardState = {
    version: 1,
    active: false,
    confirmed: false,
    confirmedAt: null,
    expiresAt: null,
    minutes: policy.sessionMinutes,
    sessionCeilingUsd: policy.sessionCeilingUsd,
    killSwitch: policy.killSwitch === true,
    confirmedBy: null,
    updatedAt: null,
  };
  let raw: any = null;
  try { raw = JSON.parse(fs.readFileSync(burnGuardFile(opts.home), 'utf-8')); } catch { /* off by default */ }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const minutes = finitePositive(raw.minutes);
  const ceiling = finitePositive(raw.sessionCeilingUsd);
  const state: BurnGuardState = {
    version: 1,
    active: raw.active === true,
    confirmed: raw.confirmed === true,
    confirmedAt: typeof raw.confirmedAt === 'string' && Number.isFinite(Date.parse(raw.confirmedAt)) ? raw.confirmedAt : null,
    expiresAt: typeof raw.expiresAt === 'string' && Number.isFinite(Date.parse(raw.expiresAt)) ? raw.expiresAt : null,
    minutes: Math.min(policy.maxSessionMinutes, Math.max(1, minutes ?? policy.sessionMinutes)),
    sessionCeilingUsd: Math.min(policy.maxSessionCeilingUsd, ceiling ?? policy.sessionCeilingUsd),
    killSwitch: raw.killSwitch === true || policy.killSwitch === true,
    confirmedBy: typeof raw.confirmedBy === 'string' && raw.confirmedBy ? raw.confirmedBy.slice(0, 80) : null,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
  };
  if (policy.killSwitch === true) {
    state.active = false;
    state.confirmed = false;
  }
  return state;
}

function writeState(state: BurnGuardState, opts: BurnGuardOptions): void {
  // v0.1.49 — atomic (temp + fsync + rename + dir fsync), never a torn file.
  atomicWriteJson(burnGuardFile(opts.home), state, { mode: 0o600 });
}

function burnLockFile(opts: BurnGuardOptions): string {
  return `${burnGuardFile(opts.home)}.lock`;
}

function sessionSpend(home: string | undefined, confirmedAt: string | null): number {
  if (!confirmedAt) return 0;
  const since = Date.parse(confirmedAt);
  if (!Number.isFinite(since)) return 0;
  let spent = 0;
  for (const row of readLedgerRows(home)) {
    const ts = Date.parse(String(row.ts ?? ''));
    if (!Number.isFinite(ts) || ts < since) continue;
    spent += Number(row.spend_estimated_usd) || 0;
  }
  return Math.round(spent * 10000) / 10000;
}

/** The current status, derived from policy + state + ledger. Never throws. */
export function burnGuardStatus(now = Date.now(), opts: BurnGuardOptions = {}): BurnGuardStatus {
  let policy: BurnPolicyConfig;
  try { policy = burnPolicy(opts); } catch {
    policy = {
      defaultEnabled: false, requireConfirmation: true, sessionCeilingUsd: 5, sessionMinutes: 30,
      maxSessionCeilingUsd: 25, maxSessionMinutes: 120, killSwitch: false, neverBypassCaps: true,
    };
  }
  const state = stateFromFile(opts, policy);
  const expiresMs = state.expiresAt ? Date.parse(state.expiresAt) : NaN;
  const expired = Boolean(state.active && state.expiresAt && (!Number.isFinite(expiresMs) || expiresMs <= now));
  const spentUsd = sessionSpend(opts.home, state.confirmedAt);
  const remainingUsd = Math.max(0, Math.round((state.sessionCeilingUsd - spentUsd) * 10000) / 10000);
  const ceilingHit = state.active && spentUsd >= state.sessionCeilingUsd - 1e-9;
  let blockedReason: BurnGuardStatus['blockedReason'] = null;
  if (state.killSwitch) blockedReason = 'kill-switch';
  else if (!state.active || !state.confirmed || !state.confirmedAt || !state.expiresAt) blockedReason = 'not-confirmed';
  else if (expired) blockedReason = 'expired';
  else if (ceilingHit) blockedReason = 'session-ceiling';
  else if (policy.defaultEnabled === false && state.confirmed !== true) blockedReason = 'not-confirmed';
  const active = blockedReason === null;
  return {
    active,
    allowed: active,
    confirmed: state.confirmed && !state.killSwitch,
    expired,
    killSwitch: state.killSwitch,
    blockedReason,
    confirmedAt: state.confirmedAt,
    expiresAt: state.expiresAt,
    minutes: state.minutes,
    sessionCeilingUsd: state.sessionCeilingUsd,
    spentUsd,
    remainingUsd,
    remainingMs: active && state.expiresAt ? Math.max(0, Date.parse(state.expiresAt) - now) : null,
    policy,
  };
}

function reasonText(status: BurnGuardStatus): string {
  switch (status.blockedReason) {
    case 'kill-switch': return 'kill switch is active';
    case 'expired': return 'the confirmed BURN session expired';
    case 'session-ceiling': return `the session ceiling ($${status.sessionCeilingUsd}) was reached`;
    case 'not-confirmed': return 'BURN is off until explicitly confirmed for this session';
    default: return 'BURN is not allowed right now';
  }
}

/** One-line block reason for a strategy, or null when permitted. Non-BURN
 *  strategies always pass (other guards still apply). */
export function burnGuardBlock(strategy: string | null | undefined, opts: BurnGuardOptions = {}): string | null {
  if (!isBurnStrategy(strategy)) return null;
  const status = burnGuardStatus(opts.now ?? Date.now(), opts);
  if (status.allowed) return null;
  return `burn-guard: ${status.blockedReason ?? 'blocked'} — BURN is blocked: ${reasonText(status)}`;
}

/** Explicit confirmation. Never activates without `confirm: true`, never
 *  exceeds the policy ceilings, and never while the kill switch is on. */
export function activateBurn(
  input: { confirm?: boolean; minutes?: number; ceilingUsd?: number; confirmedBy?: string } = {},
  opts: BurnGuardOptions = {},
): { ok: boolean; error?: string; status?: BurnGuardStatus } {
  const now = opts.now ?? Date.now();
  let policy: BurnPolicyConfig;
  try { policy = burnPolicy(opts); } catch (e: any) {
    return { ok: false, error: `policy unavailable: ${e?.message || e}` };
  }
  if (policy.requireConfirmation !== false && input.confirm !== true) {
    return { ok: false, error: 'BURN requires explicit confirmation (confirm: true).' };
  }
  try {
    // v0.1.49 — LOCK + CAS re-read. The kill-switch check and the write happen
    // under the same exclusive lock: a concurrent burn-kill either lands
    // first (this confirm sees killSwitch=true and refuses) or lands after
    // (final state is killed). A confirm can never overwrite a kill.
    return withFileLock(burnLockFile(opts), () => {
      const current = stateFromFile(opts, policy);
      if (policy.killSwitch === true || current.killSwitch === true) {
        return { ok: false, error: 'BURN kill switch is active — reset it explicitly before activating BURN.' };
      }
      const requestedMinutes = finitePositive(input.minutes) ?? policy.sessionMinutes;
      const requestedCeiling = finitePositive(input.ceilingUsd) ?? policy.sessionCeilingUsd;
      const minutes = Math.max(1, Math.min(policy.maxSessionMinutes, Math.floor(requestedMinutes)));
      const ceilingUsd = Math.max(0.01, Math.min(policy.maxSessionCeilingUsd, requestedCeiling));
      const state: BurnGuardState = {
        version: 1,
        active: true,
        confirmed: true,
        confirmedAt: new Date(now).toISOString(),
        expiresAt: new Date(now + minutes * 60_000).toISOString(),
        minutes,
        sessionCeilingUsd: ceilingUsd,
        killSwitch: false,
        confirmedBy: typeof input.confirmedBy === 'string' && input.confirmedBy.trim() ? input.confirmedBy.trim().slice(0, 80) : 'user',
        updatedAt: new Date(now).toISOString(),
      };
      writeState(state, opts);
      return { ok: true, status: burnGuardStatus(now, opts) };
    }, lockOptions(opts));
  } catch (e: any) {
    return { ok: false, error: `could not persist BURN session: ${e?.message || e}` };
  }
}

/** End the BURN session (switch away, manual stop). */
export function deactivateBurn(opts: BurnGuardOptions = {}): BurnGuardStatus {
  const now = opts.now ?? Date.now();
  const policy = burnPolicy(opts);
  return withFileLock(burnLockFile(opts), () => {
    const current = stateFromFile(opts, policy);
    const next: BurnGuardState = {
      ...current,
      active: false,
      confirmed: false,
      confirmedAt: null,
      expiresAt: null,
      killSwitch: current.killSwitch || policy.killSwitch === true,
      updatedAt: new Date(now).toISOString(),
    };
    writeState(next, opts);
    return burnGuardStatus(now, opts);
  }, lockOptions(opts));
}

/** Kill switch: end any active session and refuse new activations. */
export function killBurn(opts: BurnGuardOptions = {}): BurnGuardStatus {
  const now = opts.now ?? Date.now();
  const policy = burnPolicy(opts);
  return withFileLock(burnLockFile(opts), () => {
    const current = stateFromFile(opts, policy);
    const next: BurnGuardState = {
      ...current,
      active: false,
      confirmed: false,
      confirmedAt: null,
      expiresAt: null,
      killSwitch: true,
      updatedAt: new Date(now).toISOString(),
    };
    writeState(next, opts);
    return burnGuardStatus(now, opts);
  }, lockOptions(opts));
}

/** Explicit reset of the kill switch (does not activate BURN). */
export function resetBurnKillSwitch(opts: BurnGuardOptions = {}): BurnGuardStatus {
  const now = opts.now ?? Date.now();
  const policy = burnPolicy(opts);
  return withFileLock(burnLockFile(opts), () => {
    const current = stateFromFile(opts, policy);
    const next: BurnGuardState = {
      ...current,
      active: false,
      confirmed: false,
      confirmedAt: null,
      expiresAt: null,
      killSwitch: policy.killSwitch === true,
      updatedAt: new Date(now).toISOString(),
    };
    writeState(next, opts);
    return burnGuardStatus(now, opts);
  }, lockOptions(opts));
}

/** Resolve the effective strategy for display/runtime: aliases normalize; a
 *  stored BURN id without an allowed session falls back to MODERATE. */
export function effectivePolicyStrategy(
  raw: string | null | undefined,
  opts: BurnGuardOptions = {},
): { strategy: string; requested: string; degraded: boolean; reason: string | null } {
  const requested = normalizeStrategyId(raw);
  if (requested === BURN_STRATEGY_ID) {
    const block = burnGuardBlock(requested, opts);
    if (block) return { strategy: BURN_FALLBACK_STRATEGY, requested, degraded: true, reason: block };
  }
  return { strategy: requested, requested, degraded: false, reason: null };
}

/** Migrate legacy ids in ~/.olympus/strategy.json to canonical policy ids.
 *  Never activates BURN implicitly: a legacy quality/ultra id becomes
 *  MODERATE unless an allowed BURN session is already active. */
export function migrateLegacyStrategyState(opts: BurnGuardOptions = {}): { migrated: boolean; from: string | null; to: string | null } {
  const file = path.join(policyHome(opts.home), 'strategy.json');
  try {
    return withFileLock(`${file}.lock`, () => {
      let raw: any;
      try { raw = JSON.parse(fs.readFileSync(file, 'utf-8')); } catch { return { migrated: false, from: null, to: null }; }
      if (!raw || typeof raw !== 'object' || typeof raw.strategy !== 'string' || !raw.strategy) {
        return { migrated: false, from: null, to: null };
      }
      const from = raw.strategy;
      const canonical = normalizeStrategyId(from);
      let to = canonical;
      if (canonical === BURN_STRATEGY_ID) {
        const status = burnGuardStatus(opts.now ?? Date.now(), opts);
        if (!status.allowed) to = BURN_FALLBACK_STRATEGY;
      }
      // Normalize named aliases (eco/balanced/burn) even when already canonical-
      // looking; legacy quality/ultra only migrate when BURN is not allowed.
      if (from === to) return { migrated: false, from, to };
      const next = { ...raw, strategy: to, migratedFrom: from, migratedAt: new Date(opts.now ?? Date.now()).toISOString() };
      atomicWriteJson(file, next, { mode: 0o600 });
      return { migrated: true, from, to };
    });
  } catch {
    return { migrated: false, from: null, to: null };
  }
}
