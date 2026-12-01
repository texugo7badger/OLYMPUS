/**
 * GET /api/olympus/go-usage — v0.0.81: the GO Plus consumption ledger.
 *
 * Returns the per-model 5h / 7d / month usage priced from the local OpenCode
 * ledger with the public Go catalog. The console is authoritative; this is
 * the in-app instrument, never a fake 0%.
 *
 * POST { plan: 'go' | 'go-plus' | 'go-teams' } — persist the declared plan.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { getFastUsageSnapshot, readGoPlan, writeGoPlan, type GoPlan } from '@/lib/go-usage';
import { ensureLedgerRefresh } from '@/lib/go-ledger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isPlan(v: unknown): v is GoPlan {
  return v === 'go' || v === 'go-plus' || v === 'go-teams';
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const requested = req.nextUrl.searchParams.get('plan');
  const plan = isPlan(requested) ? requested : readGoPlan();
  const snap = getFastUsageSnapshot(plan);
  // Fire-and-forget: the first request warms the incremental ledger, the
  // response never waits for the 812 MB scan.
  void ensureLedgerRefresh();
  const payload = {
    ok: true,
    ...snap.usage,
    catalogSource: snap.catalogSource,
    catalogModels: snap.catalogModels,
    ledgerRows: snap.ledgerRows,
    // v0.1.12 — the compact cache is served immediately; the background pass
    // refreshes it. A cold ledger is honest about it instead of blocking.
    cached: snap.ledgerRows > 0,
    warming: snap.warming === true,
    ledgerAgeMs: snap.ledgerAgeMs ?? null,
  };
  return NextResponse.json(payload, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  if (!isPlan(body?.plan)) {
    return NextResponse.json({ ok: false, error: "plan must be 'go' | 'go-plus' | 'go-teams'" }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  writeGoPlan(body.plan);
  return NextResponse.json({ ok: true, plan: body.plan }, { headers: NO_CACHE_HEADERS });
}
