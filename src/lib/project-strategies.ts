/**
 * project-strategies.ts — v0.1.26: per-project model strategies.
 *
 * The global strategy remains the default for projects without a record.
 * A project record (`~/.olympus/project-strategies.json`) overrides the god
 * map for THAT project's hops and chat turns, without rewriting the shared
 * opencode.json or touching another project.
 *
 * Precedence in the runtime: explicit hop/lane override > Smart Burn roster >
 * project strategy > lane config > root opencode.json.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveStrategyGods, type GoPlanId } from './model-strategies';
import { readStrategyState } from './strategy-state';
import { readGoPlan } from './go-usage';
import { budgetGuardBlock } from './budget-guard';

export interface ProjectStrategyRecord {
  strategy: string;
  plan?: GoPlanId;
  /** Per-god pins for THIS project (full `provider/model` ids). */
  overrides?: Record<string, string>;
  updatedAt: string;
}

export interface EffectiveProjectStrategy {
  strategy: string;
  plan: GoPlanId;
  overrides: Record<string, string>;
  scoped: boolean;
}

const HOME = () => process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
const FILE = () => path.join(HOME(), 'project-strategies.json');

export function readProjectStrategies(): Record<string, ProjectStrategyRecord> {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE(), 'utf-8'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, ProjectStrategyRecord> = {};
    for (const [slug, value] of Object.entries<any>(raw)) {
      if (!slug || !value || typeof value.strategy !== 'string' || !value.strategy) continue;
      out[slug] = {
        strategy: value.strategy,
        plan: value.plan === 'go' || value.plan === 'go-teams' || value.plan === 'go-plus' ? value.plan : undefined,
        overrides: (() => {
          if (!value.overrides || typeof value.overrides !== 'object' || Array.isArray(value.overrides)) return undefined;
          const pins: Record<string, string> = {};
          for (const [god, model] of Object.entries(value.overrides)) {
            if (typeof model === 'string' && model.includes('/')) pins[god] = model;
          }
          return Object.keys(pins).length ? pins : undefined;
        })(),
        updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date(0).toISOString(),
      };
    }
    return out;
  } catch { return {}; }
}

function writeAll(all: Record<string, ProjectStrategyRecord>): void {
  fs.mkdirSync(HOME(), { recursive: true });
  fs.writeFileSync(FILE(), JSON.stringify(all, null, 2) + '\n', { mode: 0o600 });
}

export function readProjectStrategy(slug: string | null | undefined): ProjectStrategyRecord | null {
  if (!slug) return null;
  return readProjectStrategies()[slug] ?? null;
}

/** The project's strategy, or the global default when it has no record. */
export function effectiveProjectStrategy(slug: string | null | undefined): EffectiveProjectStrategy {
  const globalStrategy = readStrategyState().strategy;
  const globalPlan = (readGoPlan() as GoPlanId) || 'go-plus';
  const record = readProjectStrategy(slug);
  return {
    strategy: record?.strategy ?? globalStrategy,
    plan: record?.plan ?? globalPlan,
    overrides: record?.overrides ?? {},
    scoped: Boolean(record),
  };
}

/** The project's god → model map (strategy map + per-god pins). */
export function projectGodMap(slug: string | null | undefined): Record<string, string> {
  const eff = effectiveProjectStrategy(slug);
  const base = (resolveStrategyGods(eff.strategy, eff.plan) ?? {}) as Record<string, string>;
  return { ...base, ...eff.overrides };
}

/** One god's model for a project; null when the strategy is unknown or
 *  blocked by the Budget guard (an expired trial falls back to the global
 *  Eco/burn map instead of silently keeping Quality). */
export function projectModelForGod(slug: string | null | undefined, god: string): string | null {
  const eff = effectiveProjectStrategy(slug);
  if (budgetGuardBlock(eff.strategy, slug)) return null;
  const model = projectGodMap(slug)[god];
  return typeof model === 'string' && model.includes('/') ? model : null;
}

/**
 * Write/update a project's strategy. Existing overrides are preserved unless
 * `overrides` is explicitly provided (null clears them).
 */
export function writeProjectStrategy(
  slug: string,
  strategy: string,
  opts: { plan?: GoPlanId; overrides?: Record<string, string> | null } = {},
): ProjectStrategyRecord | null {
  if (!slug || !strategy) return null;
  const plan = opts.plan ?? ((readGoPlan() as GoPlanId) || 'go-plus');
  // v0.1.27 — Budget-only guard: a project cannot opt itself into Quality,
  // Ultra or Zen behind the user's back. The guard is a single server-side
  // file, so Settings and the interview cannot disagree.
  if (budgetGuardBlock(strategy, slug)) return null;
  // The strategy must resolve to a real map; an unknown id is refused rather
  // than stored as a silent global fallback.
  if (!resolveStrategyGods(strategy, plan)) return null;
  const all = readProjectStrategies();
  const previous = all[slug];
  const next: ProjectStrategyRecord = {
    strategy,
    plan,
    overrides: opts.overrides === null
      ? undefined
      : (opts.overrides ?? previous?.overrides),
    updatedAt: new Date().toISOString(),
  };
  all[slug] = next;
  writeAll(all);
  return next;
}

export function clearProjectStrategy(slug: string): boolean {
  const all = readProjectStrategies();
  if (!all[slug]) return false;
  delete all[slug];
  writeAll(all);
  return true;
}
