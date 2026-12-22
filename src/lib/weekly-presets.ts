/**
 * weekly-presets.ts — v0.2.11: dynamic weekly presets from BenchLM.ai +
 * Mission Community evidence.
 *
 * The three visible modes are:
 *   ECO      = Sol 6.2 (GPT) + best eligible free endpoints when Free is on;
 *   MODERATE = Astra 6.3 / Sol 6.2 depending on limits + free for minimal tasks;
 *   BURN     = Astra 6.3 (strongest subscription; explicit session only).
 *
 * Every preset carries: no automatic PAYG, Astra always requires explicit
 * estimated permission, free lanes never plan/judge/review alone.
 *
 * Pure module (no fs/network/clock/entropy). License: AGPL-3.0-or-later.
 */
import { normalizeStrategyId } from './policy-modes';
import { freePolicyForMode } from './free-routing';

export const WEEKLY_PRESETS_SCHEMA = 'olympus.weekly-presets/1';
export const SOL_MODEL = 'openai/gpt-6.2-sol';
export const ASTRA_MODEL = 'openai/gpt-6.3-astra';
export const BENCHLM_SOURCE_URL = 'https://benchlm.ai/';
export const COMMUNITY_RADAR_SOURCE = 'data/community-radar.json';

export type WeeklyPresetMode = 'eco' | 'moderate' | 'burn';
export type WeeklyPresetStrategy = 'go-eco' | 'go-balanced' | 'go-ultra';

export const WEEKLY_PRESET_MODE_TO_STRATEGY: Record<WeeklyPresetMode, WeeklyPresetStrategy> = {
  eco: 'go-eco',
  moderate: 'go-balanced',
  burn: 'go-ultra',
};

export function presetModeForStrategy(strategy: string | null | undefined): WeeklyPresetMode {
  const canonical = normalizeStrategyId(strategy);
  if (canonical === 'go-eco') return 'eco';
  if (canonical === 'go-ultra') return 'burn';
  return 'moderate';
}

export function presetModeLabel(mode: WeeklyPresetMode): 'ECO' | 'MODERATE' | 'BURN' {
  return mode === 'eco' ? 'ECO' : mode === 'burn' ? 'BURN' : 'MODERATE';
}

export interface BenchlmModelEvidence {
  rank: number;
  name: string;
  vendor: string;
  score: number;
  license: string;
}

export interface WeeklyEvidence {
  week: string;
  generatedAt: string;
  benchlm: {
    ok: boolean;
    source: string;
    models: number;
    sol: BenchlmModelEvidence | null;
    astra: BenchlmModelEvidence | null;
    note: string;
  };
  community: {
    ok: boolean;
    source: string;
    week: string | null;
    entries: number;
    categories: string[];
    missionSignals: number;
    note: string;
  };
  freeLanes: {
    total: number;
    fresh: number;
    canaryPassed: number;
    trainingFree: number;
    radar: number;
    note: string;
  };
  confidence: 'MEASURED' | 'SOURCE' | 'SEED';
}

export interface WeeklyPreset {
  mode: WeeklyPresetMode;
  strategy: WeeklyPresetStrategy;
  label: 'ECO' | 'MODERATE' | 'BURN';
  primaryModel: string;
  planningModel: string;
  reviewModel: string;
  judgeModel: string;
  writeModel: string;
  fallbackModel: string;
  astraRequiresPermission: true;
  payg: false;
  freePolicy: ReturnType<typeof freePolicyForMode>;
  summary: string;
  evidenceTags: string[];
}

export interface WeeklyPresetsDocument {
  schema: typeof WEEKLY_PRESETS_SCHEMA;
  week: string;
  generatedAt: string;
  nextRefreshAt: string;
  presets: Record<WeeklyPresetMode, WeeklyPreset>;
  evidence: WeeklyEvidence;
  policy: {
    paygAutomatic: false;
    astraRequiresPermission: true;
    freeCannotJudge: true;
    modes: WeeklyPresetMode[];
  };
}

/** ISO week key (UTC), e.g. 2026-W52. */
export function isoWeekKey(nowMs: number): string {
  const date = new Date(nowMs);
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((d.getTime() - yearStart.getTime()) / 86_400_000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Next Monday 00:00 UTC after now (weekly refresh boundary). */
export function nextWeeklyRefreshAt(nowMs: number): string {
  const d = new Date(nowMs);
  const day = d.getUTCDay();
  const daysUntilMonday = day === 1 ? 7 : (8 - day) % 7 || 7;
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + daysUntilMonday, 0, 0, 0, 0);
  return new Date(next).toISOString();
}

export function buildWeeklyPresets(evidence: WeeklyEvidence, nowMs: number): WeeklyPresetsDocument {
  const astraScore = evidence.benchlm.astra?.score ?? null;
  const solScore = evidence.benchlm.sol?.score ?? null;
  const astraPreferred = astraScore !== null && (solScore === null || astraScore >= solScore);
  const evidenceTags = [
    evidence.benchlm.ok ? 'SOURCE' : 'SEED',
    evidence.community.ok ? 'SOURCE' : 'SEED',
  ];
  const sol = SOL_MODEL;
  const astra = ASTRA_MODEL;
  const moderatePrimary = astraPreferred ? astra : sol;
  const freeEco = freePolicyForMode('eco', true);
  const freeModerate = freePolicyForMode('moderate', true);
  const freeBurn = freePolicyForMode('burn', true);
  const presets: Record<WeeklyPresetMode, WeeklyPreset> = {
    eco: {
      mode: 'eco', strategy: 'go-eco', label: 'ECO',
      primaryModel: sol, planningModel: sol, reviewModel: sol, judgeModel: sol, writeModel: sol, fallbackModel: sol,
      astraRequiresPermission: true, payg: false, freePolicy: freeEco,
      summary: 'ECO = Sol 6.2 (GPT) + best eligible free endpoints when Free is on. Free is active in cost; no PAYG.',
      evidenceTags,
    },
    moderate: {
      mode: 'moderate', strategy: 'go-balanced', label: 'MODERATE',
      primaryModel: moderatePrimary, planningModel: moderatePrimary, reviewModel: moderatePrimary, judgeModel: moderatePrimary,
      writeModel: sol, fallbackModel: sol,
      astraRequiresPermission: true, payg: false, freePolicy: freeModerate,
      summary: 'MODERATE = Astra 6.3 / Sol 6.2 depending on limits (Astra needs permission) + free for minimal tasks when Free is on. No PAYG.',
      evidenceTags,
    },
    burn: {
      mode: 'burn', strategy: 'go-ultra', label: 'BURN',
      primaryModel: astra, planningModel: astra, reviewModel: astra, judgeModel: astra, writeModel: astra, fallbackModel: sol,
      astraRequiresPermission: true, payg: false, freePolicy: freeBurn,
      summary: 'BURN = Astra 6.3 for the strongest subscription planning/architecture/review (explicit session + permission). No PAYG.',
      evidenceTags,
    },
  };
  return {
    schema: WEEKLY_PRESETS_SCHEMA,
    week: evidence.week,
    generatedAt: evidence.generatedAt,
    nextRefreshAt: nextWeeklyRefreshAt(nowMs),
    presets,
    evidence,
    policy: { paygAutomatic: false, astraRequiresPermission: true, freeCannotJudge: true, modes: ['eco', 'moderate', 'burn'] },
  };
}

/** The free policy of a mode, considering whether Free is currently active. */
export function weeklyFreePolicyFor(mode: WeeklyPresetMode, freeActive: boolean) {
  return freePolicyForMode(mode, freeActive);
}
