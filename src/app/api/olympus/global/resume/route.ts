/**
 * /api/olympus/global/resume — v0.2.2: parked-project overview for Apollo Global.
 * GET (read-auth) → projects with a parked campaign/brief.
 * POST (write-auth) → { action: 'request-resume-all' | 'approve-resume', slug? }
 *   returns the parked list and a resume plan (does not start a walk on its own).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { listProjects } from '@/lib/project-context';
import { buildProjectBrief } from '@/lib/project-brief';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function parked() {
  const out: Array<{ slug: string; name: string; status: string; parked: string | null }> = [];
  try {
    for (const p of listProjects()) {
      try {
        const brief = buildProjectBrief(p.path);
        if (brief.status === 'parked' || brief.parked) out.push({ slug: p.slug, name: p.name, status: String(brief.status || ''), parked: brief.parked != null ? String(brief.parked) : null });
      } catch { /* skip */ }
    }
  } catch { /* no vault */ }
  return out;
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({ ok: true, parked: parked() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const action = String(body?.action || '');
  if (action !== 'request-resume-all' && action !== 'approve-resume') {
    return NextResponse.json({ ok: false, error: "action must be 'request-resume-all' | 'approve-resume'" }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const list = parked();
  const targets = action === 'approve-resume' && body?.slug ? list.filter((p) => p.slug === body.slug) : list;
  return NextResponse.json({ ok: true, action, parked: targets, plan: targets.map((p) => `resume ${p.slug}`) }, { headers: NO_CACHE_HEADERS });
}
