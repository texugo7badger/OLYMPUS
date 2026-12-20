/**
 * /api/olympus/exchange/capsules — v0.1.88: community exchange via encrypted
 * capsules (create, open, review, import with explicit approval).
 *
 * GET  (read-auth)  → schema, kinds, licenses, rules.
 * POST (write-auth) → { action: 'create', payload, passphrase, meta }
 *                     { action: 'open', capsule, passphrase }
 *                     { action: 'review', capsule }
 *                     { action: 'import', capsule, passphrase, approve }
 *
 * Pure computation: this route never publishes or writes to disk.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import {
  communityExchangeConfig, createCapsule, importCapsule, openCapsule, reviewCapsule,
} from '@/lib/community-exchange';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({ ok: true, ...communityExchangeConfig() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const action = String(body?.action || '');
  if (action === 'create') {
    try {
      const capsule = createCapsule(body.payload, String(body.passphrase || ''), body.meta);
      return NextResponse.json({ ok: true, capsule }, { headers: NO_CACHE_HEADERS });
    } catch (e: any) {
      return NextResponse.json({ ok: false, error: e?.message || 'could not create capsule' }, { status: 400, headers: NO_CACHE_HEADERS });
    }
  }
  if (action === 'open') {
    const result = openCapsule(body.capsule, String(body.passphrase || ''));
    return NextResponse.json({ ...result }, { status: result.ok ? 200 : 400, headers: NO_CACHE_HEADERS });
  }
  if (action === 'review') {
    const review = reviewCapsule(body.capsule);
    return NextResponse.json({ ok: true, review }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'import') {
    const result = importCapsule(body.capsule, String(body.passphrase || ''), body.approve === true);
    return NextResponse.json({ ...result }, { status: result.ok ? 200 : 403, headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({ ok: false, error: "action must be 'create' | 'open' | 'review' | 'import'" }, { status: 400, headers: NO_CACHE_HEADERS });
}
