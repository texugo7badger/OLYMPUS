/**
 * /api/olympus/budget-broker — v0.1.47: read-only Chamber of Limits and
 * Budget Broker snapshot for the live budget panel.
 *
 * Reads the existing cost caps/ledger; never writes caps, never exposes
 * credentials. The actual block for hops/chat still flows through the spend
 * guard (which calls the same pure evaluator).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { evaluateCurrentBudgetBroker } from '@/lib/budget-broker';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const phaseParam = req.nextUrl.searchParams.get('phase');
  const phase = phaseParam === 'plan' || phaseParam === 'review' ? phaseParam : 'write';
  // Neutral snapshot: strategy 'eco' keeps the response a pure budget view;
  // project-specific enforcement happens in spendGuardBlockForProject.
  const decision = evaluateCurrentBudgetBroker({ strategy: 'eco', phase, now: Date.now() });
  return NextResponse.json({
    schema: 'olympus-budget-broker/1',
    ...decision,
  }, { headers: NO_CACHE_HEADERS });
}
