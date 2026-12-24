/**
 * /api/olympus/global/chat — v0.2.2: Apollo Global orchestration.
 *
 * POST (write-auth):
 *   { action: 'prompt', text, projects?: string[], openProject?: boolean }
 *     → Apollo Global routes the intent to one/more projects, opens the first
 *       target project and dispatches the full message through Apollo.
 *   { action: 'open-project', slug } → switch the active project
 *   { action: 'clear' } → clear the global conversation
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import { join } from 'node:path';
import { after, NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { listProjects, getActiveProjectSlug, setActiveProject, getProject, createProject, canonicalSlug } from '@/lib/project-context';
import { activeGlobalTurns, clearGlobalChat, readGlobalChat, updateGlobalTurn } from '@/lib/global-chat-store';
import { buildProjectBrief } from '@/lib/project-brief';
import { dispatchGlobal, GLOBAL_MAX_BYTES } from '@/lib/global-dispatch';
import { routeGlobalPrompt } from '@/lib/global-orchestrator';
import { orderResumeTargets, parseGlobalOperation, pendingAttentionProjects, readGlobalOrder, saveGlobalOrder, selectResumeTargets } from '@/lib/global-operations';
import { runApprovedResume } from '@/lib/global-resume';
import { PROJECTS_DIR } from '@/lib/project-context';
import { POST as runAction } from '../../action/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function safeProjects() {
  try { return listProjects().map((p) => ({ slug: p.slug, name: p.name, path: p.path })); } catch { return []; }
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const action = String(body?.action || 'prompt');
  if (action === 'cancel') {
    const turn = readGlobalChat().find(m => m.id === body.id && m.status === 'queued');
    if (!turn?.id) return NextResponse.json({ error: 'Only pending turns can be cancelled.' }, { status: 409 });
    updateGlobalTurn(turn.id, 'interrupted', `${turn.targets?.[0]} · Cancelled before dispatch`);
    activeGlobalTurns.delete(turn.id);
    return NextResponse.json({ ok: true }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'open-project') {
    const slug = String(body?.slug || '').trim();
    const project = slug ? getProject(slug) : null;
    if (!project) return NextResponse.json({ ok: false, error: 'project not found' }, { status: 404, headers: NO_CACHE_HEADERS });
    setActiveProject(slug);
    return NextResponse.json({ ok: true, opened: slug, project }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'clear') {
    if (activeGlobalTurns.size) return NextResponse.json({ error: 'Wait for the current turns before clearing history.' }, { status: 409 });
    clearGlobalChat();
    return NextResponse.json({ ok: true, messages: [] }, { headers: NO_CACHE_HEADERS });
  }
  if (action !== 'prompt') {
    return NextResponse.json({ ok: false, error: "action must be 'prompt' | 'open-project' | 'clear'" }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) return NextResponse.json({ ok: false, error: 'text is required' }, { status: 400, headers: NO_CACHE_HEADERS });
  if (Buffer.byteLength(text) > GLOBAL_MAX_BYTES) return NextResponse.json({ error: 'Message exceeds 96 KiB. Split it into smaller messages.' }, { status: 413 });
  let projects = safeProjects();
  if (body.projects != null && !Array.isArray(body.projects)) return NextResponse.json({ error: 'Invalid selection.' }, { status: 400 });
  let selected: string[] = Array.isArray(body.projects) ? body.projects : [];
  const operation = parseGlobalOperation(text);
  if (operation?.kind === 'create-project') {
    const slug = canonicalSlug(operation.name);
    const dir = join(PROJECTS_DIR, slug);
    if (fs.existsSync(join(dir, 'project.md'))) {
      return NextResponse.json({ error: `Project "${slug}" already exists.` }, { status: 409, headers: NO_CACHE_HEADERS });
    }
    try {
      fs.mkdirSync(dir, { recursive: true });
      const created = createProject({ name: operation.name, path: dir });
      setActiveProject(created.project.slug);
      projects = safeProjects();
      selected = [created.project.slug];
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || 'create project failed' }, { status: 400, headers: NO_CACHE_HEADERS });
    }
  }
  if (selected.some((s: unknown) => !projects.some(p => p.slug === s))) {
    return NextResponse.json({ error: 'Unknown project. Refresh your selection.' }, { status: 400 });
  }
  const activeSlug = (() => { try { return getActiveProjectSlug(); } catch { return null; } })();
  const route = routeGlobalPrompt({
    text,
    projects,
    selected,
    activeSlug,
  });
  const laneRootOf = (slug: string) => {
    const target = getProject(slug);
    return target?.path && fs.existsSync(target.path) ? target.path : join(PROJECTS_DIR, slug);
  };
  const allSlugs = projects.map((p) => p.slug);
  const history = readGlobalChat();
  const attentionPending = new Set(operation?.kind === 'resume' ? pendingAttentionProjects(history) : []);
  let queued = route.targets;
  let executionOrder: string[] = [];
  if (operation?.kind === 'status') {
    queued = selected.length || route.mentioned.length ? route.targets : allSlugs;
  } else if (operation?.kind === 'resume') {
    const explicitTargets = selected.length || route.mentioned.length ? route.targets : null;
    const pendingCampaigns = explicitTargets ? [] : projects.filter((p) => {
      const laneRoot = laneRootOf(p.slug);
      const brief = buildProjectBrief(laneRoot, { fresh: true });
      return (brief.total > 0 && brief.completed < brief.total)
        || brief.status === 'parked' || brief.status === 'running'
        || fs.existsSync(join(laneRoot, 'dispatch-plan.next.json'));
    }).map((p) => p.slug);
    const resumeTargets = selectResumeTargets({
      explicitTargets,
      attention: [...attentionPending].filter((slug) => allSlugs.includes(slug)),
      pendingCampaigns,
    });
    executionOrder = orderResumeTargets(resumeTargets, body.order ?? readGlobalOrder());
    if (Array.isArray(body.order)) saveGlobalOrder(body.order);
    queued = executionOrder;
  }
  if (!queued.length || queued.some(s => !/^[a-z0-9][a-z0-9-]{0,63}$/.test(s))) {
    return NextResponse.json({ error: 'Select a registered project first.' }, { status: 400 });
  }
  if (!operation && !selected.length && (route.targets.length > 1 || (!activeSlug && !route.mentioned.length) || text.length > 4000)) {
    return NextResponse.json({ error: 'Select the intended project(s) before sending this message.', suggested: route.targets }, { status: 409 });
  }
  if (activeGlobalTurns.size + queued.length > 20) return NextResponse.json({ error: 'Global queue full. Wait for a reply.' }, { status: 429 });
  if (history.some((m, i) => m.role === 'user' && m.text === text && history.slice(i + 1, i + 1 + (m.targets?.length ?? 0))
    .some(row => row.id && activeGlobalTurns.has(row.id) && queued.includes(row.targets?.[0] ?? '')))) {
    return NextResponse.json({ error: 'This request is already pending. Check its status before retrying.' }, { status: 409 });
  }
  const headers = new Headers(req.headers);
  headers.delete('content-length');
  headers.set('content-type', 'application/json');
  const url = new URL('/api/olympus/action', req.url);
  const unattended = body.unattended === true;
  const pt = headers.get('x-olympus-language') === 'pt-BR';
  const { messages, settled } = dispatchGlobal(text, queued, async (project, conversationId, signal, onProgress) => {
    const target = getProject(project);
    if (!target) throw new Error('Project unavailable');
    if (operation?.kind === 'resume' && attentionPending.has(project)) {
      // v0.2.14 — the project's last Apollo turn asked for approval. Continue
      // that same conversation with the explicit owner approval and the
      // unattended directive so it executes instead of presenting the plan again.
      const approvalText = pt
        ? `${text}\n\n[Apollo Global] Aprovação explícita do dono: execute agora o plano/roteiro que você apresentou, sem pedir nova autorização.`
        : `${text}\n\n[Apollo Global] Explicit owner approval: execute the plan/roadmap you presented now without asking for another authorization.`;
      const request = new NextRequest(url, {
        method: 'POST', headers, signal,
        body: JSON.stringify({ action: 'prompt', source: 'global', project, conversationId, text: approvalText, unattended: true }),
      });
      return runAction(request);
    }
    if (operation?.kind === 'resume') {
      return runApprovedResume({ slug: project, laneRoot: laneRootOf(project), signal, onProgress });
    }
    if (operation?.kind === 'create-project') {
      return {
        status: 'answered' as const,
        text: pt
          ? `Projeto criado e aberto · ${project} · lane ${laneRootOf(project)}`
          : `Project created and opened · ${project} · lane ${laneRootOf(project)}`,
      };
    }
    if (operation?.kind === 'status' || /^\/?(status|resumo|briefing)[?.!]?$/i.test(text)) {
      const brief = buildProjectBrief(laneRootOf(project), { fresh: true });
      return {
        status: 'answered' as const,
        text: [`${pt ? 'Resumo local' : 'Local brief'} · ${brief.status}`,
          `${brief.completed}/${brief.total} ${pt ? 'etapas concluídas' : 'steps completed'}`,
          brief.parkedHop && `${brief.parkedHop.hopId}: ${brief.parkedHop.reason}`,
          brief.updatedAt].filter(Boolean).join('\n'),
      };
    }
    // Revalidate the original caller, including mobile origin and revocation.
    const request = new NextRequest(url, {
      method: 'POST', headers, signal,
      body: JSON.stringify({ action: 'prompt', source: 'global', project, conversationId, text, unattended }),
    });
    return runAction(request);
  }, undefined, {
    turnTimeoutMs: operation?.kind === 'resume' ? 5 * 60 * 60_000 : 30 * 60_000,
    stopOnAttention: operation?.kind === 'resume',
  });
  after(settled);
  let opened: string | null = null;
  if (body?.openProject !== false && route.openProject) {
    try { setActiveProject(route.openProject); opened = route.openProject; } catch { /* keep current */ }
  }
  const reply = operation?.kind === 'resume'
    ? `Apollo Global · retomada aprovada: ${queued.join(' → ')}`
    : `Apollo Global · queued: ${queued.join(', ')}`;
  return NextResponse.json({
    ok: true,
    reply,
    operation: operation?.kind ?? null,
    targets: route.targets,
    order: executionOrder,
    reason: route.reason,
    queued,
    alreadyQueued: [],
    opened,
    messages,
  }, { headers: NO_CACHE_HEADERS });
}
