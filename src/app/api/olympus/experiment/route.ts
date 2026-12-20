/**
 * /api/olympus/experiment — v0.1.95: A/B/C/D+F experiment on a fixed task set
 * with a published baseline (pure validation; no I/O).
 *
 * GET  (read-auth)  → builds, fixed task set, task set hash and rules.
 * POST (write-auth) → { action: 'run', results } → validated baseline
 *                     { action: 'verify', baseline } → comparability check
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { experiment2026Config, runExperiment, verifyBaseline } from '@/lib/experiment-2026';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({ ok: true, ...experiment2026Config() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  if (body?.action === 'run') {
    const result = runExperiment(Array.isArray(body.results) ? body.results : []);
    return NextResponse.json({ ...result }, { status: result.ok ? 200 : 400, headers: NO_CACHE_HEADERS });
  }
  if (body?.action === 'verify') {
    const check = verifyBaseline(body.baseline);
    return NextResponse.json({ ok: check.comparable, ...check }, { headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({ ok: false, error: "action must be 'run' | 'verify'" }, { status: 400, headers: NO_CACHE_HEADERS });
}
