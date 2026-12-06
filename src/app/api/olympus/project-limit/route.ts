/**
 * /api/olympus/project-limit — v0.1.27.
 *
 * The honest ceiling on concurrent projects: MIN(hardware, GO quota). Open
 * tabs are cheap; walks are not. The route never starts/kills anything — it
 * reports the limit the supervisor enforces on a NEW campaign.
 *
 * GET ?exclude=<slug> simulates starting that project (it is not counted as
 * an active walk). Existing campaigns are allowed to resume even above the
 * ceiling; only a brand-new campaign is blocked.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { computeProjectLimit } from '@/lib/project-limit';
import { listSupervisors } from '@/lib/hop-runtime/supervisor';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const exclude = String(req.nextUrl.searchParams.get('exclude') || '').trim().toLowerCase() || null;
  const supervisors = listSupervisors();
  const alive = supervisors.filter((v) => v.alive);
  const activeWalks = alive.filter((v) => !exclude || v.state?.slug !== exclude).length;
  const limit = computeProjectLimit(activeWalks);
  return NextResponse.json({
    ok: true,
    limit,
    exclude,
    walks: supervisors.map((v) => ({
      slug: v.state?.slug ?? null,
      status: v.state?.status ?? null,
      alive: v.alive,
      pid: v.state?.pid ?? null,
      ageMs: v.ageMs,
    })),
  }, { headers: NO_CACHE_HEADERS });
}
