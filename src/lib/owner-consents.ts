/**
 * owner-consents.ts — explicit, local owner overrides for lanes that are
 * otherwise fail-closed by default.
 *
 * Two narrow consents, each read from ~/.olympus (0600) or an env flag:
 *   - cloudflare-payg-consent.json: owner explicitly accepts Workers AI PAYG
 *     overage; routing may use the Workers executor even without a provider
 *     zero-overage cap. Cost caps still apply.
 *   - free-lanes-owner-override.json: owner explicitly accepts connected free
 *     lanes whose canary is pending, quota is estimated/unknown and training
 *     policy is unknown. Every routed call keeps its training warning.
 *
 * Missing/invalid files mean NO override (the default fail-closed behavior is
 * unchanged for every other user and for the test suite).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const CLOUDFLARE_PAYG_CONSENT_SCHEMA = 'olympus.cloudflare-payg-consent/1';
export const OPENCODE_PAYG_CONSENT_SCHEMA = 'olympus.opencode-payg-consent/1';
export const FREE_LANES_OWNER_OVERRIDE_SCHEMA = 'olympus.free-lanes-owner-override/1';

function home(override?: string): string {
  return override || process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}

function readJson(file: string): any | null {
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')); } catch { return null; }
}

export interface CloudflarePaygConsent {
  granted: boolean;
  grantedAt: string | null;
  scope: string | null;
  approvedBy: string | null;
  expiresAt: string | null;
}

export function cloudflarePaygConsentPath(homeOverride?: string): string {
  return path.join(home(homeOverride), 'cloudflare-payg-consent.json');
}

export function readCloudflarePaygConsent(now = Date.now(), homeOverride?: string): CloudflarePaygConsent {
  const raw = readJson(cloudflarePaygConsentPath(homeOverride));
  const expiresAt = typeof raw?.expiresAt === 'string' && Number.isFinite(Date.parse(raw.expiresAt)) ? raw.expiresAt : null;
  const expired = Boolean(expiresAt && Date.parse(expiresAt) <= now);
  const granted = raw?.schema === CLOUDFLARE_PAYG_CONSENT_SCHEMA && raw?.granted === true && !expired;
  return {
    granted,
    grantedAt: typeof raw?.grantedAt === 'string' ? raw.grantedAt : null,
    scope: typeof raw?.scope === 'string' ? raw.scope : null,
    approvedBy: typeof raw?.approvedBy === 'string' ? raw.approvedBy : null,
    expiresAt,
  };
}

export function cloudflarePaygApproved(now = Date.now(), homeOverride?: string): boolean {
  if (process.env.OLYMPUS_CLOUDFLARE_PAYG === '1') return true;
  return readCloudflarePaygConsent(now, homeOverride).granted;
}

function writeConsentFile(file: string, payload: Record<string, unknown>): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, file);
    try { fs.chmodSync(file, 0o600); } catch { /* best effort */ }
  } catch { /* the read below reports the unchanged state */ }
}

/** v0.2.13 — explicit owner toggle from the UI (ECO/MODERATE/BURN). Writes the
 *  same local consent file the routing gate reads; cost caps still apply. */
export function writeCloudflarePaygConsent(enabled: boolean, now = Date.now(), homeOverride?: string): CloudflarePaygConsent {
  const file = cloudflarePaygConsentPath(homeOverride);
  const at = new Date(now).toISOString();
  writeConsentFile(file, enabled
    ? {
        schema: CLOUDFLARE_PAYG_CONSENT_SCHEMA,
        granted: true,
        grantedAt: at,
        scope: 'cloudflare-workers-ai-payg',
        approvedBy: 'owner',
        note: 'Owner enabled Workers AI PAYG in the OLYMPUS UI (ECO/MODERATE/BURN).',
      }
    : {
        schema: CLOUDFLARE_PAYG_CONSENT_SCHEMA,
        granted: false,
        grantedAt: null,
        revokedAt: at,
        scope: 'cloudflare-workers-ai-payg',
        approvedBy: 'owner',
        note: 'Owner disabled Workers AI PAYG in the OLYMPUS UI.',
      });
  return readCloudflarePaygConsent(now, homeOverride);
}

export interface OpenCodePaygConsent {
  granted: boolean;
  grantedAt: string | null;
  scope: string | null;
  approvedBy: string | null;
  expiresAt: string | null;
}

export function opencodePaygConsentPath(homeOverride?: string): string {
  return path.join(home(homeOverride), 'opencode-payg-consent.json');
}

export function readOpenCodePaygConsent(now = Date.now(), homeOverride?: string): OpenCodePaygConsent {
  const raw = readJson(opencodePaygConsentPath(homeOverride));
  const expiresAt = typeof raw?.expiresAt === 'string' && Number.isFinite(Date.parse(raw.expiresAt)) ? raw.expiresAt : null;
  const expired = Boolean(expiresAt && Date.parse(expiresAt) <= now);
  const granted = raw?.schema === OPENCODE_PAYG_CONSENT_SCHEMA && raw?.granted === true && !expired;
  return {
    granted,
    grantedAt: typeof raw?.grantedAt === 'string' ? raw.grantedAt : null,
    scope: typeof raw?.scope === 'string' ? raw.scope : null,
    approvedBy: typeof raw?.approvedBy === 'string' ? raw.approvedBy : null,
    expiresAt,
  };
}

export function opencodePaygApproved(now = Date.now(), homeOverride?: string): boolean {
  if (process.env.OLYMPUS_OPENCODE_PAYG === '1') return true;
  return readOpenCodePaygConsent(now, homeOverride).granted;
}

/** Shared owner PAYG consent: Workers AI overage + OpenCode credits. One
 *  switch in the UI writes both local consent files; cost caps still apply. */
export function ownerPaygApproved(now = Date.now(), homeOverride?: string): boolean {
  if (process.env.OLYMPUS_PAYG === '1') return true;
  return cloudflarePaygApproved(now, homeOverride) || opencodePaygApproved(now, homeOverride);
}

export function writeOpenCodePaygConsent(enabled: boolean, now = Date.now(), homeOverride?: string): OpenCodePaygConsent {
  const file = opencodePaygConsentPath(homeOverride);
  const at = new Date(now).toISOString();
  writeConsentFile(file, enabled
    ? {
        schema: OPENCODE_PAYG_CONSENT_SCHEMA,
        granted: true,
        grantedAt: at,
        scope: 'opencode-credits-payg',
        approvedBy: 'owner',
        note: 'Owner enabled OpenCode credits PAYG in the OLYMPUS UI (shared with Workers PAYG).',
      }
    : {
        schema: OPENCODE_PAYG_CONSENT_SCHEMA,
        granted: false,
        grantedAt: null,
        revokedAt: at,
        scope: 'opencode-credits-payg',
        approvedBy: 'owner',
        note: 'Owner disabled OpenCode credits PAYG in the OLYMPUS UI.',
      });
  return readOpenCodePaygConsent(now, homeOverride);
}

/** One UI switch = both consents (Workers AI overage and OpenCode credits). */
export function writeOwnerPaygConsent(enabled: boolean, now = Date.now(), homeOverride?: string): { workers: CloudflarePaygConsent; opencode: OpenCodePaygConsent } {
  return {
    workers: writeCloudflarePaygConsent(enabled, now, homeOverride),
    opencode: writeOpenCodePaygConsent(enabled, now, homeOverride),
  };
}

export interface FreeLanesOwnerOverride {
  granted: boolean;
  grantedAt: string | null;
  allowPendingCanary: boolean;
  allowUnknownQuota: boolean;
  allowUnknownTraining: boolean;
}

export function freeLanesOwnerOverridePath(homeOverride?: string): string {
  return path.join(home(homeOverride), 'free-lanes-owner-override.json');
}

export function readFreeLanesOwnerOverride(now = Date.now(), homeOverride?: string): FreeLanesOwnerOverride {
  if (process.env.OLYMPUS_FREE_OWNER_OVERRIDE === '1') {
    return { granted: true, grantedAt: null, allowPendingCanary: true, allowUnknownQuota: true, allowUnknownTraining: true };
  }
  const raw = readJson(freeLanesOwnerOverridePath(homeOverride));
  const expiresAt = typeof raw?.expiresAt === 'string' && Number.isFinite(Date.parse(raw.expiresAt)) ? raw.expiresAt : null;
  const expired = Boolean(expiresAt && Date.parse(expiresAt) <= now);
  const granted = raw?.schema === FREE_LANES_OWNER_OVERRIDE_SCHEMA && raw?.granted === true && !expired;
  return {
    granted,
    grantedAt: typeof raw?.grantedAt === 'string' ? raw.grantedAt : null,
    allowPendingCanary: granted && raw?.allowPendingCanary !== false,
    allowUnknownQuota: granted && raw?.allowUnknownQuota !== false,
    allowUnknownTraining: granted && raw?.allowUnknownTraining !== false,
  };
}
