/**
 * effective-models.ts — v0.1.25: the ONE answer to "which model is Atlas on?"
 *
 * The applied strategy writes opencode.json; the Smart Burn policy may
 * override the roster at the next hop boundary. The Parthenon badge, the
 * mobile deck and the Settings policy line must all read the SAME effective
 * model — not a hardcoded HY3, not the static default.
 *
 * Precedence: burn roster (when the policy is active) > strategy map > the
 * applied opencode.json (the route's `current_class` remains the fallback).
 *
 * Server-only (reads the state files). License: AGPL-3.0-or-later.
 */
import { resolveStrategyGods, type GoPlanId } from './model-strategies';
import { readStrategyState } from './strategy-state';
import { readGoPlan } from './go-usage';
import { readBurnPolicy, readBurnDecision } from './burn-state';
import { effectivePolicyStrategy } from './burn-guard';

export interface EffectiveBurn {
  mode: string;
  active: boolean;
  step: number;
  blocked: string | null;
  roster: Record<string, string>;
}

export interface EffectiveModels {
  strategy: string;
  plan: GoPlanId;
  models: Record<string, string>;
  source: 'burn' | 'strategy';
  burn: EffectiveBurn;
}

export function getEffectiveModels(): EffectiveModels {
  const state = readStrategyState();
  const plan = readGoPlan() as GoPlanId;
  const policy = readBurnPolicy();
  const decision = readBurnDecision();
  // v0.1.48 — aliases normalize; an unconfirmed/expired BURN id degrades to
  // MODERATE for effective models instead of showing unguarded max-tier lanes.
  const effective = effectivePolicyStrategy(state.strategy);
  const strategyModels = (resolveStrategyGods(effective.strategy, plan) ?? {}) as Record<string, string>;
  const burnActive = policy.mode !== 'off' && decision?.active === true;
  const roster = (burnActive ? (decision?.roster ?? {}) : {}) as Record<string, string>;
  const models = { ...strategyModels, ...roster };
  return {
    strategy: effective.strategy,
    plan,
    models,
    source: burnActive && Object.keys(roster).length > 0 ? 'burn' : 'strategy',
    burn: {
      mode: policy.mode,
      active: burnActive,
      step: decision?.step ?? 0,
      blocked: decision?.blocked ?? null,
      roster,
    },
  };
}
