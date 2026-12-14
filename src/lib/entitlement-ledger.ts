/**
 * entitlement-ledger.ts — v0.1.46: the read-only three-state entitlement view.
 *
 * Reads the versioned Provider Registry and optional local usage rows, and
 * returns one honest row per plan × quota window:
 *   - confirmed | estimated | unknown (never a fourth state);
 *   - unknown means limitUsd/limitTokens are null and the plan cannot route
 *     judgment; unknown is never treated as unlimited;
 *   - stale sources and missing limits degrade to unknown with a reason;
 *   - USD is canonical; remainingUsd is null when limit or usage is unknown.
 *
 * This module never writes the registry, the cost ledger or the kernel's cap
 * precedence. It is a pure projection other surfaces can consume.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import {
  QUOTA_WINDOWS,
  listPlans,
  resolvePlanWindow,
  type EntitlementState,
  type NumberTag,
  type ProviderRegistry,
  type QuotaWindow,
} from './provider-registry';

export const ENTITLEMENT_LEDGER_SCHEMA = 'olympus-entitlements/1';

export interface EntitlementUsageRow {
  usedUsd?: number | null;
  usedTokens?: number | null;
}

export type EntitlementUsageMap = Record<string, EntitlementUsageRow>;

export interface EntitlementRow {
  key: string;
  providerId: string;
  providerLabel: string;
  planId: string | null;
  planLabel: string | null;
  window: QuotaWindow;
  state: EntitlementState;
  limitUsd: number | null;
  limitTokens: number | null;
  usedUsd: number | null;
  usedTokens: number | null;
  remainingUsd: number | null;
  remainingTokens: number | null;
  sourceUrl: string | null;
  fetchedAt: string | null;
  tag: NumberTag | null;
  reason: string | null;
}

export interface EntitlementSummary {
  schema: typeof ENTITLEMENT_LEDGER_SCHEMA;
  generatedAt: string;
  rows: EntitlementRow[];
  unknown: string[];
  canRouteJudgment: boolean;
  judgmentReason: string;
}

function finiteOrNull(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function pickUsage(
  usage: EntitlementUsageMap,
  providerId: string,
  planId: string,
  windowName: QuotaWindow,
): EntitlementUsageRow | null {
  return usage[`${providerId}:${planId}:${windowName}`]
    ?? usage[`${planId}:${windowName}`]
    ?? usage[`${providerId}:${planId}`]
    ?? null;
}

export interface EvaluateEntitlementsInput {
  registry: ProviderRegistry;
  usage?: EntitlementUsageMap;
  now?: number;
  /** Plan ids (or provider:plan) that must be able to carry judgment work. */
  judgmentPlans?: string[];
}

function normalizeNow(now: number | undefined): number {
  return typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
}

export function evaluateEntitlements(input: EvaluateEntitlementsInput): EntitlementSummary {
  const { registry } = input;
  const usage = input.usage ?? {};
  const now = normalizeNow(input.now);
  const rows: EntitlementRow[] = [];

  for (const { provider, plan } of listPlans(registry)) {
    for (const windowName of QUOTA_WINDOWS) {
      const resolved = resolvePlanWindow(plan, windowName, now);
      const used = pickUsage(usage, provider.id, plan.id, windowName);
      const usedUsd = finiteOrNull(used?.usedUsd);
      const usedTokens = finiteOrNull(used?.usedTokens);
      const remainingUsd = resolved.state !== 'unknown' && resolved.limitUsd !== null && usedUsd !== null
        ? Math.max(0, resolved.limitUsd - usedUsd)
        : null;
      const remainingTokens = resolved.state !== 'unknown' && resolved.limitTokens !== null && usedTokens !== null
        ? Math.max(0, resolved.limitTokens - usedTokens)
        : null;
      rows.push({
        key: `${provider.id}:${plan.id}:${windowName}`,
        providerId: provider.id,
        providerLabel: provider.label,
        planId: plan.id,
        planLabel: plan.label,
        window: windowName,
        state: resolved.state,
        limitUsd: resolved.state === 'unknown' ? null : resolved.limitUsd,
        limitTokens: resolved.state === 'unknown' ? null : resolved.limitTokens,
        usedUsd,
        usedTokens,
        remainingUsd: resolved.state === 'unknown' ? null : remainingUsd,
        remainingTokens: resolved.state === 'unknown' ? null : remainingTokens,
        sourceUrl: resolved.source?.url ?? null,
        fetchedAt: resolved.source?.fetchedAt ?? null,
        tag: resolved.source?.tag ?? null,
        reason: resolved.reason,
      });
    }
  }

  const unknown = rows.filter((row) => row.state === 'unknown').map((row) => row.key);
  const requested = (input.judgmentPlans ?? []).filter((id) => typeof id === 'string' && id.trim() !== '');
  const judgmentSet = requested.length > 0 ? new Set(requested) : null;
  const relevantRows = judgmentSet
    ? rows.filter((row) => judgmentSet.has(row.planId ?? '') || judgmentSet.has(`${row.providerId}:${row.planId}`))
    : rows;
  const unknownRows = relevantRows.filter((row) => row.state === 'unknown');
  const hasConfirmedMonth = relevantRows.some((row) => row.window === 'month' && row.state === 'confirmed');
  const canRouteJudgment = relevantRows.length > 0 && unknownRows.length === 0 && hasConfirmedMonth;
  let judgmentReason = 'confirmed';
  if (relevantRows.length === 0) judgmentReason = 'no-plans';
  else if (unknownRows.length > 0) judgmentReason = `unknown:${unknownRows[0].key}`;
  else if (!hasConfirmedMonth) judgmentReason = 'no-confirmed-month-limit';

  return {
    schema: ENTITLEMENT_LEDGER_SCHEMA,
    generatedAt: new Date(now).toISOString(),
    rows,
    unknown,
    canRouteJudgment,
    judgmentReason,
  };
}

/** One-line tag for UI chips: every visible number must carry one. */
export function entitlementTag(row: EntitlementRow): NumberTag {
  return row.tag ?? 'SEED';
}
