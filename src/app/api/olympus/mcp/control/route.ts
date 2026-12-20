/**
 * /api/olympus/mcp/control — v0.1.63: controlled dispatch and resume via MCP.
 *
 * POST (write-auth) { action: 'dispatch'|'resume', slug, prompt?, confirm: true,
 *                     idempotencyKey }
 *   - confirm=true is mandatory (explicit execution);
 *   - a repeated idempotencyKey replays the cached result;
 *   - dispatch enqueues a prompt (source 'mcp', no model call);
 *   - resume checks lane/plan/pause/lock and calls startDetachedWalk, keeping
 *     the existing budget, spend and quota guards.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import fs from 'node:fs';
import path from 'node:path';
import { requireAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { getVaultRoot } from '@/lib/vault-root';
import { enqueuePrompt } from '@/lib/prompt-queue';
import { isPaused } from '@/lib/atlas-pause';
import { readWalkLock } from '@/lib/hop-runtime/walk-lock';
import { readSupervisor, startDetachedWalk } from '@/lib/hop-runtime/supervisor';
import {
  checkIdempotency, controlHome, guardResume, recordIdempotency,
  validateControlRequest,
} from '@/lib/mcp-control';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = {};
  try { body = await req.json(); } catch { return NextResponse.json({ ok: false, error: 'invalid JSON' }, { status: 400, headers: NO_CACHE_HEADERS }); }
  const check = validateControlRequest(body);
  if (!check.ok || !check.request) {
    return NextResponse.json({ ok: false, error: 'invalid control request', errors: check.errors }, { status: 400, headers: NO_CACHE_HEADERS });
  }
  const request = check.request;
  const home = controlHome();
  const cached = checkIdempotency(home, request.idempotencyKey);
  if (cached) {
    return NextResponse.json({ ...(cached as object), idempotentReplay: true }, { headers: NO_CACHE_HEADERS });
  }
  const laneRoot = path.join(getVaultRoot(), '02_Projects', request.slug);
  let laneExists = false;
  try { laneExists = fs.existsSync(laneRoot) && fs.lstatSync(laneRoot).isDirectory() && !fs.lstatSync(laneRoot).isSymbolicLink(); } catch { /* missing */ }
  if (!laneExists) {
    return NextResponse.json({ ok: false, error: 'lane-not-found' }, { status: 404, headers: NO_CACHE_HEADERS });
  }
  if (request.action === 'dispatch') {
    const item = enqueuePrompt(request.slug, request.prompt || '', Date.now(), { source: 'mcp', priority: 'normal' });
    if (!item) {
      return NextResponse.json({ ok: false, error: 'prompt not queued (empty or duplicate)' }, { status: 409, headers: NO_CACHE_HEADERS });
    }
    const result = { ok: true, action: 'dispatch', slug: request.slug, queued: item.id, paidCalls: 0, source: 'mcp' };
    recordIdempotency(home, request.idempotencyKey, result);
    return NextResponse.json(result, { headers: NO_CACHE_HEADERS });
  }
  const planExists = fs.existsSync(path.join(laneRoot, 'dispatch-plan.json'));
  const lock = readWalkLock(laneRoot);
  const supervisor = readSupervisor(request.slug);
  const guard = guardResume({
    laneExists,
    planExists,
    paused: isPaused(request.slug),
    lockAlive: Boolean(lock.alive),
    supervisorAlive: Boolean(supervisor.alive),
  });
  if (!guard.ok) {
    return NextResponse.json({ ok: false, action: 'resume', slug: request.slug, error: guard.reason }, { status: 409, headers: NO_CACHE_HEADERS });
  }
  const started = startDetachedWalk({ slug: request.slug, laneRoot, resume: true });
  if (!started.ok) {
    return NextResponse.json({ ok: false, action: 'resume', slug: request.slug, error: started.reason || 'resume refused' }, { status: 409, headers: NO_CACHE_HEADERS });
  }
  const result = { ok: true, action: 'resume', slug: request.slug, pid: started.pid ?? null, reason: started.reason ?? 'started', paidCalls: 0 };
  recordIdempotency(home, request.idempotencyKey, result);
  return NextResponse.json(result, { headers: NO_CACHE_HEADERS });
}
