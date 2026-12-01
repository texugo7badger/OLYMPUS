/**
 * /api/olympus/go-usage/console/raw — v0.1.12: the isolated console's text.
 *
 * The separate GO console window sends its visible body text from its preload
 * to Electron main, which POSTs it here. This route parses the text with the
 * same pure parser the embedded frame used and records the anchor through the
 * existing console route. No credentials are accepted or stored.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { parseGoConsoleText } from '@/lib/go-console-read';
import { POST as recordConsole } from '../route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const text = String(body?.text ?? '');
  if (!text.trim()) {
    return NextResponse.json({ ok: false, error: 'text is required' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const parsed = parseGoConsoleText(text);
  if (!parsed) {
    return NextResponse.json({ ok: false, error: 'login or usage not visible' }, { status: 422, headers: NO_CACHE_HEADERS });
  }
  const headers = new Headers(req.headers);
  headers.set('content-type', 'application/json');
  headers.delete('content-length');
  const inner = new NextRequest(req.url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      plan: 'go-plus',
      ...parsed,
      source: 'browser',
    }),
  });
  return recordConsole(inner);
}
