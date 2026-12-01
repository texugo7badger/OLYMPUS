/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { NextRequest, NextResponse } from 'next/server';
import { listProjects, createProject, deleteProject, getProject, getActiveProject, getActiveProjectSlug, getLastProjectSlug, setActiveProject } from '@/lib/project-context';
import { detectProjectStacks, projectSummary, readProjectPackage } from '@/lib/project-summary';
import { buildProjectBrief } from '@/lib/project-brief';
import { findRecoverableCampaign } from '@/lib/campaign-recovery';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const boot = req.nextUrl.searchParams.get('boot') === '1';
  try {
    // v0.0.38 — the folder is the identity. The note's creation prompt is NOT
    // a description; each project gets its detected stacks and a real summary.
    const projects = listProjects().map((p) => {
      const pkg = readProjectPackage(p.path);
      const stacks = Array.from(new Set([...(p.stacks || []), ...detectProjectStacks(p.path, pkg)]));
      const brief = buildProjectBrief(p.path);
      return {
        ...p,
        stacks,
        // v0.0.45 — every project carries its own status at a glance.
        brief: { status: brief.status, completed: brief.completed, total: brief.total, parked: brief.parked, updatedAt: brief.updatedAt },
        description: projectSummary({ slug: p.slug, pkg, root: p.path, stacks, port: p.livePreviewPort }),
      };
    });
    const activeSlug = getActiveProjectSlug();
    const active = activeSlug ? projects.find((p) => p.slug === activeSlug) ?? getActiveProject() : null;
    if (boot) {
      // v0.1.11 — OLYMPUS opens clean ONLY when no campaign is alive/parked.
      // A restart mid-walk must restore its project instead of hiding the
      // campaign behind an empty Parthenon.
      const recovered = findRecoverableCampaign();
      if (recovered) {
        setActiveProject(recovered.slug);
        const activeRecovered = projects.find((p) => p.slug === recovered.slug) ?? getProject(recovered.slug);
        return NextResponse.json({ projects, active: activeRecovered, lastProject: activeRecovered, recovered: true, recovery: recovered });
      }
      // v0.1.14 — a restart is not a clean boot. Restore the project pointer
      // the user had; only an explicit close (active pointer null) is clean.
      if (activeSlug) {
        const restoredProject = projects.find((p) => p.slug === activeSlug) ?? getProject(activeSlug);
        if (restoredProject) {
          return NextResponse.json({ projects, active: restoredProject, lastProject: restoredProject, recovered: false, restored: true });
        }
      }
      const lastSlug = getLastProjectSlug();
      const lastProject = lastSlug ? projects.find((p) => p.slug === lastSlug) ?? getProject(lastSlug) : null;
      return NextResponse.json({ projects, active: null, lastProject, recovered: false, restored: false });
    }
    return NextResponse.json({ projects, active });
  } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body.name || typeof body.name !== 'string') return NextResponse.json({ error: 'name is required' }, { status: 400 });
    if (!body.path || typeof body.path !== 'string') return NextResponse.json({ error: 'path is required' }, { status: 400 });
    const result = createProject({
      name: String(body.name), path: String(body.path),
      stacks: Array.isArray(body.stacks) ? body.stacks : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
    });
    return NextResponse.json({ success: true, project: result.project, detection: result.detection });
  } catch (e: any) {
    const msg = e.message || 'create failed';
    const isClientError = msg.includes('already exists') || msg.includes('does not exist') || msg.includes('not a directory') || msg.includes('non-empty slug');
    return NextResponse.json({ error: msg }, { status: isClientError ? 400 : 500 });
  }
}

/**
 * v0.0.60 — archive a project the user no longer wants in OLYMPUS.
 * `deleteProject` MOVES the project folder to 09_Archive/projects/<slug>-<ts>/;
 * nothing is erased. The UI labels it "archive", not "delete forever".
 */
export async function DELETE(req: NextRequest) {
  try {
    const slug = String(req.nextUrl.searchParams.get('slug') || '').trim();
    if (!slug) return NextResponse.json({ error: 'slug is required' }, { status: 400 });
    const note = getProject(slug);
    if (!note) return NextResponse.json({ error: 'project not found' }, { status: 404 });
    deleteProject(slug);
    return NextResponse.json({
      ok: true,
      slug,
      archived: true,
      note: 'The project folder was moved to OLYMPUS-VAULT/09_Archive/projects — recoverable, never erased.',
    });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'archive failed' }, { status: 500 });
  }
}
