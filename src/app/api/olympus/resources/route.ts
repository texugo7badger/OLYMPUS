/**
 * /api/olympus/resources — v0.0.39 (R39-01).
 *
 * GET  → the host snapshot: memory, pressure verdict, OLYMPUS process census.
 * POST → { action: 'reclaim' } stops the app chat server (the largest
 *        optional fleet) and answers with the before/after memory truth.
 *
 * Local only: no provider, no cost, no secrets.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { sampleResources, sampleResourcesAsync, resetResourceCache } from '@/lib/resource-governor';
import { capacityAdvice } from '@/lib/capacity-advisor';
import { cleanupServerAsync } from '@/lib/opencode-session';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const resources = await sampleResourcesAsync({ cacheMs: 5_000 });
  return NextResponse.json({ ok: true, resources, capacity: capacityAdvice() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const action = String(body?.action || '');
  if (action !== 'reclaim') {
    return NextResponse.json({ ok: false, error: "action must be 'reclaim'" }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const before = sampleResources();
  let reclaimed = false;
  let freedMb = 0;
  let note = 'nothing had to be stopped';
  try {
    const cleanup = await cleanupServerAsync();
    freedMb = cleanup.freedMb;
    reclaimed = true;
    note = `the app chat server and its MCP tree were stopped (${freedMb} MB); the next prompt recreates them`;
  } catch (e: any) {
    note = `reclaim failed: ${e?.message || String(e)}`;
  }
  // The census cache is stale the moment a fleet dies.
  resetResourceCache();
  const after = await sampleResourcesAsync({ cacheMs: 0 });
  return NextResponse.json({ ok: true, reclaimed, freedMb, note, before, after }, { headers: NO_CACHE_HEADERS });
}
