/**
 * /api/olympus/budget-guard — v0.1.27: Budget-only by default.
 *
 * GET  → the current guard + the tiers it would block
 * POST → { mode: 'budget' | 'open', allowBalanced?: boolean }
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { budgetGuardBlock, readBudgetGuard, writeBudgetGuard } from '@/lib/budget-guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({
    ok: true,
    guard: readBudgetGuard(),
    allowed: ['local', 'go-eco', 'go-budget', ...(readBudgetGuard().allowBalanced ? ['go-balanced'] : [])],
    blocked: ['go-quality', 'go-ultra', 'go-max-quality', 'zen-max-quality', 'zen-balanced', 'zen-budget'],
  }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = null;
  try { body = await req.json(); } catch { /* validated below */ }
  // A write that would leave the guard in an unknown state is refused; the
  // two-mode contract is the whole point of this file.
  if (body?.mode !== undefined && body.mode !== 'budget' && body.mode !== 'open') {
    return NextResponse.json({ ok: false, error: "mode must be 'budget' or 'open'" }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const guard = writeBudgetGuard({
    ...(body?.mode ? { mode: body.mode } : {}),
    ...(typeof body?.allowBalanced === 'boolean' ? { allowBalanced: body.allowBalanced } : {}),
  });
  // The apply path is deterministic; a guard change is visible immediately.
  const probe = guard.mode === 'budget' ? budgetGuardBlock('go-quality') : null;
  return NextResponse.json({ ok: true, guard, qualityBlocked: Boolean(probe), reason: probe }, { headers: NO_CACHE_HEADERS });
}
