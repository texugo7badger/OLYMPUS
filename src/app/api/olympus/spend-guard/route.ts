/**
 * /api/olympus/spend-guard — v0.1.28.
 *
 * GET  → the unified spend truth (provider windows + forward local caps)
 * POST → arm (forward budget from now), config, trial-start, trial-stop, sweep
 *
 * A trial is time-boxed and never raises the spend caps. It only permits the
 * richer strategy for one project; the caps still stop it at the hard line.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import {
  armSurvivalBudget,
  readSpendGuard,
  readSpendGuardStatus,
  writeSpendGuard,
  type SpendGuardConfig,
} from '@/lib/spend-guard';
import { clearProjectStrategy, readProjectStrategy, writeProjectStrategy } from '@/lib/project-strategies';
import { startBudgetTrial, stopBudgetTrial, sweepBudgetGuard } from '@/lib/budget-guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TRIAL_STRATEGIES = new Set(['go-balanced', 'go-quality', 'go-ultra']);
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;

export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  // Close an expired trial before reporting; never leave a stale unlock.
  const sweep = sweepBudgetGuard();
  if (sweep.expired && sweep.project) {
    const rec = readProjectStrategy(sweep.project);
    if (!rec || !sweep.strategy || rec.strategy === sweep.strategy) clearProjectStrategy(sweep.project);
  }
  return NextResponse.json({ ok: true, guard: readSpendGuard(), status: readSpendGuardStatus() }, { headers: NO_CACHE_HEADERS });
}

export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  let body: any = null;
  try { body = await req.json(); } catch { /* validated below */ }
  const action = String(body?.action || '');

  if (action === 'arm') {
    const result = armSurvivalBudget();
    return NextResponse.json({ ok: true, ...result, status: readSpendGuardStatus() }, { headers: NO_CACHE_HEADERS });
  }

  if (action === 'config') {
    const raw = body?.patch;
    const patch: Partial<SpendGuardConfig> = {};
    if (raw && typeof raw === 'object') {
      if (raw.mode === 'eco' || raw.mode === 'standard' || raw.mode === 'open') patch.mode = raw.mode;
      if (typeof raw.enabled === 'boolean') patch.enabled = raw.enabled;
      for (const key of ['monthlyHardPct', 'weeklyHardPct', 'h5HardPct', 'monthlyCapUsd', 'forwardMonthlyUsd', 'forwardWeeklyUsd', 'forwardFiveHourUsd'] as const) {
        if (Number.isFinite(Number(raw[key]))) (patch as any)[key] = Number(raw[key]);
      }
    }
    return NextResponse.json({ ok: true, guard: writeSpendGuard(patch), status: readSpendGuardStatus() }, { headers: NO_CACHE_HEADERS });
  }

  if (action === 'sweep') {
    const sweep = sweepBudgetGuard();
    if (sweep.expired && sweep.project) {
      const rec = readProjectStrategy(sweep.project);
      if (!rec || !sweep.strategy || rec.strategy === sweep.strategy) clearProjectStrategy(sweep.project);
    }
    return NextResponse.json({ ok: true, sweep, status: readSpendGuardStatus() }, { headers: NO_CACHE_HEADERS });
  }

  if (action === 'trial-start') {
    const project = String(body?.project || '').trim().toLowerCase();
    const strategy = String(body?.strategy || '').trim();
    if (!SLUG.test(project)) return NextResponse.json({ ok: false, error: 'invalid project' }, { status: 400, headers: NO_CACHE_HEADERS });
    if (!TRIAL_STRATEGIES.has(strategy)) {
      return NextResponse.json({ ok: false, error: 'trial strategy must be go-balanced, go-quality or go-ultra' }, { status: 400, headers: NO_CACHE_HEADERS });
    }
    const minutes = Math.max(5, Math.min(120, Math.floor(Number(body?.minutes) || 30)));
    const guard = startBudgetTrial({ project, strategy, minutes });
    const written = writeProjectStrategy(project, strategy);
    if (!written) {
      stopBudgetTrial();
      return NextResponse.json({ ok: false, error: 'the project strategy was refused' }, { status: 409, headers: NO_CACHE_HEADERS });
    }
    return NextResponse.json({ ok: true, guard, project, strategy, minutes, status: readSpendGuardStatus() }, { headers: NO_CACHE_HEADERS });
  }

  if (action === 'trial-stop') {
    const project = String(body?.project || '').trim().toLowerCase() || null;
    stopBudgetTrial();
    if (project && SLUG.test(project)) {
      const rec = readProjectStrategy(project);
      if (rec && rec.strategy !== 'go-eco' && rec.strategy !== 'go-budget') clearProjectStrategy(project);
    }
    return NextResponse.json({ ok: true, guard: readSpendGuard(), status: readSpendGuardStatus() }, { headers: NO_CACHE_HEADERS });
  }

  return NextResponse.json({ ok: false, error: `unknown action: ${action || '(none)'}` }, { status: 400, headers: NO_CACHE_HEADERS });
}
