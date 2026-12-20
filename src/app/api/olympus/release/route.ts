/**
 * /api/olympus/release — v0.2.0: release verification, self-dev branch policy
 * and builds A–D fallback matrix (pure validation; no I/O).
 *
 * GET  (read-auth)  → config, fallback matrix, self-dev policy.
 * POST (write-auth) → { action: 'verify', release }
 *                     { action: 'self-dev', branch, reviewed?, target? }
 *                     { action: 'fallback', build, failedPrimary? }
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { fallbackFor, guardSelfDev, release020Config, verifyRelease } from '@/lib/release-020';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({ ok: true, ...release020Config() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const action = String(body?.action || '');
  if (action === 'verify') {
    const check = verifyRelease(body.release ?? {});
    return NextResponse.json({ ...check }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'self-dev') {
    const verdict = guardSelfDev(body.branch, { reviewed: body.reviewed === true, target: body.target });
    return NextResponse.json({ ok: verdict.allowed, verdict }, { status: verdict.allowed ? 200 : 409, headers: NO_CACHE_HEADERS });
  }
  if (action === 'fallback') {
    return NextResponse.json({ ok: true, build: String(body.build || '').toUpperCase(), lanes: fallbackFor(body.build, body.failedPrimary !== false) }, { headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({ ok: false, error: "action must be 'verify' | 'self-dev' | 'fallback'" }, { status: 400, headers: NO_CACHE_HEADERS });
}
