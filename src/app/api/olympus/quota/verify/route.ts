/**
 * /api/olympus/quota/verify — v0.2.4 (#417): read-only quota verification
 * evaluation (no network calls, no credentials handled here).
 *
 * GET  (read-auth)  → honest provider support matrix + rules.
 * POST (write-auth) → { action: 'evaluate', observation, activeAccountId, model, plan }
 *                     { action: 'manual', provider, accountId?, plan?, model?, windows[] }
 *                     { action: 'estimate', provider, accountId?, plan?, model?, windows[] }
 *                     { action: 'account-change', observation, activeAccountId }
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import {
  canAuthorizeModelCall, detectAccountChange, localEstimate, manualObservation,
  publicObservation, supportMatrix,
} from '@/lib/quota-verification';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({ ok: true, ...supportMatrix() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const action = String(body?.action || '');
  if (action === 'evaluate') {
    const verdict = canAuthorizeModelCall({ observation: body.observation, activeAccountId: String(body.activeAccountId || ''), model: String(body.model || ''), plan: String(body.plan || '') });
    return NextResponse.json({ ok: true, verdict, observation: body.observation ? publicObservation(body.observation) : null }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'manual' || action === 'estimate') {
    const obs = action === 'manual'
      ? manualObservation({ provider: body.provider, accountId: body.accountId, plan: body.plan, model: body.model, windows: body.windows || [], observedAt: body.observedAt, freshnessMs: body.freshnessMs, note: body.note })
      : localEstimate({ provider: body.provider, accountId: body.accountId, plan: body.plan, model: body.model, windows: body.windows || [], observedAt: body.observedAt });
    const verdict = canAuthorizeModelCall({ observation: obs, activeAccountId: String(body.accountId || ''), model: String(body.model || ''), plan: String(body.plan || '') });
    return NextResponse.json({ ok: true, observation: publicObservation(obs), verdict }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'account-change') {
    const check = detectAccountChange(body.observation, String(body.activeAccountId || ''));
    return NextResponse.json({ ok: true, ...check }, { headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({ ok: false, error: "action must be 'evaluate' | 'manual' | 'estimate' | 'account-change'" }, { status: 400, headers: NO_CACHE_HEADERS });
}
