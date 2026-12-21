/**
 * /api/olympus/global/chat — v0.2.2: Apollo Global orchestration.
 *
 * POST (write-auth):
 *   { action: 'prompt', text, projects?: string[], openProject?: boolean }
 *     → Apollo Global routes the intent to one/more projects, opens the first
 *       target project, queues one prompt per target and replies in the global
 *       conversation. The [Apollo Global] prefix marks orchestrated prompts.
 *   { action: 'open-project', slug } → switch the active project
 *   { action: 'clear' } → clear the global conversation
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { listProjects, getActiveProjectSlug, setActiveProject, getProject } from '@/lib/project-context';
import { enqueuePrompt } from '@/lib/prompt-queue';
import { ensurePromptQueueDrain } from '@/lib/prompt-queue-drain';
import { appendGlobalChat, clearGlobalChat, readGlobalChat } from '@/lib/global-chat-store';
import { buildGlobalReply, routeGlobalPrompt } from '@/lib/global-orchestrator';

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
  if (action === 'open-project') {
    const slug = String(body?.slug || '').trim();
    const project = slug ? getProject(slug) : null;
    if (!project) return NextResponse.json({ ok: false, error: 'project not found' }, { status: 404, headers: NO_CACHE_HEADERS });
    setActiveProject(slug);
    return NextResponse.json({ ok: true, opened: slug, project }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'clear') {
    clearGlobalChat();
    return NextResponse.json({ ok: true, messages: [] }, { headers: NO_CACHE_HEADERS });
  }
  if (action !== 'prompt') {
    return NextResponse.json({ ok: false, error: "action must be 'prompt' | 'open-project' | 'clear'" }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const text = String(body?.text || '').trim();
  if (!text) return NextResponse.json({ ok: false, error: 'text is required' }, { status: 400, headers: NO_CACHE_HEADERS });
  const projects = safeProjects();
  const activeSlug = (() => { try { return getActiveProjectSlug(); } catch { return null; } })();
  const route = routeGlobalPrompt({
    text,
    projects,
    selected: Array.isArray(body?.projects) ? body.projects : undefined,
    activeSlug,
  });
  const now = Date.now();
  const queued: string[] = [];
  const already: string[] = [];
  ensurePromptQueueDrain();
  for (const slug of route.targets) {
    const item = enqueuePrompt(slug, `[Apollo Global] ${text}`, now + queued.length, { source: 'terminal', god: 'apollo', priority: 'normal' });
    if (item) queued.push(slug); else already.push(slug);
  }
  let opened: string | null = null;
  if (body?.openProject !== false && route.openProject) {
    try { setActiveProject(route.openProject); opened = route.openProject; } catch { /* keep current */ }
  }
  const reply = buildGlobalReply(route, text, queued);
  const ts = new Date().toISOString();
  const messages = appendGlobalChat([
    { role: 'user', text, ts, targets: route.targets },
    { role: 'apollo', text: reply, ts, targets: route.targets, queued },
  ]);
  return NextResponse.json({
    ok: true,
    reply,
    targets: route.targets,
    reason: route.reason,
    queued,
    alreadyQueued: already,
    opened,
    messages,
  }, { headers: NO_CACHE_HEADERS });
}
