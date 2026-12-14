/**
 * GET /api/olympus/market/skills — v0.1.45.
 *
 * The Skills catalog for the Market screen. It scans the shipped SKILL.md
 * files (top-level and one nested level), reads the frontmatter name and
 * description, and returns a bounded list. Read-only; the skill body is
 * fetched on demand from /api/olympus/skill.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SkillEntry = { name: string; description: string; dir: string; nested?: string };

let cache: { at: number; skills: SkillEntry[] } | null = null;

function frontmatter(body: string): { name?: string; description?: string } {
  const head = body.slice(0, 6000);
  const name = /^name:\s*(.+)$/m.exec(head)?.[1]?.trim().replace(/^["']|["']$/g, '');
  let description = /^description:\s*(.+)$/m.exec(head)?.[1]?.trim().replace(/^["']|["']$/g, '');
  // YAML block scalars: description: > / | followed by indented lines.
  if (description && /^[>|][+-]?$/.test(description)) {
    const lines = head.split('\n');
    const at = lines.findIndex((line) => /^description:\s*[>|]/.test(line));
    if (at >= 0) {
      const parts: string[] = [];
      for (let i = at + 1; i < lines.length; i++) {
        const line = lines[i];
        if (!/^\s+\S/.test(line)) break;
        parts.push(line.trim());
      }
      if (parts.length) description = parts.join(' ');
    }
  }
  return { name, description };
}

function readSkill(dir: string): SkillEntry | null {
  const file = path.join(dir, 'SKILL.md');
  try {
    const body = fs.readFileSync(file, 'utf-8');
    const meta = frontmatter(body);
    const name = meta.name || path.basename(dir);
    return { name, description: meta.description || '', dir: path.basename(path.dirname(dir)) === 'skills' ? path.basename(dir) : path.relative(path.join(process.cwd(), '.opencode/skills'), dir) };
  } catch {
    return null;
  }
}

function scan(): SkillEntry[] {
  const root = path.join(process.cwd(), '.opencode', 'skills');
  let entries: fs.Dirent[] = [];
  try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch { return []; }
  const skills: SkillEntry[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const dir = path.join(root, entry.name);
    const top = readSkill(dir);
    if (top) {
      skills.push({ ...top, dir: entry.name });
      continue;
    }
    // Umbrella skills ship only sub-skills (e.g. superpowers/).
    let subs: fs.Dirent[] = [];
    try { subs = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const sub of subs) {
      if (!sub.isDirectory() || sub.name.startsWith('.')) continue;
      const nested = readSkill(path.join(dir, sub.name));
      if (nested) skills.push({ ...nested, dir: `${entry.name}/${sub.name}`, nested: sub.name });
    }
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name));
}

export async function GET(req: NextRequest) {
  const authError = requireReadAuth(req);
  if (authError) return authError;
  const now = Date.now();
  if (!cache || now - cache.at > 60_000) cache = { at: now, skills: scan() };
  const q = (req.nextUrl.searchParams.get('q') || '').trim().toLowerCase();
  const skills = q
    ? cache.skills.filter(s => `${s.name} ${s.description} ${s.dir}`.toLowerCase().includes(q))
    : cache.skills;
  return NextResponse.json({ ok: true, total: cache.skills.length, skills: skills.slice(0, 500) }, { headers: NO_CACHE_HEADERS });
}
