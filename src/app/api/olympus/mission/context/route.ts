/**
 * /api/olympus/mission/context — v0.1.53: receive an external CLI project
 * context, encrypt it locally and refresh private benchmarks. Nothing is
 * published or sent over the network.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { listMissionContexts, loadMissionPreferences, openMissionContext, refreshMissionBenchmarks, saveMissionContext } from '@/lib/mission-benchmarks';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET ?slug= → latest private context for that project (decrypted locally, read auth). */
export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  try {
    const slug = String(req.nextUrl.searchParams.get('slug') || '').trim();
    if (!/^[a-zA-Z0-9._-]{1,128}$/.test(slug) || slug.includes('..')) {
      return NextResponse.json({ ok: false, error: 'invalid slug' }, { status: 400, headers: NO_CACHE_HEADERS });
    }
    const meta = listMissionContexts().find((c) => c.slug === slug);
    if (!meta) return NextResponse.json({ ok: true, readOnly: true, context: null }, { headers: NO_CACHE_HEADERS });
    const context = openMissionContext(meta.id);
    if (!context) return NextResponse.json({ ok: false, error: 'context unreadable' }, { status: 500, headers: NO_CACHE_HEADERS });
    return NextResponse.json({ ok: true, readOnly: true, meta, context }, { headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'context read failed' }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  try {
    const body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ ok: false, error: 'invalid body' }, { status: 400, headers: NO_CACHE_HEADERS });
    }
    const meta = saveMissionContext({
      slug: body.slug,
      title: body.title,
      content: body.content,
      files: body.files,
      source: body.source || 'external-cli',
    });
    const prefs = loadMissionPreferences();
    if (prefs.autoBenchmark || prefs.autoSession) {
      try { refreshMissionBenchmarks(); } catch { /* benchmark refresh never blocks context receipt */ }
    }
    return NextResponse.json({ ok: true, readOnly: false, private: true, context: meta }, { headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'context import failed' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
}
