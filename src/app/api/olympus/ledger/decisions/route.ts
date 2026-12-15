/**
 * /api/olympus/ledger/decisions — v0.1.51: read-only view of the hash-chained
 * decision ledger. No writes, no credentials/prompts; chain verification is
 * returned with the latest N entries. Uses the same requireReadAuth
 * Host/Origin guard as every other read route.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { readDecisionLedger, DECISION_LEDGER_SCHEMA } from '@/lib/decision-ledger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  try {
    const raw = Number(req.nextUrl.searchParams.get('limit'));
    const limit = Number.isFinite(raw) && raw > 0 ? Math.min(500, Math.floor(raw)) : 100;
    const ledger = readDecisionLedger({ limit });
    return NextResponse.json({
      ok: true,
      schema: DECISION_LEDGER_SCHEMA,
      readOnly: true,
      count: ledger.count,
      invalidLines: ledger.invalidLines,
      chainValid: ledger.chainValid,
      brokenSeq: ledger.brokenSeq,
      chainReason: ledger.chainReason,
      tailHash: ledger.tailHash,
      entries: ledger.entries,
    }, { headers: NO_CACHE_HEADERS });
  } catch {
    return NextResponse.json({ ok: false, error: 'decision ledger unavailable' }, { status: 503, headers: NO_CACHE_HEADERS });
  }
}
