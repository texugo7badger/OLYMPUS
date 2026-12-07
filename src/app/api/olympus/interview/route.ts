/**
 * /api/olympus/interview — v0.1.22: Apollo's pre-plan interview.
 *
 * Returns the plan-aware recommendation (strategy), the saved time/mode
 * defaults and a pre-plan cost forecast. The forecast prices a six-hop
 * representative shape at the recommended strategy's lanes; it is explicitly
 * labelled an estimate until Apollo writes the real DAG.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { NO_CACHE_HEADERS } from '@/app/api/olympus/_lib/no-cache';
import { readGoPlan } from '@/lib/go-usage';
import { readGoConsoleAnchor } from '@/lib/go-console';
import { readStrategyState } from '@/lib/strategy-state';
import { effectiveProjectStrategy } from '@/lib/project-strategies';
import { resolveStrategyGods, LLM_STRATEGIES, type GoPlanId } from '@/lib/model-strategies';
import { readCostCaps } from '@/lib/cost-caps';
import { forecastWalk, INTERVIEW_HOP_SHAPE } from '@/lib/hop-runtime/cost-forecast';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function pct(n: number | null, cap: number | null): number | null {
  if (n == null || cap == null || cap <= 0) return null;
  return Math.round((n / cap) * 1000) / 10;
}

export async function POST(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const prompt = String(body?.prompt ?? '').slice(0, 4_000);
  const plan = readGoPlan() as GoPlanId;
  const project = typeof body?.project === 'string' && body.project.trim() ? body.project.trim() : null;
  const active = project ? effectiveProjectStrategy(project).strategy : readStrategyState().strategy;

  // Current account truth, but only a fresh anchor counts. A stale one is
  // context, never a quota claim.
  const anchor = readGoConsoleAnchor();
  const anchorAge = anchor ? Date.now() - Date.parse(anchor.capturedAt) : Infinity;
  const fresh = anchor && anchorAge <= 5 * 60_000 && Date.now() < Date.parse(anchor.resetAt);
  const monthlyPct = fresh ? anchor!.monthlyPct : null;

  // Conservative recommendation: protect the quota first, then spend on
  // quality when the plan and the month have room.
  // v0.1.26 — economy-first recommendation. Quality is never the default
  // recommendation: it was the 26%-of-month-in-one-5h-window specimen. The
  // user may still pick it explicitly, and the forecast updates immediately.
  let recommended = 'go-eco';
  // v0.1.28 — Eco is the default recommendation at every account level.
  // Quality is never suggested: the user must open a trial reservation.
  if (monthlyPct != null && monthlyPct < 10) recommended = 'go-eco';
  else recommended = 'go-eco';

  const requested = typeof body?.strategy === 'string'
    && ['go-eco', 'go-ultra', 'go-quality', 'go-balanced', 'go-budget'].includes(body.strategy)
    ? body.strategy
    : null;
  const forecastStrategy = requested ?? recommended;
  const map = resolveStrategyGods(forecastStrategy, plan)
    ?? resolveStrategyGods('go-eco', plan)
    ?? LLM_STRATEGIES['go-eco'].gods;
  const forecast = await forecastWalk(INTERVIEW_HOP_SHAPE, map);
  const caps = readCostCaps();
  const capUsd = anchor?.capUsd ?? caps.global.monthlyUsd ?? caps.strategyCaps?.monthlyUsd ?? null;

  return NextResponse.json({
    ok: true,
    plan,
    activeStrategy: active,
    recommended,
    forecastStrategy,
    project,
    timeBudget: '8h',
    mode: 'interactive',
    monthlyPct,
    capUsd,
    forecast: {
      ...forecast,
      monthlyPct: pct(forecast.usd, capUsd),
      fiveHourPct: null,
      weeklyPct: null,
    },
    promptChars: prompt.length,
    note: 'Pre-plan estimate over a representative six-hop shape at the recommended lanes. The real plan replaces it; list prices, invoice unknown.',
    options: {
      strategies: ['go-eco', 'go-budget', 'go-balanced', 'go-quality', 'go-ultra'],
      times: ['8h', '5h', '3h', 'custom'],
      modes: ['interactive', 'independent'],
    },
  }, { headers: NO_CACHE_HEADERS });
}
