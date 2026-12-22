/**
 * /api/olympus/global/state — v0.2.2: Apollo Global workspace snapshot.
 * GET (read-auth) → projects (with brief), active slug, global chat history,
 * global orchestrator config. Global is one lane across all projects.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { listProjects, getActiveProjectSlug } from '@/lib/project-context';
import { buildProjectBrief } from '@/lib/project-brief';
import { readGlobalChat } from '@/lib/global-chat-store';
import { globalOrchestratorConfig } from '@/lib/global-orchestrator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  let projects: any[] = [];
  try {
    projects = listProjects().map((p) => {
      let brief: any = null;
      try { brief = buildProjectBrief(p.path, { fresh: true }); } catch { /* best effort */ }
      return { slug: p.slug, name: p.name, path: p.path, stacks: p.stacks || [], last_active: p.last_active, brief: brief ? { status: brief.status, completed: brief.completed, total: brief.total, parked: brief.parked, updatedAt: brief.updatedAt } : null };
    });
  } catch { /* no vault yet */ }
  return NextResponse.json({
    ok: true,
    projects,
    activeSlug: (() => { try { return getActiveProjectSlug(); } catch { return null; } })(),
    messages: readGlobalChat(),
    config: globalOrchestratorConfig(),
  }, { headers: NO_CACHE_HEADERS });
}
