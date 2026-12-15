/**
 * /api/olympus/visible-thinking — v0.1.52: read-only seven-block narrative
 * for one project lane. Simple is the default; `mode=advanced` reveals safe
 * detail rows. requireReadAuth + the shared safe lane resolver; no writes.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { getVaultRoot } from '@/lib/vault-root';
import { resolveProjectLane } from '@/lib/project-lane';
import { VISIBLE_THINKING_SCHEMA, readVisibleThinking } from '@/lib/visible-thinking-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const resolved = resolveProjectLane(getVaultRoot(), req.nextUrl.searchParams.get('slug'));
  if (!resolved.ok) {
    return NextResponse.json(
      { ok: false, schema: VISIBLE_THINKING_SCHEMA, error: resolved.status === 400 ? 'invalid slug' : 'no lane' },
      { status: resolved.status, headers: NO_CACHE_HEADERS },
    );
  }
  const rawMode = req.nextUrl.searchParams.get('mode');
  const mode = rawMode === 'advanced' ? 'advanced' : 'simple';
  try {
    const thinking = readVisibleThinking(resolved.lane, {
      mode, now: Date.now(), turnId: req.nextUrl.searchParams.get('turnId'),
      campaignId: req.nextUrl.searchParams.get('campaignId'),
    });
    return NextResponse.json({ ok: true, readOnly: true, ...thinking }, { headers: NO_CACHE_HEADERS });
  } catch {
    return NextResponse.json(
      { ok: false, schema: VISIBLE_THINKING_SCHEMA, error: 'visible thinking unavailable' },
      { status: 503, headers: NO_CACHE_HEADERS },
    );
  }
}
