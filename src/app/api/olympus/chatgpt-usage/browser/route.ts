/**
 * /api/olympus/chatgpt-usage/browser — v0.2.10: browser-measured ChatGPT
 * 5h/month usage anchor. The webview sends only visible text; this route
 * parses and stores percentages with provenance, never credentials.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import {
  assessChatGptBrowserUsage, readChatGptBrowserUsage, writeChatGptBrowserText, writeChatGptBrowserUsage,
} from '@/lib/chatgpt-browser-usage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const usage = readChatGptBrowserUsage();
  return NextResponse.json({
    ok: true,
    usage,
    assessment: assessChatGptBrowserUsage(usage),
  }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const text = typeof body?.text === 'string' ? body.text : '';
  if (text.length > 500_000) {
    return NextResponse.json({ ok: false, error: 'visible page text exceeds 500k characters' }, { status: 413, headers: NO_CACHE_HEADERS });
  }
  const usage = text
    ? writeChatGptBrowserText(text)
    : writeChatGptBrowserUsage({
        h5UsedPct: body?.h5UsedPct, h5RemainingPct: body?.h5RemainingPct,
        monthlyUsedPct: body?.monthlyUsedPct, monthlyRemainingPct: body?.monthlyRemainingPct,
        plan: body?.plan,
      });
  if (!usage) {
    return NextResponse.json({ ok: false, error: 'could not read 5h and monthly usage percentages' }, { status: 422, headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({ ok: true, usage, assessment: assessChatGptBrowserUsage(usage) }, { headers: NO_CACHE_HEADERS });
}
