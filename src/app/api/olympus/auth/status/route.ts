/**
 * GET /api/olympus/auth/status
 *
 * Returns the user's auth configuration status — specifically:
 *   - Whether OpenCode GO plan is authorized (via ~/.config/opencode/auth.json
 *     or ~/.config/opencode/opencode.jsonc)
 *   - Whether free-tier API keys (Groq, OpenRouter, NVIDIA Build) are configured
 *     (and from which store each key is authorized — OpenCode's auth.json,
 *     ~/.olympus/.env, or the legacy llm-providers.json)
 *   - Which strategy is currently active (from ~/.olympus/active-strategy.json)
 *   - Whether the active strategy is functional (config matches state)
 *   - Recommendations for what the user should do next
 *
 * Used by:
 *   - The onboarding wizard (to decide which step 3 to show)
 *   - The settings dialog (to display auth status)
 *   - The /api/olympus/health endpoint (already has its own auth check;
 *     this endpoint provides a more detailed view)
 *
 * The actual detection lives in src/lib/llm-auth.ts (shared with the
 * /api/olympus/providers/gods strategy-activation gate).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import { NextResponse, type NextRequest } from 'next/server';
import { requireReadAuth } from '@/lib/auth';
import { readStrategyState } from '@/lib/strategy-state';
import {
  checkGoPlanAuth, checkZenPlanAuth, checkFreeTierKeys,
  type GoPlanAuth, type ZenPlanAuth, type FreeTierAuth,
} from '@/lib/llm-auth';
import { opencodeAuthProviders } from '@/lib/opencode-providers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface AuthStatus {
  // Top-level summary
  configured: boolean;        // At least one auth path is configured
  openai: boolean;            // OpenAI connection reported by OpenCode CLI metadata
  recommended_strategy: string;  // What we think the user should use
  recommended_reason: string;    // Why

  // GO plan
  go_plan: GoPlanAuth;

  // Zen plan (pay-as-you-go)
  zen_plan: ZenPlanAuth;

  // Free-tier
  free_tier: FreeTierAuth;

  // Active strategy (from state file)
  active_strategy: {
    strategy: string | null;
    applied_at: string | null;
    agent_count: number | null;
    god_prompts: 'file_refs' | 'inlined' | 'unknown' | null;
    demigods_loaded: boolean | null;
    detail: string;
  } | null;

  // Recommendations
  recommendations: Array<{
    severity: 'info' | 'warn' | 'crit';
    action: string;
    command?: string;
  }>;
}

/**
 * Read the active-strategy state file written by apply-strategy.js.
 */
function readActiveStrategy(): AuthStatus['active_strategy'] {
  // v0.1.24 — strategy.json is THE record (strategy-state.ts). The legacy
  // active-strategy.json is only a mirror; reading it here was the drift
  // class that let Settings and the auth/onboarding card disagree.
  const state = readStrategyState();
  if (state.appliedAt == null && state.agentCount == null) {
    return {
      strategy: null,
      applied_at: null,
      agent_count: null,
      god_prompts: 'unknown',
      demigods_loaded: null,
      detail: 'No strategy applied yet. Run `node scripts/apply-strategy.js --strategy <id>`.',
    };
  }
  return {
    strategy: state.strategy,
    applied_at: state.appliedAt,
    agent_count: state.agentCount,
    god_prompts: (state.godPrompts as 'file_refs' | 'inlined' | 'unknown' | null) ?? 'unknown',
    demigods_loaded: state.demigodsLoaded,
    detail: `Strategy "${state.strategy}" applied at ${state.appliedAt ?? 'an unknown time'} (${state.agentCount ?? '?'} agents, ${state.demigodsLoaded ? 'with' : 'without'} demigods).`,
  };
}
export async function GET(req: NextRequest) {
  const authError = requireReadAuth(req);
  if (authError) return authError;
  const goPlan = checkGoPlanAuth();
  const zenPlan = checkZenPlanAuth();
  const freeTier = checkFreeTierKeys();
  const openai = (await opencodeAuthProviders()).has('openai');
  const activeStrategy = readActiveStrategy();

  // Determine recommended strategy
  // v0.1.31 — Eco is the default recommendation. Balanced/Quality are
  // time-boxed trials, never the onboarding default (v0.1.28 made Eco the
  // single spend policy; a Balanced recommendation contradicted it).
  let recommendedStrategy = 'go-eco';
  let recommendedReason = '';

  if (goPlan.configured) {
    recommendedStrategy = 'go-eco';
    recommendedReason = 'GO plan detected — Eco is the default: the lowest list value with a quality floor, and the caps stay enforced. Balanced and Quality are time-boxed, project-scoped trials that auto-revert to Eco; Advanced can still pick any tier.';
  } else if (zenPlan.configured) {
    recommendedStrategy = 'zen-budget';
    recommendedReason = 'OpenCode Zen detected — zen-budget is the economy default on pay-as-you-go models (no request caps, zero retention, charged per request). Balance/Quality are time-boxed trials.';
  } else {
    recommendedStrategy = 'local';
    recommendedReason = 'No GO or ZEN plan detected. The zero-cost path is the LOCAL lane (your own hardware — Ollama / LM Studio / vLLM / llama.cpp / any OpenAI-compatible endpoint). You can also build a custom strategy from any provider registered in OpenCode (free endpoints included, with a speed/limit warning).';
  }

  // Build recommendations
  const recommendations: AuthStatus['recommendations'] = [];

  const configured = goPlan.configured || zenPlan.configured || freeTier.groq_key || freeTier.openrouter_key || freeTier.nvidia_key || openai;
  if (!configured) {
    recommendations.push({
      severity: 'crit',
      action: 'No LLM auth configured. OLYMPUS cannot dispatch tasks.',
      command: 'Run `olympus opencode`, then sign in to the GO plan, add OpenCode Zen (`/connect`), or add a provider in Settings. The zero-cost path is the Local lane.',
    });
  } else if (!goPlan.configured && !zenPlan.configured) {
    recommendations.push({
      severity: 'info',
      action: openai
        ? 'OpenAI is connected in OpenCode and can be selected in a custom strategy. Connection status does not indicate remaining quota.'
        : 'No GO or ZEN plan detected. The zero-cost path is the Local strategy (your own hardware). A custom strategy may also use any provider registered in OpenCode — free endpoints are allowed but are slow and rate-limited.',
      command: 'https://opencode.ai/docs/go/ · https://opencode.ai/docs/zen/',
    });
  }

  // Check if active strategy matches the recommended one
  if (activeStrategy?.strategy && activeStrategy.strategy !== recommendedStrategy && recommendedStrategy !== '(none)') {
    recommendations.push({
      severity: 'info',
      action: `Active strategy is "${activeStrategy.strategy}" but recommended is "${recommendedStrategy}".`,
      command: `node scripts/apply-strategy.js --strategy ${recommendedStrategy}`,
    });
  }

  // Check if active strategy is stale (no state file but auth is configured)
  if (!activeStrategy?.strategy && configured) {
    recommendations.push({
      severity: 'warn',
      action: 'Auth is configured but no strategy has been applied. OLYMPUS may not be using the optimal model map.',
      command: `node scripts/apply-strategy.js --strategy ${recommendedStrategy}`,
    });
  }

  const status: AuthStatus = {
    configured,
    openai,
    recommended_strategy: recommendedStrategy,
    recommended_reason: recommendedReason,
    go_plan: goPlan,
    zen_plan: zenPlan,
    free_tier: freeTier,
    active_strategy: activeStrategy,
    recommendations,
  };

  return NextResponse.json(status, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
