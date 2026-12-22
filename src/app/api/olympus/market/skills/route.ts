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
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { scanArsenalSkills } from '@/lib/arsenal-skills';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SkillEntry = { name: string; description: string; dir: string; nested?: string };

let cache: { at: number; skills: SkillEntry[] } | null = null;

function scan(): SkillEntry[] {
  return scanArsenalSkills().map((s) => ({
    name: s.name, description: s.description, dir: s.dir,
    ...(s.nested ? { nested: s.nested } : {}),
  }));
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
