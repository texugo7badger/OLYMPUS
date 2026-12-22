/**
 * /api/olympus/strategy-controls — v0.2.11: Free routing toggle + live status.
 *
 * GET  (read-auth)  → free activation status (toggle + consent + kill switch),
 *                     weekly presets and pause gate.
 * POST (write-auth) → { action: 'set-free', enabled: boolean } (only while
 *                     terminal/execution is paused).
 *
 * Enabling grants the free-canary consent; disabling revokes it. Never
 * enables PAYG and never touches subscription credentials.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { freeActivationStatus, readStrategyControls, setFreeMode } from '@/lib/strategy-controls';
import { strategyChangeGate } from '@/lib/strategy-gate';
import { readWeeklyPresets } from '@/lib/weekly-presets-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function weeklySafe() {
  try { return readWeeklyPresets(); } catch { return null; }
}

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  return NextResponse.json({
    ok: true,
    free: freeActivationStatus(),
    controls: readStrategyControls(),
    weekly: weeklySafe(),
    gate: strategyChangeGate(),
  }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch {
    return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const gate = strategyChangeGate();
  if (!gate.allowed) {
    return NextResponse.json({ ok: false, code: gate.code, error: gate.reason, gate }, { status: 409, headers: NO_CACHE_HEADERS });
  }
  if (String(body?.action || '') !== 'set-free') {
    return NextResponse.json({ ok: false, error: "action must be 'set-free'" }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  if (typeof body?.enabled !== 'boolean') {
    return NextResponse.json({ ok: false, error: 'enabled must be a boolean' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const free = setFreeMode(body.enabled);
  return NextResponse.json({
    ok: true,
    free,
    controls: readStrategyControls(),
    weekly: weeklySafe(),
    gate: strategyChangeGate(),
  }, { headers: NO_CACHE_HEADERS });
}
