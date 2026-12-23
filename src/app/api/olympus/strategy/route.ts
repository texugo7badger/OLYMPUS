/**
 * License: AGPL-3.0-or-later.
 */

import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import os from 'os';
// Use execSync instead of spawnSync. Turbopack statically
// analyzes spawnSync's array arguments and tries to resolve file paths as
// module imports, causing a fatal "Module not found" build error. execSync
// with a template string is treated as a shell command (not a module path),
// so it only produces non-fatal NFT warnings. This matches the pattern
// already used in src/app/api/olympus/vault/init/route.ts.
import { execSync } from 'child_process';
// Invalidate the warm-server cache after a strategy switch — apply-strategy.js
// kills `opencode serve` (it keeps its startup config in memory), so the
// Next.js-side serverPromise must be dropped or the next message posts to a
// dead server.
import { killWarmServerForStrategy } from '@/lib/opencode-session';
import { readStrategyState, writeStrategyState } from '@/lib/strategy-state';
import { effectiveProjectStrategy, projectGodMap, readProjectStrategy, writeProjectStrategy } from '@/lib/project-strategies';
import { findOlympusRoot } from '@/lib/opencode-spawn';
import { normalizeStrategyId } from '@/lib/policy-modes';
import { activateBurn, burnGuardBlock, burnGuardStatus, deactivateBurn, effectivePolicyStrategy, migrateLegacyStrategyState } from '@/lib/burn-guard';
import { displayModelMap } from '@/lib/model-display';
import { strategyChangeGate } from '@/lib/strategy-gate';
import { freeActivationStatus, setFreeMode } from '@/lib/strategy-controls';
import { readWeeklyPresets } from '@/lib/weekly-presets-store';
import { presetModeForStrategy, presetModeLabel } from '@/lib/weekly-presets';
import { requireAuth, requireReadAuth } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const llmProvidersPath = () => path.join(process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus'), 'llm-providers.json');

function weeklySafe() {
  try { return readWeeklyPresets(); } catch { return null; }
}

function strategyView(strategy: string) {
  const mode = presetModeForStrategy(strategy);
  return { mode, modeLabel: presetModeLabel(mode) };
}

/**
 * GET /api/olympus/strategy
 *
 * Returns the active LLM strategy (global default or ?project=). Also returns
 * the weekly preset document, Free activation status, the pause gate and the
 * revision timestamp so every terminal/Global surface can render live state.
 */
export async function GET(req: NextRequest) {
  const denied = requireReadAuth(req);
  if (denied) return denied;
  try {
    // v0.1.26 — ?project= returns that project's strategy; no project returns
    // the global default. This keeps the statusbar/interview per tab.
    const project = req.nextUrl.searchParams.get('project');
    migrateLegacyStrategyState();
    const state = readStrategyState();
    const free = freeActivationStatus();
    const gate = strategyChangeGate();
    const weekly = weeklySafe();
    if (project) {
      const eff = effectiveProjectStrategy(project);
      const canonical = effectivePolicyStrategy(eff.strategy).strategy;
      const record = readProjectStrategy(project);
      return NextResponse.json({
        ok: true,
        strategy: canonical,
        ...strategyView(canonical),
        appliedAt: record?.updatedAt ?? null,
        revision: record?.updatedAt ?? state.appliedAt ?? null,
        project,
        scoped: eff.scoped,
        plan: eff.plan,
        models: projectGodMap(project),
        displayModels: displayModelMap(projectGodMap(project)),
        burnGuard: burnGuardStatus(),
        free,
        gate,
        weekly,
      });
    }
    const effective = effectivePolicyStrategy(state.strategy);
    return NextResponse.json({
      ok: true,
      strategy: effective.strategy,
      ...strategyView(effective.strategy),
      requested: effective.requested,
      degraded: effective.degraded,
      degradedReason: effective.reason,
      appliedAt: state.appliedAt,
      revision: state.appliedAt,
      agentCount: state.agentCount,
      models: projectGodMap(null),
      displayModels: displayModelMap(projectGodMap(null)),
      burnGuard: burnGuardStatus(),
      free,
      gate,
      weekly,
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}

/**
 * POST /api/olympus/strategy
 *
 * Body: { strategy?: 'go-ultra' | 'go-quality' | 'go-moderate' | 'go-balanced' | 'go-eco',
 *         mode?: 'eco' | 'moderate' | 'burn', project?: slug, free?: boolean,
 *         burnConfirm?: boolean, burnMinutes?: number, burnCeilingUsd?: number }
 *
 * v0.2.11:
 *   - ECO / MODERATE / BURN and Free may only change while terminal/execution
 *     is paused (server-enforced gate; no client-only lock);
 *   - ?project support writes a project-scoped strategy without rewriting the
 *     global opencode.json or other projects;
 *   - optional `free` toggles the Free routing policy + canary consent;
 *   - BURN still requires explicit confirmation and the burn guard.
 */
export async function POST(req: NextRequest) {
  const denied = requireAuth(req);
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));

    // Pause gate: no mode/Free mutation while a campaign or terminal turn runs.
    const gate = strategyChangeGate();
    if (!gate.allowed) {
      return NextResponse.json(
        { ok: false, code: gate.code, error: gate.reason, gate },
        { status: 409 },
      );
    }

    const project = typeof body?.project === 'string' && body.project.trim() ? body.project.trim() : null;
    const modeInput = typeof body?.mode === 'string' ? body.mode.trim().toLowerCase() : '';
    const rawStrategy = typeof body?.strategy === 'string' ? body.strategy : '';
    const strategy = modeInput
      ? (modeInput === 'eco' ? 'go-eco' : modeInput === 'moderate' || modeInput === 'balanced' ? 'go-balanced' : modeInput === 'burn' ? 'go-ultra' : normalizeStrategyId(modeInput))
      : normalizeStrategyId(rawStrategy);
    if (!strategy) {
      return NextResponse.json(
        { ok: false, error: 'Missing "strategy" or "mode" in body' },
        { status: 400 },
      );
    }
    const freePatch = typeof body?.free === 'boolean' ? body.free : undefined;

    // v0.1.48 — BURN hard guard: never implicit. Requires explicit burnConfirm
    // for a new session; the kill switch and policy ceilings still apply.
    if (strategy === 'go-ultra') {
      if (body?.burnConfirm === true) {
        const activated = activateBurn({
          confirm: true,
          minutes: body?.burnMinutes,
          ceilingUsd: body?.burnCeilingUsd,
          confirmedBy: body?.burnConfirmedBy || 'user',
        });
        if (!activated.ok) {
          return NextResponse.json({ ok: false, code: 'BURN_CONFIRM_REQUIRED', error: activated.error, burnGuard: burnGuardStatus() }, { status: 409 });
        }
      }
      const block = burnGuardBlock('go-ultra');
      if (block) {
        return NextResponse.json(
          {
            ok: false,
            code: 'BURN_CONFIRM_REQUIRED',
            error: `${block}. Send burnConfirm:true to start one explicit, session-scoped BURN session.`,
            burnGuard: burnGuardStatus(),
          },
          { status: 403 },
        );
      }
    }

    // v0.2.11 — project-scoped POST: write only this project's record; never
    // rewrite the shared opencode.json or touch other projects.
    if (project) {
      const written = writeProjectStrategy(project, strategy);
      if (!written) {
        return NextResponse.json({ ok: false, error: `unknown strategy: ${strategy}`, project }, { status: 400 });
      }
      const free = freePatch === undefined ? freeActivationStatus() : setFreeMode(freePatch);
      return NextResponse.json({
        ok: true,
        project,
        strategy: written.strategy,
        ...strategyView(written.strategy),
        scoped: true,
        appliedAt: written.updatedAt,
        revision: written.updatedAt,
        free,
        weekly: weeklySafe(),
        gate: strategyChangeGate(),
      });
    }

    // v0.0.22 — The free tier is RETIRED as a strategy id. Any free-* strategy
    // is refused. The user's own hardware path is `local`.
    if (strategy.startsWith('free-')) {
      return NextResponse.json(
        { ok: false, error: `The free tier is retired (v0.0.22). Strategy "${strategy}" cannot be applied. Choose: go-*, zen-*, byok-*, custom-*, or the new "local" strategy (run "olympus apply-strategy local" for your own hardware — see the living guide).` },
        { status: 400 },
      );
    }

    // Validate strategy format to prevent shell injection (since we pass it
    // to execSync as part of a command string).
    if (!/^(go-[a-z-]+|zen-[a-z-]+|byok-[a-z-]+|custom-[a-zA-Z0-9_-]+|local)$/.test(strategy)) {
      return NextResponse.json(
        { ok: false, error: `Invalid strategy format: "${strategy}". Expected go-*|zen-*|byok-*|custom-*|local (free-* is retired — see the living guide)` },
        { status: 400 },
      );
    }

    // 1. Persist the strategy field in ~/.olympus/llm-providers.json.
    let existing: any = {};
    const providersPath = llmProvidersPath();
    if (fs.existsSync(providersPath)) {
      try { existing = JSON.parse(fs.readFileSync(providersPath, 'utf-8')); } catch { existing = {}; }
    }
    existing.strategy = strategy;

    // 2. Run apply-strategy.js to rewrite opencode.json's agent models.
    // Use process.cwd() + execSync (not spawnSync) to avoid Turbopack static
    // analysis of array args; the /*turbopackIgnore: true*/ comment suppresses
    // NFT warnings.
    const root = findOlympusRoot();
    const applyScript = path.join(/*turbopackIgnore: true*/ root, 'scripts', 'apply-strategy.js');
    if (!fs.existsSync(applyScript)) {
      return NextResponse.json(
        { ok: false, error: `apply-strategy.js not found at ${applyScript}`, strategy },
        { status: 500 },
      );
    }
    // strategy is validated above (regex), so shell injection is not possible.
    let stdout = '';
    let deferred = false;
    // Packaged AppImage: the bundled opencode.json lives on a read-only
    // squashfs mount. Persist the authoritative strategy state (and let the
    // weekly-preset router honor it) instead of failing on an unwritable
    // template; dev/source checkouts still rewrite opencode.json as before.
    let rootWritable = true;
    try { fs.accessSync(path.join(root, 'opencode.json'), fs.constants.W_OK); } catch { rootWritable = false; }
    if (rootWritable) {
      try {
        stdout = execSync(`node "${applyScript}" --strategy ${strategy}`, {
          cwd: root,
          encoding: 'utf-8',
          timeout: 30000,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        // #STRATEGY-RESPECT: the warm serve KEEPS its boot config until it
        // dies — a switch must KILL it (our child or the guarded adopted
        // pid), or every session keeps riding the previous strategy's lanes
        // (the 'marked free but kept riding GO' specimen). #176: when a turn
        // is streaming the kill is DEFERRED until idle — the live turn is
        // never cut; the next prompt cold-starts on the fresh config.
        deferred = killWarmServerForStrategy().deferred;
      } catch (err: any) {
        return NextResponse.json(
          {
            ok: false,
            error: `apply-strategy.js failed: ${err.stderr || err.stdout || err.message}`,
            strategy,
          },
          { status: 500 },
        );
      }
    } else {
      stdout = `[strategy] read-only runtime root (${root}); persisted strategy state without rewriting opencode.json`;
    }

    fs.mkdirSync(path.dirname(providersPath), { recursive: true });
    fs.writeFileSync(providersPath, JSON.stringify(existing, null, 2), { encoding: 'utf-8', mode: 0o600 });
    if (strategy === 'go-eco' || strategy === 'go-balanced') {
      const current = burnGuardStatus();
      if (current.confirmed || current.active) deactivateBurn();
    }

    // 3. v0.0.22 (W2) — record the apply in the ONE state file. The UI and
    // every reader (run-state, providers, self-check) now agree by
    // construction, never by a reconcile band-aid.
    let applied: ReturnType<typeof writeStrategyState> | null = null;
    try {
      const cfg = JSON.parse(fs.readFileSync(path.join(root, 'opencode.json'), 'utf-8'));
      applied = writeStrategyState({
        strategy,
        agentCount: Object.keys(cfg?.agent ?? {}).length,
        plugins: Array.isArray(cfg?.plugin) ? cfg.plugin : null,
        noOp: false,
      });
    } catch { /* the apply itself already succeeded; state detail is best-effort */ }

    const free = freePatch === undefined ? freeActivationStatus() : setFreeMode(freePatch);
    const revision = applied?.appliedAt ?? new Date().toISOString();

    return NextResponse.json({
      ok: true,
      strategy,
      ...strategyView(strategy),
      stdout,
      deferred,
      applied,
      revision,
      free,
      weekly: weeklySafe(),
      gate: strategyChangeGate(),
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
