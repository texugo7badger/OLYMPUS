/**
 * /api/olympus/astra-permission — v0.2.11: explicit permission + spend
 * estimate for every Astra use.
 *
 * GET  (read-auth)  → active grant, pending request, recent history, estimate.
 * POST (write-auth) → request | approve | deny | revoke (mutations need confirm:true).
 *
 * Astra is never used without an active, user-approved grant carrying an
 * estimate. Subscription quota by default; PAYG is never automatic.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import {
  approveAstraPermission,
  astraPermissionStatus,
  createAstraPermissionRequest,
  denyAstraPermission,
  estimateAstraSpend,
  revokeAstraPermissions,
} from '@/lib/astra-permission';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const phase = req.nextUrl.searchParams.get('phase') || 'plan';
  return NextResponse.json({
    ok: true,
    ...astraPermissionStatus(),
    estimate: estimateAstraSpend({ phase }),
  }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const action = String(body?.action || '');
  if (action === 'request') {
    const request = createAstraPermissionRequest({
      task: String(body?.task || 'Interactive planning/review').slice(0, 300),
      phase: String(body?.phase || 'plan'),
      reason: String(body?.reason || 'Requested from the Global console'),
      calls: body?.calls,
      tokensIn: body?.tokensIn,
      tokensOut: body?.tokensOut,
      billing: body?.billing === 'cloudflare-payg' ? 'cloudflare-payg' : 'subscription-quota',
    });
    return NextResponse.json({ ok: true, request, ...astraPermissionStatus() }, { headers: NO_CACHE_HEADERS });
  }
  if (body?.confirm !== true) {
    return NextResponse.json({ ok: false, error: 'confirm=true is required' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  if (action === 'approve') {
    const approved = approveAstraPermission(String(body?.id || ''), { ttlMs: body?.ttlMs, decidedBy: 'user' });
    if (!approved) return NextResponse.json({ ok: false, error: 'pending request not found' }, { status: 404, headers: NO_CACHE_HEADERS });
    return NextResponse.json({ ok: true, approved, ...astraPermissionStatus() }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'deny') {
    const deniedReq = denyAstraPermission(String(body?.id || ''));
    if (!deniedReq) return NextResponse.json({ ok: false, error: 'pending request not found' }, { status: 404, headers: NO_CACHE_HEADERS });
    return NextResponse.json({ ok: true, denied: deniedReq, ...astraPermissionStatus() }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'revoke') {
    const revoked = revokeAstraPermissions();
    return NextResponse.json({ ok: true, revoked, ...astraPermissionStatus() }, { headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({ ok: false, error: "action must be 'request', 'approve', 'deny' or 'revoke'" }, { status: 400, headers: NO_CACHE_HEADERS });
}
