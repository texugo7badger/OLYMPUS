/**
 * /api/olympus/strategy-controls — v0.2.11: Free routing toggle + live status.
 *
 * GET  (read-auth)  → free activation status (toggle + consent + kill switch),
 *                     Workers PAYG consent, weekly presets and pause gate.
 * POST (write-auth) → { action: 'set-free', enabled: boolean }
 *                   | { action: 'set-cloudflare-payg', enabled: boolean }
 *                     (only while terminal/execution is paused).
 *
 * Enabling grants the free-canary consent; disabling revokes it. Workers PAYG
 * is the owner's explicit consent file and is honored in ECO/MODERATE/BURN;
 * cost caps still apply and BURN stays explicit.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { freeActivationStatus, readStrategyControls, setFreeMode } from '@/lib/strategy-controls';
import { readCloudflarePaygConsent, readOpenCodePaygConsent, writeOwnerPaygConsent, writeCloudflarePaygConsent, writeOpenCodePaygConsent } from '@/lib/owner-consents';
import { strategyChangeGate } from '@/lib/strategy-gate';
import { readWeeklyPresets } from '@/lib/weekly-presets-store';
import { buildGuardrailsSummary } from '@/lib/guardrails-summary';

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
    cloudflarePayg: readCloudflarePaygConsent(),
    opencodePayg: readOpenCodePaygConsent(),
    payg: {
      workers: readCloudflarePaygConsent(),
      opencode: readOpenCodePaygConsent(),
    },
    controls: readStrategyControls(),
    weekly: weeklySafe(),
    gate: strategyChangeGate(),
    guards: buildGuardrailsSummary(),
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
  const action = String(body?.action || '');
  if (!['set-free', 'set-payg', 'set-cloudflare-payg', 'set-opencode-payg'].includes(action)) {
    return NextResponse.json({ ok: false, error: "action must be 'set-free', 'set-payg', 'set-cloudflare-payg' or 'set-opencode-payg'" }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  if (typeof body?.enabled !== 'boolean') {
    return NextResponse.json({ ok: false, error: 'enabled must be a boolean' }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  if (action === 'set-payg' || action === 'set-cloudflare-payg') {
    // v0.2.13 — one shared PAYG switch: Workers AI overage + OpenCode credits.
    const payg = writeOwnerPaygConsent(body.enabled);
    return NextResponse.json({
      ok: true,
      free: freeActivationStatus(),
      cloudflarePayg: payg.workers,
      opencodePayg: payg.opencode,
      payg,
      controls: readStrategyControls(),
      weekly: weeklySafe(),
      gate: strategyChangeGate(),
      guards: buildGuardrailsSummary(),
    }, { headers: NO_CACHE_HEADERS });
  }
  if (action === 'set-opencode-payg') {
    const opencodePayg = writeOpenCodePaygConsent(body.enabled);
    return NextResponse.json({
      ok: true,
      free: freeActivationStatus(),
      cloudflarePayg: readCloudflarePaygConsent(),
      opencodePayg,
      payg: { workers: readCloudflarePaygConsent(), opencode: opencodePayg },
      controls: readStrategyControls(),
      weekly: weeklySafe(),
      gate: strategyChangeGate(),
      guards: buildGuardrailsSummary(),
    }, { headers: NO_CACHE_HEADERS });
  }
  const free = setFreeMode(body.enabled);
  return NextResponse.json({
    ok: true,
    free,
    cloudflarePayg: readCloudflarePaygConsent(),
    opencodePayg: readOpenCodePaygConsent(),
    payg: { workers: readCloudflarePaygConsent(), opencode: readOpenCodePaygConsent() },
    controls: readStrategyControls(),
    weekly: weeklySafe(),
    gate: strategyChangeGate(),
    guards: buildGuardrailsSummary(),
  }, { headers: NO_CACHE_HEADERS });
}
