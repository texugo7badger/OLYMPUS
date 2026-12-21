/**
 * GET  /api/olympus/mobile/pair  → the QR payload (LAN URL + token + mode) and,
 *                                   when a secure HTTPS origin is available, a
 *                                   one-use device enrollment (`securePairing`).
 * POST /api/olympus/mobile/pair  → { action: 'set-mode', mode } | { action: 'rotate' }
 *                                   | { action: 'cancel', pairingId }
 *
 * The legacy payload carries the bearer token, so the route is gated by
 * `requireAuth`: loopback-only Host/Origin in local mode, bearer token in
 * lan/tunnel mode. v0.1.57 adds the one-use HTTPS enrollment whose QR carries
 * only a short-lived code in the URL fragment — never the desktop session
 * token or a reusable device credential.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import { requireAuth, getNetworkMode, resolveMobileRequestOrigin } from '@/lib/auth';
import {
  buildPairPayload,
  ensureSessionToken,
  olympusHome,
  readNetworkMode,
  tokenPath,
  writeNetworkMode,
  type NetworkMode,
} from '@/lib/mobile-pairing';
import { createMobileDeviceStore } from '@/lib/mobile-device-store';
import { parseMobileSessionMode, type MobileSessionMode } from '@/lib/mobile-device-pairing';
import { tunnelStatus, stopTunnel } from '@/lib/mobile-tunnel';
import { lanAddresses, resolvePort } from '@/lib/mobile-pairing';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function tunnelOrigin(): string | null {
  try {
    const status = tunnelStatus();
    if (!status.running || !status.url) return null;
    const url = new URL(status.url);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function pairingOrigin(req: NextRequest): string | null {
  const mode = getNetworkMode();
  if (mode === 'local') return null;
  const remote = tunnelOrigin();
  if (remote) return remote;
  const origin = resolveMobileRequestOrigin(req, mode);
  if (mode !== 'lan' || !origin || !/^http:\/\/(localhost|127\.[\d.]+|0\.0\.0\.0|\[::1\])(:|$)/.test(origin)) return origin;
  const address = lanAddresses()[0];
  return address ? `http://${address}:${resolvePort(req.headers.get('host'))}` : null;
}

async function buildSecurePairing(
  req: NextRequest,
  session: { mode: MobileSessionMode; ttlMs: number | null },
): Promise<Record<string, unknown> | null> {
  const origin = pairingOrigin(req);
  if (!origin) return null;
  try {
    const store = createMobileDeviceStore(olympusHome());
    const now = Date.now();
    const pairing = store.issue({ origin, now, sessionTtlMs: session.ttlMs });
    const widget = store.issue({ origin, now, sessionTtlMs: session.ttlMs });
    const url = new URL('/m', origin);
    url.hash = new URLSearchParams({ pair: pairing.code }).toString();
    const widgetUrl = new URL('/m/widget', origin);
    widgetUrl.hash = new URLSearchParams({ pair: widget.code }).toString();
    let qr: string | null = null;
    let widgetQr: string | null = null;
    try {
      const QR = await import('qrcode');
      const options = { errorCorrectionLevel: 'M' as const, margin: 1, width: 320 };
      qr = await QR.toDataURL(url.toString(), options);
      widgetQr = await QR.toDataURL(widgetUrl.toString(), options);
    } catch { /* the user can still copy the HTTPS URL */ }
    return {
      pairingId: pairing.pairingId,
      widgetPairingId: widget.pairingId,
      expiresAt: new Date(pairing.expiresAt).toISOString(),
      origin,
      url: url.toString(),
      qr,
      widgetUrl: widgetUrl.toString(),
      widgetQr,
      urlSecure: origin.startsWith('https://'),
      widgetSecure: origin.startsWith('https://'),
      sessionMode: session.mode,
      sessionTtlMs: session.ttlMs,
      sessionLabel: session.ttlMs === null ? 'Infinite' : session.mode,
      note: session.ttlMs === null
        ? 'This one-use pairing code expires in five minutes; the paired session stays active until you disconnect it.'
        : `This one-use pairing code expires in five minutes; the paired session expires after ${session.mode}.`,
    };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const authError = requireAuth(req);
  if (authError) return authError;
  try {
    const session = parseMobileSessionMode(req.nextUrl.searchParams.get('session'));
    if (!session) {
      return NextResponse.json(
        { ok: false, error: 'session must be infinite | 24h | 7d | 30d' },
        { status: 400, headers: NO_CACHE_HEADERS },
      );
    }
    const payload = await buildPairPayload({ hostHeader: req.headers.get('host'), includeQr: false });
    const { token: _token, url: _url, qr: _qr, widgetUrl: _widgetUrl, widgetQr: _widgetQr, ...legacySafe } = payload;
    const securePairing = await buildSecurePairing(req, session);
    if (!securePairing) {
      return NextResponse.json({
        ok: true,
        ...legacySafe,
        note: payload.mode === 'local' ? payload.note : 'No usable pairing origin. Check LAN or start HTTPS and try again.',
        sessionMode: session.mode,
        sessionTtlMs: session.ttlMs,
        sessionLabel: session.ttlMs === null ? 'Infinite' : session.mode,
      }, { headers: NO_CACHE_HEADERS });
    }
    // Secure pairing is primary: the QR carries only a one-use code in the
    // fragment, never the desktop session token. The legacy token-bearing
    // URL/QR/token fields are stripped from this response entirely.
    return NextResponse.json({
      ok: true,
      ...legacySafe,
      ...securePairing,
      securePairing,
    }, { headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'pairing failed' }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}

export async function POST(req: NextRequest) {
  const authError = requireAuth(req);
  if (authError) return authError;
  let body: any = {};
  try {
    const raw = await req.text();
    if (Buffer.byteLength(raw, 'utf8') > 4096) {
      return NextResponse.json({ ok: false, error: 'request body too large' }, { status: 413, headers: NO_CACHE_HEADERS });
    }
    body = JSON.parse(raw);
  } catch { body = {}; }
  try {
    if (body?.action === 'rotate') {
      // Revocation: a new secret invalidates every paired phone.
      fs.mkdirSync(olympusHome(), { recursive: true });
      const crypto = await import('node:crypto');
      const token = crypto.randomBytes(32).toString('base64url');
      createMobileDeviceStore(olympusHome()).revokeAllDevices(Date.now());
      fs.writeFileSync(tokenPath(), `${token}\n`, { mode: 0o600 });
      return NextResponse.json({ ok: true, rotated: true }, { headers: NO_CACHE_HEADERS });
    }
    if (body?.action === 'set-mode') {
      const mode = String(body.mode || '') as NetworkMode;
      if (mode !== 'local' && mode !== 'lan' && mode !== 'tunnel') {
        return NextResponse.json({ ok: false, error: 'mode must be local | lan | tunnel' }, { status: 400, headers: NO_CACHE_HEADERS });
      }
      ensureSessionToken();
      if (mode === 'local') stopTunnel();
      writeNetworkMode(mode);
      const current = readNetworkMode();
      return NextResponse.json({
        ok: true,
        mode: current,
        restartRequired: true,
        note: 'The bind is chosen when OLYMPUS starts. Restart the desktop app to apply it.',
      }, { headers: NO_CACHE_HEADERS });
    }
    if (body?.action === 'cancel' && typeof body.pairingId === 'string') {
      createMobileDeviceStore(olympusHome()).revokePairing(body.pairingId);
      return NextResponse.json({ ok: true, cancelled: true }, { headers: NO_CACHE_HEADERS });
    }
    return NextResponse.json({ ok: false, error: 'action must be set-mode | rotate | cancel' }, { status: 400, headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'pairing update failed' }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}
