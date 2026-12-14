/**
 * POST /api/olympus/mobile/session — v0.1.45.
 *
 * Identical mode: the phone exchanges the `#t=` capability token for the
 * desktop's httpOnly cookie once, then the full Shell 2.0 loads on the same
 * origin with the same read/write auth as the Electron renderer. The token
 * never enters a query string or the address bar after this call.
 *
 * Body: { token: string }
 * Response: { ok: true } + Set-Cookie olympus_token (HttpOnly, SameSite=Strict)
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { tokenPath } from '@/lib/mobile-pairing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function expectedToken(): string | null {
  try {
    const token = fs.readFileSync(tokenPath(), 'utf-8').trim();
    return token || null;
  } catch {
    return null;
  }
}

function sameSecret(a: string, b: string): boolean {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);
  if (aa.length !== bb.length) return false;
  return crypto.timingSafeEqual(aa, bb);
}

export async function POST(req: NextRequest) {
  const expected = expectedToken();
  if (!expected) {
    return NextResponse.json(
      { ok: false, error: 'No pairing token on this desktop. Open Mobile companion once to create it.' },
      { status: 500, headers: NO_CACHE_HEADERS },
    );
  }
  let body: { token?: unknown } = {};
  try { body = await req.json(); } catch { body = {}; }
  const provided = typeof body?.token === 'string' ? body.token.trim() : '';
  if (!provided || !sameSecret(provided, expected)) {
    return NextResponse.json({ ok: false, error: 'Invalid pairing token' }, { status: 401, headers: NO_CACHE_HEADERS });
  }
  const secure = req.headers.get('x-forwarded-proto') === 'https' || req.nextUrl.protocol === 'https:';
  const res = NextResponse.json({ ok: true, mode: 'identical' }, { headers: NO_CACHE_HEADERS });
  res.cookies.set({
    name: 'olympus_token',
    value: expected,
    httpOnly: true,
    sameSite: 'strict',
    secure,
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
