import { NextResponse, type NextRequest } from 'next/server';
import { requireAuth } from '@/lib/auth';

export const config = { matcher: '/api/:path*' };

function isSameOrigin(request: NextRequest): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site === 'same-site' || site === 'cross-site') return false;
  const origin = request.headers.get('origin') || request.headers.get('referer');
  if (!origin) return true;
  try {
    const url = new URL(origin);
    return (url.protocol === 'http:' || url.protocol === 'https:')
      && url.host === request.headers.get('host')?.trim().toLowerCase();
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
