/**
 * /api/olympus/isolation — v0.1.66: optional recommended isolation profiles.
 *
 * GET  (read-auth)  → visible permission policy for desktop and vps + state.
 * POST (write-auth) → { action: 'enable' | 'disable' | 'kill', confirm: true,
 *                       profile?: 'desktop' | 'vps' }
 *                     writes ~/.olympus/isolation.json (0600). Default OFF.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { ISOLATION_LIMITS, ISOLATION_SCHEMA, isolationEnabled, isolationKillSwitch, visiblePolicy, type IsolationProfileId, type IsolationState } from '@/lib/isolation-profiles';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function home(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
function stateFile(): string {
  return path.join(home(), 'isolation.json');
}
function readState(): IsolationState {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile(), 'utf-8'));
    if (raw && typeof raw === 'object') {
      return { enabled: raw.enabled === true, profile: raw.profile === 'vps' ? 'vps' : 'desktop', killed: raw.killed === true, updatedAt: raw.updatedAt };
    }
  } catch { /* default */ }
  return { enabled: false, profile: 'desktop', killed: false };
}
function writeState(state: IsolationState): void {
  fs.mkdirSync(home(), { recursive: true });
  const file = stateFile();
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const state = readState();
  const kill = isolationKillSwitch();
  return NextResponse.json({
    ok: true,
    schema: ISOLATION_SCHEMA,
    defaultOff: true,
    enabled: isolationEnabled(process.env, state),
    killSwitch: kill,
    state,
    limits: [...ISOLATION_LIMITS],
    profiles: { desktop: visiblePolicy('desktop', { state }), vps: visiblePolicy('vps', { state }) },
  }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  if (body?.confirm !== true) return NextResponse.json({ ok: false, error: 'confirm=true is required' }, { status: 400, headers: NO_CACHE_HEADERS });
  const action = String(body?.action || '');
  const current = readState();
  const profile: IsolationProfileId = body?.profile === 'vps' ? 'vps' : current.profile;
  const now = new Date().toISOString();
  let next: IsolationState;
  if (action === 'enable') next = { enabled: true, profile, killed: false, updatedAt: now };
  else if (action === 'disable') next = { enabled: false, profile, killed: false, updatedAt: now };
  else if (action === 'kill') next = { enabled: false, profile, killed: true, updatedAt: now };
  else return NextResponse.json({ ok: false, error: "action must be 'enable', 'disable' or 'kill'" }, { status: 400, headers: NO_CACHE_HEADERS });
  writeState(next);
  return NextResponse.json({ ok: true, state: next, enabled: isolationEnabled(process.env, next), killSwitch: isolationKillSwitch() || next.killed === true }, { headers: NO_CACHE_HEADERS });
}
