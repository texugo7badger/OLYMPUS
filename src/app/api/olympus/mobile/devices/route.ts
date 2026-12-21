/**
 * Desktop-authenticated listing and individual revocation for paired mobile
 * devices. Responses contain public metadata only, never credential verifiers.
 *
 * License: AGPL-3.0-or-later.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { createMobileDeviceStore } from '@/lib/mobile-device-store';
import { olympusHome } from '@/lib/mobile-pairing';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEVICE_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export async function GET(req: NextRequest) {
  const authError = requireAuth(req);
  if (authError) return authError;
  try {
    const devices = createMobileDeviceStore(olympusHome()).listDevices();
    return NextResponse.json({ ok: true, devices }, { headers: NO_CACHE_HEADERS });
  } catch {
    return NextResponse.json({ ok: false, error: 'Device list is unavailable.' }, { status: 503, headers: NO_CACHE_HEADERS });
  }
}

export async function DELETE(req: NextRequest) {
  const authError = requireAuth(req);
  if (authError) return authError;
  let body: any;
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf8') > 4096) {
      return NextResponse.json({ ok: false, error: 'request body too large' }, { status: 413, headers: NO_CACHE_HEADERS });
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid device request.' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  try {
    const store = createMobileDeviceStore(olympusHome());
    if (body?.all === true) {
      const result = store.revokeAllDevices(Date.now());
      return NextResponse.json({ ok: true, revoked: true, all: true, count: result.revoked }, { headers: NO_CACHE_HEADERS });
    }
    const deviceId = typeof body?.deviceId === 'string' ? body.deviceId : '';
    if (!DEVICE_ID.test(deviceId)) {
      return NextResponse.json({ ok: false, error: 'Invalid device id.' }, { status: 400, headers: NO_CACHE_HEADERS });
    }
    if (!store.listDevices().some((device) => device.id === deviceId && device.revokedAt === null)) {
      return NextResponse.json({ ok: false, error: 'Device not found.' }, { status: 404, headers: NO_CACHE_HEADERS });
    }
    store.revokeDevice(deviceId, Date.now());
    return NextResponse.json({ ok: true, revoked: true }, { headers: NO_CACHE_HEADERS });
  } catch {
    return NextResponse.json({ ok: false, error: 'Device revocation failed.' }, { status: 503, headers: NO_CACHE_HEADERS });
  }
}
