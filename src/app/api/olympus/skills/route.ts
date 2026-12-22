/**
 * /api/olympus/skills — v0.2.1: list + quality-gated creation of skills.
 *
 * GET  (read-auth)  → fresh scan of .opencode/skills (top-level + one nested level).
 * POST (write-auth) → { name, description, body, provenance, evidence[], authoredBy?, forDemigod? }
 *                     validates websearch evidence + quality and writes
 *                     .opencode/skills/<name>/SKILL.md (no path traversal).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { authoringConfig, buildSkillMarkdown, validateSkillDraft } from '@/lib/authoring';
import { scanArsenalSkills, skillWriteRoot } from '@/lib/arsenal-skills';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SkillEntry = { name: string; description: string; dir: string; nested?: string; provenance?: string; evidence?: string[]; source?: string };

function scanSkills(): SkillEntry[] {
  return scanArsenalSkills();
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
  const all = scanSkills();
  const skills = q ? all.filter((s) => `${s.name} ${s.description} ${s.dir}`.toLowerCase().includes(q)) : all;
  return NextResponse.json({ ok: true, skills, total: all.length, config: authoringConfig() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const draft = {
    name: String(body?.name || '').trim().toLowerCase(),
    description: String(body?.description || '').trim(),
    body: String(body?.body || '').trim(),
    provenance: String(body?.provenance || '').trim(),
    evidence: Array.isArray(body?.evidence) ? body.evidence : String(body?.evidence || '').split(/[\s,]+/).filter(Boolean),
    authoredBy: String(body?.authoredBy || 'user'),
    forDemigod: body?.forDemigod ? String(body.forDemigod) : undefined,
  };
  const problems = validateSkillDraft(draft);
  if (problems.length) return NextResponse.json({ ok: false, error: problems.join('; '), problems }, { status: 400, headers: NO_CACHE_HEADERS });
  const root = skillWriteRoot();
  const dir = path.join(root, draft.name);
  if (!dir.startsWith(root + path.sep)) return NextResponse.json({ ok: false, error: 'invalid skill path' }, { status: 400, headers: NO_CACHE_HEADERS });
  if (fs.existsSync(dir) && body?.overwrite !== true) {
    return NextResponse.json({ ok: false, error: `skill "${draft.name}" already exists` }, { status: 409, headers: NO_CACHE_HEADERS });
  }
  try {
    const markdown = buildSkillMarkdown(draft);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'SKILL.md');
    fs.writeFileSync(file, markdown, 'utf-8');
    try { fs.mkdirSync(path.join(os.homedir(), '.olympus'), { recursive: true }); fs.writeFileSync(path.join(os.homedir(), '.olympus', 'skills-registry.reload'), new Date().toISOString()); } catch { /* sentinel best-effort */ }
    return NextResponse.json({ ok: true, created: draft.name, file: `.opencode/skills/${draft.name}/SKILL.md` }, { headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'could not write skill' }, { status: 500, headers: NO_CACHE_HEADERS });
  }
}
