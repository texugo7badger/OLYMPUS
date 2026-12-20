/**
 * /api/olympus/onboarding — v0.1.59: wizard state (first run + seen version).
 *
 * Stored at ~/.olympus/onboarding-completed as JSON
 * `{ completed, completedAt, seenVersion }` (legacy plain-timestamp files are
 * still read as completed with no seenVersion, so the update wizard shows
 * once for the current version).
 *
 * License: AGPL-3.0-or-later.
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ONBOARDING_FILE = join(homedir(), '.olympus', 'onboarding-completed');

function currentVersion(): string {
  for (const file of [join(process.cwd(), 'VERSION'), join(process.cwd(), '..', 'VERSION')]) {
    try {
      const value = fs.readFileSync(file, 'utf-8').trim();
      if (/^\d+\.\d+\.\d+$/.test(value)) return value;
    } catch { /* try next */ }
  }
  try {
    const pkg = JSON.parse(fs.readFileSync(join(process.cwd(), 'package.json'), 'utf-8'));
    if (typeof pkg?.version === 'string') return pkg.version;
  } catch { /* unknown */ }
  return '';
}

interface StoredState { completed: boolean; completedAt: string | null; seenVersion: string | null }

function readState(): StoredState {
  try {
    const raw = fs.readFileSync(ONBOARDING_FILE, 'utf-8').trim();
    if (!raw) return { completed: false, completedAt: null, seenVersion: null };
    if (raw.startsWith('{')) {
      const parsed = JSON.parse(raw);
      return {
        completed: parsed?.completed === true,
        completedAt: typeof parsed?.completedAt === 'string' ? parsed.completedAt : null,
        seenVersion: typeof parsed?.seenVersion === 'string' ? parsed.seenVersion : null,
      };
    }
    // Legacy plain timestamp: completed, no seen version yet.
    return { completed: true, completedAt: raw, seenVersion: null };
  } catch {
    return { completed: false, completedAt: null, seenVersion: null };
  }
}

function writeState(state: StoredState): void {
  fs.mkdirSync(join(homedir(), '.olympus'), { recursive: true });
  fs.writeFileSync(ONBOARDING_FILE, JSON.stringify(state), { mode: 0o600 });
}

export async function GET() {
  try {
    const state = readState();
    const version = currentVersion();
    return NextResponse.json({
      ok: true,
      ...state,
      currentVersion: version,
      needsUpdate: state.completed && Boolean(version) && state.seenVersion !== version,
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'onboarding state unavailable' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    if (body?.completed === false) {
      try { fs.unlinkSync(ONBOARDING_FILE); } catch { /* absent */ }
      return NextResponse.json({ ok: true, completed: false, completedAt: null, seenVersion: null });
    }
    const previous = readState();
    const seenVersion = typeof body?.seenVersion === 'string' && /^\d+\.\d+\.\d+$/.test(body.seenVersion)
      ? body.seenVersion
      : previous.seenVersion;
    const next: StoredState = {
      completed: body?.completed === true || previous.completed,
      completedAt: previous.completedAt || new Date().toISOString(),
      seenVersion,
    };
    writeState(next);
    return NextResponse.json({ ok: true, ...next });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'onboarding update failed' }, { status: 500 });
  }
}
