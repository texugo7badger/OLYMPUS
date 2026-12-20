/**
 * /api/olympus/mission/passphrase — v0.1.68: persistent capsule passphrase.
 *
 * GET  (read-auth)  → { exists, passphrase } (generates one on first use).
 * POST (write-auth) → { action: 'set', passphrase } | { action: 'regenerate' }
 *
 * Stored locally at ~/.olympus/mission-passphrase (0600), never logged or sent
 * anywhere. The Settings screen uses it automatically for capsule encryption.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { ensureMissionPassphrase, generatePassphrase, readMissionPassphrase, writeMissionPassphrase } from '@/lib/mission-passphrase';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const existed = readMissionPassphrase() !== null;
  const { passphrase, generated } = ensureMissionPassphrase();
  return NextResponse.json({ ok: true, exists: existed, generated, passphrase }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const action = String(body?.action || '');
  if (action === 'set') {
    const res = writeMissionPassphrase(String(body?.passphrase ?? ''));
    if (!res.ok) return NextResponse.json({ ok: false, error: res.error }, { status: 400, headers: NO_CACHE_HEADERS });
    return NextResponse.json({ ok: true, passphrase: String(body.passphrase) }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'regenerate') {
    const next = generatePassphrase();
    const res = writeMissionPassphrase(next);
    if (!res.ok) return NextResponse.json({ ok: false, error: res.error }, { status: 500, headers: NO_CACHE_HEADERS });
    return NextResponse.json({ ok: true, generated: true, passphrase: next }, { headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({ ok: false, error: "action must be 'set' or 'regenerate'" }, { status: 400, headers: NO_CACHE_HEADERS });
}
