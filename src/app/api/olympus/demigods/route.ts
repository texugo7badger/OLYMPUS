/**
 * /api/olympus/demigods — v0.2.1: list, read and quality-gated creation of
 * demigods (prompt files under .opencode/prompts/agents/demigods/<god>/).
 *
 * GET  (read-auth)  → list all demigods (grouped data) OR ?god=&agent= for one prompt.
 * POST (write-auth) → { god, agent, title, task, prompt, provenance, evidence[], model?, overwrite? }
 *                     validates websearch evidence + quality, writes the prompt
 *                     file. Call /api/olympus/demigods/sync afterwards to refresh
 *                     the registry.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { authoringConfig, buildDemigodPrompt, DEMIGOD_GODS, validateDemigodDraft } from '@/lib/authoring';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function demigodsRoot(): string {
  return path.join(process.cwd(), '.opencode', 'prompts', 'agents', 'demigods');
}

function agentFromFile(file: string): string {
  return file.replace(/\.txt$/, '').replace(/_/g, '-');
}

function fileFromAgent(agent: string): string {
  return agent.replace(/-/g, '_') + '.txt';
}

function metaFromPrompt(text: string) {
  const title = (text.match(/^#\s+(.+)$/m)?.[1] || '').trim();
  const task = (text.match(/^>\s*Task:\s*(.+)$/m)?.[1] || '').trim();
  const grounded = (text.match(/^>\s*Grounded by:\s*(.+)$/m)?.[1] || '').trim() || null;
  const evidence = [...text.matchAll(/^>\s*Evidence:\s*(.+)$/gm)].map((m) => m[1].trim());
  return { title, task, grounded, evidence };
}

function listDemigods() {
  const root = demigodsRoot();
  const out: Array<{ god: string; agent: string; file: string; title: string; task: string; grounded: string | null; evidence: string[]; bytes: number; updatedAt: string }> = [];
  for (const god of DEMIGOD_GODS) {
    const dir = path.join(root, god);
    let files: string[] = [];
    try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.txt')); } catch { continue; }
    for (const file of files) {
      try {
        const full = path.join(dir, file);
        const text = fs.readFileSync(full, 'utf-8');
        const meta = metaFromPrompt(text);
        const stat = fs.statSync(full);
        out.push({
          god,
          agent: agentFromFile(file),
          file: `.opencode/prompts/agents/demigods/${god}/${file}`,
          title: meta.title || agentFromFile(file),
          task: meta.task || '',
          grounded: meta.grounded,
          evidence: meta.evidence,
          bytes: stat.size,
          updatedAt: stat.mtime.toISOString(),
        });
      } catch { /* skip unreadable */ }
    }
  }
  return out.sort((a, b) => a.god.localeCompare(b.god) || a.agent.localeCompare(b.agent));
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const god = (req.nextUrl.searchParams.get('god') || '').trim().toLowerCase();
  const agent = (req.nextUrl.searchParams.get('agent') || '').trim();
  if (god || agent) {
    if (!(DEMIGOD_GODS as readonly string[]).includes(god) || !/^[a-z0-9][a-z0-9-]{1,48}$/.test(agent)) {
      return NextResponse.json({ ok: false, error: 'valid god and agent are required' }, { status: 400, headers: NO_CACHE_HEADERS });
    }
    const file = path.join(demigodsRoot(), god, fileFromAgent(agent));
    try {
      const content = fs.readFileSync(file, 'utf-8');
      return NextResponse.json({ ok: true, god, agent, file: `.opencode/prompts/agents/demigods/${god}/${fileFromAgent(agent)}`, content }, { headers: NO_CACHE_HEADERS });
    } catch {
      return NextResponse.json({ ok: false, error: 'demigod not found' }, { status: 404, headers: NO_CACHE_HEADERS });
    }
  }
  const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
  const all = listDemigods();
  const demigods = q ? all.filter((d) => `${d.god} ${d.agent} ${d.title} ${d.task}`.toLowerCase().includes(q)) : all;
  return NextResponse.json({ ok: true, demigods, total: all.length, config: authoringConfig() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const draft = {
    god: String(body?.god || '').trim().toLowerCase(),
    agent: String(body?.agent || '').trim().toLowerCase(),
    title: String(body?.title || '').trim(),
    task: String(body?.task || '').trim(),
    prompt: String(body?.prompt || '').trim(),
    provenance: String(body?.provenance || '').trim(),
    evidence: Array.isArray(body?.evidence) ? body.evidence : String(body?.evidence || '').split(/[\s,]+/).filter(Boolean),
    model: body?.model ? String(body.model).trim() : undefined,
  };
  const problems = validateDemigodDraft(draft);
  if (problems.length) return NextResponse.json({ ok: false, error: problems.join('; '), problems }, { status: 400, headers: NO_CACHE_HEADERS });
  const root = demigodsRoot();
  const dir = path.join(root, draft.god);
  const file = path.join(dir, fileFromAgent(draft.agent));
  if (!file.startsWith(root + path.sep)) return NextResponse.json({ ok: false, error: 'invalid demigod path' }, { status: 400, headers: NO_CACHE_HEADERS });
  if (fs.existsSync(file) && body?.overwrite !== true) {
    return NextResponse.json({ ok: false, error: `demigod "${draft.agent}" already exists under ${draft.god}` }, { status: 409, headers: NO_CACHE_HEADERS });
  }
  try {
    const prompt = buildDemigodPrompt(draft);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, prompt, 'utf-8');
    return NextResponse.json({ ok: true, created: { god: draft.god, agent: draft.agent }, file: `.opencode/prompts/agents/demigods/${draft.god}/${fileFromAgent(draft.agent)}` }, { headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'could not write demigod' }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}
