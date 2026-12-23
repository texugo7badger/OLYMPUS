/**
 * /api/olympus/community/radar — v0.2.4: the weekly community radar.
 *
 * GET (read-auth) → curated weekly picks of MCPs, skills, agents and
 * OpenCode tools with GitHub links, install hints and OLYMPUS fit. The
 * curated list lives in data/community-radar.json; the route enriches it
 * with live GitHub metadata (stars, last push, license, archived) cached in
 * ~/.olympus/community-radar-live.json for 6h. Offline or rate-limited, the
 * curated snapshot stands and the UI says so.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { resolveRuntimeRoot } from '@/lib/runtime-root';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LIVE_TTL_MS = 6 * 60 * 60 * 1000;
const MIN_REFRESH_MS = 10 * 60 * 1000;

interface RadarSnapshot {
  stars: number | null;
  pushedAt: string | null;
  license: string | null;
  archived: boolean;
  checkedAt?: string;
}
interface RadarEntry {
  id: string;
  name: string;
  kind: 'mcp' | 'skill' | 'agent' | 'tool';
  category: string;
  maintainer: string;
  repo: string;
  url: string;
  description: string;
  fit: string;
  tags?: string[];
  installed?: { mcp?: string; skill?: string };
  mcp?: { name: string; type: 'local' | 'remote'; command?: string[]; url?: string; headers?: Record<string, string>; environment?: Record<string, string> };
  hint?: string;
  risk?: string;
  snapshot?: RadarSnapshot;
}
interface RadarDoc {
  schema: string;
  week: string;
  updatedAt: string;
  note: string;
  entries: RadarEntry[];
}
interface LiveCache {
  fetchedAt: string;
  repos: Record<string, RadarSnapshot>;
}

function olympusHome(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
function dataFile(): string {
  return path.join(resolveRuntimeRoot(path.join('data', 'community-radar.json')), 'data', 'community-radar.json');
}
function cacheFile(): string {
  return path.join(olympusHome(), 'community-radar-live.json');
}

function readDoc(): RadarDoc | null {
  try {
    const doc = JSON.parse(fs.readFileSync(dataFile(), 'utf-8'));
    if (!doc || !Array.isArray(doc.entries)) return null;
    return doc as RadarDoc;
  } catch { return null; }
}
function readCache(): LiveCache | null {
  try {
    const raw = JSON.parse(fs.readFileSync(cacheFile(), 'utf-8'));
    if (!raw || typeof raw.fetchedAt !== 'string' || !raw.repos || typeof raw.repos !== 'object') return null;
    return raw as LiveCache;
  } catch { return null; }
}
function writeCache(cache: LiveCache): void {
  try {
    const file = cacheFile();
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cache, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, file);
  } catch { /* cache is optional */ }
}

async function fetchRepo(repo: string): Promise<RadarSnapshot | null> {
  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'OLYMPUS-community-radar',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`https://api.github.com/repos/${repo}`, {
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return null;
    const j: any = await res.json();
    if (!j || typeof j !== 'object') return null;
    return {
      stars: typeof j.stargazers_count === 'number' ? j.stargazers_count : null,
      pushedAt: typeof j.pushed_at === 'string' ? j.pushed_at : null,
      license: j.license?.spdx_id && j.license.spdx_id !== 'NOASSERTION' ? String(j.license.spdx_id) : null,
      archived: Boolean(j.archived),
      checkedAt: new Date().toISOString(),
    };
  } catch { return null; }
}

async function refreshLive(entries: RadarEntry[], prev: Record<string, RadarSnapshot>): Promise<LiveCache | null> {
  const repos: Record<string, RadarSnapshot> = { ...prev };
  let ok = 0;
  // Bounded concurrency + overall deadline: one refresh is ~47 lightweight
  // GETs, cached 6h. Offline/slow network returns the curated snapshot fast.
  const queue = [...new Set(entries.map((e) => e.repo))];
  const started = Date.now();
  const DEADLINE_MS = 5500;
  const worker = async () => {
    while (queue.length) {
      if (Date.now() - started > DEADLINE_MS) break;
      const repo = queue.shift();
      if (!repo) break;
      const snap = await fetchRepo(repo);
      if (snap) { repos[repo] = snap; ok += 1; }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
  if (ok === 0) return null;
  const cache: LiveCache = { fetchedAt: new Date().toISOString(), repos };
  writeCache(cache);
  return cache;
}

function installedSet(): { mcps: Set<string>; skills: Set<string> } {
  const mcps = new Set<string>();
  const skills = new Set<string>();
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'opencode.json'), 'utf-8'));
    for (const key of Object.keys(cfg?.mcp || {})) mcps.add(String(key).toLowerCase());
  } catch { /* no config */ }
  try {
    const root = path.join(process.cwd(), '.opencode', 'skills');
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      skills.add(entry.name.toLowerCase());
      try {
        for (const sub of fs.readdirSync(path.join(root, entry.name), { withFileTypes: true })) {
          if (sub.isDirectory() && !sub.name.startsWith('.')) skills.add(sub.name.toLowerCase());
        }
      } catch { /* nested optional */ }
    }
  } catch { /* no skills dir */ }
  return { mcps, skills };
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const doc = readDoc();
  if (!doc) {
    return NextResponse.json({ ok: false, error: 'community radar unavailable' }, { status: 404, headers: NO_CACHE_HEADERS });
  }
  const wantRefresh = req.nextUrl.searchParams.get('refresh') === '1';
  let cache = readCache();
  const age = cache ? Date.now() - Date.parse(cache.fetchedAt) : Infinity;
  const shouldFetch = !cache
    ? true
    : wantRefresh
      ? age > MIN_REFRESH_MS
      : age > LIVE_TTL_MS;
  if (shouldFetch) {
    const fresh = await refreshLive(doc.entries, cache?.repos ?? {});
    if (fresh) cache = fresh;
  }
  const installed = installedSet();
  const entries = doc.entries.map((entry) => {
    const live = cache?.repos?.[entry.repo];
    const installedNow = Boolean(
      (entry.installed?.mcp && installed.mcps.has(entry.installed.mcp.toLowerCase()))
      || (entry.installed?.skill && installed.skills.has(entry.installed.skill.toLowerCase())),
    );
    return {
      ...entry,
      snapshot: live ? { ...(entry.snapshot ?? { stars: null, pushedAt: null, license: null, archived: false }), ...live } : entry.snapshot,
      live: Boolean(live),
      liveAt: cache?.fetchedAt ?? null,
      installedNow,
    };
  });
  return NextResponse.json({
    ok: true,
    schema: doc.schema,
    week: doc.week,
    updatedAt: doc.updatedAt,
    note: doc.note,
    entries,
    live: { fetchedAt: cache?.fetchedAt ?? null, source: cache ? 'github' : 'snapshot' },
  }, { headers: NO_CACHE_HEADERS });
}
