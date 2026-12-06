/**
 * /api/olympus/lanes — v0.1.27: the lane lifecycle surface.
 *
 * GET  → config + the warm lanes this process knows about
 * POST → { action: 'sleep', slug }
 *        { action: 'sleep-all' }
 *        { action: 'hibernate', slug }   (sleep lane + stop its preview)
 *        { action: 'config', patch }     (persist the lifecycle config)
 *
 * A lane with a RUNNING turn or a live walk supervisor is never slept: the
 * route answers 409 with the reason. That is the "sem atrapalhar o user"
 * guarantee — closing a tab cannot kill a campaign that is still working.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import {
  activeProjectSlug,
  isWalkRunning,
  readLaneLifecycle,
  writeLaneLifecycle,
  type LaneLifecycleConfig,
} from '@/lib/lane-lifecycle';
import { listWarmLanes, sleepLaneServer } from '@/lib/hop-runtime/warm-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({
    ok: true,
    config: readLaneLifecycle(),
    activeSlug: activeProjectSlug(),
    lanes: listWarmLanes(),
  }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = null;
  try { body = await req.json(); } catch { /* validated below */ }
  const action = String(body?.action || '');
  if (action === 'config') {
    const patch: Partial<LaneLifecycleConfig> = {};
    const raw = body?.patch;
    if (raw && typeof raw === 'object') {
      if (typeof raw.enabled === 'boolean') patch.enabled = raw.enabled;
      if (Number.isFinite(Number(raw.backgroundIdleMs))) patch.backgroundIdleMs = Number(raw.backgroundIdleMs);
      if (Number.isFinite(Number(raw.activeIdleMs))) patch.activeIdleMs = Number(raw.activeIdleMs);
      if (Number.isFinite(Number(raw.maxWarmLanes))) patch.maxWarmLanes = Number(raw.maxWarmLanes);
      if (Number.isFinite(Number(raw.previewIdleMs))) patch.previewIdleMs = Number(raw.previewIdleMs);
      if (typeof raw.stopPreviewWhenIdle === 'boolean') patch.stopPreviewWhenIdle = raw.stopPreviewWhenIdle;
    }
    return NextResponse.json({ ok: true, config: writeLaneLifecycle(patch) }, { headers: NO_CACHE_HEADERS });
  }

  if (action === 'sleep-all') {
    // A walk between hops has activeTurns=0 but still owns its lane; the
    // manual sweep must respect the supervisor, not just the turn counter.
    const slept: number[] = [];
    const skipped: number[] = [];
    for (const lane of listWarmLanes()) {
      if (await isWalkRunning(lane.slug)) { skipped.push(lane.pid); continue; }
      const res = sleepLaneServer(lane.slug);
      if (res.ok && res.pid) slept.push(res.pid);
      else skipped.push(lane.pid);
    }
    return NextResponse.json({ slept, skipped }, { headers: NO_CACHE_HEADERS });
  }

  const slug = String(body?.slug || '').trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)) {
    return NextResponse.json({ ok: false, error: 'invalid slug' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  if (action !== 'sleep' && action !== 'hibernate') {
    return NextResponse.json({ ok: false, error: `unknown action: ${action || '(none)'}` }, { status: 400, headers: NO_CACHE_HEADERS });
  }

  // A live walk owns the lane until it settles: never cut it from a tab close.
  if (await isWalkRunning(slug)) {
    return NextResponse.json(
      { ok: false, reason: 'walk-running', slug, note: 'The walk supervisor is alive; the lane stays warm until it settles.' },
      { status: 409, headers: NO_CACHE_HEADERS },
    );
  }

  const lane = sleepLaneServer(slug);
  if (!lane.ok) {
    return NextResponse.json(
      { ok: false, slug, lane },
      { status: 409, headers: NO_CACHE_HEADERS },
    );
  }
  let preview: { stopped: boolean; reason?: string; error?: string } | null = null;
  if (action === 'hibernate') {
    try {
      const mod = await import('@/lib/dev-server-manager');
      const status = await mod.status(slug);
      if (!status.running) {
        preview = { stopped: false, reason: 'not-running' };
      } else {
        const res = await mod.stop(slug, 5_000);
        preview = { stopped: Boolean(res.ok), ...(res.error ? { error: res.error } : {}) };
      }
    } catch (e: any) {
      preview = { stopped: false, error: e?.message || String(e) };
    }
  }

  return NextResponse.json(
    { ok: lane.ok, slug, lane, ...(preview ? { preview } : {}) },
    { status: lane.ok ? 200 : 409, headers: NO_CACHE_HEADERS },
  );
}
