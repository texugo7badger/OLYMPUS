/**
 * /api/olympus/mission — v0.1.53: private Mission settings, encrypted local
 * benchmarks, explicit capsule export and explicit-only publication approval.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { ensureMissionPassphrase } from '@/lib/mission-passphrase';
import {
  approveGlobalBenchmarkForMission, createAnonymousBenchmarkCapsule, getMissionStatus,
  openMissionContext, refreshMissionBenchmarks, saveMissionPreferences,
} from '@/lib/mission-benchmarks';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  try {
    let status = getMissionStatus();
    if (status.projects.length === 0 && status.preferences.autoBenchmark) {
      try { refreshMissionBenchmarks(); status = getMissionStatus(); } catch { /* show the empty truthful state */ }
    }
    return NextResponse.json({ ...status, readOnly: true }, { headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'mission status failed' }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || '');
    if (action === 'save') {
      const preferences = saveMissionPreferences({
        autoBenchmark: body.autoBenchmark,
        autoSession: body.autoSession,
      });
      return NextResponse.json({ ...getMissionStatus(), preferences }, { headers: NO_CACHE_HEADERS });
    }
    if (action === 'refresh') {
      const refreshed = refreshMissionBenchmarks({ force: true });
      return NextResponse.json({
        ...getMissionStatus(), refreshed: { global: refreshed.global, projects: refreshed.projects.length },
      }, { headers: NO_CACHE_HEADERS });
    }
    if (action === 'capsule') {
      const passphrase = String(body.passphrase || '').trim() || ensureMissionPassphrase().passphrase;
      const result = createAnonymousBenchmarkCapsule(passphrase);
      return NextResponse.json({ ...result }, { headers: NO_CACHE_HEADERS });
    }
    if (action === 'approve-benchmark') {
      const result = approveGlobalBenchmarkForMission();
      return NextResponse.json({ ...result, approved: result }, { headers: NO_CACHE_HEADERS });
    }
    if (action === 'context') {
      const id = String(body.id || '');
      const context = openMissionContext(id);
      if (!context) return NextResponse.json({ ok: false, error: 'context not found' }, { status: 404, headers: NO_CACHE_HEADERS });
      return NextResponse.json({ ok: true, readOnly: true, context }, { headers: NO_CACHE_HEADERS });
    }
    return NextResponse.json({ ok: false, error: 'unknown action' }, { status: 400, headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'mission action failed' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
}
