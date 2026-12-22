/**
 * /api/olympus/free-lanes/canary — v0.1.64: opt-in free-lane canary state.
 *
 * GET  (read-auth)  → enabled (default false), kill switch, consent record.
 * POST (write-auth) → { action: 'grant' | 'revoke' | 'kill', confirm: true }
 *                     writes ~/.olympus/free-lanes-consent.json (0600).
 *
 * Default off: nothing routes through a free lane until explicit consent, and
 * the kill switch (env OLYMPUS_FREE_CANARY=0 / OLYMPUS_FREE_CANARY_KILL=1 or
 * POST kill) disables it immediately.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { CANARY_SCHEMA, canaryKillSwitch, type CanaryConsent } from '@/lib/free-lanes-canary';
import { readStrategyControls, setFreeMode } from '@/lib/strategy-controls';
import { strategyChangeGate } from '@/lib/strategy-gate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function home(): string {
  return process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
}
function consentFile(): string {
  return path.join(home(), 'free-lanes-consent.json');
}
function readConsent(): CanaryConsent {
  try {
    const raw = JSON.parse(fs.readFileSync(consentFile(), 'utf-8'));
    return raw && typeof raw === 'object' ? raw : { granted: false };
  } catch {
    return { granted: false };
  }
}
function writeConsent(value: CanaryConsent): void {
  fs.mkdirSync(home(), { recursive: true });
  const file = consentFile();
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const consent = readConsent();
  const kill = canaryKillSwitch();
  return NextResponse.json({
    ok: true,
    schema: CANARY_SCHEMA,
    enabled: Boolean(consent.granted) && !kill,
    defaultOff: true,
    killSwitch: kill,
    consent,
    paidCalls: 0,
  }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  if (body?.confirm !== true) return NextResponse.json({ ok: false, error: 'confirm=true is required' }, { status: 400, headers: NO_CACHE_HEADERS });
  const action = String(body?.action || '');
  const now = new Date().toISOString();
  if (action === 'grant') {
    const gate = strategyChangeGate();
    if (!gate.allowed) {
      return NextResponse.json({ ok: false, code: gate.code, error: gate.reason, gate }, { status: 409, headers: NO_CACHE_HEADERS });
    }
    const consent: CanaryConsent = { granted: true, grantedAt: now, scope: body?.scope === 'free-continuation' ? 'free-continuation' : 'free-canary' };
    writeConsent(consent);
    // v0.2.11 — enabling free lanes also turns the Free routing toggle on so
    // the strategy policy and canary consent cannot disagree.
    setFreeMode(true);
    return NextResponse.json({ ok: true, enabled: !canaryKillSwitch(), consent, free: { freeMode: readStrategyControls().freeMode } }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'revoke') {
    const consent: CanaryConsent = { granted: false, revokedAt: now };
    writeConsent(consent);
    setFreeMode(false);
    return NextResponse.json({ ok: true, enabled: false, consent, free: { freeMode: false } }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'kill') {
    const consent: CanaryConsent = { granted: false, revokedAt: now, scope: 'free-canary' };
    writeConsent(consent);
    setFreeMode(false);
    return NextResponse.json({ ok: true, enabled: false, killSwitch: true, consent, free: { freeMode: false } }, { headers: NO_CACHE_HEADERS });
  }
  return NextResponse.json({ ok: false, error: "action must be 'grant', 'revoke' or 'kill'" }, { status: 400, headers: NO_CACHE_HEADERS });
}
