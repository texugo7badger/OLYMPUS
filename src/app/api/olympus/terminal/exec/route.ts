/**
 * POST /api/olympus/terminal/exec — v0.1.45.
 *
 * The command box is deliberately NOT a PTY. It runs one allowlisted binary
 * at a time in the active project, with a minimal environment, a 20s ceiling
 * and a byte cap. No shell metacharacters, no interpolation, no inherited
 * provider keys. Apollo's chat stays on its own surface; this is the honest
 * "run a command and read the output" lane.
 *
 * Body: { cmd: string, project?: string }
 * Response: { ok, code, stdout, stderr, truncated, cwd }
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import { requireAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { getActiveProject, getProject } from '@/lib/project-context';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const execFileAsync = promisify(execFile);
const MAX_BYTES = 64 * 1024;
const TIMEOUT_MS = 20_000;

const BINARIES = new Set([
  'git', 'npm', 'npx', 'node', 'ls', 'pwd', 'cat', 'head', 'tail', 'wc',
  'rg', 'grep', 'tree', 'stat', 'du', 'df', 'uname', 'whoami',
  'date', 'echo', 'which', 'jq',
]);

/** Split a line into argv without ever handing it to a shell. */
function parseArgv(input: string): string[] | { error: string } {
  const src = String(input || '').trim();
  if (!src) return { error: 'Empty command' };
  if (src.length > 500) return { error: 'Command is too long (max 500)' };
  if (/[\r\n;|&<>`]/.test(src)) return { error: 'Shell metacharacters are not allowed (; | & < > `)' };
  if (src.includes('$(') || src.includes('${')) return { error: 'Expansion is not allowed' };
  const argv: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === quote) { quote = null; continue; }
      cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (/\s/.test(ch)) { if (cur) { argv.push(cur); cur = ''; } continue; }
    cur += ch;
  }
  if (quote) return { error: 'Unclosed quote' };
  if (cur) argv.push(cur);
  if (!argv.length) return { error: 'Empty command' };
  if (!BINARIES.has(argv[0])) {
    return { error: `Command not in the allowlist (${[...BINARIES].join(', ')})` };
  }
  return argv;
}

function cap(text: string): { text: string; truncated: boolean } {
  const buf = Buffer.from(text, 'utf-8');
  if (buf.length <= MAX_BYTES) return { text, truncated: false };
  return { text: `${buf.subarray(0, MAX_BYTES).toString('utf-8')}\n… output truncated at ${MAX_BYTES} bytes`, truncated: true };
}

export async function POST(req: NextRequest) {
  const authError = requireAuth(req);
  if (authError) return authError;
  let body: { cmd?: unknown; project?: unknown } = {};
  try { body = await req.json(); } catch { body = {}; }
  const project = typeof body.project === 'string' && body.project.trim()
    ? getProject(body.project.trim())
    : getActiveProject();
  if (!project?.path || !fs.existsSync(project.path)) {
    return NextResponse.json({ ok: false, error: 'No active project with a readable folder' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const parsed = parseArgv(String(body.cmd ?? ''));
  if (!Array.isArray(parsed)) {
    return NextResponse.json({ ok: false, error: parsed.error }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
    HOME: process.env.HOME || '',
    LANG: process.env.LANG || 'C.UTF-8',
    NODE_ENV: process.env.NODE_ENV || 'production',
    TERM: 'dumb',
    CI: '1',
    NO_COLOR: '1',
    FORCE_COLOR: '0',
  };
  try {
    const { stdout, stderr } = await execFileAsync(parsed[0], parsed.slice(1), {
      cwd: path.resolve(project.path),
      timeout: TIMEOUT_MS,
      maxBuffer: MAX_BYTES * 2,
      env,
      shell: false,
      windowsHide: true,
    });
    const out = cap(String(stdout || ''));
    const err = cap(String(stderr || ''));
    return NextResponse.json({
      ok: true,
      code: 0,
      stdout: out.text,
      stderr: err.text,
      truncated: out.truncated || err.truncated,
      cwd: path.basename(project.path),
    }, { headers: NO_CACHE_HEADERS });
  } catch (e: any) {
    const out = cap(String(e?.stdout || ''));
    const err = cap(String(e?.stderr || e?.message || 'command failed'));
    return NextResponse.json({
      ok: false,
      code: typeof e?.code === 'number' ? e.code : 1,
      stdout: out.text,
      stderr: err.text,
      truncated: out.truncated || err.truncated,
      cwd: path.basename(project.path),
      error: e?.killed ? `Timed out after ${TIMEOUT_MS / 1000}s` : undefined,
    }, { headers: NO_CACHE_HEADERS });
  }
}
