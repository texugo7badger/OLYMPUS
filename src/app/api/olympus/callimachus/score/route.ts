/**
 * /api/olympus/callimachus/score — v0.1.90: Callimachus composite score,
 * daily discovery, post-canary quick-circuits, benchmark intake and price
 * ledger (pure validation; no I/O).
 *
 * GET  (read-auth)  → config + weights + floors.
 * POST (write-auth) → { action: 'composite', ... } | { action: 'discovery', candidates }
 *                     { action: 'quick-circuit', canaryStatus, samples, confidence }
 *                     { action: 'benchmark', row } | { action: 'price', entry }
 *                     { action: 'ledger', entries }
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import {
  callimachus2026Config, compositeScore, dailyDiscovery, normalizeBenchmarkRow,
  normalizePriceEntry, priceLedgerRow, quickCircuitAfterCanary, sortPriceLedger,
} from '@/lib/callimachus-2026';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({ ok: true, ...callimachus2026Config() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const action = String(body?.action || '');
  if (action === 'composite') {
    const result = compositeScore({
      quality: Number(body.quality), costUsd: Number(body.costUsd), latencyMs: Number(body.latencyMs),
      successRate: Number(body.successRate), costCeilingUsd: body.costCeilingUsd, latencyCeilingMs: body.latencyCeilingMs,
    });
    return NextResponse.json({ ok: true, result }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'discovery') {
    const result = dailyDiscovery(Array.isArray(body.candidates) ? body.candidates : []);
    return NextResponse.json({ ok: true, discovery: result }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'quick-circuit') {
    const verdict = quickCircuitAfterCanary({ canaryStatus: body.canaryStatus, samples: Number(body.samples), confidence: Number(body.confidence) });
    return NextResponse.json({ ok: true, verdict }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'benchmark') {
    const result = normalizeBenchmarkRow(body.row ?? {});
    return NextResponse.json({ ...result }, { status: result.ok ? 200 : 400, headers: NO_CACHE_HEADERS });
  }
  if (action === 'price') {
    const result = normalizePriceEntry(body.entry ?? {});
    if (!result.ok || !result.row) return NextResponse.json({ ...result }, { status: 400, headers: NO_CACHE_HEADERS });
    return NextResponse.json({ ok: true, entry: priceLedgerRow(result.row) }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'ledger') {
    const entries = (Array.isArray(body.entries) ? body.entries : [])
      .map((e: any) => normalizePriceEntry(e))
      .filter((r: any) => r.ok)
      .map((r: any) => r.row);
    return NextResponse.json({ ok: true, ledger: sortPriceLedger(entries) }, { headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({ ok: false, error: "action must be 'composite' | 'discovery' | 'quick-circuit' | 'benchmark' | 'price' | 'ledger'" }, { status: 400, headers: NO_CACHE_HEADERS });
}
