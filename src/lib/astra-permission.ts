/**
 * astra-permission.ts — v0.2.11: explicit, estimated permission for Astra.
 *
 * Law: Astra (openai/gpt-6.3-astra) is never used silently. Before any
 * planning/architecture/review/judge call on Astra, OLYMPUS needs an active
 * user-approved grant carrying a spend estimate. The grant is scoped, expires
 * (default 24h, max 7d) and can be revoked. Approval is always explicit.
 *
 * Billing honesty:
 *  - default estimate: subscription quota (ChatGPT plan), 0 incremental charge;
 *    the list-equivalent USD is shown for comparison only;
 *  - PAYG (including Cloudflare Workers AI overage) is never automatic: it is
 *    only displayed as an estimate when a caller explicitly asks for a PAYG
 *    estimate, and still requires the same explicit approval. OLYMPUS never
 *    enables PAYG or bypasses the local Cloudflare neuron budget.
 *
 * Store: <OLYMPUS_HOME>/astra-permission.json (0600).
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const ASTRA_PERMISSION_SCHEMA = 'olympus.astra-permission/1';
export const ASTRA_MODEL = 'openai/gpt-6.3-astra';
export const ASTRA_DEFAULT_TTL_MS = 24 * 60 * 60 * 1000;
export const ASTRA_MAX_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** List-equivalent reference prices ($/1M tokens) from the published model table. */
export const ASTRA_LIST_INPUT_USD_PER_M = 8;
export const ASTRA_LIST_OUTPUT_USD_PER_M = 40;

export type AstraPermissionStatus = 'pending' | 'approved' | 'denied' | 'expired' | 'revoked';

export interface AstraSpendEstimate {
  model: string;
  calls: number;
  estimatedTokensIn: number;
  estimatedTokensOut: number;
  billing: 'subscription-quota' | 'cloudflare-payg';
  payg: boolean;
  /** List-equivalent value for comparison (not necessarily an invoice). */
  estimatedListUsd: number;
  /** Incremental charge expected on approval (0 on subscription quota). */
  estimatedChargeUsd: number;
  subscriptionNote: string;
  cloudflareNote: string;
  note: string;
}

export interface AstraPermissionRequest {
  id: string;
  task: string;
  phase: string;
  reason: string;
  estimate: AstraSpendEstimate;
  status: AstraPermissionStatus;
  createdAt: string;
  decidedAt: string | null;
  expiresAt: string | null;
  decidedBy: string | null;
}

export interface AstraPermissionDoc {
  schema: typeof ASTRA_PERMISSION_SCHEMA;
  updatedAt: string;
  requests: AstraPermissionRequest[];
}

export interface AstraPermissionStatusView {
  schema: typeof ASTRA_PERMISSION_SCHEMA;
  granted: boolean;
  grant: AstraPermissionRequest | null;
  pending: AstraPermissionRequest | null;
  recent: AstraPermissionRequest[];
  defaultEstimate: AstraSpendEstimate;
  note: string;
}

export function astraPermissionHome(env: Record<string, string | undefined> = process.env): string {
  return env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
export function astraPermissionFile(home = astraPermissionHome()): string {
  return path.join(home, 'astra-permission.json');
}

export function defaultAstraPermissionDoc(): AstraPermissionDoc {
  return { schema: ASTRA_PERMISSION_SCHEMA, updatedAt: new Date(0).toISOString(), requests: [] };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}
function hashString(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i += 1) h = ((h << 5) - h + value.charCodeAt(i)) | 0;
  return Math.abs(h);
}
function validIso(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

/** Estimate an Astra call from phase defaults; PAYG is opt-in and never implied. */
export function estimateAstraSpend(input: {
  phase?: string;
  calls?: number;
  tokensIn?: number;
  tokensOut?: number;
  billing?: 'subscription-quota' | 'cloudflare-payg';
} = {}): AstraSpendEstimate {
  const phase = String(input.phase || 'plan');
  const calls = Math.max(1, Math.min(50, Math.round(Number(input.calls) || 1)));
  const perCallIn = phase === 'review' ? 14_000 : phase === 'judge' ? 8_000 : 18_000;
  const perCallOut = phase === 'review' ? 2_500 : phase === 'judge' ? 1_500 : 3_500;
  const estimatedTokensIn = Math.max(1, Math.round(Number(input.tokensIn) || perCallIn * calls));
  const estimatedTokensOut = Math.max(1, Math.round(Number(input.tokensOut) || perCallOut * calls));
  const listUsd = (estimatedTokensIn / 1_000_000) * ASTRA_LIST_INPUT_USD_PER_M
    + (estimatedTokensOut / 1_000_000) * ASTRA_LIST_OUTPUT_USD_PER_M;
  const billing = input.billing === 'cloudflare-payg' ? 'cloudflare-payg' : 'subscription-quota';
  const payg = billing === 'cloudflare-payg';
  const estimatedListUsd = round4(listUsd);
  return {
    model: ASTRA_MODEL,
    calls,
    estimatedTokensIn,
    estimatedTokensOut,
    billing,
    payg,
    estimatedListUsd,
    estimatedChargeUsd: payg ? round4(listUsd) : 0,
    subscriptionNote: payg
      ? 'PAYG estimate requested: this would be an incremental charge, not subscription quota.'
      : 'Uses your ChatGPT subscription quota; incremental charge $0 if the plan covers it.',
    cloudflareNote:
      'Cloudflare Workers AI is never used automatically as PAYG: its local UTC-day neuron budget (10,000/day, $0.011/1k overage on Workers Paid, no provider hard stop) stays enforced and fails closed.',
    note: payg
      ? `Astra via PAYG (${calls} call${calls === 1 ? '' : 's'}): ~${estimatedTokensIn.toLocaleString('en-US')} in / ~${estimatedTokensOut.toLocaleString('en-US')} out tokens, list-equivalent ~$${round2(listUsd).toFixed(2)}. Explicit approval required; never automatic.`
      : `Astra planning/review (${calls} call${calls === 1 ? '' : 's'}): ~${estimatedTokensIn.toLocaleString('en-US')} in / ~${estimatedTokensOut.toLocaleString('en-US')} out tokens; subscription quota, $0 incremental, list-equivalent ~$${round2(listUsd).toFixed(2)}. No PAYG.`,
  };
}

function normalizeEstimate(raw: any): AstraSpendEstimate {
  const base = estimateAstraSpend({ phase: raw?.phase });
  if (!raw || typeof raw !== 'object') return base;
  const billing = raw.billing === 'cloudflare-payg' ? 'cloudflare-payg' : 'subscription-quota';
  const tokensIn = Math.max(1, Math.round(Number(raw.estimatedTokensIn) || base.estimatedTokensIn));
  const tokensOut = Math.max(1, Math.round(Number(raw.estimatedTokensOut) || base.estimatedTokensOut));
  const calls = Math.max(1, Math.min(50, Math.round(Number(raw.calls) || base.calls)));
  const list = (tokensIn / 1_000_000) * ASTRA_LIST_INPUT_USD_PER_M + (tokensOut / 1_000_000) * ASTRA_LIST_OUTPUT_USD_PER_M;
  return {
    model: ASTRA_MODEL,
    calls,
    estimatedTokensIn: tokensIn,
    estimatedTokensOut: tokensOut,
    billing,
    payg: billing === 'cloudflare-payg',
    estimatedListUsd: round4(list),
    estimatedChargeUsd: billing === 'cloudflare-payg' ? round4(list) : 0,
    subscriptionNote: String(raw.subscriptionNote || base.subscriptionNote).slice(0, 300),
    cloudflareNote: base.cloudflareNote,
    note: String(raw.note || base.note).slice(0, 400),
  };
}

function normalizeRequest(raw: any, nowMs: number): AstraPermissionRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  const status = ['pending', 'approved', 'denied', 'expired', 'revoked'].includes(String(raw.status))
    ? String(raw.status) as AstraPermissionStatus : 'denied';
  let normalized = status;
  let expiresAt = validIso(raw.expiresAt) ? raw.expiresAt : null;
  if (normalized === 'approved' && expiresAt && Date.parse(expiresAt) <= nowMs) {
    normalized = 'expired';
  }
  if (normalized === 'approved' && !expiresAt) normalized = 'expired';
  return {
    id: raw.id,
    task: String(raw.task || 'OLYMPUS planning').slice(0, 300),
    phase: String(raw.phase || 'plan').slice(0, 40),
    reason: String(raw.reason || '').slice(0, 600),
    estimate: normalizeEstimate(raw.estimate),
    status: normalized,
    createdAt: validIso(raw.createdAt) ? raw.createdAt : new Date(nowMs).toISOString(),
    decidedAt: validIso(raw.decidedAt) ? raw.decidedAt : null,
    expiresAt,
    decidedBy: typeof raw.decidedBy === 'string' ? raw.decidedBy.slice(0, 80) : null,
  };
}

export function normalizeAstraPermissionDoc(input: unknown, nowMs: number = Date.now()): AstraPermissionDoc {
  if (!input || typeof input !== 'object') return defaultAstraPermissionDoc();
  const raw = input as any;
  const requests: AstraPermissionRequest[] = [];
  if (Array.isArray(raw.requests)) {
    for (const item of raw.requests.slice(-50)) {
      const req = normalizeRequest(item, nowMs);
      if (req) requests.push(req);
    }
  }
  return {
    schema: ASTRA_PERMISSION_SCHEMA,
    updatedAt: validIso(raw.updatedAt) ? raw.updatedAt : new Date(0).toISOString(),
    requests,
  };
}

export function readAstraPermissionDoc(home = astraPermissionHome(), nowMs: number = Date.now()): AstraPermissionDoc {
  try {
    return normalizeAstraPermissionDoc(JSON.parse(fs.readFileSync(astraPermissionFile(home), 'utf-8')), nowMs);
  } catch {
    return defaultAstraPermissionDoc();
  }
}

export function writeAstraPermissionDoc(doc: AstraPermissionDoc, home = astraPermissionHome(), nowMs: number = Date.now()): { ok: boolean; error?: string } {
  const normalized = normalizeAstraPermissionDoc(doc, nowMs);
  try {
    fs.mkdirSync(home, { recursive: true, mode: 0o700 });
    const file = astraPermissionFile(home);
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(normalized, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, file);
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message || 'write failed' };
  }
}

export function activeAstraGrant(doc: AstraPermissionDoc, nowMs: number = Date.now()): AstraPermissionRequest | null {
  for (let i = doc.requests.length - 1; i >= 0; i -= 1) {
    const req = doc.requests[i];
    if (req.status !== 'approved' || req.estimate.payg) continue;
    if (!req.expiresAt) continue;
    if (Date.parse(req.expiresAt) > nowMs) return req;
  }
  return null;
}

export function pendingAstraRequest(doc: AstraPermissionDoc, nowMs: number = Date.now()): AstraPermissionRequest | null {
  for (let i = doc.requests.length - 1; i >= 0; i -= 1) {
    const req = doc.requests[i];
    if (req.status === 'pending' && nowMs - Date.parse(req.createdAt) < ASTRA_DEFAULT_TTL_MS) return req;
  }
  return null;
}

/** True only with an active, explicit, unexpired user grant. */
export function hasAstraPermission(nowMs: number = Date.now(), home = astraPermissionHome()): boolean {
  return Boolean(activeAstraGrant(readAstraPermissionDoc(home, nowMs), nowMs));
}

export function astraPermissionStatus(nowMs: number = Date.now(), home = astraPermissionHome()): AstraPermissionStatusView {
  const doc = readAstraPermissionDoc(home, nowMs);
  const grant = activeAstraGrant(doc, nowMs);
  const pending = grant ? null : pendingAstraRequest(doc, nowMs);
  return {
    schema: ASTRA_PERMISSION_SCHEMA,
    granted: Boolean(grant),
    grant,
    pending,
    recent: doc.requests.slice(-8),
    defaultEstimate: estimateAstraSpend({ phase: 'plan' }),
    note: 'Astra is never used without an explicit, estimated user approval. Subscription quota by default; PAYG is never automatic.',
  };
}

export function createAstraPermissionRequest(input: {
  task: string;
  phase?: string;
  reason?: string;
  calls?: number;
  tokensIn?: number;
  tokensOut?: number;
  billing?: 'subscription-quota' | 'cloudflare-payg';
  nowMs?: number;
  id?: string;
}, home = astraPermissionHome()): AstraPermissionRequest {
  const nowMs = input.nowMs ?? Date.now();
  const doc = readAstraPermissionDoc(home, nowMs);
  const task = String(input.task || 'OLYMPUS planning').slice(0, 300);
  const phase = String(input.phase || 'plan').slice(0, 40);
  if (input.id) {
    const existing = doc.requests.find((req) => req.id === input.id);
    if (existing) return existing;
  } else {
    const existingPending = pendingAstraRequest(doc, nowMs);
    if (existingPending && existingPending.task === task && existingPending.phase === phase) return existingPending;
  }
  const request: AstraPermissionRequest = {
    id: input.id || `astra-${nowMs}-${hashString(`${phase}:${task}:${nowMs}`)}`,
    task,
    phase,
    reason: String(input.reason || '').slice(0, 600),
    estimate: estimateAstraSpend({
      phase,
      calls: input.calls,
      tokensIn: input.tokensIn,
      tokensOut: input.tokensOut,
      billing: input.billing,
    }),
    status: 'pending',
    createdAt: new Date(nowMs).toISOString(),
    decidedAt: null,
    expiresAt: null,
    decidedBy: null,
  };
  const next = { ...doc, updatedAt: new Date(nowMs).toISOString(), requests: [...doc.requests, request].slice(-50) };
  writeAstraPermissionDoc(next, home, nowMs);
  return request;
}

export function approveAstraPermission(
  id: string,
  opts: { nowMs?: number; ttlMs?: number; decidedBy?: string } = {},
  home = astraPermissionHome(),
): AstraPermissionRequest | null {
  const nowMs = opts.nowMs ?? Date.now();
  const ttlMs = Math.max(60_000, Math.min(ASTRA_MAX_TTL_MS, Math.round(Number(opts.ttlMs) || ASTRA_DEFAULT_TTL_MS)));
  const doc = readAstraPermissionDoc(home, nowMs);
  let approved: AstraPermissionRequest | null = null;
  const requests = doc.requests.map((req) => {
    if (req.id !== id) return req;
    if (req.status !== 'pending' && req.status !== 'expired') return req;
    approved = {
      ...req,
      status: 'approved',
      decidedAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + ttlMs).toISOString(),
      decidedBy: opts.decidedBy || 'user',
    };
    return approved;
  });
  if (!approved) return null;
  writeAstraPermissionDoc({ ...doc, updatedAt: new Date(nowMs).toISOString(), requests }, home, nowMs);
  return approved;
}

export function denyAstraPermission(id: string, nowMs: number = Date.now(), home = astraPermissionHome()): AstraPermissionRequest | null {
  const doc = readAstraPermissionDoc(home, nowMs);
  let denied: AstraPermissionRequest | null = null;
  const requests = doc.requests.map((req) => {
    if (req.id !== id) return req;
    if (req.status !== 'pending') return req;
    denied = { ...req, status: 'denied', decidedAt: new Date(nowMs).toISOString(), expiresAt: null };
    return denied;
  });
  if (!denied) return null;
  writeAstraPermissionDoc({ ...doc, updatedAt: new Date(nowMs).toISOString(), requests }, home, nowMs);
  return denied;
}

export function revokeAstraPermissions(nowMs: number = Date.now(), home = astraPermissionHome()): number {
  const doc = readAstraPermissionDoc(home, nowMs);
  let revoked = 0;
  const requests = doc.requests.map((req) => {
    if (req.status !== 'approved' || !req.expiresAt || Date.parse(req.expiresAt) <= nowMs) return req;
    revoked += 1;
    return { ...req, status: 'revoked' as const, decidedAt: new Date(nowMs).toISOString() };
  });
  if (revoked > 0) writeAstraPermissionDoc({ ...doc, updatedAt: new Date(nowMs).toISOString(), requests }, home, nowMs);
  return revoked;
}

/**
 * Reuse an active grant, reuse a pending request for the same task/phase, or
 * create a fresh pending request carrying a spend estimate.
 */
export function ensureAstraPermissionRequest(input: {
  task: string;
  phase?: string;
  reason?: string;
  billing?: 'subscription-quota' | 'cloudflare-payg';
  nowMs?: number;
}, home = astraPermissionHome()): { granted: boolean; grant: AstraPermissionRequest | null; pending: AstraPermissionRequest | null } {
  const nowMs = input.nowMs ?? Date.now();
  const doc = readAstraPermissionDoc(home, nowMs);
  const grant = activeAstraGrant(doc, nowMs);
  if (grant) return { granted: true, grant, pending: null };
  const task = String(input.task || 'OLYMPUS planning').slice(0, 300);
  const phase = String(input.phase || 'plan').slice(0, 40);
  const existing = pendingAstraRequest(doc, nowMs);
  if (existing && existing.task === task && existing.phase === phase) {
    return { granted: false, grant: null, pending: existing };
  }
  const pending = createAstraPermissionRequest({ ...input, task, phase, nowMs }, home);
  return { granted: false, grant: null, pending };
}

/** Model gate: Astra is the only model that requires this permission. */
export function astraPermissionAllowsModel(model: string, nowMs: number = Date.now(), home = astraPermissionHome()): boolean {
  if (String(model || '').trim() !== ASTRA_MODEL) return true;
  return hasAstraPermission(nowMs, home);
}
