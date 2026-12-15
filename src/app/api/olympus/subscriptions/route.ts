/**
 * /api/olympus/subscriptions — v0.1.53: live read-only limits for the
 * connected subscriptions (OpenCode Go + ChatGPT/Codex). No credentials are
 * returned or persisted in the response.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { getSubscriptionSnapshot } from '@/lib/subscriptions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  try {
    const force = req.nextUrl.searchParams.get('refresh') === '1';
    const snapshot = await getSubscriptionSnapshot({ force });
    return NextResponse.json({ ok: true, ...snapshot }, { headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'subscription limits unavailable' }, { status: 503, headers: NO_CACHE_HEADERS });
  }
}
