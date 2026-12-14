/**
 * /api/olympus/entitlements — v0.1.46: read-only three-state entitlement view.
 *
 * Returns the versioned Provider Registry projected through the Entitlement
 * Ledger: confirmed | estimated | unknown, never unlimited. No secrets, no
 * provider keys, no writes. Unknown plans keep null limits and cannot route
 * judgment.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { loadProviderRegistry } from '@/lib/provider-registry';
import { evaluateEntitlements } from '@/lib/entitlement-ledger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  try {
    const registry = loadProviderRegistry();
    const judgmentPlans = (req.nextUrl.searchParams.get('judgment') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const summary = evaluateEntitlements({
      registry,
      now: Date.now(),
      ...(judgmentPlans.length > 0 ? { judgmentPlans } : {}),
    });
    return NextResponse.json({
      ok: true,
      registry: { hash: registry.hash, updatedAt: registry.updatedAt },
      ...summary,
    }, { headers: NO_CACHE_HEADERS });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      error: 'entitlement ledger unavailable',
      detail: error instanceof Error ? error.message.slice(0, 160) : 'unknown error',
    }, { status: 503, headers: NO_CACHE_HEADERS });
  }
}
