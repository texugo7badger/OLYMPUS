/**
 * strategy-controls.ts — v0.2.11: the Free routing toggle + canary consent.
 *
 * One source of truth for whether free endpoints may participate in routing:
 *   - freeMode (this file, <OLYMPUS_HOME>/strategy-controls.json, 0600);
 *   - canary consent (<OLYMPUS_HOME>/free-lanes-consent.json, 0600);
 *   - the kill switch (env OLYMPUS_FREE_CANARY=0 / OLYMPUS_FREE_CANARY_KILL=1).
 *
 * Free is active only when ALL three allow it. The toggle is explicit:
 * enabling grants the canary consent; disabling revokes it. Nothing here ever
 * enables PAYG or changes a subscription lane.
 *
 * Server-only (filesystem). License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { canaryKillSwitch } from './free-lanes-canary';

export const STRATEGY_CONTROLS_SCHEMA = 'olympus.strategy-controls/1';

export interface StrategyControls {
  schema: typeof STRATEGY_CONTROLS_SCHEMA;
  freeMode: boolean;
  updatedAt: string | null;
}

export interface FreeConsentRecord {
  granted: boolean;
  grantedAt?: string;
  scope?: 'free-canary' | 'free-continuation';
  revokedAt?: string;
}

export interface FreeActivationStatus {
  active: boolean;
  freeMode: boolean;
  consentGranted: boolean;
  killSwitch: boolean;
  reason: string;
  updatedAt: string | null;
}

export function controlsHome(home?: string): string {
  return home || process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
export function controlsFile(home?: string): string {
  return path.join(controlsHome(home), 'strategy-controls.json');
}
export function consentFile(home?: string): string {
  return path.join(controlsHome(home), 'free-lanes-consent.json');
}

function defaultControls(): StrategyControls {
  return { schema: STRATEGY_CONTROLS_SCHEMA, freeMode: false, updatedAt: null };
}

export function readStrategyControls(home?: string): StrategyControls {
  try {
    const raw = JSON.parse(fs.readFileSync(controlsFile(home), 'utf-8'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultControls();
    return {
      schema: STRATEGY_CONTROLS_SCHEMA,
      freeMode: raw.freeMode === true,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : null,
    };
  } catch {
    return defaultControls();
  }
}

function atomicWrite(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export function writeStrategyControls(patch: Partial<StrategyControls>, home?: string, nowMs: number = Date.now()): StrategyControls {
  const next: StrategyControls = {
    schema: STRATEGY_CONTROLS_SCHEMA,
    freeMode: patch.freeMode === undefined ? readStrategyControls(home).freeMode : patch.freeMode === true,
    updatedAt: new Date(nowMs).toISOString(),
  };
  atomicWrite(controlsFile(home), next);
  return next;
}

export function readFreeConsent(home?: string): FreeConsentRecord {
  try {
    const raw = JSON.parse(fs.readFileSync(consentFile(home), 'utf-8'));
    if (!raw || typeof raw !== 'object') return { granted: false };
    return {
      granted: raw.granted === true,
      ...(typeof raw.grantedAt === 'string' ? { grantedAt: raw.grantedAt } : {}),
      ...(raw.scope === 'free-canary' || raw.scope === 'free-continuation' ? { scope: raw.scope } : {}),
      ...(typeof raw.revokedAt === 'string' ? { revokedAt: raw.revokedAt } : {}),
    };
  } catch {
    return { granted: false };
  }
}

export function writeFreeConsent(value: FreeConsentRecord, home?: string): FreeConsentRecord {
  atomicWrite(consentFile(home), value);
  return value;
}

export function freeActivationStatus(nowMs: number = Date.now(), home?: string): FreeActivationStatus {
  const controls = readStrategyControls(home);
  const consent = readFreeConsent(home);
  const kill = canaryKillSwitch();
  const consentGranted = Boolean(consent.granted && !consent.revokedAt);
  let reason = 'free-active';
  if (kill) reason = 'free-kill-switch';
  else if (!controls.freeMode) reason = 'free-toggle-off';
  else if (!consentGranted) reason = 'free-consent-required';
  return {
    active: !kill && controls.freeMode && consentGranted,
    freeMode: controls.freeMode,
    consentGranted,
    killSwitch: kill,
    reason,
    updatedAt: controls.updatedAt,
  };
}

/**
 * Flip the Free routing toggle. Enabling grants the canary consent; disabling
 * revokes it. Returns the fresh activation status.
 */
export function setFreeMode(enabled: boolean, home?: string, nowMs: number = Date.now()): FreeActivationStatus {
  const now = new Date(nowMs).toISOString();
  writeStrategyControls({ freeMode: enabled }, home, nowMs);
  if (enabled) {
    const prev = readFreeConsent(home);
    if (!prev.granted || prev.revokedAt) {
      writeFreeConsent({ granted: true, grantedAt: now, scope: prev.scope ?? 'free-canary' }, home);
    }
  } else {
    writeFreeConsent({ granted: false, revokedAt: now, scope: 'free-canary' }, home);
  }
  return freeActivationStatus(nowMs, home);
}
