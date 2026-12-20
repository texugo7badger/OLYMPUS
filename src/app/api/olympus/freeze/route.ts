/**
 * /api/olympus/freeze — v0.1.99: final calibration, pruning and feature freeze
 * (pure validation; no I/O).
 *
 * GET  (read-auth)  → freeze status, frozen surfaces/panes, allowlist, rules.
 * POST (write-auth) → { action: 'guard', change }
 *                     { action: 'prune', items, unusedDays? }
 *                     { action: 'calibrate', lanes }
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { calibrateLanes, freeze2026Config, guardChange, planPruning } from '@/lib/freeze-2026';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({ ok: true, ...freeze2026Config() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const action = String(body?.action || '');
  if (action === 'guard') {
    const verdict = guardChange(body.change ?? {});
    return NextResponse.json({ ok: verdict.allowed, verdict }, { status: verdict.allowed ? 200 : 409, headers: NO_CACHE_HEADERS });
  }
  if (action === 'prune') {
    const report = planPruning(Array.isArray(body.items) ? body.items : [], Date.now(), typeof body.unusedDays === 'number' ? body.unusedDays : 45);
    return NextResponse.json({ ok: true, report }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'calibrate') {
    const result = calibrateLanes(Array.isArray(body.lanes) ? body.lanes : []);
    return NextResponse.json({ ok: true, result }, { headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({ ok: false, error: "action must be 'guard' | 'prune' | 'calibrate'" }, { status: 400, headers: NO_CACHE_HEADERS });
}
