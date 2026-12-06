/**
 * /api/olympus/hop-variant — v0.1.25: the persisted Optimization lever.
 *
 * GET  → the saved preference, the env override and the effective variant.
 * POST → { variant: 'standard' | 'low' | 'high' | 'max' | 'minimal' }.
 *
 * The walker reads the preference at the next hop boundary; an explicit
 * OLYMPUS_HOP_VARIANT always wins. Nothing here touches a running hop.
 *
 * License: AGPL-3.0-or-later.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import {
  KNOWN_HOP_VARIANTS, hopVariantPath, readHopVariantPreference, resolveHopVariant,
  writeHopVariantPreference,
} from '@/lib/hop-runtime/walker';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const preference = readHopVariantPreference() ?? 'standard';
  const env = resolveHopVariant();
  return NextResponse.json({
    ok: true,
    preference,
    env,
    effective: env ?? (preference === 'standard' ? null : preference),
    path: hopVariantPath(),
  }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const requested = String(body?.variant ?? '').trim().toLowerCase();
  if (requested !== 'standard' && !KNOWN_HOP_VARIANTS.has(requested)) {
    return NextResponse.json({ ok: false, error: 'unknown variant' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const written = writeHopVariantPreference(requested === 'standard' ? null : requested);
  return NextResponse.json({
    ok: true,
    preference: written ?? 'standard',
    env: resolveHopVariant(),
    effective: resolveHopVariant() ?? written,
  }, { headers: NO_CACHE_HEADERS });
}
