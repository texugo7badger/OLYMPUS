/**
 * /api/olympus/odometer — v0.1.51: read-only per-lap / per-hop odometer for
 * one project lane. Safe slug resolution under <vault>/02_Projects/<slug>
 * (no path traversal); requireReadAuth Host/Origin guard; no writes; never
 * exposes prompts, reasoning or provider payloads.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { getVaultRoot } from '@/lib/vault-root';
import { resolveProjectLane } from '@/lib/project-lane';
import { ODOMETER_SCHEMA, readLapOdometer } from '@/lib/lap-odometer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const resolved = resolveProjectLane(getVaultRoot(), req.nextUrl.searchParams.get('slug'));
  if (!resolved.ok) {
    return NextResponse.json(
      { ok: false, schema: ODOMETER_SCHEMA, error: resolved.status === 400 ? 'invalid slug' : 'no lane' },
      { status: resolved.status, headers: NO_CACHE_HEADERS },
    );
  }
  try {
    const odometer = readLapOdometer(resolved.lane, { now: Date.now() });
    return NextResponse.json({ ok: true, readOnly: true, ...odometer }, { headers: NO_CACHE_HEADERS });
  } catch {
    return NextResponse.json({ ok: false, schema: ODOMETER_SCHEMA, error: 'odometer unavailable' }, { status: 503, headers: NO_CACHE_HEADERS });
  }
}
