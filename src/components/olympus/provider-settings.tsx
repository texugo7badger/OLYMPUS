/**
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

'use client';

import { useEffect, useState } from 'react';
import { useOlympus, type LLMStrategy } from '@/lib/olympus-store';
import { SlidersHorizontal, AlertCircle, Terminal, Zap, Loader2, Check, ArrowRight, ExternalLink, Lock, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { strategyApiRequirement, strategyEntries, GO_PLAN_LAST_VERIFIED, ZEN_PLAN_LAST_VERIFIED } from '@/lib/model-strategies';
import { useLanguage, t } from '@/lib/i18n';
import { costTierLabel } from '@/lib/i18n-cost';

interface AuthStatus {
  configured: boolean;
  openai?: boolean;
  recommended_strategy: string;
  go_plan: { configured: boolean; source: string | null; providers: string[]; detail: string };
  zen_plan: { configured: boolean; source: string | null; detail: string };
  free_tier: { groq_key: boolean; openrouter_key: boolean; nvidia_key: boolean; both_keys: boolean; source: string | null; sources: { groq: string | null; openrouter: string | null; nvidia: string | null }; detail: string };
  active_strategy: { strategy: string | null; applied_at: string | null; agent_count: number | null; god_prompts: string; demigods_loaded: boolean | null; detail: string } | null;
  recommendations: Array<{ severity: string; action: string; command?: string }>;
}

/** Human label for the store a key was authorized in. */
function sourceLabel(src: string | null | undefined): string {
  if (src === 'auth.json') return 'OpenCode auth';
  if (src === 'opencode.jsonc') return 'OpenCode config';
  if (src === 'env') return '~/.olympus/.env';
  if (src === 'llm-providers.json') return 'legacy file';
  return '';
}

/* ------------------------------------------------------------------ */
/* Provider Settings — minimalist refactor.                            */
/*                                                                     */
/* impeccable `distill` pass:                                          */
/*   - Was 333 lines, mostly redundant strategy card grids + provider  */
/*     list with verbose descriptions. Now ~180 lines, single column.  */
/*   - One strategy summary at the top (the active one).               */
/*   - One-line strategy switcher (the 3 GO plans as a segmented        */
/*     control; custom strategies as a small chip row if any exist).   */
/*   - Provider summary is 2 lines (default + optional Callimachus     */
/*     override). No re-explaining what's already in the docs.         */
/*   - "Switch in Settings" callout is one sentence, not a paragraph.  */
/*                                                                     */
/* Read-only here. Switching is done via the SettingsDialog modal      */
/* (which is the canonical place for write operations).                */
/* ------------------------------------------------------------------ */

interface StrategyEntry {
  id: string;
  label: string;
  description: string;
  plan?: 'GO' | 'ZEN' | 'CUSTOM' | 'LOCAL';
  tier?: 'quality' | 'balanced' | 'budget' | 'local' | 'custom';
  terminalModel?: string;
  estCostPerDay: 'low' | 'moderate' | 'higher' | 'extreme' | 'free' | string;
  isCustom?: boolean;
}

interface ProviderSettingsData {
  strategy?: string;
  availableStrategies?: StrategyEntry[];
  customStrategies?: StrategyEntry[];
  availableProviders?: { id: string; displayName: string; isFree: boolean; description: string }[];
  default_provider?: string;
  /** ISO date the GO plan details were last verified. */
  go_plan_last_verified?: string;
  /** canonical docs URL. */
  go_plan_docs_url?: string;
  /** ISO date the Zen plan details were last verified. */
  zen_plan_last_verified?: string;
  /** canonical Zen docs URL. */
  zen_plan_docs_url?: string;
  /** per-god current model classes (from opencode.json via /providers/gods). */
  gods?: Array<{ id: string; current_class: string }>;
  /** v0.1.25 — runtime-effective models + Smart Burn policy. */
  modelSource?: 'burn' | 'strategy';
  atlasModel?: string | null;
  burn?: { mode: string; active: boolean; step: number; blocked: string | null; roster: Record<string, string> };
  burnGuard?: {
    active: boolean;
    sessionCeilingUsd: number;
    minutes: number;
    blockedReason: string | null;
    policy?: { sessionCeilingUsd: number; sessionMinutes: number };
  } | null;
}

function fallbackData(): ProviderSettingsData {
  return {
    strategy: 'go-balanced',
    availableStrategies: strategyEntries(),
    customStrategies: [],
    availableProviders: [
      { id: 'opencode-go', displayName: 'OpenCode GO', isFree: false, description: 'Paid subscription — see docs for current pricing' },
      { id: 'opencode', displayName: 'OpenCode ZEN', isFree: false, description: 'Pay-as-you-go — see docs for current pricing' },
    ],
    default_provider: 'opencode-go',
    go_plan_last_verified: GO_PLAN_LAST_VERIFIED,
    go_plan_docs_url: 'https://opencode.ai/docs/go/',
    zen_plan_last_verified: ZEN_PLAN_LAST_VERIFIED,
    zen_plan_docs_url: 'https://opencode.ai/docs/zen/',
  };
}

export default function ProviderSettings() {
  const language = useLanguage();
  const setLlmStrategy = useOlympus(s => s.setLlmStrategy);
  const storeStrategy = useOlympus(s => s.llmStrategy);
  const setSettingsOpen = useOlympus(s => s.setSettingsOpen);
  // v0.1.26 — the strategy shown/applied here belongs to the active project.
  const projectSlug = useOlympus((s) => s.activeProject?.slug ?? null);
  const [data, setData] = useState<ProviderSettingsData | null>(null);
  const [usingFallback, setUsingFallback] = useState(false);

  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [strategyWarn, setStrategyWarn] = useState<string | null>(null);
  // #224 (v0.0.23) — the lane-health panel: which model lanes are dead right
  // now (quota/route/auth) and until when. Fed by the run-state probe.
  const [blockedLanes, setBlockedLanes] = useState<Array<{ lane: string; status: string; retryUntil?: number | null; error?: string | null }>>([]);
  // v0.0.98-12 — ceiling-kill with recent output is SLOW, not dead.
  const [slowLanes, setSlowLanes] = useState<Array<{ lane: string; status: string; at?: number | null; error?: string | null }>>([]);
  const [laneError, setLaneError] = useState<string | null>(null);
  const [retryingLane, setRetryingLane] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // v0.0.86 — this panel used to declare `blockedLanes` and NEVER load it, so
  // it always said "all clear" while the status bar reported dead lanes. The
  // data now comes from /api/olympus/lane-health (the same file the walker
  // writes), with a Retry action per lane.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const r = await fetch('/api/olympus/lane-health', { cache: 'no-store' });
        const d = await r.json();
        if (cancelled) return;
        if (d?.ok) {
          setBlockedLanes(Array.isArray(d.lanes) ? d.lanes : []);
          setSlowLanes(Array.isArray(d.slow) ? d.slow : []);
          setLaneError(null);
        } else {
          setLaneError(String(d?.error || `HTTP ${r.status}`));
        }
      } catch (e: any) {
        if (!cancelled) setLaneError(e?.message || String(e));
      }
    };
    void load();
    const iv = setInterval(load, 30_000);
    return () => { cancelled = true; clearInterval(iv); };
  }, [refreshKey, projectSlug]);

  const retryLane = async (lane: string) => {
    setRetryingLane(lane);
    setLaneError(null);
    try {
      const r = await fetch('/api/olympus/lane-health', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lane, action: 'retry' }),
      });
      const d = await r.json();
      if (!d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setBlockedLanes(Array.isArray(d.lanes) ? d.lanes : []);
      setSlowLanes(Array.isArray(d.slow) ? d.slow : []);
    } catch (e: any) {
      setLaneError(e?.message || String(e));
    } finally {
      setRetryingLane(null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setUsingFallback(false);

    (async () => {
      try {
        const ctrl = new AbortController();
        const timeout = setTimeout(() => ctrl.abort(), 5000);
        const qs = projectSlug ? `?project=${encodeURIComponent(projectSlug)}` : '';
        const res = await fetch(`/api/olympus/providers/gods${qs}`, { signal: ctrl.signal, cache: 'no-store' });
        clearTimeout(timeout);
        if (!res.ok) throw new Error(`API ${res.status}`);
        const d = await res.json();
        if (cancelled) return;
        setData(d as ProviderSettingsData);
        if (typeof d?.strategy === 'string' && d.strategy) setLlmStrategy(d.strategy as LLMStrategy);
      } catch {
        if (cancelled) return;
        setData(fallbackData());
        setUsingFallback(true);
      }
    })();

    return () => { cancelled = true; };
  }, [refreshKey]);

  // Fetch auth status (detects keys from OpenCode's auth.json)
  useEffect(() => {
    let cancelled = false;
    fetch('/api/olympus/auth/status', { cache: 'no-store' })
      .then(r => r.json())
      .then(d => {
        if (!cancelled) setAuthStatus(d);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  if (!data) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-olympus-text-dim bg-olympus-bg gap-2">
        <Loader2 size={18} className="animate-spin text-olympus-gold" />
        <span className="text-[10px] font-mono">loading…</span>
      </div>
    );
  }

  const allStrategies = [
    ...(data.availableStrategies ?? []),
    ...(data.customStrategies ?? []),
  ];
  const activeStrategy = allStrategies.find(s => s.id === (data.strategy ?? (storeStrategy || 'go-balanced')));
  const goStrategies = (data.availableStrategies ?? []).filter(s => s.plan === 'GO');
  const zenStrategies = (data.availableStrategies ?? []).filter(s => s.plan === 'ZEN');
  const localStrategies = (data.availableStrategies ?? []).filter(s => s.plan === 'LOCAL');
  const customStrategies = data.customStrategies ?? [];

  const activeAppliedStrategy = authStatus?.active_strategy?.strategy ?? null;
  const hasGoPlan = authStatus?.go_plan?.configured || false;
  const hasZen = authStatus?.zen_plan?.configured || false;
  // While auth status is still loading (or unavailable), don't block — we
  // can't verify keys, so blocking would confuse users with valid auth.
  const authKnown = authStatus !== null;
  const isOnGoStrategy = activeStrategy?.plan === 'GO';
  const isOnZenStrategy = activeStrategy?.plan === 'ZEN';
  const isOnLocalStrategy = activeStrategy?.plan === 'LOCAL' || activeStrategy?.id === 'local';
  // Header badge — the plan the active strategy belongs to.
  const activePlan = isOnZenStrategy ? 'OpenCode ZEN' : isOnGoStrategy ? 'OpenCode GO' : isOnLocalStrategy ? 'Local hardware' : 'Custom';

  // Shared strategy-apply handler (GO / Zen / Local cards)
  const applyStrategy = async (id: string, warn: string | null) => {
    let burnConfirm = false;
    if (id === 'go-ultra' && (data?.strategy ?? storeStrategy) !== 'go-ultra') {
      const ceiling = data?.burnGuard?.policy?.sessionCeilingUsd ?? data?.burnGuard?.sessionCeilingUsd ?? 5;
      const minutes = data?.burnGuard?.policy?.sessionMinutes ?? data?.burnGuard?.minutes ?? 30;
      if (!confirm(
        `Activate BURN for one explicit session?\n\n• Session ceiling: $${ceiling} [SEED]\n• Expires after: ${minutes} min [SEED]\n• Kill switch: available via /api/olympus/policy\n• Cost-caps and the Budget Broker still apply — BURN never bypasses them.`
      )) return;
      burnConfirm = true;
    }
    setRefreshKey(k => k+1);
    setStrategyWarn(warn);
    try {
      const r = await fetch('/api/olympus/providers/gods', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strategy: id, project: projectSlug || undefined, ...(burnConfirm ? { burnConfirm: true } : {}) }),
      });
      const d = await r.json();
      if (d.ok) {
        setLlmStrategy(id as LLMStrategy);
        if (data) setData({ ...data, strategy: id });
        window.dispatchEvent(new CustomEvent('olympus:strategy-changed', { detail: { strategy: id } }));
      } else {
        setStrategyWarn(d.error || 'Failed to apply strategy');
      }
    } catch (e: any) {
      setStrategyWarn(e.message);
    }
  };

  const deleteCustomStrategy = async (customStrategyId: string) => {
    if (!confirm(`Delete custom strategy ${customStrategyId}?`)) return;
    try {
      const res = await fetch(`/api/olympus/providers/gods?customStrategy=${customStrategyId}`, {
        method: 'DELETE',
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || 'Failed to delete custom strategy');
      setRefreshKey(k => k+1);
    } catch (e: any) {
      alert(e.message);
    }
  };

  return (
    <div className="h-full overflow-y-auto custom-scroll bg-olympus-bg p-4">
      {/* Header */}
      <div className="flex items-center gap-2 mb-4">
        <SlidersHorizontal size={16} className="text-olympus-gold" />
        <h2 className="text-sm font-semibold text-olympus-gold">LLM Strategy</h2>
        <span className="text-[9px] text-olympus-text-dim font-mono ml-auto">{activePlan}</span>
      </div>

      {/* Fallback banner — only when offline */}
      {usingFallback && (
        <div className="flex items-start gap-2 rounded-lg border border-olympus-amber-soft/30 bg-olympus-amber-soft/5 p-2.5 mb-3">
          <AlertCircle size={12} className="text-olympus-amber-soft mt-0.5 shrink-0" />
          <div className="text-[10px] font-mono text-olympus-text leading-relaxed">
            <span className="text-olympus-amber-soft font-semibold">Offline:</span>{' '}
            showing defaults. Edits will save when the API is back.
          </div>
        </div>
      )}

      {/* Active strategy summary — one card */}
      <div className="rounded-lg border border-olympus-gold/30 bg-olympus-gold/5 p-3 mb-3">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[10px] font-mono text-olympus-text-dim uppercase tracking-wide">Active</span>
          <span className="text-[9px] font-mono text-olympus-green uppercase tracking-wide">
            {activeStrategy?.tier === 'local' ? 'LOCAL · $0' : `${t('cost.title', language)}: ${costTierLabel(activeStrategy?.estCostPerDay, language)}`}
          </span>
        </div>
        <div className="text-sm font-mono font-semibold text-olympus-gold mb-1">
          {activeStrategy?.label ?? data.strategy ?? 'go-balanced'}
        </div>
        <div className="text-[10px] font-mono text-olympus-text-dim leading-relaxed">
          {activeStrategy?.description ?? 'OpenCode GO plan'}
        </div>
        {activeStrategy?.terminalModel && (
          <div className="text-[9px] font-mono text-olympus-text-dim/80 mt-1">
            terminal: <code className="text-olympus-gold">{activeStrategy.terminalModel}</code>
          </div>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[8px] font-mono text-olympus-text-dim">
          <span className="rounded bg-olympus-cyan/10 px-1.5 py-0.5 text-olympus-cyan ring-1 ring-olympus-cyan/20">
            {t('surface.policy', language)}: {data.burn?.mode ?? 'off'}
          </span>
          <span>{data.modelSource === 'burn' ? t('surface.modelsFromBurn', language) : t('surface.modelsFromStrategy', language)}</span>
          {(data.atlasModel || activeStrategy) && (
            <span className="text-olympus-gold">{t('surface.atlasNow', language)}: {(data.atlasModel ?? '—').split('/').pop()}</span>
          )}
        </div>
      </div>

      {/* Lane health (#224) — dead lanes and the reason, always visible */}
      <div className="rounded-lg border border-olympus-gold/15 bg-olympus-card p-3 mb-3">
        <div className="flex items-center gap-2 mb-1.5">
          <span className="text-[9px] font-mono text-olympus-text-dim uppercase tracking-wide">Model lanes</span>
          <span className={`text-[8px] px-1 py-0.5 rounded font-mono ml-auto ${blockedLanes.length ? 'bg-olympus-red/15 text-olympus-red' : slowLanes.length ? 'bg-olympus-amber-soft/15 text-olympus-amber-soft' : 'bg-olympus-green/15 text-olympus-green'}`}>
            {blockedLanes.length ? `${blockedLanes.length} dead` : slowLanes.length ? `${slowLanes.length} slow` : 'all clear'}
          </span>
        </div>
        {blockedLanes.length === 0 && slowLanes.length > 0 && (
          <div className="mb-1 space-y-1">
            {slowLanes.slice(0, 4).map((l) => (
              <div key={`slow-${l.lane}`} className="flex items-start gap-2 text-[9.5px] font-mono">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-olympus-text truncate">{l.lane}</span>
                    <span className="text-olympus-amber-soft uppercase shrink-0">slow</span>
                    {l.at && <span className="text-olympus-text-dim shrink-0">since {new Date(l.at).toLocaleTimeString()}</span>}
                  </div>
                  <div className="text-[8.5px] text-olympus-text-dim truncate" data-tip={l.error ?? ''}>ceiling-kill while still producing — the next dispatch may try it again</div>
                </div>
              </div>
            ))}
          </div>
        )}
        {blockedLanes.length === 0 ? (
          <div className="text-[9.5px] font-mono text-olympus-text-dim">{slowLanes.length ? 'No lane is known-dead. The slow lane above is not blocked.' : 'No lane is known-dead right now.'}</div>
        ) : (
          <div className="space-y-1">
            {blockedLanes.slice(0, 6).map((l) => (
              <div key={l.lane} className="flex items-start gap-2 text-[9.5px] font-mono">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-olympus-text truncate">{l.lane}</span>
                    <span className="text-olympus-red uppercase shrink-0">{l.status}</span>
                    {l.retryUntil && <span className="text-olympus-text-dim shrink-0">until {new Date(l.retryUntil).toLocaleTimeString()}</span>}
                  </div>
                  {l.error && <div className="text-[8.5px] text-olympus-text-dim truncate" data-tip={l.error}>{l.error}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => void retryLane(l.lane)}
                  disabled={retryingLane === l.lane}
                  className="shrink-0 rounded border border-olympus-gold/30 px-1.5 py-0.5 text-[8px] font-mono text-olympus-gold hover:bg-olympus-gold/10 disabled:opacity-40"
                  data-tip="Clear this lane's dead mark so the next dispatch tries it again. A genuinely unkeyed lane will be marked dead again."
                >
                  {retryingLane === l.lane ? 'retrying…' : 'retry'}
                </button>
              </div>
            ))}
            <div className="pt-0.5 text-[8.5px] font-mono text-olympus-text-dim">
              Retry clears the local dead mark; it cannot fix a missing key or a provider outage.
            </div>
          </div>
        )}
        {laneError && <div className="mt-1 text-[8.5px] font-mono text-olympus-red">lane probe failed: {laneError}</div>}
      </div>

      {/* Plan APIs — GO + ZEN authorized status (one place each, same pattern as free-tier providers) */}
      <div className="rounded-lg border border-olympus-gold/15 bg-olympus-card p-3 mb-3">
        <div className="flex items-center gap-2 mb-2">
          <Zap size={12} className="text-olympus-gold" />
          <span className="text-[9px] font-mono text-olympus-text-dim uppercase tracking-wide">
            Plan APIs
          </span>
          <span className="text-[8px] px-1 py-0.5 rounded bg-olympus-gold/15 text-olympus-gold ml-auto font-mono">
            authorized inside OpenCode
          </span>
        </div>

        <div className="text-[10px] font-mono mb-2 space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-olympus-text-dim w-28">GO API:</span>
            {hasGoPlan ? (
              <span className="text-olympus-green">✓ Configured</span>
            ) : (
              <span className="text-olympus-red/60">— Not configured</span>
            )}
            {hasGoPlan && sourceLabel(authStatus?.go_plan?.source) && (
              <span className="text-[9px] text-olympus-text-dim">({sourceLabel(authStatus?.go_plan?.source)})</span>
            )}
            <a
              href={data.go_plan_docs_url || 'https://opencode.ai/docs/go/'}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[9px] font-mono text-olympus-gold hover:text-olympus-gold/80 ml-auto"
            >
              docs <ExternalLink size={8} className="inline" />
            </a>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-olympus-text-dim w-28">ZEN API:</span>
            {hasZen ? (
              <span className="text-olympus-green">✓ Configured</span>
            ) : (
              <span className="text-olympus-red/60">— Not configured</span>
            )}
            {hasZen && sourceLabel(authStatus?.zen_plan?.source) && (
              <span className="text-[9px] text-olympus-text-dim">({sourceLabel(authStatus?.zen_plan?.source)})</span>
            )}
            <a
              href={data.zen_plan_docs_url || 'https://opencode.ai/docs/zen/'}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[9px] font-mono text-olympus-gold hover:text-olympus-gold/80 ml-auto"
            >
              docs <ExternalLink size={8} className="inline" />
            </a>
          </div>
        </div>

        <div className="text-[9px] font-mono text-olympus-text-dim leading-relaxed">
          GO and ZEN are authorized inside OpenCode (`olympus opencode` → sign in / `/connect`), never via
          `.env` — OLYMPUS detects what is authorized there automatically.
        </div>
      </div>

      {/* GO strategy switcher — segmented control */}
	      <div className="mb-3">
	        <div className="text-[9px] font-mono text-olympus-text-dim uppercase tracking-wide mb-1.5">GO plan strategies</div>
	        <div className="grid grid-cols-3 gap-1.5">
	            {goStrategies.map(s => {
	              const isActive = s.id === (data?.strategy ?? (storeStrategy || 'go-balanced'));
	              const req = strategyApiRequirement(s.id);
	              const blocked = authKnown && !hasGoPlan;
	              return (
	                <button
	                  key={s.id}
	                  disabled={blocked}
	                  onClick={() => applyStrategy(s.id, null)}
	                  className={cn(
	                    'rounded-md border px-2.5 py-2 text-left transition-all',
	                    isActive
	                      ? 'border-olympus-gold/40 bg-olympus-gold/10'
	                      : 'border-olympus-gold/10 bg-olympus-card/50 hover:bg-olympus-gold/5',
	                    blocked && 'opacity-50 olympus-ban-cursor hover:bg-olympus-card/50',
	                  )}
	                >
	                  <div className="flex items-center gap-1.5 mb-0.5">
	                    {isActive && <Check size={10} className="text-olympus-gold shrink-0" />}
	                    {blocked && <Lock size={9} className="text-olympus-amber-soft shrink-0" />}
	                    <span className={cn('text-[11px] font-mono font-semibold', isActive ? 'text-olympus-gold' : blocked ? 'text-olympus-text-dim' : 'text-olympus-text')}>
	                      {s.label}
	                    </span>
	                  </div>
	                  <div className="text-[9px] font-mono uppercase tracking-wide">
	                    {blocked ? (
	                      <span className="text-olympus-amber-soft inline-flex items-center gap-1">needs {req?.label} <Lock size={9} /></span>
	                    ) : (
	                      <span className="text-olympus-text-dim">{t('cost.title', language)}: {costTierLabel(s.estCostPerDay, language)}</span>
	                    )}
	                  </div>
	                </button>
	              );
	            })}
	        </div>
	      </div>

	      {/* ZEN strategy switcher — 3 cards, same pattern as GO plan strategies */}
	      {zenStrategies.length > 0 && (
	        <div className="mb-3">
	          <div className="text-[9px] font-mono text-olympus-text-dim uppercase tracking-wide mb-1.5">ZEN plan strategies — pay-as-you-go</div>
	          <div className="grid grid-cols-3 gap-1.5">
	            {zenStrategies.map(s => {
	              const isActive = s.id === (data?.strategy ?? (storeStrategy || 'go-balanced'));
	              const req = strategyApiRequirement(s.id);
	              const blocked = authKnown && !hasZen;
	              return (
	                <button
	                  key={s.id}
	                  disabled={blocked}
	                  onClick={() => applyStrategy(s.id, null)}
	                  className={cn(
	                    'rounded-md border px-2.5 py-2 text-left transition-all',
	                    isActive
	                      ? 'border-olympus-gold/40 bg-olympus-gold/10'
	                      : 'border-olympus-gold/10 bg-olympus-card/50 hover:bg-olympus-gold/5',
	                    blocked && 'opacity-50 olympus-ban-cursor hover:bg-olympus-card/50',
	                  )}
	                >
	                  <div className="flex items-center gap-1.5 mb-0.5">
	                    {isActive && <Check size={10} className="text-olympus-gold shrink-0" />}
	                    {blocked && <Lock size={9} className="text-olympus-amber-soft shrink-0" />}
	                    <span className={cn('text-[11px] font-mono font-semibold', isActive ? 'text-olympus-gold' : blocked ? 'text-olympus-text-dim' : 'text-olympus-text')}>
	                      {s.label}
	                    </span>
	                  </div>
	                  <div className="text-[9px] font-mono uppercase tracking-wide">
	                    {blocked ? (
	                      <span className="text-olympus-amber-soft inline-flex items-center gap-1">needs {req?.label} <Lock size={9} /></span>
	                    ) : (
	                      <span className="text-olympus-text-dim">{t('cost.title', language)}: {costTierLabel(s.estCostPerDay, language)}</span>
	                    )}
	                  </div>
	                </button>
	              );
	            })}
	          </div>
	          {!hasZen && (
	            <div className="text-[9px] font-mono text-olympus-amber-soft mt-1.5">
	              Run `olympus opencode`, then /connect and select OpenCode ZEN to authorize.
	            </div>
	          )}
	        </div>
	      )}

	      {/* Local lane — the user's own hardware. No free-tier badge: the
	          local lane is a real strategy with a probe-verified model. */}
	      {localStrategies.map(localStrategy => {
	        const isOnLocal = activeStrategy?.id === localStrategy.id;
	        return (
	          <div className="mb-3" key={localStrategy.id}>
	            <div className="text-[9px] font-mono text-olympus-text-dim uppercase tracking-wide mb-1.5">Local hardware</div>
	            <button
	              onClick={() => applyStrategy(localStrategy.id, null)}
	              className={cn(
	                'w-full flex items-center gap-2 px-3 py-2 rounded-lg border text-left transition-all',
	                isOnLocal
	                  ? 'border-olympus-green/30 bg-olympus-green/10 ring-1 ring-olympus-green/30'
	                  : 'border-olympus-gold/15 bg-olympus-card/50 hover:bg-olympus-gold/5',
	              )}
	            >
	              {isOnLocal && <Check size={12} className="text-olympus-green shrink-0" />}
	              <div className="flex-1 min-w-0">
	                <div className={cn('text-[11px] font-mono font-semibold', isOnLocal ? 'text-olympus-green' : 'text-olympus-text')}>
	                  {localStrategy.label}
	                  <span className="text-[9px] font-mono text-olympus-text-dim ml-2">$0 · your hardware</span>
	                </div>
	                <div className="text-[9px] font-mono text-olympus-text-dim">
	                  {localStrategy.description}
	                </div>
	              </div>
	            </button>
	          </div>
	        );
	      })}

	      {/* Strategy warning banner */}
	      {strategyWarn && (
	        <div className="flex items-start gap-2 rounded-lg border border-olympus-red/20 bg-olympus-red/5 p-2.5 mb-3">
	          <AlertCircle size={12} className="text-olympus-red mt-0.5 shrink-0" />
	          <div className="text-[9px] font-mono text-olympus-text leading-relaxed">
	            {strategyWarn}
	          </div>
	        </div>
	      )}

	      
      {/* Custom strategies — chip row (only if any exist) */}
      {customStrategies.length > 0 && (
        <div className="mb-3">
          <div className="text-[9px] font-mono text-olympus-text-dim uppercase tracking-wide mb-1.5">Custom</div>
          <div className="flex flex-wrap gap-1.5">
            {customStrategies.map(s => {
              const isActive = s.id === (data?.strategy ?? (storeStrategy || 'go-balanced'));
              return (
                <div key={s.id} className="flex items-center gap-1">
                  <button
                  key={s.id}
                  onClick={() => {
                    setLlmStrategy(s.id as LLMStrategy);
                    if (data) setData({ ...data, strategy: s.id });
                  }}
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
                    onClick={() => deleteCustomStrategy(s.id)}
                    className="p-1 rounded hover:bg-olympus-red/10 text-olympus-text-dim hover:text-olympus-red transition-colors"
                    aria-label={"Delete " + s.label}
                    data-tip="Delete custom strategy"
                  >
                    <Trash2 size={10} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Registered providers — the neutral truth. OLYMPUS stores no keys;
          it reads what OpenCode already authorized. */}
      <div className="rounded-lg border border-olympus-gold/15 bg-olympus-card p-3 mb-3">
        <div className="flex items-center gap-2 mb-2">
          <Terminal size={12} className="text-olympus-gold" />
          <span className="text-[9px] font-mono text-olympus-text-dim uppercase tracking-wide">
            Registered providers
          </span>
          {activeStrategy?.id && (
            <span className="text-[8px] px-1 py-0.5 rounded bg-olympus-gold/15 text-olympus-gold ml-auto font-mono">
              Active: {activeStrategy.label}
            </span>
          )}
        </div>

        <div className="text-[9px] font-mono text-olympus-text-dim leading-relaxed mb-2">
          Keys live inside OpenCode (Settings → Providers). OLYMPUS detects what is authorized there;
          it never stores an LLM key. Any provider registered in OpenCode can be used by a custom
          strategy from the Builder — free endpoints are allowed but are rate-limited and often much
          slower.
        </div>

        <div className="text-[10px] font-mono mb-2 space-y-1">
          {[
            { label: 'OpenCode GO', ok: hasGoPlan, src: authStatus?.go_plan?.source },
            { label: 'OpenCode ZEN', ok: hasZen, src: authStatus?.zen_plan?.source },
            { label: 'OpenAI / GPT', ok: authStatus?.openai ?? false, src: null },
            { label: 'OpenRouter', ok: authStatus?.free_tier?.openrouter_key ?? false, src: authStatus?.free_tier?.sources?.openrouter },
            { label: 'NVIDIA Build', ok: authStatus?.free_tier?.nvidia_key ?? false, src: authStatus?.free_tier?.sources?.nvidia },
          ].map((p) => (
            <div className="flex items-center gap-2" key={p.label}>
              <span className="text-olympus-text-dim w-28">{p.label}:</span>
              {p.ok ? (
                <span className="text-olympus-green">✓ Configured</span>
              ) : (
                <span className="text-olympus-text-dim/60">— Not configured</span>
              )}
              {p.ok && sourceLabel(p.src) && (
                <span className="text-[9px] text-olympus-text-dim">({sourceLabel(p.src)})</span>
              )}
            </div>
          ))}
          <div className="flex items-center gap-2">
            <span className="text-olympus-text-dim w-28">Local:</span>
            <span className="text-olympus-text-dim">Ollama / LM Studio / vLLM / llama.cpp — probed on apply</span>
          </div>
        </div>

        {/* Active strategy truth — no free-tier fiction. */}
        <div className="bg-olympus-bg border border-olympus-gold/10 rounded p-2.5 mb-2 text-[9px] font-mono space-y-1">
          {activeAppliedStrategy ? (
            <div className="text-olympus-text-dim">
              Active strategy: <span className="text-olympus-gold">{activeAppliedStrategy}</span>
              {activeStrategy?.plan ? ` · ${activeStrategy.plan}` : ''}
            </div>
          ) : (
            <div className="text-olympus-amber-soft">{t('surface.noStrategy', language)}</div>
          )}
          {(activeAppliedStrategy?.startsWith('free-') ?? false) && (
            <div className="text-olympus-red/80">
              This is a RETIRED free-tier id. Apply go-*, zen-*, local, or a custom strategy.
            </div>
          )}
        </div>

        {/* How to configure */}
        <div className="bg-olympus-bg border border-olympus-gold/10 rounded p-2.5">
          <div className="text-[9px] font-mono text-olympus-text-dim mb-1.5">
            {t('surface.providersOpenCode', language)}
          </div>
          <pre className="text-[9px] font-mono text-olympus-gold bg-olympus-bg/50 px-2 py-1 rounded border border-olympus-gold/10 overflow-x-auto">
{`olympus opencode  →  Settings  →  Providers  →  add a provider`}
          </pre>
          <div className="flex gap-2 mt-2 flex-wrap">
            <a href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer"
               className="text-[9px] font-mono text-olympus-gold hover:text-olympus-gold/80 border border-olympus-gold/20 rounded px-2 py-0.5">
              OpenRouter keys <ExternalLink size={8} className="inline" />
            </a>
            <a href="https://build.nvidia.com" target="_blank" rel="noopener noreferrer"
               className="text-[9px] font-mono text-olympus-gold hover:text-olympus-gold/80 border border-olympus-gold/20 rounded px-2 py-0.5">
              NVIDIA Build <ExternalLink size={8} className="inline" />
            </a>
          </div>
        </div>
      </div>

	      {/* Footer — one sentence */}
      <button
        onClick={() => setSettingsOpen(true)}
        className="flex items-center gap-1.5 text-[10px] font-mono text-olympus-gold hover:text-olympus-gold/80 transition-colors"
      >
        {t('surface.openSettings', language)}
        <ArrowRight size={10} />
      </button>
    </div>
  );
}
