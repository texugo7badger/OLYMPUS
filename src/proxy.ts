import { NextResponse, type NextRequest } from 'next/server';
import { requireAuth } from '@/lib/auth';

export const config = { matcher: '/api/:path*' };

function isLoopbackHostHeader(host: string | undefined): boolean {
  const raw = (host || '').trim().toLowerCase();
  if (!raw) return false;
  const name = raw.startsWith('[') ? raw.slice(0, raw.indexOf(']') + 1) : raw.split(':')[0];
  const bare = name.replace(/^\[/, '').replace(/\]$/, '');
  return bare === 'localhost' || bare === '127.0.0.1' || bare === '::1' || bare.startsWith('127.');
}

function isSameOrigin(request: NextRequest): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site === 'same-site' || site === 'cross-site') return false;
  const origin = request.headers.get('origin') || request.headers.get('referer');
  if (!origin) return true;
  try {
    const url = new URL(origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    const host = request.headers.get('host')?.trim().toLowerCase();
    if (host && url.host === host) return true;
    // v0.1.57 — tunnel mode: cloudflared terminates TLS and forwards to the
    // loopback listener with x-forwarded-proto/https + x-forwarded-host. A
    // same-origin phone request names the public HTTPS host in Origin while
    // Host may still be the loopback address.
    const forwardedProto = (request.headers.get('x-forwarded-proto') || '').trim().toLowerCase();
    const forwardedHost = (request.headers.get('x-forwarded-host') || '').trim().toLowerCase();
    if (forwardedProto === 'https' && forwardedHost && url.protocol === 'https:' && url.host === forwardedHost) {
      return isLoopbackHostHeader(host);
    }
    return false;
  } catch {
    return false;
  }
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const { method } = request;
  if (pathname === '/api/olympus/ping' && (method === 'GET' || method === 'HEAD')) {
    return NextResponse.next();
  }
  // v0.2.5 — the unpaired /m connect screen reads public APK release metadata
  // (version, asset, size, SHA-256) and downloads it; no secret is exposed.
  if (pathname === '/api/olympus/mobile/android' && (method === 'GET' || method === 'HEAD')) {
    return NextResponse.next();
  }

  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden: cross-origin API request' }, {
      status: 403,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  // The legacy session exchange verifies its credential in the request body.
  if (pathname === '/api/olympus/mobile/session' && method === 'POST') return NextResponse.next();

  const denied = requireAuth(request);
  if (denied) {
    denied.headers.set('Cache-Control', 'no-store');
    return denied;
  }
  return NextResponse.next();
}
