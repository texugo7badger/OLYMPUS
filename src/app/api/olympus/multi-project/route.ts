/**
 * /api/olympus/multi-project — v0.1.40.
 *
 * GET  → the local capacity mode (auto/manual) and its ceilings.
 * POST → switch mode and/or set maxWalks / maxPreviews / maxOpenTabs /
 *        quotaBlocks / floorMb. This is the control the Parthenon and
 *        Settings use; it never starts or kills a process by itself.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { readMultiProject, writeMultiProject } from '@/lib/multi-project';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({ ok: true, config: readMultiProject() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = null;
  try { body = await req.json(); } catch { /* validated below */ }
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ ok: false, error: 'body must be an object' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const config = writeMultiProject({
    mode: body.mode,
    maxWalks: body.maxWalks,
    maxPreviews: body.maxPreviews,
    maxOpenTabs: body.maxOpenTabs,
    quotaBlocks: body.quotaBlocks,
    floorMb: body.floorMb,
  });
  return NextResponse.json({ ok: true, config }, { headers: NO_CACHE_HEADERS });
}
