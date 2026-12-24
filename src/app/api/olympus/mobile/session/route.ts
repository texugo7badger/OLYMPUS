/**
 * POST /api/olympus/mobile/session — v0.1.45 / v0.1.57.
 *
 * Two exchanges share this endpoint:
 *
 *  1. Secure device pairing (v0.1.57): body `{ code, deviceName }` redeems a
 *     one-use HTTPS pairing code for a scoped, revocable device credential.
 *     The credential is returned exactly once and is not written to a cookie;
 *     only its verifier is persisted by the locked mobile device store.
 *
 *  2. Legacy identical mode (v0.1.45): body `{ token }` exchanges the `#t=`
 *     capability token for the desktop's httpOnly cookie once, then the full
 *     Shell 2.0 loads on the same origin with the same read/write auth as the
 *     Electron renderer. The token never enters a query string or the address
 *     bar after this call.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { tokenPath } from '@/lib/mobile-pairing';
import { getNetworkMode, resolveMobileRequestOrigin } from '@/lib/auth';
import { createMobileDeviceStore } from '@/lib/mobile-device-store';
import { olympusHome } from '@/lib/mobile-pairing';
import { createMobilePairingRateLimiter } from '@/lib/mobile-pairing-rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const redemptionLimiter = createMobilePairingRateLimiter();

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

async function readJsonBody(req: NextRequest): Promise<{ ok: true; body: any } | { ok: false; response: NextResponse }> {
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf8') > 4096) {
      return { ok: false, response: NextResponse.json({ ok: false, error: 'request body too large' }, { status: 413, headers: NO_CACHE_HEADERS }) };
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, response: NextResponse.json({ ok: false, error: 'Invalid pairing request.' }, { status: 400, headers: NO_CACHE_HEADERS }) };
    }
    return { ok: true, body: parsed };
  } catch {
    return { ok: false, response: NextResponse.json({ ok: false, error: 'Invalid pairing request.' }, { status: 400, headers: NO_CACHE_HEADERS }) };
  }
}

async function redeemPairingCode(req: NextRequest, body: any): Promise<NextResponse> {
  const origin = resolveMobileRequestOrigin(req, getNetworkMode());
  if (!origin || req.headers.get('origin') !== origin) {
    return NextResponse.json({ ok: false, error: 'Secure same-origin pairing is required.' }, { status: 403, headers: NO_CACHE_HEADERS });
  }
  if (!redemptionLimiter.allow(origin, Date.now())) {
    return NextResponse.json(
      { ok: false, error: 'Too many pairing attempts. Try again shortly.' },
      { status: 429, headers: { ...NO_CACHE_HEADERS, 'Retry-After': '60' } },
    );
  }
  const code = typeof body?.code === 'string' ? body.code : '';
  const deviceName = typeof body?.deviceName === 'string' ? body.deviceName : 'Mobile device';
  if (!/^[A-Za-z0-9_-]{43}$/.test(code) || deviceName.length > 256) {
    return NextResponse.json({ ok: false, error: 'Invalid pairing request.' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  try {
    const result = createMobileDeviceStore(olympusHome()).redeem({
      code,
      origin,
      deviceName,
      now: Date.now(),
    });
    if (!result.ok) {
      const status = result.reason === 'device-limit' ? 409 : 401;
      return NextResponse.json(
        { ok: false, error: result.reason === 'device-limit' ? 'This server has reached its paired-device limit.' : 'Pairing code is invalid, expired, or already used.' },
        { status, headers: NO_CACHE_HEADERS },
      );
    }
    return NextResponse.json({
      ok: true,
      credential: result.credential,
      device: result.device,
    }, { headers: NO_CACHE_HEADERS });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Pairing is temporarily unavailable.' },
      { status: 503, headers: NO_CACHE_HEADERS },
    );
  }
}

/**
 * v0.2.4 — a paired device can revoke its own credential when the user taps
 * "Disconnect this device" (the APK clears its Keystore vault as well). The
 * request must carry the device credential and come from the bound origin.
 */
async function revokeSelf(req: NextRequest): Promise<NextResponse> {
  const auth = req.headers.get('authorization') || '';
  const credential = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!credential.startsWith('oly_device_')) {
    return NextResponse.json({ ok: false, error: 'A paired device credential is required.' }, { status: 401, headers: NO_CACHE_HEADERS });
  }
  const origin = resolveMobileRequestOrigin(req, getNetworkMode());
  const requestOrigin = req.headers.get('origin');
  if (!origin || (requestOrigin !== null && requestOrigin !== origin)) {
    return NextResponse.json({ ok: false, error: 'Same-origin device request is required.' }, { status: 403, headers: NO_CACHE_HEADERS });
  }
  try {
    const store = createMobileDeviceStore(olympusHome());
    const device = store.verify(credential, origin);
    if (!device) {
      return NextResponse.json({ ok: false, error: 'Device credential is invalid or already revoked.' }, { status: 401, headers: NO_CACHE_HEADERS });
    }
    store.revokeDevice(device.id, Date.now());
    return NextResponse.json({ ok: true, revoked: true, deviceId: device.id }, { headers: NO_CACHE_HEADERS });
  } catch {
    return NextResponse.json({ ok: false, error: 'Device revocation failed.' }, { status: 503, headers: NO_CACHE_HEADERS });
  }
}

async function exchangeLegacyToken(req: NextRequest, body: any): Promise<NextResponse> {
  const secure = req.headers.get('x-forwarded-proto') === 'https' || req.nextUrl.protocol === 'https:';
  const provided = typeof body?.token === 'string' ? body.token.trim() : '';
  // v0.2.13 — a paired device (scoped `oly_device_…` credential) can open the
  // full Shell 2.0. The cookie carries the same revocable device credential
  // plus a shell marker; auth still verifies the device on every request.
  if (provided.startsWith('oly_device_')) {
    const origin = resolveMobileRequestOrigin(req, getNetworkMode());
    if (!origin || req.headers.get('origin') !== origin) {
      return NextResponse.json({ ok: false, error: 'Same-origin device request is required.' }, { status: 403, headers: NO_CACHE_HEADERS });
    }
    const device = createMobileDeviceStore(olympusHome()).verify(provided, origin);
    if (!device) {
      return NextResponse.json({ ok: false, error: 'Device credential is invalid or already revoked.' }, { status: 401, headers: NO_CACHE_HEADERS });
    }
    // v0.2.14 — the full-shell cookie must not outlive a finite device
    // session: Max-Age follows device.expiresAt (infinite devices keep the
    // 30-day default). Auth still verifies the device on every request.
    const expiresAt = typeof device.expiresAt === 'number' && Number.isFinite(device.expiresAt) ? device.expiresAt : null;
    const maxAge = expiresAt ? Math.max(0, Math.floor((expiresAt - Date.now()) / 1000)) : 60 * 60 * 24 * 30;
    const res = NextResponse.json({ ok: true, mode: 'identical', expiresAt }, { headers: NO_CACHE_HEADERS });
    res.cookies.set({ name: 'olympus_token', value: provided, httpOnly: true, sameSite: 'strict', secure, path: '/', maxAge });
    res.cookies.set({ name: 'olympus_shell', value: '1', httpOnly: true, sameSite: 'strict', secure, path: '/', maxAge });
    return res;
  }
  const expected = expectedToken();
  if (!expected) {
    return NextResponse.json(
      { ok: false, error: 'No pairing token on this desktop. Open Mobile companion once to create it.' },
      { status: 500, headers: NO_CACHE_HEADERS },
    );
  }
  if (!provided || !sameSecret(provided, expected)) {
    return NextResponse.json({ ok: false, error: 'Invalid pairing token' }, { status: 401, headers: NO_CACHE_HEADERS });
  }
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

export async function POST(req: NextRequest) {
  const parsed = await readJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;
  if (body?.action === 'disconnect') return revokeSelf(req);
  if (Object.prototype.hasOwnProperty.call(body, 'code') && !Object.prototype.hasOwnProperty.call(body, 'token')) {
    return redeemPairingCode(req, body);
  }
  return exchangeLegacyToken(req, body);
}
