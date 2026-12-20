/**
 * /api/olympus/free-lanes — v0.1.72: read-only free-lane list for the Cost UI.
 *
 * Returns the exact model lane, tier, roles, training state + warning, quota,
 * provenance and measured tokens/s (when a probe recorded it). Nothing here
 * routes traffic: free lanes stay opt-in through /api/olympus/free-lanes/canary
 * (default off).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { readFreeLanes } from '@/lib/free-lanes-store';
import { assessFreeLane, trainingWarningFor } from '@/lib/free-lanes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const loaded = readFreeLanes();
  const now = Date.now();
  const lanes = (loaded.doc?.lanes ?? []).map((entry: any) => {
    const assessment = assessFreeLane(entry, { now });
    const probe = entry.probe ?? {};
    return {
      id: entry.id,
      provider: entry.provider,
      lane: entry.lane,
      model: String(entry.lane || '').split('/').slice(1).join('/') || entry.id,
      tier: entry.tier,
      roles: entry.roles ?? [],
      training: entry.training,
      trainingWarning: trainingWarningFor(entry),
      usable: assessment.usable,
      reason: assessment.reason,
      quota: entry.quota ?? null,
      provenance: entry.provenance ?? null,
      expiresAt: entry.expiresAt ?? null,
      tokensPerSec: typeof probe.tokensPerSec === 'number' ? probe.tokensPerSec : null,
    };
  });
  return NextResponse.json({
    ok: true,
    schema: loaded.doc?.schema ?? null,
    checkedAtGlobal: loaded.doc?.checkedAtGlobal ?? null,
    notice: loaded.doc?.notice ?? null,
    lanes,
  }, { headers: NO_CACHE_HEADERS });
}
