/**
 * /api/olympus/model-pulse — v0.2.10: active model per god, phase routing and
 * Astra/ChatGPT 5h+month availability for the Global console.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { buildModelPulse } from '@/lib/model-pulse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  try {
    const project = req.nextUrl.searchParams.get('project');
    const pulse = await buildModelPulse({ project: project || null });
    return NextResponse.json(pulse, { headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'model pulse unavailable' }, { status: 503, headers: NO_CACHE_HEADERS });
  }
}
