/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

'use client';

import { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import VersionChannelCard from './version-channel-card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useOlympus, GOD_ICONS, GOD_IDS, type LLMStrategy } from '@/lib/olympus-store';
import { Settings, Save, Loader2, Check, AlertCircle, AlertTriangle, Zap, BarChart3, Lock, Plus, X, Trash2, Calculator, Palette, Sun, Moon, RefreshCw, Pencil, Copy } from 'lucide-react';
import { THEME_PRESETS, resolvePalette } from '@/lib/theme';
import { MoonModeIcon, SunModeIcon } from './theme-mode-icons';
import { generateThemePalette, randomSeed, type PaletteLabSeed } from '@/lib/theme-generator';
import { useTheme } from '@/lib/theme-store';
import { getPerformanceMode, setPerformanceMode } from '@/lib/performance-mode';
import { useLanguage, setLanguage, t, LANGUAGES } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { strategyApiRequirement, modelClassesForStrategy, strategyEntries, resolveStrategyGods, GO_PLAN_LAST_VERIFIED, type GoPlanId } from '@/lib/model-strategies';
import { costTierLabel } from '@/lib/i18n-cost';
import StrategyBuilder from './strategy-builder';
import ResourceGovernorCard from './resource-governor-card';
import SystemHealthCard from './system-health-card';
import BrainHealthCard from './brain-health-card';
import HopVariantControl from './hop-variant-control';
import BrainV2Card from './brain-v2-card';
import AutonomyCard from './autonomy-card';

/* ------------------------------------------------------------------ */
/* Settings Dialog — minimalist refactor.                              */
/*                                                                     */
/* impeccable `distill` pass:                                          */
/*   - Was 635 lines covering: active CLI, LLM strategy (2 grids),     */
/*     provider select, per-god model class, network mode, metrics     */
/*     toggle, auto-fallback toggle, locked theme. Most of it was      */
/*     either redundant (active CLI always OpenCode, theme locked)     */
/*     or already surfaced in the Provider Settings panel.             */
/*   - Now ~250 lines. Only Olympus-relevant settings remain:          */
/*     1. LLM Strategy (segmented control — 3 GO plans + custom)       */
/*     2. Default provider (single select)                             */
/*     3. Per-god model class (compact grid, only dirty ones          */
/*        highlighted)                                                 */
/*   - Removed: Active CLI badge (always OpenCode), Network Mode       */
/*     (legacy), Metrics toggle (collect regardless), Auto-fallback    */
/*     (OpenCode handles internally), Theme (locked dark).             */
/*   - API configuration moved to a separate dialog opened from the    */
/*     status bar (already in place).                                  */
/* ------------------------------------------------------------------ */

interface StrategyEntry {
  id: string;
  label: string;
  description: string;
  plan?: 'GO' | 'ZEN' | 'CUSTOM' | 'LOCAL';
  tier?: 'quality' | 'balanced' | 'budget' | 'local' | 'custom';
  terminalModel?: string;
  estCostPerDay: 'low' | 'moderate' | 'higher' | 'extreme' | 'free' | string;
  /** Per-god model map (custom strategies only — loaded from disk). */
  gods?: Record<string, string>;
  caps?: { fiveHourUsd?: number; weeklyUsd?: number; monthlyUsd?: number; fiveHourTokens?: number; weeklyTokens?: number; monthlyTokens?: number };
  planAware?: boolean;
}

interface ProviderEntry {
  id: string;
  displayName: string;
  isFree: boolean;
  description: string;
}

/**
 * Which APIs are authorized right now (server-side check, returned by
 * /api/olympus/providers/gods). A strategy whose required API is not
 * authorized is BLOCKED — the card is disabled and cannot be activated.
 */
interface ApiAuth {
  go: boolean;
  zen: boolean;
  groq: boolean;
  openrouter: boolean;
  nvidia: boolean;
}

interface SettingsData {
  provider: string;
  defaultProvider: string;
  availableProviders: ProviderEntry[];
  perGodClass: Record<string, string>;
  /** gods with an active server-side override (class only). */
  overrides: Record<string, string>;
  availableClasses: string[];
  /** All model classes grouped by strategy family (GO / ZEN / FREE). */
  classFamilies?: Record<'GO' | 'ZEN' | 'FREE', string[]>;
  strategy: LLMStrategy;
  /** v0.1.20 — the active GO plan (decides the effective map). */
  goPlan?: GoPlanId;
  effectiveGods?: Record<string, string> | null;
  /** v0.1.25 — the runtime-effective map (burn roster when the policy is on). */
  effectiveModels?: Record<string, string> | null;
  modelSource?: 'burn' | 'strategy';
  atlasModel?: string | null;
  burn?: { mode: string; active: boolean; step: number; blocked: string | null; roster: Record<string, string> };
  availableStrategies: StrategyEntry[];
  customStrategies?: StrategyEntry[];
  burnGuard?: {
    active: boolean;
    sessionCeilingUsd: number;
    minutes: number;
    blockedReason: string | null;
    policy?: { sessionCeilingUsd: number; sessionMinutes: number };
  } | null;
  /** null = unknown (offline fallback) → never block. */
  auth?: ApiAuth | null;
  go_plan_last_verified?: string;
  go_plan_docs_url?: string;
}

const GOD_DOMAINS: Record<string, string> = {
  apollo: 'Planning',
  atlas: 'Orchestration',
  hephaestus: 'Backend',
  athena: 'Frontend',
  hermes: 'Integrations',
  artemis: 'Security',
  dionysus: 'QA',
  persephone: 'Database',
  prometheus: 'DevOps',
  callimachus: 'Vault curator',
};

// MIRROR of src/lib/model-strategies.ts (go-balanced gods).
// Do NOT edit by hand — update the canonical file and run `npm run check-strategy-sync`.
// Enforced by scripts/check-strategy-sync.js in CI.
const DEFAULT_CLASSES: Record<string, string> = {
  apollo: 'opencode-go/deepseek-v4.1-flash',
  atlas: 'opencode-go/hy4-flash',
  artemis: 'opencode-go/deepseek-v4.1-flash',
  athena: 'opencode-go/glm-5.3-flash',
  dionysus: 'opencode-go/hy4-flash',
  hephaestus: 'opencode-go/deepseek-v4.1-flash',
  hermes: 'opencode-go/mimo-v2.6-flash',
  persephone: 'opencode-go/deepseek-v4.1-flash',
  prometheus: 'opencode-go/mimo-v2.6-flash',
  callimachus: 'opencode-go/glm-5.3-flash',
};

const ALL_CLASSES = [
  // GO plan — mirrors GO_MODEL_CLASSES in src/lib/model-strategies.ts
  // (verified 2026-09-28).
  'opencode-go/deepseek-v4.1-flash',
  'opencode-go/deepseek-v4-flash',
  'opencode-go/deepseek-v4-pro',
  'opencode-go/mimo-v2.6-flash',
  'opencode-go/mimo-v2.6-pro',
  'opencode-go/hy3',
  'opencode-go/hy4',
  'opencode-go/hy4-flash',
  'opencode-go/hy4-preview',
  'opencode-go/glm-5.3',
  'opencode-go/glm-5.3-flash',
  'opencode-go/glm-5.4',
  'opencode-go/qwen3.7-plus',
  'opencode-go/qwen3.8-flash',
  'opencode-go/qwen3.8-max',
  'opencode-go/qwen4-max',
  'opencode-go/gpt-5.6-luna',
  'opencode-go/gpt-6-luna',
  'opencode-go/claude-haiku-5-5',
  'opencode-go/minimax-m3',
  'opencode-go/minimax-m3.1-flash',
  'opencode-go/minimax-m4',
  'opencode-go/longcat-2.5',
  'opencode-go/step-5',
  'opencode-go/kimi-k3',
  'opencode-go/kimi-k3.1-pro',
  'opencode-go/grok-4.7',
  'opencode-go/gemini-4-argon',
  'opencode-go/beam-free',
  'opencode-go/beam-contributor',
  'opencode-go/iceman-contributor-free',
  'opencode-go/muse-spark-1.2-contributor',
  'opencode-go/muse-spark-1.3-contributor',
  // OpenCode Zen (pay-as-you-go) — mirrors ZEN_MODEL_CLASSES in
  // src/lib/model-strategies.ts (verified 2026-09-28, deprecated excluded).
  'opencode/gpt-6-astra',
  'opencode/gpt-6-sol',
  'opencode/gpt-6-luna',
  'opencode/gpt-5.6-sol',
  'opencode/gpt-5.6-terra',
  'opencode/gpt-5.6-luna',
  'opencode/gpt-5.5',
  'opencode/gpt-5.5-pro',
  'opencode/gpt-5.4',
  'opencode/gpt-5.4-pro',
  'opencode/gpt-5.4-mini',
  'opencode/gpt-5.4-nano',
  'opencode/gpt-5.3-codex',
  'opencode/gpt-5.3-codex-spark',
  'opencode/gpt-5.2',
  'opencode/gpt-5.1',
  'opencode/gpt-5',
  'opencode/gpt-5-nano',
  'opencode/claude-fable-5-1',
  'opencode/claude-fable-5',
  'opencode/claude-opus-5-5',
  'opencode/claude-opus-5',
  'opencode/claude-opus-4-8',
  'opencode/claude-opus-4-7',
  'opencode/claude-opus-4-6',
  'opencode/claude-opus-4-5',
  'opencode/claude-sonnet-5',
  'opencode/claude-sonnet-4-6',
  'opencode/claude-sonnet-4-5',
  'opencode/claude-haiku-4-5',
  'opencode/gemini-3.8-flash',
  'opencode/gemini-3.7-flash',
  'opencode/gemini-3.6-flash',
  'opencode/gemini-3.5-flash',
  'opencode/gemini-3.5-flash-lite',
  'opencode/gemini-3.1-pro',
  'opencode/gemini-3-flash',
  'opencode/grok-4.7',
  'opencode/grok-4.6',
  'opencode/grok-4.5',
  'opencode/grok-build-0.1',
  'opencode/muse-spark-1.3',
  'opencode/muse-spark-1.2',
  'opencode/qwen3.8-max',
  'opencode/qwen3.8-flash',
  'opencode/qwen3.7-max',
  'opencode/qwen3.7-plus',
  'opencode/qwen3.6-plus',
  'opencode/qwen3.5-plus',
  'opencode/kimi-k3',
  'opencode/kimi-k2.7-code',
  'opencode/kimi-k2.6',
  'opencode/minimax-m3',
  'opencode/minimax-m2.7',
  'opencode/glm-5.3-flash',
  'opencode/glm-5.3',
  'opencode/glm-5.2',
  'opencode/glm-5.1',
  'opencode/deepseek-v4.1-flash',
  'opencode/deepseek-v4-pro',
  'opencode/deepseek-v4-flash',
  'opencode/deepseek-v4-flash-vision-exp',
  'opencode/big-pickle',
  'opencode/space-bunny-free',
  'opencode/longcat-2.5-preview-free',
  'opencode/mimo-v2.6-flash-free',
  'opencode/mimo-v2.5-free',
  'opencode/ling-3.0-flash-fin-free',
  'opencode/muse-spark-1.3-contributor-free',
  // Free-tier models (probe-verified live 2026-10-16 — mirrors the catalog in
  // src/lib/model-strategies.ts so overrides always route; the dead ids
  // ling-3.0-flash:free + gpt-oss-20b:free are GONE, the nemotron:free
  // variants excluded forever by the user's ban). The refresh script
  // (scripts/refresh-free-models.js) may add more at runtime.
  'openrouter/cohere/north-mini-code:free',
  'openrouter/thinkingmachines/inkling:free',
  'openrouter/thinkingmachines/inkling-small:free',
  // #190/#192: the GO free beam flagship (no OpenRouter free beam exists).
  'opencode-go/beam-free',
  // NVIDIA Build free endpoints — THE DISTRIBUTED PANTHEON's anchor lanes
  // (#106, the 2026-10-16 rotation): family-prefixed ids, one client pool
  // per family (nvidia-glm / nvidia-google / nvidia-step / nvidia-meta /
  // nvidia-openai — same base URL, same nvapi-... key). The anchor set is
  // USER-PINNED; NO Nemotron (the user's ban). Chat-probe-verified
  // 2026-10-16 (glm-5.3 / gemma-4-31b-it / step-5-preview / muse-glimmer-30b
  // / gpt-oss-20b all 200; glm-5.3-flash, kimi-k3, deepseek-v4.1-flash
  // dead — removed).
  'nvidia-glm/z-ai/glm-5.3',
  'nvidia-minimaxai/minimaxai/minimax-m3.1-flash',
  'nvidia-meta/meta/muse-glimmer-30b',
  'nvidia-openai/openai/gpt-oss-20b',
];

// Curated per-strategy per-god model maps — the canonical defaults shown in
// the per-god dropdown. Mirrors LLM_STRATEGIES[*].gods in
// src/lib/model-strategies.ts (kept in sync by hand; check-strategy-sync.js
// covers the apply-strategy.js mirror). For free strategies these are the
// curated fallbacks aligned with the live provider lists; apply-strategy.js
// may route to a newer live model at apply time. Custom strategies carry
// their own gods map from ~/.olympus/custom-strategies.json (merged in on
// load) and are FREE-ONLY.
// MIRROR of src/lib/model-strategies.ts (LLM_STRATEGIES[*].gods).
// Do NOT edit by hand — update the canonical file and run `npm run check-strategy-sync`.
// Enforced by scripts/check-strategy-sync.js in CI.
const STRATEGY_MODELS: Record<string, Record<string, string>> = {
  'go-ultra': {
    apollo: 'opencode-go/deepseek-v4.1-flash',
    atlas: 'opencode-go/hy3',
    artemis: 'opencode-go/kimi-k3.1-pro',
    athena: 'opencode-go/kimi-k3.1-pro',
    dionysus: 'opencode-go/hy4-preview',
    hephaestus: 'opencode-go/kimi-k3.1-pro',
    hermes: 'opencode-go/mimo-v2.6-pro',
    persephone: 'opencode-go/gpt-5.6-luna',
    prometheus: 'opencode-go/gpt-5.6-luna',
    callimachus: 'opencode-go/deepseek-v4.1-flash',
  },
  'go-quality': {
    apollo: 'opencode-go/deepseek-v4.1-flash',
    atlas: 'opencode-go/hy4',
    artemis: 'opencode-go/deepseek-v4.1-flash',
    athena: 'opencode-go/glm-5.3-flash',
    dionysus: 'opencode-go/hy4-preview',
    hephaestus: 'opencode-go/deepseek-v4.1-flash',
    hermes: 'opencode-go/mimo-v2.6-pro',
    persephone: 'opencode-go/gpt-6-luna',
    prometheus: 'opencode-go/gpt-6-luna',
    callimachus: 'opencode-go/glm-5.3-flash',
  },
  'go-max-quality': {
    apollo: 'opencode-go/deepseek-v4.1-flash',
    atlas: 'opencode-go/hy3',
    artemis: 'opencode-go/kimi-k3.1-pro',
    athena: 'opencode-go/deepseek-v4.1-flash',
    dionysus: 'opencode-go/deepseek-v4.1-flash',
    hephaestus: 'opencode-go/kimi-k3.1-pro',
    hermes: 'opencode-go/mimo-v2.6-flash',
    persephone: 'opencode-go/deepseek-v4.1-flash',
    prometheus: 'opencode-go/mimo-v2.6-flash',
    callimachus: 'opencode-go/deepseek-v4.1-flash',
  },
  'go-balanced': {
    apollo: 'opencode-go/deepseek-v4.1-flash',
    atlas: 'opencode-go/hy4-flash',
    artemis: 'opencode-go/deepseek-v4.1-flash',
    athena: 'opencode-go/glm-5.3-flash',
    dionysus: 'opencode-go/hy4-flash',
    hephaestus: 'opencode-go/deepseek-v4.1-flash',
    hermes: 'opencode-go/mimo-v2.6-flash',
    persephone: 'opencode-go/deepseek-v4.1-flash',
    prometheus: 'opencode-go/mimo-v2.6-flash',
    callimachus: 'opencode-go/glm-5.3-flash',
  },
  'go-budget': {
    apollo: 'opencode-go/deepseek-v4.1-flash',
    atlas: 'opencode-go/hy4-flash',
    artemis: 'opencode-go/deepseek-v4.1-flash',
    athena: 'opencode-go/glm-5.3-flash',
    dionysus: 'opencode-go/mimo-v2.6-flash',
    hephaestus: 'opencode-go/deepseek-v4.1-flash',
    hermes: 'opencode-go/mimo-v2.6-flash',
    persephone: 'opencode-go/deepseek-v4.1-flash',
    prometheus: 'opencode-go/mimo-v2.6-flash',
    callimachus: 'opencode-go/glm-5.3-flash',
  },
  'go-eco': {
    apollo: 'opencode-go/deepseek-v4.1-flash',
    atlas: 'opencode-go/hy4-flash',
    artemis: 'opencode-go/deepseek-v4.1-flash',
    athena: 'opencode-go/glm-5.3-flash',
    dionysus: 'opencode-go/mimo-v2.6-flash',
    hephaestus: 'opencode-go/deepseek-v4.1-flash',
    hermes: 'opencode-go/mimo-v2.6-flash',
    persephone: 'opencode-go/deepseek-v4.1-flash',
    prometheus: 'opencode-go/mimo-v2.6-flash',
    callimachus: 'opencode-go/hy4-flash',
  },
  // Zen — full 128-agent shape on OpenCode Zen (pay-as-you-go). Models
  // use the opencode/<id> prefix (distinct from GO's opencode-go/<id>).
  // Zen is built around PROPRIETARY APIs (GPT, Claude, Gemini, Kimi,
  // MiniMax) — the GO plan runs the open-weight line.
  'zen-max-quality': {
    apollo: 'opencode/gpt-6.1-sol',
    atlas: 'opencode/gpt-6.1-sol',
    artemis: 'opencode/claude-opus-5-5',
    athena: 'opencode/gpt-6-sol',
    dionysus: 'opencode/gpt-6.1-sol',
    hephaestus: 'opencode/claude-sonnet-5-5',
    hermes: 'opencode/claude-sonnet-5-5',
    persephone: 'opencode/gemini-3.1-pro',
    prometheus: 'opencode/grok-4.7',
    callimachus: 'opencode/claude-haiku-5-5',
  },
  'zen-balanced': {
    apollo: 'opencode/gpt-6.1-sol',
    atlas: 'opencode/gpt-6-luna',
    artemis: 'opencode/claude-sonnet-5-5',
    athena: 'opencode/gpt-6-luna',
    dionysus: 'opencode/claude-haiku-5-5',
    hephaestus: 'opencode/claude-sonnet-5-5',
    hermes: 'opencode/gpt-6-luna',
    persephone: 'opencode/deepseek-v4.1-flash',
    prometheus: 'opencode/grok-build-0.1',
    callimachus: 'opencode/claude-haiku-5-5',
  },
  'zen-budget': {
    apollo: 'opencode/gpt-6-luna',
    atlas: 'opencode/gpt-6-luna',
    artemis: 'opencode/deepseek-v4.1-flash',
    athena: 'opencode/glm-5.3-flash',
    dionysus: 'opencode/deepseek-v4.1-flash',
    hephaestus: 'opencode/deepseek-v4.1-flash',
    hermes: 'opencode/deepseek-v4.1-flash',
    persephone: 'opencode/deepseek-v4.1-flash',
    prometheus: 'opencode/glm-5.3-flash',
    callimachus: 'opencode/claude-haiku-5-5',
  },
  'local': {
    apollo: 'opencode-go/glm-5.3-flash',
    atlas: 'opencode-go/hy3',
    artemis: 'opencode-go/glm-5.3-flash',
    athena: 'opencode-go/deepseek-v4.1-flash',
    dionysus: 'opencode-go/deepseek-v4.1-flash',
    hephaestus: 'opencode-go/deepseek-v4.1-flash',
    hermes: 'opencode-go/mimo-v2.6-flash',
    persephone: 'opencode-go/deepseek-v4.1-flash',
    prometheus: 'opencode-go/mimo-v2.6-flash',
    callimachus: 'opencode-go/glm-5.3-flash',
  },
};

// Fallback family split (used when the API is offline). The live API sends
// class_families from src/lib/model-strategies.ts.
const FALLBACK_CLASS_FAMILIES: Record<'GO' | 'ZEN' | 'FREE', string[]> = {
  GO: ALL_CLASSES.filter(c => c.startsWith('opencode-go/')),
  ZEN: ALL_CLASSES.filter(c => c.startsWith('opencode/')),
  FREE: ALL_CLASSES.filter(c => c.startsWith('openrouter/') || /^(nvidia-glm|nvidia-deepseek|nvidia-kimi|nvidia-meta|nvidia)\//.test(c)),
};

// Map a strategy entry to the family whose models it may use. GO strategies
// only offer opencode-go/*; Zen only opencode/*; Free only openrouter/* +
// nvidia/*. custom-* strategies may use any model registered in OpenCode.
type StrategyFamilyKey = 'GO' | 'ZEN' | 'LOCAL' | 'ALL';
function familyForStrategy(s: StrategyEntry | undefined): StrategyFamilyKey {
  if (!s) return 'GO';
  // Custom strategies may mix any registered provider; the plan field is a
  // label, not a catalogue restriction.
  if (s.id.startsWith('custom-')) return 'ALL';
  if (s.plan === 'GO') return 'GO';
  if (s.plan === 'ZEN') return 'ZEN';
  // v0.0.22 — local is the user's own hardware; it borrows the GO catalog for
  // the per-god dropdown (its own models are discovered by the probe).
  if (s.plan === 'LOCAL' || s.id === 'local') return 'LOCAL';
  return 'ALL'; // custom-* — the user may pick any model registered in OpenCode
}

function fallbackData(): SettingsData {
  const initial: Record<string, string> = {};
  for (const god of GOD_IDS) initial[god] = DEFAULT_CLASSES[god] || ALL_CLASSES[2];
  return {
    provider: 'opencode-go',
    defaultProvider: 'opencode-go',
    availableProviders: [
      { id: 'opencode-go', displayName: 'OpenCode GO', isFree: false, description: 'Paid subscription — see docs for current pricing' },
      { id: 'opencode', displayName: 'OpenCode ZEN', isFree: false, description: 'Pay-as-you-go — see docs for current pricing' },
    ],
    perGodClass: initial,
    overrides: {},
    availableClasses: ALL_CLASSES,
    classFamilies: FALLBACK_CLASS_FAMILIES,
    strategy: 'go-balanced',
    // Offline fallback — auth unknown, so the activation gate never blocks.
    auth: null,
    availableStrategies: strategyEntries(),
    go_plan_last_verified: GO_PLAN_LAST_VERIFIED,
    go_plan_docs_url: 'https://opencode.ai/docs/go/',
  };
}

export default function SettingsDialog() {
  const open = useOlympus(s => s.settingsOpen);
  const setOpen = useOlympus(s => s.setSettingsOpen);
  const setStoreStrategy = useOlympus(s => s.setLlmStrategy);
  // v0.1.26 — strategy selection is scoped to the active project.
  const projectSlug = useOlympus((s) => s.activeProject?.slug ?? null);

  const [data, setData] = useState<SettingsData | null>(null);
  const [perfMode, setPerfMode] = useState(() => getPerformanceMode());
  const [theme, setTheme] = useTheme();
  const language = useLanguage();
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [customGodModels, setCustomGodModels] = useState<Record<string, Record<string, string>>>({});
  const [strategy, setStrategy] = useState<LLMStrategy>('go-balanced');
  const [provider, setProvider] = useState<string>('opencode-go');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usingFallback, setUsingFallback] = useState(false);
  // Settings toggle for opt-in benchmark
  // recording. When enabled, every dispatch is logged to
  // ~/OLYMPUS-VAULT/07_Reviews/benchmarks/dispatches.jsonl.
  const [benchRecording, setBenchRecording] = useState(false);
  const [benchSessionLabel, setBenchSessionLabel] = useState('');
  // v0.1.53 — private Mission controls (auto benchmarks, encryption, approval).
  const [mission, setMission] = useState<any>(null);
  const [missionBusy, setMissionBusy] = useState<string | null>(null);
  const [missionPassphrase, setMissionPassphrase] = useState('');
  const [missionResult, setMissionResult] = useState<any>(null);
  const [missionContextView, setMissionContextView] = useState<any>(null);
  // v0.0.32 — a new benchmark session (name optional; the project fills it).
  const [showNewSession, setShowNewSession] = useState(false);
  const [newSessionName, setNewSessionName] = useState('');
  const [newSessionBusy, setNewSessionBusy] = useState(false);
  const activeProject = useOlympus((st) => st.activeProject);
  // v0.0.32 — the palette LAB: a full 14-key family, not one accent.
  const [labSeed, setLabSeed] = useState<PaletteLabSeed>({ hue: 32, scheme: 'analogous', mode: 'dark' });
  const labPalette = useMemo(() => generateThemePalette(labSeed), [labSeed]);
  const [benchSaving, setBenchSaving] = useState(false);
  // v0.0.23 — the interactive Strategy Builder (search by model/provider).
  const [builderOpen, setBuilderOpen] = useState(false);
  // v0.1.20 — the builder is also the editor. `builderEdit` is the custom slug
  // being edited (null = create); `builderGods` seeds the map from that
  // strategy instead of the active one.
  const [builderEdit, setBuilderEdit] = useState<string | null>(null);
  const [builderName, setBuilderName] = useState('');
  const [builderCaps, setBuilderCaps] = useState<{ monthlyUsd?: number; monthlyTokens?: number }>({});
  const [builderGods, setBuilderGods] = useState<Record<string, string> | undefined>(undefined);
  const [overrideCount, setOverrideCount] = useState(0);
  const [clearingOverrides, setClearingOverrides] = useState(false);
  // v0.1.27 — Budget-only + the honest project ceiling (hardware ∩ quota).
  const [guardMode, setGuardMode] = useState<'budget' | 'open' | null>(null);
  const [guardAllowBalanced, setGuardAllowBalanced] = useState(true);
  // v0.1.28 — the unified spend truth + the time-boxed trial.
  const [spendStatus, setSpendStatus] = useState<any>(null);
  const [trialStrategy, setTrialStrategy] = useState<'go-balanced' | 'go-quality' | 'go-ultra'>('go-balanced');
  const [trialMinutes, setTrialMinutes] = useState(30);
  const [trialBusy, setTrialBusy] = useState(false);
  // v0.1.30 — simple mode + the interview opt-out (client preference).
  const [simpleMode, setSimpleMode] = useState(() => { try { return localStorage.getItem('olympus:simple-mode') !== '0'; } catch { return true; } });
  const [interviewEnabled, setInterviewEnabled] = useState(() => { try { return localStorage.getItem('olympus:interview-enabled') === '1'; } catch { return false; } });
  const [projectLimit, setProjectLimit] = useState<null | {
    mode?: 'auto' | 'manual';
    quotaBlocks?: boolean;
    maxOpenProjects: number;
    maxConcurrentWalks: number;
    maxConcurrentHops: number;
    activeWalks: number;
    remainingWalks: number;
    blocked: boolean;
    overLimit: boolean;
    hardwareTier: string;
    accountTier: string;
    reason: string;
    hardware: { cores: number; totalMemGB: number; freeMemGB: number };
    usage: { monthlyPct: number | null; weeklyPct: number | null; h5Pct: number | null };
  }>(null);

  // Fix C2: providers loader shared by the mount effect and the
  // "Clear overrides and re-apply" action (so the dropdowns refresh to the
  // strategy's clean values without closing the modal).
  const loadProvidersData = useCallback(async (cancelledCheck?: () => boolean) => {
    try {
      const ctrl = new AbortController();
      const timeout = setTimeout(() => ctrl.abort(), 5000);
      const qs = projectSlug ? `?project=${encodeURIComponent(projectSlug)}` : '';
      const r = await fetch(`/api/olympus/providers/gods${qs}`, { signal: ctrl.signal, cache: 'no-store' });
      clearTimeout(timeout);
      if (!r.ok) throw new Error(`API ${r.status}`);
      const d = await r.json();
      if (!d || typeof d !== 'object' || !Array.isArray(d.gods)) throw new Error('Invalid API response');

      const initial: Record<string, string> = {};
      const overrides: Record<string, string> = {};
      for (const g of d.gods) {
        if (g && g.id) {
          initial[g.id] = g.current_class || g.override?.class || g.default_class || DEFAULT_CLASSES[g.id];
          if (g.override?.class) overrides[g.id] = g.override.class;
        }
      }
      for (const god of GOD_IDS) if (!initial[god]) initial[god] = DEFAULT_CLASSES[god] || ALL_CLASSES[2];

      // Custom strategies carry their own per-god map from disk — used for
      // the "(default)" marker when a custom strategy is selected.
      const customGods: Record<string, Record<string, string>> = {};
      for (const c of (Array.isArray(d.customStrategies) ? d.customStrategies : [])) {
        if (c && c.gods) customGods[c.id] = c.gods;
      }

      if (cancelledCheck?.()) return;
      setData({
        provider: d.default_provider || 'opencode-go',
        defaultProvider: d.default_provider || 'opencode-go',
        availableProviders: Array.isArray(d.availableProviders) ? d.availableProviders : [],
        perGodClass: initial,
        overrides,
        availableClasses: d.available_classes || ALL_CLASSES,
        classFamilies: d.class_families || FALLBACK_CLASS_FAMILIES,
        strategy: (d.strategy as LLMStrategy) || 'go-balanced',
        auth: d.auth ?? null,
        availableStrategies: Array.isArray(d.availableStrategies) ? d.availableStrategies : fallbackData().availableStrategies,
        customStrategies: Array.isArray(d.customStrategies) ? d.customStrategies : [],
        burnGuard: d.burnGuard ?? null,
      });
      setEdits(initial);
      setCustomGodModels(customGods);
      setProvider(d.default_provider || 'opencode-go');
      setStrategy((d.strategy as LLMStrategy) || 'go-balanced');
      setStoreStrategy((d.strategy as LLMStrategy) || 'go-balanced');
      setOverrideCount(Object.keys(d.per_god_overrides || {}).length);
    } catch {
      if (cancelledCheck?.()) return;
      const fb = fallbackData();
      setData(fb);
      setEdits(fb.perGodClass);
      setCustomGodModels({});
      setProvider(fb.provider);
      setStrategy(fb.strategy);
      setOverrideCount(0);
      setUsingFallback(true);
    }
  }, [projectSlug]);

  // v0.1.27 — one read on open: the guard mode and the current ceiling.
  useEffect(() => {
    if (!open) return;
    let live = true;
    Promise.all([
      fetch('/api/olympus/budget-guard', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/olympus/project-limit', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch('/api/olympus/spend-guard', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ]).then(([g, l, s]) => {
      if (!live) return;
      if (g?.guard) { setGuardMode(g.guard.mode); setGuardAllowBalanced(g.guard.allowBalanced !== false); }
      if (l?.limit) setProjectLimit(l.limit);
      if (s?.status) setSpendStatus(s.status);
    }).catch(() => { /* the card shows the known defaults */ });
    return () => { live = false; };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    window.dispatchEvent(new CustomEvent('olympus:close-tutorial'));
    let cancelled = false;
    setData(null);
    setError(null);
    setUsingFallback(false);
    loadProvidersData(() => cancelled);

    // load benchmark config in parallel.
    (async () => {
      try {
        const br = await fetch('/api/olympus/benchmarks', { cache: 'no-store' });
        if (br.ok) {
          const bd = await br.json();
          if (bd?.config) {
            setBenchRecording(!!bd.config.recordingEnabled);
            setBenchSessionLabel(bd.config.sessionLabel || '');
          }
        }
      } catch {}
      try {
        const mr = await fetch('/api/olympus/mission', { cache: 'no-store' });
        if (mr.ok) setMission(await mr.json());
      } catch { /* settings still render */ }
    })();

    return () => { cancelled = true; };
  }, [open, loadProvidersData]);

  // Fix C2: clear all per-god overrides via the API and re-apply the
  // selected strategy, then refresh the dropdowns from the clean config.
  const clearOverrides = async () => {
    if (clearingOverrides) return;
    setClearingOverrides(true);
    try {
      const res = await fetch('/api/olympus/providers/gods', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearOverrides: true, strategy, project: projectSlug || undefined }),
      });
      const d = await res.json().catch(() => null);
      if (res.ok && d?.ok) {
        toast.success('Overrides cleared', { description: `${d.strategy} re-applied cleanly.` });
        await loadProvidersData();
      } else {
        toast.error('Failed to clear overrides', { description: d?.error || 'API error' });
      }
    } catch {
      toast.error('Failed to clear overrides');
    } finally {
      setClearingOverrides(false);
    }
  };

  // Reset the SELECTED strategy to its canonical god → model mapping:
  // clears per-god overrides server-side and re-applies the strategy,
  // then refreshes the dropdowns from the clean config.
  const resetToDefaults = async () => {
    if (clearingOverrides) return;
    setClearingOverrides(true);
    try {
      const res = await fetch('/api/olympus/providers/gods', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resetToDefaults: true, strategy, project: projectSlug || undefined }),
      });
      const d = await res.json().catch(() => null);
      if (res.ok && d?.ok) {
        toast.success('Strategy reset to defaults', { description: `${d.strategy} re-applied with the canonical model map.` });
        await loadProvidersData();
      } else {
        toast.error('Failed to reset', { description: d?.error || 'API error' });
      }
    } catch {
      toast.error('Failed to reset');
    } finally {
      setClearingOverrides(false);
    }
  };

  // A god is "dirty" only when the user pinned a model that differs from the
  // SELECTED strategy's default. A strategy switch is a preview, not an
  // override — the save path compares against the same default.
  const isDirty = (god: string) => edits[god] !== strategyDefaultFor(god);

  // Strategy selection is a PREVIEW: update the per-god dropdowns to the
  // selected strategy's map immediately. Without this, custom strategies
  // (which live in ~/.olympus/custom-strategies.json, not STRATEGY_MODELS)
  // kept the previously applied values — the "GO AIME Sprint is selected but
  // Hephaestus still shows hy3" bug.
  const selectStrategy = useCallback((id: LLMStrategy) => {
    setStrategy(id);
    // v0.1.20 — preview the map the backend will actually apply: custom map
    // first, then the canonical plan-aware map (GO vs GO Plus).
    const models = customGodModels[id]
      ?? resolveStrategyGods(id, data?.goPlan ?? 'go-plus')
      ?? STRATEGY_MODELS[id];
    if (!models) return;
    setEdits((prev) => {
      const next = { ...prev };
      for (const god of GOD_IDS) {
        if (models[god]) next[god] = models[god];
      }
      return next;
    });
  }, [customGodModels]);

  const deleteCustomStrategy = async (customStrategyId: string) => {
    if (!confirm(`Delete custom strategy ${customStrategyId}?`)) return;
    try {
      const res = await fetch(`/api/olympus/providers/gods?customStrategy=${customStrategyId}`, {
        method: 'DELETE',
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Failed to delete custom strategy');
      toast.success('Custom strategy deleted');
      // Refresh strategies list
      const r = await fetch('/api/olympus/providers/gods', { cache: 'no-store' });
      const d = await r.json();
      if (d?.customStrategies) {
        // Update customGodModels
        setCustomGodModels(prev => {
          const next = { ...prev };
          delete next[customStrategyId];
          return next;
        });
      }
      // If we were using this strategy, switch to default
      if (strategy === customStrategyId) {
        setStrategy('go-balanced');
      }
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const save = async () => {
    if (!data) return;
    setSaving(true);
    setError(null);
    try {
      // v0.1.48 — BURN is never implicit: confirm explicitly before the first
      // POST, and carry burnConfirm so the server opens one guarded session.
      const needsBurnConfirm = strategy === 'go-ultra' && data.strategy !== 'go-ultra';
      if (needsBurnConfirm) {
        const ceiling = data.burnGuard?.policy?.sessionCeilingUsd ?? data.burnGuard?.sessionCeilingUsd ?? 5;
        const minutes = data.burnGuard?.policy?.sessionMinutes ?? data.burnGuard?.minutes ?? 30;
        const ok = typeof window !== 'undefined' && window.confirm(
          `Activate BURN for one explicit session?\n\n` +
          `• Session ceiling: $${ceiling} [SEED]\n` +
          `• Expires after: ${minutes} min [SEED]\n` +
          `• Kill switch: available via /api/olympus/policy\n` +
          `• Cost-caps and the Budget Broker still apply — BURN never bypasses them.`
        );
        if (!ok) { setSaving(false); return; }
      }
      for (const god of GOD_IDS) {
        const cls = edits[god] || strategyDefaultFor(god);
        // The selected strategy's default, including custom maps. A value
        // equal to the default is NOT an override: the strategy apply owns it.
        const strategyDefault = strategyDefaultFor(god);
        const activeOverride = data.overrides?.[god];
        // Two cases need a POST:
        //   1. the user pinned a non-default model -> write the override;
        //   2. the value is the strategy default but a server-side override is
        //      still active -> clear it, or `--keep-overrides` would keep the
        //      stale pin across the strategy switch.
        if (cls === strategyDefault && !activeOverride) continue;
        const override = cls !== strategyDefault ? { class: cls } : null;
        const res = await fetch('/api/olympus/providers/gods', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // Send the target strategy so the API validates this override
          // against the target's catalog (a stale persisted strategy would
          // otherwise reject a valid pin from a retired strategy).
          body: JSON.stringify({ god, override, strategy, project: projectSlug || undefined, ...(needsBurnConfirm ? { burnConfirm: true } : {}) }),
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || `Failed to save ${god} (${res.status})`);
        }
      }
      if (strategy !== data.strategy) {
        // Client-side activation gate (the server enforces too): the strategy
        // cards are disabled when the required API is missing, but guard the
        // save path as well in case the selection was set some other way.
        const req = strategyApiRequirement(strategy);
        if (req && data.auth && data.auth[req.kind] === false) {
          throw new Error(`${req.label} not configured — this strategy is blocked. ${req.hint}`);
        }
        // Strategy switch: POST to /api/olympus/providers/gods with the strategy
        // field, which runs apply-strategy.js to rewrite opencode.json's agent
        // models. This ensures the strategy switch takes effect immediately.
        const r = await fetch('/api/olympus/providers/gods', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ strategy, project: projectSlug || undefined, ...(needsBurnConfirm ? { burnConfirm: true } : {}) }),
        });
        if (!r.ok) {
          const j = await r.json().catch(() => ({}));
          throw new Error(j.error || `Failed to apply strategy (${r.status})`);
        }
        setData((prev) => prev ? { ...prev, strategy, burnGuard: strategy === 'go-ultra' ? { ...(prev.burnGuard || { sessionCeilingUsd: 5, minutes: 30, blockedReason: null }), active: true, blockedReason: null } : prev.burnGuard } : prev);
        setStoreStrategy(strategy);
        // Notify other components to refresh their cached strategy value.
        try {
          window.dispatchEvent(new CustomEvent('olympus:strategy-changed', { detail: { strategy } }));
        } catch {}
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      setUsingFallback(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  // v0.1.27 — toggle the server-side guard. Budget-only is the calm state;
  // "open" is the explicit unlock for Quality/Ultra/Zen.
  const setGuard = async (mode: 'budget' | 'open', allowBalanced = guardAllowBalanced) => {
    try {
      const r = await fetch('/api/olympus/budget-guard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, allowBalanced }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setGuardMode(d.guard.mode);
      setGuardAllowBalanced(d.guard.allowBalanced !== false);
      toast.success(mode === 'budget' ? 'Budget-only enabled' : 'Quality/Ultra unlocked', {
        description: mode === 'budget' ? 'Quality, Ultra and Zen are blocked until you unlock them.' : 'Expensive tiers are allowed again — watch the weekly window.',
      });
    } catch (e: any) {
      toast.error('Failed to update the budget guard', { description: e?.message || String(e) });
    }
  };


  const refreshSpend = async () => {
    try {
      const r = await fetch('/api/olympus/spend-guard', { cache: 'no-store' });
      const d = await r.json().catch(() => null);
      if (r.ok && d?.status) setSpendStatus(d.status);
    } catch { /* the card keeps the last known truth */ }
  };

  const armForwardBudget = async () => {
    try {
      const r = await fetch('/api/olympus/spend-guard', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'arm' }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      if (d.status) setSpendStatus(d.status);
      toast.success('Forward budget armed', { description: 'Only spend from now counts against the remaining allowance.' });
    } catch (e: any) {
      toast.error('Failed to arm the forward budget', { description: e?.message || String(e) });
    }
  };

  const setSpendGuardEnabled = async (enabled: boolean) => {
    try {
      const r = await fetch('/api/olympus/spend-guard', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'config', patch: { enabled } }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      if (d.status) setSpendStatus(d.status);
      toast.success(enabled ? 'Spend guard on' : 'Spend guard off — Eco stays', {
        description: enabled ? 'The provider windows and hard stops are enforced again.' : 'Turns and hops are not stopped by the guard; the provider can still rate-limit.',
      });
    } catch (e: any) {
      toast.error('Failed to change the spend guard', { description: e?.message || String(e) });
    }
  };

  const startStrategyTrial = async () => {
    if (!projectSlug) { toast.error('Select a project before starting a trial'); return; }
    setTrialBusy(true);
    try {
      const r = await fetch('/api/olympus/spend-guard', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'trial-start', project: projectSlug, strategy: trialStrategy, minutes: trialMinutes }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      if (d.status) setSpendStatus(d.status);
      try { window.dispatchEvent(new CustomEvent('olympus:strategy-changed', { detail: { strategy: trialStrategy } })); } catch {}
      toast.success('Trial started', { description: `${trialStrategy} for ${projectSlug} · ${trialMinutes} min. It auto-reverts and never raises the caps.` });
    } catch (e: any) {
      toast.error('Failed to start the trial', { description: e?.message || String(e) });
    } finally { setTrialBusy(false); }
  };

  const stopStrategyTrial = async () => {
    setTrialBusy(true);
    try {
      const r = await fetch('/api/olympus/spend-guard', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'trial-stop', project: projectSlug }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      if (d.status) setSpendStatus(d.status);
      toast.success('Trial stopped', { description: 'The project is back on the Eco strategy.' });
    } catch (e: any) {
      toast.error('Failed to stop the trial', { description: e?.message || String(e) });
    } finally { setTrialBusy(false); }
  };

  // save the benchmark recording config.
  // Called immediately when the toggle changes (no need to click Save).
  // v0.0.32 — start a new benchmark session: name optional, project fills
  // the rest, costs count from `startedAt`, and recording follows the toggle.
  const missionAction = async (action: string, extra: Record<string, unknown> = {}) => {
    setMissionBusy(action);
    setMissionResult(null);
    try {
      const r = await fetch('/api/olympus/mission', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...extra }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      if (action === 'save' || action === 'refresh') setMission(d);
      if (action === 'capsule' || action === 'approve-benchmark') {
        setMissionResult(d);
        toast.success(action === 'capsule' ? 'Cápsula criptografada criada' : 'Benchmark aprovado para curadoria');
      }
      if (action === 'context') setMissionContextView(d?.context ?? null);
      return d;
    } catch (e: any) {
      toast.error('Mission action failed', { description: e?.message || String(e) });
      return null;
    } finally { setMissionBusy(null); }
  };

  const startNewSession = async () => {
    setNewSessionBusy(true);
    try {
      const r = await fetch('/api/olympus/benchmarks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newSession: true,
          sessionName: newSessionName,
          recordingEnabled: benchRecording,
        }),
      });
      const d = await r.json();
      if (d?.ok && d.config) {
        setBenchSessionLabel(d.config.sessionLabel ?? '');
        toast.success(`New benchmark session: ${d.config.sessionLabel}`, {
          description: benchRecording
            ? 'Recording is ON — costs count from this moment.'
            : 'Recording is OFF — the cost totals still restart from this moment.',
        });
        setShowNewSession(false);
        setNewSessionName('');
      } else {
        toast.error(d?.error ?? 'Could not start the session');
      }
    } catch (e: any) {
      toast.error(e?.message || 'Could not start the session');
    } finally {
      setNewSessionBusy(false);
    }
  };

  const saveBenchmark = async (recordingEnabled: boolean, sessionLabel: string) => {
    setBenchSaving(true);
    try {
      const r = await fetch('/api/olympus/benchmarks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recordingEnabled,
          sessionLabel: sessionLabel.trim() || undefined,
        }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      toast.success(recordingEnabled ? 'Benchmark recording enabled' : 'Benchmark recording disabled', {
        description: recordingEnabled
          ? `Logging every dispatch to ~/OLYMPUS-VAULT/07_Reviews/benchmarks/${sessionLabel ? ` (session: ${sessionLabel})` : ''}`
          : 'No new benchmark entries will be written.',
      });
    } catch (e: any) {
      toast.error(`Failed to save benchmark config: ${e.message}`);
    } finally {
      setBenchSaving(false);
    }
  };

  // show ALL built-in strategies (GO + Zen + free) in
  // the same grid. Custom user-defined strategies are shown separately below.
  const goStrategies = (data?.availableStrategies ?? []);
  const customStrategies = data?.customStrategies ?? [];

  // Per-God Model Class dropdown: only show the models that belong to the
  // SELECTED strategy (GO -> opencode-go/*, Zen -> opencode/*, each free
  // strategy -> its own provider's free models, custom-* -> all free models).
  // The dropdown updates live when the user picks another strategy.
  const selectedStrategyEntry = [...goStrategies, ...customStrategies].find(s => s.id === strategy);
  const selectedFamily = familyForStrategy(selectedStrategyEntry);
  const familyLabel =
    selectedFamily === 'GO' ? 'GO models'
    : selectedFamily === 'ZEN' ? 'ZEN models'
    : strategy === 'local'
      ? 'Local — your own hardware (the probe names the model)'
    : 'All registered models';
  // Activation gate — a strategy whose required API is not authorized cannot
  // be selected. Unknown auth (offline fallback) never blocks.
  const activeReq = strategyApiRequirement(strategy);
  const activeBlocked = activeReq ? data?.auth?.[activeReq.kind] === false : false;
  const displayClasses = (() => {
    // Per-strategy catalog — the same canonical function the API uses to
    // validate overrides, so the dropdown only offers models that would be
    // accepted: GO -> opencode-go/*, ZEN -> opencode/*, each free strategy ->
    // its own provider's free models, custom-* -> all free models.
    const perStrategy = modelClassesForStrategy(strategy);
    if (perStrategy.length > 0) return perStrategy;
    if (!data?.classFamilies) return data?.availableClasses || ALL_CLASSES;
    if (selectedFamily === 'ALL') {
      return [...data.classFamilies.GO, ...data.classFamilies.ZEN, ...data.classFamilies.FREE];
    }
    return data.classFamilies[selectedFamily] || data.availableClasses;
  })();
  // The "(default)" model for a god under the SELECTED strategy — the best
  // model that strategy routes that god to (GO/Zen/curated free map; custom
  // strategies carry their own gods map from disk). Falls back to the first
  // option of the visible list so the select always has a valid value.
  const strategyDefaultFor = (god: string) => {
    // v0.1.20 — custom map, then the canonical plan-aware map, then the
    // legacy mirror as the offline fallback.
    const d = customGodModels[strategy]?.[god]
      || resolveStrategyGods(strategy, data?.goPlan ?? 'go-plus')?.[god]
      || STRATEGY_MODELS[strategy]?.[god]
      || DEFAULT_CLASSES[god];
    return d && displayClasses.includes(d) ? d : (displayClasses[0] || DEFAULT_CLASSES[god] || ALL_CLASSES[2]);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="bg-olympus-panel border-olympus-gold/20 text-olympus-text max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-olympus-gold">
            <Settings size={16} /> {t('settings.title', language)}
          </DialogTitle>
          <DialogDescription className="text-olympus-text-dim">
            {t('settings.desc', language)}
            Changes persist to <code className="text-olympus-gold">~/.olympus/llm-providers.json</code>.
          </DialogDescription>
        </DialogHeader>

        {!data ? (
          <div className="py-8 flex flex-col items-center justify-center gap-2">
            <Loader2 size={18} className="animate-spin text-olympus-gold" />
            <span className="text-[10px] font-mono text-olympus-text-dim">loading…</span>
          </div>
        ) : (
          <div className="space-y-4 max-h-[60vh] overflow-y-auto custom-scroll pr-1">
            {usingFallback && (
              <div className="flex items-start gap-2 rounded-lg border border-olympus-amber-soft/30 bg-olympus-amber-soft/5 p-2.5">
                <AlertCircle size={12} className="text-olympus-amber-soft mt-0.5 shrink-0" />
                <div className="text-[10px] font-mono text-olympus-text leading-relaxed">
                  <span className="text-olympus-amber-soft font-semibold">Offline:</span>{' '}
                  showing defaults. Edits save when the API is back.
                </div>
              </div>
            )}

            {/* v0.1.31 — one obvious mode switch. Simple is the default:
                three presets and the cost guard; Advanced exposes the full
                matrix (all tiers, custom builder, per-god rows). */}
            <div className="rounded-lg border border-olympus-gold/10 bg-olympus-card/40 p-1.5">
              <div className="flex items-center gap-2">
                <span className="px-1 text-[9px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('settings.mode', language)}</span>
                <div className="ml-auto flex items-center gap-1 rounded-md border border-olympus-gold/15 bg-olympus-bg p-0.5" role="tablist" aria-label={t('settings.mode', language)}>
                  {(['simple', 'advanced'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      role="tab"
                      aria-selected={simpleMode === (m === 'simple')}
                      onClick={() => {
                        const v = m === 'simple';
                        setSimpleMode(v);
                        try { localStorage.setItem('olympus:simple-mode', v ? '1' : '0'); } catch { /* private */ }
                        window.dispatchEvent(new Event('olympus:simple-mode'));
                      }}
                      className={`rounded px-2 py-0.5 text-[9px] font-mono transition-colors ${simpleMode === (m === 'simple') ? 'bg-olympus-gold/15 text-olympus-gold' : 'text-olympus-text-dim hover:text-olympus-text'}`}
                    >
                      {t(m === 'simple' ? 'settings.modeSimple' : 'settings.modeAdvanced', language)}
                    </button>
                  ))}
                </div>
              </div>
              <p className="mt-1 px-1 text-[8.5px] font-mono leading-relaxed text-olympus-text-dim">{t('settings.modeHint', language)}</p>
            </div>

            {/* v0.1.53 — Mission & privacy: simple local controls, encrypted at rest. */}
            <section className="rounded-lg border border-olympus-gold/15 bg-olympus-card/30 p-3" data-mission-settings>
              <div className="flex items-center gap-2">
                <Lock size={12} className="text-olympus-gold" />
                <h3 className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide">Mission &amp; privacidade</h3>
                <span className={cn('ml-auto text-[9px] font-mono', mission?.kit?.enabled ? 'text-olympus-green' : 'text-olympus-text-dim')}>
                  {mission?.kit?.enabled ? 'olympus-guide ativo' : 'olympus-guide opt-in'}
                </span>
              </div>
              <p className="mt-1 text-[9px] leading-relaxed font-mono text-olympus-text-dim">
                Benchmarks ficam criptografados no seu cofre (AES-256-GCM). Nada é publicado no Mission sem você clicar em aprovar.
              </p>
              {mission ? (
                <div className="mt-2 space-y-2">
                  <div className="flex items-center gap-2 text-[10px] font-mono">
                    <span className="flex-1">Benchmark automático por projeto</span>
                    <Switch
                      checked={mission.preferences?.autoBenchmark !== false}
                      onCheckedChange={(v) => void missionAction('save', { autoBenchmark: v, autoSession: mission.preferences?.autoSession !== false })}
                      aria-label="Benchmark automático por projeto"
                    />
                  </div>
                  <div className="flex items-center gap-2 text-[10px] font-mono">
                    <span className="flex-1">Incluir sessão global</span>
                    <Switch
                      checked={mission.preferences?.autoSession !== false}
                      onCheckedChange={(v) => void missionAction('save', { autoSession: v, autoBenchmark: mission.preferences?.autoBenchmark !== false })}
                      aria-label="Incluir sessão global"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[9px] font-mono text-olympus-text-dim">
                    <span>{mission.projects?.length ?? 0} projeto(s) com telemetria</span>
                    <span>·</span>
                    <span>{mission.global?.events ?? 0} eventos</span>
                    <span>·</span>
                    <span>{mission.contexts?.length ?? 0} contexto(s) privado(s)</span>
                  </div>
                  {mission.contexts?.length > 0 && (
                    <div className="rounded border border-olympus-gold/10 bg-olympus-bg/40 p-2 text-[9px] font-mono text-olympus-text-dim">
                      {mission.contexts.slice(0, 5).map((c: any) => (
                        <div key={c.id} className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate">↳ {c.slug}{c.title ? ` · ${c.title}` : ''} · {c.createdAt?.slice(0, 10)}</span>
                          <button type="button" onClick={() => void missionAction('context', { id: c.id })} className="shrink-0 rounded border border-olympus-gold/20 px-1.5 py-0.5 text-[8px] text-olympus-gold hover:bg-olympus-gold/10">ver</button>
                        </div>
                      ))}
                      {missionContextView && (
                        <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded border border-olympus-gold/10 bg-olympus-bg p-1.5 text-[8px] leading-relaxed text-olympus-text-dim">{JSON.stringify(missionContextView.content ?? missionContextView, null, 2).slice(0, 4000)}</pre>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" disabled={missionBusy !== null} onClick={() => void missionAction('refresh')}
                      className="h-7 border-olympus-gold/25 bg-transparent text-[9px] font-mono text-olympus-gold">
                      {missionBusy === 'refresh' ? <Loader2 size={10} className="mr-1 animate-spin" /> : <RefreshCw size={10} className="mr-1" />} Atualizar agora
                    </Button>
                    <Button size="sm" variant="outline" disabled={missionBusy !== null} onClick={() => void missionAction('approve-benchmark')}
                      className="h-7 border-olympus-gold/25 bg-transparent text-[9px] font-mono text-olympus-gold">
                      <Check size={10} className="mr-1" /> Aprovar publicação do benchmark
                    </Button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="password" value={missionPassphrase} onChange={(e) => setMissionPassphrase(e.target.value)}
                      placeholder="senha da cápsula (mín. 8)" aria-label="Senha da cápsula"
                      className="h-7 bg-olympus-bg border-olympus-gold/20 text-[10px] font-mono"
                    />
                    <Button size="sm" disabled={missionPassphrase.length < 8 || missionBusy !== null}
                      onClick={async () => { const r = await missionAction('capsule', { passphrase: missionPassphrase }); if (r?.ok) setMissionPassphrase(''); }}
                      className="h-7 bg-olympus-gold/15 text-olympus-gold border border-olympus-gold/30 text-[9px] font-mono hover:bg-olympus-gold/25">
                      <Lock size={10} className="mr-1" /> Cápsula criptografada
                    </Button>
                  </div>
                  {missionResult?.path && (
                    <div className="break-all rounded border border-olympus-green/20 bg-olympus-green/5 p-2 text-[9px] font-mono text-olympus-green">
                      {missionResult.path} · digest {String(missionResult.digest || missionResult.approved?.candidate?.id || '').slice(0, 16)}
                    </div>
                  )}
                  <p className="text-[8.5px] leading-relaxed font-mono text-olympus-text-dim">
                    Cápsula: apenas agregado anônimo, cifrado com AES-256-GCM + PBKDF2 150k; a senha nunca é salva. A aprovação grava apenas uma candidata anônima na fila local de curadoria.
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-[9px] font-mono text-olympus-text-dim">Carregando status privado…</p>
              )}
            </section>

            {/* v0.0.32 — Appearance: mode, 12 presets, accent, icon, stable. */}
            <section>
              <div className="flex items-center gap-2 mb-2">
                <Palette size={12} className="text-olympus-gold" />
                <h3 className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide">{t('settings.appearance', language)}</h3>
                <span className="ml-auto text-[9px] font-mono text-olympus-text-dim">{t('settings.applies', language)}</span>
              </div>

              <div className="flex items-center gap-1.5 mb-2">
                <button
                  onClick={() => setTheme({ mode: 'dark', presetId: THEME_PRESETS.find((p) => p.mode === 'dark')!.id })}
                  className={cn('flex items-center gap-1 px-2 py-1 rounded border text-[9px] font-mono uppercase', theme.mode === 'dark' ? 'border-olympus-gold/50 bg-olympus-gold/10 text-olympus-gold' : 'border-olympus-gold/15 text-olympus-text-dim hover:text-olympus-text')}
                ><MoonModeIcon active={theme.mode === 'dark'} /> {t('settings.dark', language)}</button>
                <button
                  onClick={() => setTheme({ mode: 'light', presetId: THEME_PRESETS.find((p) => p.mode === 'light')!.id })}
                  className={cn('flex items-center gap-1 px-2 py-1 rounded border text-[9px] font-mono uppercase', theme.mode === 'light' ? 'border-olympus-gold/50 bg-olympus-gold/10 text-olympus-gold' : 'border-olympus-gold/15 text-olympus-text-dim hover:text-olympus-text')}
                ><SunModeIcon active={theme.mode === 'light'} /> {t('settings.light', language)}</button>
                <span className="ml-auto text-[8px] font-mono text-olympus-text-dim">{t('settings.colorsNote', language)}</span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {THEME_PRESETS.filter((p) => p.mode === theme.mode).map((preset) => {
                  const selected = theme.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      onClick={() => setTheme({ presetId: preset.id })}
                      className={cn('rounded border px-2 py-1.5 text-left transition-colors', selected ? 'border-olympus-gold/60 bg-olympus-gold/10' : 'border-olympus-gold/15 hover:border-olympus-gold/40')}
                      aria-pressed={selected}
                    >
                      <span className="flex items-center gap-1">
                        {[preset.colors.bg, preset.colors.card, preset.colors.gold].map((c) => (
                          <span key={c} className="w-3 h-3 rounded-sm ring-1 ring-black/30" style={{ background: c }} />
                        ))}
                      </span>
                      <span className="block text-[9px] font-mono text-olympus-text mt-1 truncate">{preset.name}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 mt-2">
                <span className="text-[9px] font-mono text-olympus-text-dim uppercase" data-tip={t('surface.decorativeOff', language)}>{t('settings.stableMode', language)}</span>
                <Switch
                  checked={theme.motion === 'stable'}
                  onCheckedChange={(v) => setTheme({ motion: v ? 'stable' : 'full' })}
                  aria-label="Stable mode"
                />
              </div>

              <div className="flex items-center justify-end gap-2 mt-2">
                <span className="text-[9px] font-mono text-olympus-text-dim uppercase" data-tip="Low-end phone/PC: battery-saver brain, no particles, stable motion. Spinners and status stay.">performance mode</span>
                <Switch
                  checked={perfMode}
                  onCheckedChange={(v) => { setPerfMode(v); setPerformanceMode(v); if (v) setTheme({ motion: 'stable' }); }}
                  aria-label="Performance mode"
                />
              </div>

              {/* v0.0.32 — the palette lab: combinations across ALL keys. */}
              <div className="mt-2 rounded border border-olympus-gold/20 bg-olympus-bg/50 p-2">
                <div className="flex items-center gap-1.5 mb-1.5">
                  <Palette size={10} className="text-olympus-gold" />
                  <span className="text-[8px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('settings.paletteLab', language)}</span>
                  <span className="text-[8px] font-mono text-olympus-text-dim">full family · contrast enforced</span>
                  <button
                    onClick={() => setLabSeed(randomSeed(labSeed.mode))}
                    className="ml-auto flex items-center gap-1 text-[8px] font-mono px-1.5 py-0.5 rounded border border-olympus-gold/25 text-olympus-gold hover:bg-olympus-gold/10"
                  >
                    <RefreshCw size={9} /> shuffle
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="range"
                    min={0}
                    max={359}
                    value={labSeed.hue}
                    onChange={(e) => setLabSeed({ ...labSeed, hue: Number(e.target.value) })}
                    className="flex-1 accent-[#D4A574]"
                    aria-label="Palette hue"
                  />
                  <select
                    value={labSeed.scheme}
                    onChange={(e) => setLabSeed({ ...labSeed, scheme: e.target.value as PaletteLabSeed['scheme'] })}
                    className="bg-olympus-bg border border-olympus-gold/20 rounded px-1 py-0.5 text-[8px] font-mono text-olympus-text outline-none"
                    aria-label="Palette scheme"
                  >
                    {['analogous', 'complementary', 'triadic', 'split', 'mono'].map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                  <button
                    onClick={() => setLabSeed({ ...labSeed, mode: labSeed.mode === 'dark' ? 'light' : 'dark' })}
                    className="text-[8px] font-mono px-1.5 py-0.5 rounded border border-olympus-gold/25 text-olympus-text-dim hover:text-olympus-text"
                  >
                    {labSeed.mode}
                  </button>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {(Object.keys(labPalette) as Array<keyof typeof labPalette>).map((k) => (
                    <span
                      key={k}
                      className="w-4 h-4 rounded-sm ring-1 ring-black/30"
                      style={{ background: labPalette[k] }}
                      data-tip={`${k}: ${labPalette[k]}`}
                    />
                  ))}
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <button
                    onClick={() => { setTheme({ custom: labPalette, mode: labSeed.mode }); toast.success('Palette applied — every surface follows'); }}
                    className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30 hover:bg-olympus-gold/25"
                  >
                    apply + make default
                  </button>
                  <button
                    onClick={() => setTheme({ custom: undefined })}
                    className="text-[8px] font-mono text-olympus-text-dim hover:text-olympus-text"
                  >
                    reset to preset
                  </button>
                  <span className="ml-auto text-[8px] font-mono text-olympus-text-dim">{theme.custom ? t('settings.active', language) : t('settings.present', language)}</span>
                </div>
              </div>

              {/* v0.0.34 — the real global language: applies instantly. */}
              <div className="mt-2 flex items-center gap-2 flex-wrap">
                <span className="text-[8px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('settings.language', language)}</span>
                <select
                  value={language}
                  onChange={(e) => {
                    const next = e.target.value as typeof language;
                    setLanguage(next);
                    toast.success(`${t('settings.language', next)}: ${e.target.selectedOptions[0].text}`);
                  }}
                  className="bg-olympus-bg border border-olympus-gold/20 rounded px-1.5 py-0.5 text-[9px] font-mono text-olympus-text outline-none"
                  aria-label="Interface language"
                >
                  {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.native}</option>)}
                </select>
                <span className="text-[8px] font-mono text-olympus-text-dim">{t('settings.languageNote', language)}</span>
              </div>
            </section>

            {/* LLM Strategy — segmented control */}
            <section>
              <div className="flex items-center gap-2 mb-2">
                <Zap size={12} className="text-olympus-gold" />
                <h3 className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide">{t('settings.llmStrategy', language)}</h3>
                <span className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-olympus-gold/10 text-olympus-gold ring-1 ring-olympus-gold/20" data-tip={t('surface.appliedConfig', language)}>{t('surface.active', language)}: {strategy}</span>
                {data?.goPlan && (
                  <span
                    className="text-[8px] font-mono px-1.5 py-0.5 rounded bg-olympus-cyan/10 text-olympus-cyan ring-1 ring-olympus-cyan/20"
                    data-tip={t('surface.goMap', language)}
                  >
                    {data.goPlan === 'go' ? 'GO map' : data.goPlan === 'go-teams' ? 'GO Teams map' : 'GO Plus map'}
                  </span>
                )}
                {!simpleMode && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setBuilderEdit(null);
                      setBuilderName('');
                      setBuilderCaps({});
                      setBuilderGods(undefined);
                      setOpen(false);
                      setBuilderOpen(true);
                    }}
                    className="ml-auto h-6 px-2 text-[9px] font-mono text-olympus-gold hover:bg-olympus-gold/10"
                    aria-label="Build a strategy — pick a model per god"
                  >
                    <Plus size={11} className="mr-1" /> {t('settings.build', language)}
                  </Button>
                )}
              </div>
              {data && (
                <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[8px] font-mono text-olympus-text-dim">
                  <span className="rounded bg-olympus-cyan/10 px-1.5 py-0.5 text-olympus-cyan ring-1 ring-olympus-cyan/20">
                    {t('surface.policy', language)}: {data.burn?.mode ?? 'off'}
                  </span>
                  <span>{data.modelSource === 'burn' ? t('surface.modelsFromBurn', language) : t('surface.modelsFromStrategy', language)}</span>
                  {data.atlasModel && (
                    <span className="text-olympus-gold">{t('surface.atlasNow', language)}: {data.atlasModel.split('/').pop()}</span>
                  )}
                </div>
              )}
              {data?.burn?.mode === 'reserve' && (
                <p className="mb-2 text-[8px] font-mono leading-relaxed text-olympus-text-dim">
                  {t('surface.policyReserve', language)}{data.burn.active ? ` · step ${data.burn.step}` : ''}
                </p>
              )}
              {data?.burn?.mode && data.burn.mode !== 'off' && data.burn.mode !== 'reserve' && (
                <p className="mb-2 text-[8px] font-mono leading-relaxed text-olympus-text-dim">
                  {t('surface.policyBurn', language)}{data.burn.active ? ` · step ${data.burn.step}` : ''}
                </p>
              )}
              {data && (!data.burn || data.burn.mode === 'off') && (
                <p className="mb-2 text-[8px] font-mono leading-relaxed text-olympus-text-dim">{t('surface.policyOff', language)}</p>
              )}
              {simpleMode && (
                <p className="mb-2 rounded-md border border-olympus-green/20 bg-olympus-green/5 px-2 py-1.5 text-[8.5px] font-mono leading-relaxed text-olympus-green">
                  {t('settings.ecoDefault', language)}
                </p>
              )}
              {strategy === 'go-ultra' && (
                <p className="mb-2 rounded-md border border-olympus-amber-soft/30 bg-olympus-amber-soft/5 px-2 py-1.5 text-[8.5px] font-mono leading-relaxed text-olympus-amber-soft">
                  BURN is off by default. Applying it asks for explicit confirmation and opens one session
                  (ceiling ${data?.burnGuard?.policy?.sessionCeilingUsd ?? data?.burnGuard?.sessionCeilingUsd ?? 5} [SEED],
                  {' '}{data?.burnGuard?.policy?.sessionMinutes ?? data?.burnGuard?.minutes ?? 30} min [SEED]); cost-caps and the Budget Broker still apply.
                </p>
              )}
              <div className="grid grid-cols-3 gap-1.5 mb-2">
                {activeBlocked && (
                  <div className="col-span-3 flex items-start gap-2 rounded-md border border-olympus-amber-soft/30 bg-olympus-amber-soft/5 p-2">
                    <AlertCircle size={11} className="text-olympus-amber-soft mt-0.5 shrink-0" />
                    <div className="text-[9px] font-mono text-olympus-text leading-relaxed">
                      <span className="text-olympus-amber-soft font-semibold">Active strategy blocked:</span>{' '}
                      the {activeReq?.label} is not configured. Add it inside OpenCode (`olympus opencode` → Settings)
                      to keep using this strategy — or pick another strategy above.
                    </div>
                  </div>
                )}
                {(simpleMode ? goStrategies.filter(s => ['go-eco', 'go-balanced', 'go-ultra'].includes(s.id)) : goStrategies).map(s => {
                  const isActive = strategy === s.id;
                  const req = strategyApiRequirement(s.id);
                  const blocked = req ? data?.auth?.[req.kind] === false : false;
                  const description = s.description;
                  return (
                    <button
                      key={s.id}
                      disabled={blocked}
                      aria-pressed={isActive}
                      onClick={() => selectStrategy(s.id as LLMStrategy)}
                      className={cn(
                        'rounded-md border p-2 text-left transition-all overflow-hidden',
                        isActive
                          ? 'border-olympus-gold/40 bg-olympus-gold/10'
                          : 'border-olympus-gold/10 bg-olympus-card/50 hover:bg-olympus-gold/5',
                        blocked && 'opacity-50 olympus-ban-cursor hover:bg-olympus-card/50',
                      )}
                    >
                      <div className="flex items-center gap-1 mb-0.5">
                        {isActive && <Check size={10} className="text-olympus-gold shrink-0" />}
                        {blocked && <Lock size={9} className="text-olympus-amber-soft shrink-0" />}
                        <span className={cn('text-[11px] font-mono font-semibold truncate', isActive ? 'text-olympus-gold' : blocked ? 'text-olympus-text-dim' : 'text-olympus-text')}>
                          {s.label}
                        </span>
                      </div>
                      {/* line-clamp-2 to prevent overflow */}
                      <div className="text-[9px] font-mono text-olympus-text-dim leading-relaxed mb-1 line-clamp-2">{description}</div>
                      <div className="text-[9px] font-mono uppercase tracking-wide">
                        {blocked ? (
                          <span className="text-olympus-amber-soft inline-flex items-center gap-1">needs {req?.label} <Lock size={9} /></span>
                        ) : (
                          <span className="text-olympus-text-dim">
                            {s.tier === 'local' ? 'LOCAL · $0' : `${t('cost.title', language)}: ${costTierLabel(s.estCostPerDay, language)}`}
                            {s.caps?.monthlyUsd ? ` · cap $${s.caps.monthlyUsd}/mo` : ''}
                            {s.planAware ? ` · ${data?.goPlan === 'go' ? 'GO' : 'GO Plus'} map` : ''}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
              {!simpleMode && customStrategies.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {customStrategies.map(s => {
                    const isActive = strategy === s.id;
                    return (
                      <div key={s.id} className="flex items-center gap-1">
                        <button
                          onClick={() => selectStrategy(s.id as LLMStrategy)}
                          className={cn(
                            'flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-mono transition-all',
                            isActive
                              ? 'bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30'
                              : 'bg-olympus-card/50 text-olympus-text-dim hover:bg-olympus-gold/5',
                          )}
                        >
                          {isActive && <Check size={9} />}
                          {s.label}
                        </button>
                        <button
                          onClick={() => {
                            setBuilderEdit(s.id);
                            setBuilderName(s.label);
                            setBuilderCaps({ monthlyUsd: s.caps?.monthlyUsd, monthlyTokens: s.caps?.monthlyTokens });
                            setBuilderGods(s.gods);
                            setOpen(false);
                            setBuilderOpen(true);
                          }}
                          className="p-1 rounded hover:bg-olympus-gold/10 text-olympus-text-dim hover:text-olympus-gold transition-colors"
                          aria-label={`Edit ${s.label}`}
                          data-tip="Edit custom strategy"
                        >
                          <Pencil size={10} />
                        </button>
                        <button
                          onClick={() => {
                            setBuilderEdit(null);
                            setBuilderName(`Copy of ${s.label}`);
                            setBuilderCaps({ monthlyUsd: s.caps?.monthlyUsd, monthlyTokens: s.caps?.monthlyTokens });
                            setBuilderGods(s.gods);
                            setOpen(false);
                            setBuilderOpen(true);
                          }}
                          className="p-1 rounded hover:bg-olympus-cyan/10 text-olympus-text-dim hover:text-olympus-cyan transition-colors"
                          aria-label={`Duplicate ${s.label}`}
                          data-tip="Duplicate custom strategy"
                        >
                          <Copy size={10} />
                        </button>
                        <button
                          onClick={() => deleteCustomStrategy(s.id)}
                          className="p-1 rounded hover:bg-olympus-red/10 text-olympus-text-dim hover:text-olympus-red transition-colors"
                          aria-label={`Delete ${s.label}`}
                          data-tip="Delete custom strategy"
                        >
                          <Trash2 size={10} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

	                {/* Per-god model class — compact grid */}
	            {overrideCount > 0 && (
	              <div className="flex items-start gap-2 rounded-md border border-olympus-amber-soft/30 bg-olympus-amber-soft/5 p-2 mb-2">
	                <AlertTriangle size={12} className="text-olympus-amber-soft mt-0.5 shrink-0" />
	                <div className="flex-1 min-w-0 text-[10px] font-mono text-olympus-amber-soft leading-relaxed">
	                  ⚠ {overrideCount} per-god override{overrideCount === 1 ? '' : 's'} active — {overrideCount === 1 ? 'it will' : 'they will'} override the selected strategy.{' '}
	                  <button
	                    onClick={clearOverrides}
	                    disabled={clearingOverrides}
	                    className="underline underline-offset-2 hover:text-olympus-amber-soft/80 disabled:opacity-50"
	                  >
	                    {clearingOverrides ? 'Clearing…' : 'Clear overrides and re-apply'}
	                  </button>
	                </div>
	              </div>
	            )}
	            {!simpleMode && (
<details className="rounded-lg border border-olympus-gold/15 bg-olympus-card/30 p-2">
              <summary className="cursor-pointer text-[10px] font-mono text-olympus-gold">{t('settings.advancedMatrix', language)}</summary>
<section>
	              <div className="flex items-center gap-2 mb-2">
	                <h3 className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide">{t('settings.perGodModel', language)}</h3>
	                <button
	                  onClick={resetToDefaults}
	                  disabled={clearingOverrides}
	                  className="text-[9px] font-mono text-olympus-text-dim hover:text-olympus-gold underline underline-offset-2 disabled:opacity-50"
	                >
	                  {clearingOverrides ? 'Resetting…' : 'Reset to defaults'}
	                </button>
	                <span className="text-[9px] font-mono text-olympus-text-dim ml-auto">{familyLabel} · {displayClasses.length}</span>
	              </div>
	              <div className="grid grid-cols-3 gap-1.5">
	                {GOD_IDS.map(god => {
	                  const Icon = GOD_ICONS[god];
	                  const dirty = isDirty(god);
	                  const def = strategyDefaultFor(god);
	                  const val = edits[god] || def;
	                  // Guard against a stale edit pointing outside the visible
	                  // list (e.g. a live-refreshed model not in the catalog).
	                  const safeVal = displayClasses.includes(val) ? val : def;
	                  return (
	                    <div
	                      key={god}
	                      className={cn(
	                        'rounded-md border p-1.5 transition-colors',
	                        dirty
	                          ? 'border-olympus-gold/40 bg-olympus-gold/5'
	                          : 'border-olympus-gold/10 bg-olympus-card/50',
	                      )}
	                    >
	                      <div className="flex items-center gap-1 mb-1">
	                        <Icon size={11} className="text-olympus-gold shrink-0" />
	                        <span className="text-[10px] font-mono text-olympus-text truncate flex-1">{god.charAt(0).toUpperCase() + god.slice(1)}</span>
	                        {dirty && <span className="w-1 h-1 rounded-full bg-olympus-gold" />}
	                      </div>
	                      <select
	                        value={safeVal}
	                        onChange={(e) => setEdits(prev => ({ ...prev, [god]: e.target.value }))}
	                        className="w-full bg-olympus-bg border border-olympus-gold/15 rounded px-1.5 py-1 text-[9px] font-mono text-olympus-text outline-none focus:border-olympus-gold/40"
	                      >
	                        {displayClasses.map(c => (
	                          <option key={c} value={c}>
	                            {c.replace(/^[^/]+\//, '')}
	                            {c === def ? ' (default)' : ''}
	                          </option>
	                        ))}
	                      </select>
	                    </div>
	                  );
	                })}
	              </div>
	            </section>
            </details>
            )}

            {/* v0.1.27 — BUDGET-ONLY + THE SMART PROJECT LIMIT. One
                server-side guard, one honest ceiling derived from the
                machine and the GO window. */}
            <section>
              <div className="flex items-center gap-2 mb-2">
                <h3 className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide">{t('settings.budgetTitle', language)}</h3>
                <span className={cn(
                  'ml-auto rounded px-1.5 py-0.5 text-[8px] font-mono uppercase tracking-wide',
                  guardMode === 'open'
                    ? 'bg-olympus-amber-soft/15 text-olympus-amber-soft'
                    : 'bg-olympus-green/15 text-olympus-green',
                )}>
                  {guardMode === 'open' ? 'unlocked' : 'budget-only'}
                </span>
              </div>
              <div className="mb-2 space-y-1 rounded-md border border-olympus-gold/10 bg-olympus-card/40 p-2 text-[9px] font-mono text-olympus-text-dim">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={interviewEnabled} onChange={(e) => { const v = e.target.checked; setInterviewEnabled(v); try { localStorage.setItem('olympus:interview-enabled', v ? '1' : '0'); } catch {} }} className="accent-olympus-gold" />
                  <span>{t('settings.interviewPrompt', language)}</span>
                </label>
              </div>
              {!simpleMode && (
                <>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => void setGuard('budget')}
                  aria-pressed={guardMode !== 'open'}
                  className={cn(
                    'rounded-md border px-2 py-1.5 text-left text-[9px] font-mono transition-colors',
                    guardMode !== 'open'
                      ? 'border-olympus-green/40 bg-olympus-green/10 text-olympus-green'
                      : 'border-olympus-gold/15 text-olympus-text-dim hover:border-olympus-gold/30',
                  )}
                >
                  <span className="block font-semibold">Budget-only</span>
                  <span className="block opacity-70">Eco/Balanced; Quality, Ultra and Zen blocked.</span>
                </button>
                <button
                  type="button"
                  onClick={() => void startStrategyTrial()}
                  aria-pressed={guardMode === 'open'}
                  className={cn(
                    'rounded-md border px-2 py-1.5 text-left text-[9px] font-mono transition-colors',
                    guardMode === 'open'
                      ? 'border-olympus-amber-soft/50 bg-olympus-amber-soft/10 text-olympus-amber-soft'
                      : 'border-olympus-gold/15 text-olympus-text-dim hover:border-olympus-gold/30',
                  )}
                >
                  <span className="block font-semibold">Start a trial</span>
                  <span className="block opacity-70">Time-boxed; caps stay enforced; auto-reverts to Eco.</span>
                </button>
              </div>
              <label className="mt-1.5 flex items-center gap-2 text-[9px] font-mono text-olympus-text-dim">
                <input
                  type="checkbox"
                  checked={guardAllowBalanced}
                  onChange={(e) => void setGuard(guardMode === 'open' ? 'open' : 'budget', e.target.checked)}
                  className="accent-olympus-gold"
                />
                Allow Balanced in budget-only mode
              </label>
              {projectLimit && (
                <div className="mt-2 rounded-md border border-olympus-gold/10 bg-olympus-card/50 p-2 text-[9px] font-mono leading-relaxed text-olympus-text-dim">
                  <div className="flex items-center gap-2">
                    <span className="text-olympus-gold">project ceiling</span>
                    <span className="ml-auto tabular-nums text-olympus-text">
                      {projectLimit.activeWalks} running · {projectLimit.maxConcurrentWalks} max · {projectLimit.remainingWalks} free
                      {' · '}{projectLimit.mode ?? 'auto'}
                    </span>
                  </div>
                  <div className="mt-0.5">
                    {projectLimit.hardwareTier} · {projectLimit.hardware.cores} cores / {projectLimit.hardware.totalMemGB} GB
                    {' · '}account {projectLimit.accountTier}
                    {projectLimit.usage.weeklyPct != null ? ` · weekly ${Math.round(projectLimit.usage.weeklyPct)}%` : ''}
                  </div>
                  <div className="mt-0.5 opacity-80">{projectLimit.reason}</div>
                  {projectLimit.mode === 'manual' ? (
                    <div className="mt-1 text-olympus-green">Manual multi-project mode — quota is advisory; only the RAM floor blocks a new walk.</div>
                  ) : projectLimit.blocked ? (
                    <div className="mt-1 text-olympus-red">New walks are blocked until the GO window resets.</div>
                  ) : projectLimit.overLimit ? (
                    <div className="mt-1 text-olympus-amber-soft">The running campaigns are allowed to finish; a NEW campaign waits for the window.</div>
                  ) : null}
                </div>
              )}
                </>
              )}
              {spendStatus && (
                <div className={cn(
                  'mt-2 rounded-md border p-2 text-[9px] font-mono leading-relaxed',
                  spendStatus.blocked ? 'border-olympus-red/30 bg-olympus-red/5 text-olympus-red' : 'border-olympus-gold/10 bg-olympus-card/50 text-olympus-text-dim',
                )}>
                  <div className="flex items-center gap-2">
                    <span className="text-olympus-gold">{t('settings.spendGuard', language)}</span>
                    <span className="ml-auto uppercase tracking-wide">{spendStatus.config.enabled === false ? 'off' : spendStatus.blocked ? 'blocked' : spendStatus.mode}</span>
                  </div>
                  <div className="mt-0.5">
                    provider · month {spendStatus.provider.monthlyPct ?? '—'}% · week {spendStatus.provider.weeklyPct ?? '—'}% · 5h {spendStatus.provider.h5Pct ?? '—'}%
                    {spendStatus.provider.stale ? ' · anchor stale' : ''}
                  </div>
                  <div className="mt-0.5">
                    forward caps · ${spendStatus.config.forwardFiveHourUsd}/5h · ${spendStatus.config.forwardWeeklyUsd}/week · ${spendStatus.config.forwardMonthlyUsd}/month
                    {' · '}daily allowance {spendStatus.dailyAllowanceUsd != null ? `$${spendStatus.dailyAllowanceUsd.toFixed(2)}` : '—'}
                  </div>
                  {spendStatus.reasons.slice(0, 2).map((r: string) => <div key={r} className="mt-0.5">{r}</div>)}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void armForwardBudget()}
                      className="rounded border border-olympus-green/30 bg-olympus-green/10 px-1.5 py-0.5 text-[8px] text-olympus-green hover:bg-olympus-green/20"
                      data-tip="Count only spend from NOW against the forward caps (the historical month is not counted)"
                    >
                      arm forward budget
                    </button>
                    <button
                      type="button"
                      onClick={() => void setSpendGuardEnabled(spendStatus.config.enabled === false)}
                      className={cn(
                        'rounded border px-1.5 py-0.5 text-[8px]',
                        spendStatus.config.enabled === false
                          ? 'border-olympus-amber-soft/40 bg-olympus-amber-soft/10 text-olympus-amber-soft hover:bg-olympus-amber-soft/20'
                          : 'border-olympus-red/30 bg-olympus-red/5 text-olympus-red hover:bg-olympus-red/15',
                      )}
                      data-tip="Keep Eco and stop the guard from blocking turns/hops; the provider can still rate-limit."
                    >
                      {spendStatus.config.enabled === false ? t('settings.guardOn', language) : t('settings.guardOff', language)}
                    </button>
                    {spendStatus.trial?.active ? (
                      <button
                        type="button"
                        onClick={() => void stopStrategyTrial()}
                        disabled={trialBusy}
                        className="rounded border border-olympus-red/30 bg-olympus-red/10 px-1.5 py-0.5 text-[8px] text-olympus-red hover:bg-olympus-red/20 disabled:opacity-50"
                      >
                        stop trial · {spendStatus.trial.strategy}
                      </button>
                    ) : (
                      <>
                        <select
                          value={trialStrategy}
                          onChange={(e) => setTrialStrategy(e.target.value as any)}
                          className="rounded border border-olympus-gold/15 bg-olympus-bg px-1 py-0.5 text-[8px] text-olympus-text outline-none"
                          aria-label="Trial strategy"
                        >
                          <option value="go-balanced">Balanced</option>
                          <option value="go-quality">Quality</option>
                          <option value="go-ultra">Ultra</option>
                        </select>
                        <select
                          value={trialMinutes}
                          onChange={(e) => setTrialMinutes(Number(e.target.value))}
                          className="rounded border border-olympus-gold/15 bg-olympus-bg px-1 py-0.5 text-[8px] text-olympus-text outline-none"
                          aria-label="Trial minutes"
                        >
                          <option value={15}>15 min</option>
                          <option value={30}>30 min</option>
                          <option value={60}>60 min</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void startStrategyTrial()}
                          disabled={trialBusy || !projectSlug}
                          className="rounded border border-olympus-gold/30 bg-olympus-gold/10 px-1.5 py-0.5 text-[8px] text-olympus-gold hover:bg-olympus-gold/20 disabled:opacity-50"
                          data-tip="Time-boxed and project-scoped; the caps still apply and it auto-reverts to Eco"
                        >
                          start trial
                        </button>
                      </>
                    )}
                  </div>
                  <div className="mt-1 opacity-70">A trial never raises the caps; it auto-reverts and keeps the project on Eco otherwise.</div>
                </div>
              )}
            </section>

            {/* opt-in toggle for real-world
                benchmark recording. When enabled, each finished run is logged
                to ~/OLYMPUS-VAULT/07_Reviews/benchmarks/dispatches.jsonl as
                it goes idle. The Benchmarks panel shows the running totals. */}
            {!simpleMode && (
            <details className="rounded-lg border border-olympus-gold/15 bg-olympus-card/30 p-2">
              <summary className="cursor-pointer text-[10px] font-mono text-olympus-gold">{t('settings.advancedTools', language)}</summary>
<section>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[11px] font-semibold text-olympus-text uppercase tracking-wide flex items-center gap-1.5">
                  <BarChart3 size={11} className="text-olympus-gold" />
                  {t('settings.benchmarkRecording', language)}
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowNewSession((v) => !v)}
                    className="flex items-center gap-1 text-[9px] font-mono px-1.5 py-0.5 rounded border border-olympus-gold/30 text-olympus-gold hover:bg-olympus-gold/10"
                    data-tip={t('surface.newBench', language)}
                  >
                    <Plus size={9} /> new
                  </button>
                  <span className={cn('text-[10px] font-mono', benchRecording ? 'text-olympus-green' : 'text-olympus-text-dim')}>
                    {benchRecording ? 'RECORDING' : 'OFF'}
                  </span>
                  <Switch
                    checked={benchRecording}
                    onCheckedChange={(v) => {
                      setBenchRecording(v);
                      // Save immediately so the toggle takes effect right away.
                      saveBenchmark(v, benchSessionLabel);
                    }}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                {showNewSession && (
                  <div className="rounded border border-olympus-gold/25 bg-olympus-gold/5 p-2 space-y-1.5">
                    <div className="text-[9px] font-mono text-olympus-text-dim leading-relaxed">
                      A new session restarts the cost totals from zero (history stays on disk).
                      Empty name → <code className="text-olympus-gold">{activeProject?.slug ?? 'session'}-YYYY-MM-DD</code>
                      {' '}with the project&apos;s description and stacks.
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Input
                        value={newSessionName}
                        onChange={(e) => setNewSessionName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') void startNewSession(); }}
                        placeholder={`${activeProject?.slug ?? 'session'}-YYYY-MM-DD (auto)`}
                        className="bg-olympus-bg border-olympus-gold/20 text-olympus-text font-mono text-[10px] h-7"
                      />
                      <Button
                        size="sm"
                        onClick={() => void startNewSession()}
                        disabled={newSessionBusy}
                        className="h-7 text-[9px] font-mono bg-olympus-gold/15 text-olympus-gold hover:bg-olympus-gold/25 border border-olympus-gold/30"
                      >
                        {newSessionBusy ? <Loader2 size={10} className="animate-spin" /> : <Check size={10} className="mr-1" />} continue
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setShowNewSession(false)} className="h-7 text-[9px] font-mono text-olympus-text-dim">cancel</Button>
                    </div>
                  </div>
                )}
                <Label className="text-[9px] text-olympus-text-dim font-mono uppercase">
                  Session label (optional)
                </Label>
                <Input
                  value={benchSessionLabel}
                  onChange={e => setBenchSessionLabel(e.target.value)}
                  placeholder="e.g. refactor-2026-07"
                  className="bg-olympus-bg border-olympus-gold/20 text-olympus-text font-mono text-[11px] h-7"
                  onBlur={() => saveBenchmark(benchRecording, benchSessionLabel)}
                />
                <div className="text-[9px] text-olympus-text-dim font-mono leading-relaxed">
                  When enabled, each finished run (one row per session and agent:
                  model, strategy, tokens, cost, duration, outcome)
                  is logged to <code className="text-olympus-gold">~/OLYMPUS-VAULT/07_Reviews/benchmarks/dispatches.jsonl</code>.
                  Use the Benchmarks panel (Activity Bar → Benchmarks) to view running totals.
                  Off by default — only enable when you want to record real-world metrics.
                </div>
              </div>
            </section>

            <VersionChannelCard />
            <AutonomyCard />
            <SystemHealthCard />
            <HopVariantControl />
            <BrainV2Card />
            <BrainHealthCard />
            <ResourceGovernorCard />
            </details>
            )}

            {error && (
              <div className="flex items-center gap-1.5 text-[10px] font-mono text-olympus-red">
                <AlertCircle size={11} /> {error}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => setOpen(false)}
            className="text-olympus-text-dim hover:text-olympus-text hover:bg-olympus-gold/5"
          >
            {t('settings.cancel', language)}
          </Button>
          <Button
            onClick={save}
            disabled={saving || !data}
            className="bg-olympus-gold/15 text-olympus-gold border border-olympus-gold/30 hover:bg-olympus-gold/25"
          >
            {saving ? <Loader2 size={12} className="animate-spin mr-1.5" /> :
             saved ? <Check size={12} className="mr-1.5" /> :
             <Save size={12} className="mr-1.5" />}
            {saved ? t('settings.saved', language) : t('settings.save', language)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* The Strategy Builder is the ONLY custom-strategy entry point (v0.0.24). */}
    <StrategyBuilder
      open={builderOpen}
      onClose={() => { setBuilderOpen(false); setBuilderEdit(null); }}
      initial={builderGods ?? customGodModels[strategy] ?? resolveStrategyGods(strategy, data?.goPlan ?? 'go-plus') ?? STRATEGY_MODELS[strategy]}
      editSlug={builderEdit ?? undefined}
      initialName={builderName || undefined}
      initialCaps={builderCaps}
      onApplied={() => { void loadProvidersData(); }}
    />
    </>
  );
}
