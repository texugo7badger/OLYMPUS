/**
 * /api/olympus/symphony — v0.1.76: Symphony 2026 rules endpoint.
 *
 * GET  (read-auth)  → configuration + constants (cycles, quality cap, cache floor).
 * POST (write-auth) → validate one operation:
 *   { action: 'return_to', god, slice, cycle?, reason? }
 *   { action: 'claim', surface, god, hopId, writers? }
 *   { action: 'review', gatesPassed, rubricScore, sliceBudgetUsd, judgmentSpentUsd, estimatedJudgmentUsd }
 *   { action: 'budget', sliceBudgetUsd, judgmentSpentUsd?, cacheHitRate?, cycles? }
 *
 * Pure validation: the walker owns state; this route never mutates plans.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import {
  checkSymphonyBudget,
  claimSurface,
  layeredReview,
  returnTo,
  symphony2026Config,
  type SurfaceRegistry,
} from '@/lib/symphony-2026';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({ ok: true, ...symphony2026Config() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const action = String(body?.action || '');
  if (action === 'return_to') {
    const result = returnTo({ god: body.god, slice: body.slice, reason: body.reason, cycle: body.cycle });
    return NextResponse.json({ ...result }, { status: result.ok ? 200 : 400, headers: NO_CACHE_HEADERS });
  }
  if (action === 'claim') {
    const registry: SurfaceRegistry = body?.writers && typeof body.writers === 'object'
      ? { writers: body.writers }
      : { writers: {} };
    const result = claimSurface(registry, { surface: body.surface, god: body.god, hopId: body.hopId });
    return NextResponse.json({ ...result }, { status: result.ok ? 200 : 409, headers: NO_CACHE_HEADERS });
  }
  if (action === 'review') {
    const decision = layeredReview({
      gatesPassed: body.gatesPassed === true,
      rubricScore: Number(body.rubricScore) || 0,
      rubricFloor: typeof body.rubricFloor === 'number' ? body.rubricFloor : undefined,
      estimatedJudgmentUsd: Number(body.estimatedJudgmentUsd) || 0,
      sliceBudgetUsd: Number(body.sliceBudgetUsd) || 0,
      judgmentSpentUsd: Number(body.judgmentSpentUsd) || 0,
    });
    return NextResponse.json({ ok: true, decision }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'budget') {
    const verdict = checkSymphonyBudget({
      sliceBudgetUsd: Number(body.sliceBudgetUsd) || 0,
      judgmentSpentUsd: Number(body.judgmentSpentUsd) || 0,
      cacheHitRate: typeof body.cacheHitRate === 'number' ? body.cacheHitRate : undefined,
      cycles: typeof body.cycles === 'number' ? body.cycles : undefined,
    });
    return NextResponse.json({ ok: verdict.ok, verdict }, { headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({ ok: false, error: "action must be 'return_to' | 'claim' | 'review' | 'budget'" }, { status: 400, headers: NO_CACHE_HEADERS });
}
