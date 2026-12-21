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
import { after, NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { listProjects, getActiveProjectSlug, setActiveProject, getProject } from '@/lib/project-context';
import { activeGlobalTurns, clearGlobalChat, readGlobalChat, updateGlobalTurn } from '@/lib/global-chat-store';
import { buildProjectBrief } from '@/lib/project-brief';
import { dispatchGlobal, GLOBAL_MAX_BYTES } from '@/lib/global-dispatch';
import { routeGlobalPrompt } from '@/lib/global-orchestrator';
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
  const projects = safeProjects();
  if (body.projects != null && !Array.isArray(body.projects)) return NextResponse.json({ error: 'Invalid selection.' }, { status: 400 });
  const selected = Array.isArray(body.projects) ? body.projects : [];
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
  if (!route.targets.length || route.targets.some(s => !/^[a-z0-9][a-z0-9-]{0,63}$/.test(s))) {
    return NextResponse.json({ error: 'Select a registered project first.' }, { status: 400 });
  }
  if (!selected.length && (route.targets.length > 1 || (!activeSlug && !route.mentioned.length) || text.length > 4000)) {
    return NextResponse.json({ error: 'Select the intended project(s) before sending this message.', suggested: route.targets }, { status: 409 });
  }
  if (activeGlobalTurns.size + route.targets.length > 20) return NextResponse.json({ error: 'Global queue full. Wait for a reply.' }, { status: 429 });
  const queued = route.targets;
  const history = readGlobalChat();
  if (history.some((m, i) => m.role === 'user' && m.text === text && history.slice(i + 1, i + 1 + (m.targets?.length ?? 0))
    .some(row => row.id && activeGlobalTurns.has(row.id) && queued.includes(row.targets?.[0] ?? '')))) {
    return NextResponse.json({ error: 'This request is already pending. Check its status before retrying.' }, { status: 409 });
  }
  const headers = new Headers(req.headers);
  headers.delete('content-length');
  headers.set('content-type', 'application/json');
  const url = new URL('/api/olympus/action', req.url);
  const unattended = body.unattended === true;
  const { messages, settled } = dispatchGlobal(text, queued, async (project, conversationId, signal) => {
    const target = getProject(project);
    if (!target) throw new Error('Project unavailable');
    // Revalidate the original caller, including mobile origin and revocation.
    const request = new NextRequest(url, {
      method: 'POST', headers, signal,
      body: JSON.stringify({ action: 'prompt', source: 'global', project, conversationId, text, unattended }),
    });
    if (/^\/?(status|resumo|briefing)[?.!]?$/i.test(text)) {
      const denied = requireAuth(request);
      if (denied) return denied;
      const brief = buildProjectBrief(target.path);
      const pt = headers.get('x-olympus-language') === 'pt-BR';
      return [`${pt ? 'Resumo local' : 'Local brief'} · ${brief.status}`,
        `${brief.completed}/${brief.total} ${pt ? 'etapas concluídas' : 'steps completed'}`,
        brief.parkedHop && `${brief.parkedHop.hopId}: ${brief.parkedHop.reason}`,
        brief.updatedAt].filter(Boolean).join('\n');
    }
    return runAction(request);
  });
  after(settled);
  let opened: string | null = null;
  if (body?.openProject !== false && route.openProject) {
    try { setActiveProject(route.openProject); opened = route.openProject; } catch { /* keep current */ }
  }
  const reply = `Apollo Global · queued: ${queued.join(', ')}`;
  return NextResponse.json({
    ok: true,
    reply,
    targets: route.targets,
    reason: route.reason,
    queued,
    alreadyQueued: [],
    opened,
    messages,
  }, { headers: NO_CACHE_HEADERS });
}
