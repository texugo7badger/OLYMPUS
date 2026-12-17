/**
 * /api/olympus/god-activity — v0.1.54: read-only live per-god work, plans,
 * artifacts and measured tokens for one project or global. Safe fields only.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { readGodActivity } from '@/lib/god-activity';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  try {
    const raw = String(req.nextUrl.searchParams.get('project') || 'global').trim();
    if (raw !== 'global' && (!/^[a-zA-Z0-9._-]{1,128}$/.test(raw) || raw.includes('..'))) {
      return NextResponse.json({ ok: false, error: 'invalid project' }, { status: 400, headers: NO_CACHE_HEADERS });
    }
    const snapshot = readGodActivity({ project: raw });
    return NextResponse.json({ ok: true, readOnly: true, ...snapshot }, { headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: 'god activity unavailable' }, { status: 503, headers: NO_CACHE_HEADERS });
  }
}
