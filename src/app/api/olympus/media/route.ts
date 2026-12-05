/**
 * /api/olympus/media — v0.1.24: the honest Media & Growth matrix.
 *
 * Read-only: hardware probe, the live image ladder (free/BYOK), the Craft
 * app maturity labels and the guardrails. No generation and no spend here.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { probeMedia } from '@/lib/media-capabilities';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  try {
    const report = await probeMedia();
    return NextResponse.json({ ok: true, ...report }, { headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || String(e) }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}
