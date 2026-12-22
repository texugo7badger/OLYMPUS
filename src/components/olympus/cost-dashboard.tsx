/**
 * CostDashboard — v0.1.60: real, minimal cost window.
 *
 * One live limits card (SubscriptionLimits — OpenCode Go, OpenAI/ChatGPT,
 * Cloudflare Workers AI + free lanes), one real ledger view (step cost, list
 * value, invoice unknown, requests, tokens, cache hit, providers from the
 * ledger, recent requests). No per-god model presets, no duplicate local GO
 * ledger bars/forecast and no strategy chip: routing is automatic.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import SubscriptionLimits from './subscription-limits';
import FreeLanesOptIn from './free-lanes-optin';
import BudgetBrokerPanel from './budget-broker-panel';
import { Activity, BarChart3, CheckCircle2, DollarSign, ExternalLink, Gauge, Pin, RefreshCw, Server, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLanguage, t } from '@/lib/i18n';
import OlympusLoader from './olympus-loader';
import { useDocVisible } from '@/lib/use-doc-visible';
import { useContextControls } from '@/lib/context-controls';

const PROVIDER_LINKS: Record<string, string> = {
  'opencode-go': 'https://opencode.ai/',
  chatgpt: 'https://chatgpt.com/',
  openai: 'https://platform.openai.com/usage',
  cloudflare: 'https://dash.cloudflare.com/',
  openrouter: 'https://openrouter.ai/activity',
  nvidia: 'https://build.nvidia.com/',
};

interface GodCost {
  god: string;
  cachedTokens: number;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  spend: number;
  spendRealUsd?: number;
  spendEstimatedUsd?: number;
  pctOfCap: number | null;
}
interface CostProvider {
  id: string;
  requests: number;
  input: number;
  output: number;
  cached: number;
  stepUsd: number;
  listUsd: number;
}
interface CostSummary {
  totalSpend: number;
  totalReqs: number;
  totalInput: number;
  totalOutput: number;
  window?: { id: string; label: string; sinceMs: number; now: number };
  costs: GodCost[];
  totalSpendRealUsd?: number;
  totalSpendEstimatedUsd?: number;
  hourly?: Array<{ ts: string; input: number; output: number; requests: number; spend: number }>;
  recent?: Array<{ ts: string; provider?: string; model: string; input: number; output: number; cached: number; stepUsd: number; listUsd: number }>;
  providers?: CostProvider[];
}

const WINDOWS = ['5h', '24h', '7d', '30d', 'session'] as const;
type CostWindow = (typeof WINDOWS)[number];

function fmtUsd(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '$0.00';
  return n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`;
}
function fmt(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'k';
  return String(Math.round(n));
}

export default function CostDashboard({ active = true, project = null }: { active?: boolean; project?: string | null }) {
  const language = useLanguage();
  const docVisible = useDocVisible();
  const [controls] = useContextControls();
  const [data, setData] = useState<CostSummary | null>(null);
  const dataRef = useRef<CostSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [costWindow, setCostWindow] = useState<CostWindow>('5h');
  const [chartMode, setChartMode] = useState<'bars' | 'area' | 'line'>('bars');
  const [pinnedProviders, setPinnedProviders] = useState<string[]>(() => {
    try { const raw = JSON.parse(localStorage.getItem('olympus:cost-provider-pins') || '[]'); return Array.isArray(raw) ? raw.filter((x: any) => typeof x === 'string') : []; } catch { return []; }
  });
  const [telemetry, setTelemetry] = useState<boolean>(() => {
    try { return localStorage.getItem('olympus:cost-telemetry') === '1'; } catch { return false; }
  });
  const toggleProviderPin = (id: string) => {
    setPinnedProviders((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try { localStorage.setItem('olympus:cost-provider-pins', JSON.stringify(next)); } catch { /* private */ }
      return next;
    });
  };
  const toggleTelemetry = () => {
    setTelemetry((prev) => {
      const next = !prev;
      try { localStorage.setItem('olympus:cost-telemetry', next ? '1' : '0'); } catch { /* private */ }
      return next;
    });
  };
  const inFlight = useRef(false);
  const costFailRef = useRef(0);

  useEffect(() => { dataRef.current = data; }, [data]);

  // Forward the isolated GO console sync IPC event to the same DOM event the
  // GO frames listen to (kept even though the Cost window no longer mounts
  // the legacy local-ledger bars).
  useEffect(() => {
    const off = window.olympus?.onGoConsoleSynced?.(() => {
      try { window.dispatchEvent(new CustomEvent('olympus:go-console-synced')); } catch { /* non-DOM */ }
    });
    return () => { try { off?.(); } catch { /* gone */ } };
  }, []);

  const load = useCallback(async (manual = false) => {
    if (inFlight.current) return;
    inFlight.current = true;
    if (manual) setBusy(true);
    try {
      const ctrl = new AbortController();
      const timeout = setTimeout(() => ctrl.abort(), 15_000);
      const qs = new URLSearchParams({ window: costWindow });
      if (project) qs.set('project', project);
      const r = await fetch(`/api/olympus/costs?${qs.toString()}`, { signal: ctrl.signal, cache: 'no-store' });
      clearTimeout(timeout);
      if (!r.ok) throw new Error(`API ${r.status}`);
      const d = await r.json();
      dataRef.current = d;
      costFailRef.current = 0;
      setData(d);
      setError(null);
    } catch {
      costFailRef.current += 1;
      // One slow poll must not flash the reconnect banner over a valid ledger.
      if (costFailRef.current >= 3) setError(t('cost.reconnecting', language));
    } finally {
      inFlight.current = false;
      if (manual) setBusy(false);
    }
  }, [costWindow, project, language]);

  useEffect(() => {
    if (!docVisible) return;
    if (!active && dataRef.current) return;
    void load(false);
    if (!active) return;
    const iv = setInterval(() => {
      if (document.visibilityState !== 'hidden') void load(false);
    }, 15_000);
    return () => clearInterval(iv);
  }, [active, docVisible, load, retryTick]);

  const hasData = Boolean(data && data.totalReqs > 0);
  const stepUsd = data?.totalSpendRealUsd ?? 0;
  const listValueUsd = data?.totalSpendEstimatedUsd ?? 0;
  const totalTokens = data ? data.totalInput + data.totalOutput : 0;
  const cachedTokens = data ? data.costs.reduce((s, c) => s + (c.cachedTokens || 0), 0) : 0;
  const cacheHit = data && data.totalInput + cachedTokens > 0
    ? (cachedTokens / (data.totalInput + cachedTokens)) * 100
    : null;
  const providers = data?.providers ?? [];
  const hourly = data?.hourly ?? [];
  const hourlyHasActivity = hourly.some((h) => h.requests > 0);

  return (
    <div className="h-full overflow-y-auto custom-scroll bg-olympus-bg p-4">
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <DollarSign size={16} className="text-olympus-gold" />
        <h2 className="text-sm font-semibold text-olympus-gold">{t('cost.title', language)}</h2>
        <span
          className={cn('h-1.5 w-1.5 rounded-full', hasData ? 'bg-olympus-green animate-pulse' : 'bg-olympus-text-dim/30')}
          data-tip={hasData ? 'Live — cost ledger receiving events' : 'No cost events yet'}
        />
        <span className="ml-auto text-[9px] font-mono text-olympus-text-dim">{t('cost.refresh', language)} 15s</span>
        <button
          type="button"
          onClick={() => { void load(true); setRetryTick((n) => n + 1); }}
          aria-label={t('cost.refresh', language)}
          className="rounded border border-olympus-gold/20 p-1 text-olympus-text-dim hover:text-olympus-gold"
        >
          <RefreshCw size={11} className={busy ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Live connections + limits — the single source of truth for quota.
          v0.2.11 — the panels can be hidden from Settings → Context & limits;
          the guards themselves stay on. */}
      {controls.limits && (
        <div className="mb-3 space-y-2" data-limits-panels>
          <SubscriptionLimits />
          <FreeLanesOptIn />
          <BudgetBrokerPanel />
        </div>
      )}

      {error && (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-olympus-amber-soft/30 bg-olympus-amber-soft/10 px-3 py-2 text-[10px] font-mono text-olympus-amber-soft">
          <Zap size={11} className="shrink-0" />
          <span className="min-w-0 flex-1">{error}</span>
          <button onClick={() => setRetryTick((n) => n + 1)} className="shrink-0 rounded border border-olympus-amber-soft/30 px-2 py-0.5 hover:bg-olympus-amber-soft/10">{t('cost.retry', language)}</button>
        </div>
      )}

      {!data ? (
        <div className="py-8" data-testid="cost-loading">
          <OlympusLoader size={96} label={t('go.usage.reading', language)} />
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1 mb-2 flex-wrap">
            <span className="text-[8px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('cost.window', language)}</span>
            {WINDOWS.map((w) => (
              <button
                key={w}
                onClick={() => setCostWindow(w)}
                className={cn(
                  'rounded-full border px-1.5 py-0.5 text-[9px] font-mono',
                  costWindow === w ? 'border-olympus-gold/50 bg-olympus-gold/10 text-olympus-gold' : 'border-olympus-gold/15 text-olympus-text-dim hover:text-olympus-text',
                )}
              >
                {w}
              </button>
            ))}
            <span className="ml-auto text-[8px] font-mono text-olympus-text-dim">
              {t('cost.stepCost', language)} / {t('cost.listValue', language)} / {t('cost.invoiceUnknown', language)}
            </span>
          </div>

          {!hasData && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-olympus-gold/15 bg-olympus-card px-3 py-2 text-[10px] font-mono text-olympus-text-dim">
              <Zap size={11} className="text-olympus-gold" />
              <span>{t('cost.noEvents', language)}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 mb-3 lg:grid-cols-4">
            <SummaryCard
              icon={DollarSign}
              label={`${t('cost.stepCost', language)} (${costWindow})`}
              value={fmtUsd(stepUsd)}
              sub={listValueUsd > 0 ? `${t('cost.listValue', language)} ${fmtUsd(listValueUsd)} · ${t('cost.invoiceUnknown', language)}` : t('cost.invoiceUnknown', language)}
              tone="gold"
            />
            <SummaryCard
              icon={Zap}
              label={t('cost.requests', language)}
              value={fmt(data.totalReqs)}
              sub={`${providers.length} ${t('cost.providers', language)}`}
              tone="cyan"
            />
            <SummaryCard
              icon={Server}
              label={t('cost.tokens', language)}
              value={fmt(totalTokens)}
              sub={`${fmt(data.totalInput)} in / ${fmt(data.totalOutput)} out`}
              tone="green"
            />
            <SummaryCard
              icon={CheckCircle2}
              label={t('cost.cacheHit', language)}
              value={cacheHit == null ? '—' : `${cacheHit.toFixed(1)}%`}
              sub="ledger-measured"
              tone="cyan"
            />
          </div>

          {providers.length > 0 && (
            <div className="mb-3 rounded-lg border border-olympus-gold/15 bg-olympus-card p-3">
              <div className="mb-2 flex items-center gap-2">
                <Server size={12} className="text-olympus-gold" />
                <span className="text-[10px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('cost.ledgerProviders', language)}</span>
              </div>
              <div className="space-y-1">
                {[...providers].sort((a, b) => Number(pinnedProviders.includes(b.id)) - Number(pinnedProviders.includes(a.id))).map((p) => (
                  <div key={p.id} className="flex items-center gap-2 text-[9.5px] font-mono" data-provider-row={p.id}>
                    <button type="button" onClick={() => toggleProviderPin(p.id)} aria-pressed={pinnedProviders.includes(p.id)} aria-label={(pinnedProviders.includes(p.id) ? 'Unpin ' : 'Pin ') + p.id} data-pin-provider={p.id} className={cn('shrink-0 rounded p-0.5', pinnedProviders.includes(p.id) ? 'text-olympus-gold' : 'text-olympus-text-dim hover:text-olympus-gold')}>
                      <Pin size={10} />
                    </button>
                    <span className="truncate text-olympus-text flex-1">{p.id}</span>
                    {PROVIDER_LINKS[p.id] && (
                      <a href={PROVIDER_LINKS[p.id]} target="_blank" rel="noreferrer noopener" aria-label={`Open ${p.id} dashboard`} data-provider-link={p.id} className="shrink-0 rounded p-0.5 text-olympus-text-dim hover:text-olympus-gold"><ExternalLink size={10} /></a>
                    )}
                    <span className="text-olympus-cyan tabular-nums">{p.requests} req</span>
                    <span className="text-olympus-text-dim tabular-nums">{fmt(p.input + p.output)} tok</span>
                    <span className="text-olympus-gold tabular-nums">{fmtUsd(p.stepUsd)} step</span>
                    <span className="text-olympus-text-dim tabular-nums">{fmtUsd(p.listUsd)} list</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {hasData && hourlyHasActivity && (
            <div className="mb-3 grid gap-2 lg:grid-cols-[1.4fr_1fr]">
              <div className="rounded-lg border border-olympus-gold/15 bg-olympus-card p-3" data-cost-chart>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <BarChart3 size={12} className="text-olympus-cyan" />
                  <span className="text-[10px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('cost.usage', language)} · {costWindow}</span>
                  <div className="flex items-center gap-0.5 rounded border border-olympus-gold/15 p-0.5" role="group" aria-label="Chart style">
                    {(['bars', 'area', 'line'] as const).map((m) => (
                      <button key={m} type="button" onClick={() => setChartMode(m)} aria-pressed={chartMode === m} data-chart-mode={m}
                        className={cn('rounded px-1.5 py-0.5 text-[8px] font-mono', chartMode === m ? 'bg-olympus-cyan/15 text-olympus-cyan' : 'text-olympus-text-dim hover:text-olympus-text')}>{m}</button>
                    ))}
                  </div>
                  <span className="ml-auto text-[8px] font-mono text-olympus-text-dim">
                    {fmt(hourly.reduce((n, h) => n + h.input + h.output, 0))} tokens · {hourly.reduce((n, h) => n + h.requests, 0)} step(s)
                  </span>
                </div>
                {(() => {
                  const max = Math.max(1, ...hourly.map((h) => h.input + h.output));
                  const pts = hourly.map((h, i) => {
                    const total = h.input + h.output;
                    const x = hourly.length > 1 ? (i / (hourly.length - 1)) * 100 : 50;
                    const y = 100 - Math.max(total > 0 ? 3 : 1, Math.round((total / max) * 100));
                    return { x, y, h, total };
                  });
                  if (chartMode === 'bars') {
                    return (
                      <div className="flex h-16 items-end gap-0.5" role="img" aria-label="Token usage over time (bars)">
                        {hourly.map((h) => {
                          const total = h.input + h.output;
                          const pct = Math.max(total > 0 ? 3 : 1, Math.round((total / max) * 100));
                          return (
                            <div key={h.ts} className={cn('flex-1 rounded-t-sm transition-all duration-300', total > 0 ? 'bg-olympus-cyan/60 hover:bg-olympus-cyan' : 'bg-olympus-gold/10')}
                              style={{ height: `${pct}%` }} data-tip={`${new Date(h.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${h.input} in / ${h.output} out · ${h.requests} req`} />
                          );
                        })}
                      </div>
                    );
                  }
                  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
                  const area = `${line} L100,100 L0,100 Z`;
                  return (
                    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-16 w-full" role="img" aria-label={`Token usage over time (${chartMode})`}>
                      {chartMode === 'area' && <path d={area} fill="currentColor" className="text-olympus-cyan/20" />}
                      <path d={line} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" className="text-olympus-cyan" />
                      {pts.map((p) => <circle key={p.h.ts} cx={p.x} cy={p.y} r="1.4" className={p.total > 0 ? 'fill-olympus-cyan' : 'fill-olympus-gold/30'}><title>{`${p.h.input + p.h.output} tokens · ${p.h.requests} req`}</title></circle>)}
                    </svg>
                  );
                })()}
              </div>
              <div className="rounded-lg border border-olympus-gold/15 bg-olympus-card p-3 text-[8.5px] font-mono leading-relaxed text-olympus-text-dim" data-cost-explanations>
                <div className="mb-1 text-[10px] uppercase tracking-wide text-olympus-gold">How to read this</div>
                <p><span className="text-olympus-text">Step cost</span> — what the ledger actually charged per request (real usage).</p>
                <p><span className="text-olympus-text">List value</span> — what the same tokens would cost at the provider's list price; useful to compare lanes.</p>
                <p><span className="text-olympus-text">Invoice unknown</span> — OLYMPUS never guesses your invoice; it shows measured steps and list value, not a bill.</p>
                <p><span className="text-olympus-text">Chart</span> — switch bars/area/line to see token volume; hover a bar for exact in/out and requests.</p>
                <p><span className="text-olympus-text">Free endpoints</span> — off by default; opt in above to see the exact model, tokens/s and training warning.</p>
              </div>
            </div>
          )}

          <div className="mb-3 rounded-lg border border-olympus-gold/15 bg-olympus-card p-3" data-cost-telemetry>
            <div className="flex flex-wrap items-center gap-2">
              <Gauge size={12} className="text-olympus-cyan" />
              <span className="text-[10px] font-mono uppercase tracking-wide text-olympus-text-dim">Telemetry averages (opt-in, local only)</span>
              <button type="button" onClick={toggleTelemetry} aria-pressed={telemetry} data-telemetry-toggle
                className={cn('ml-auto rounded border px-2 py-0.5 text-[9px] font-mono', telemetry ? 'border-olympus-green/40 bg-olympus-green/10 text-olympus-green' : 'border-olympus-gold/20 text-olympus-text-dim hover:text-olympus-gold')}>
                {telemetry ? 'on — local averages' : 'off'}
              </button>
            </div>
            <p className="mt-1 text-[8.5px] font-mono leading-relaxed text-olympus-text-dim">
              Off by default. When on, OLYMPUS computes averages from your own ledger on this machine (average cost and tokens per request, average tokens per provider). Nothing is uploaded.
            </p>
            {telemetry && data.totalReqs > 0 && (
              <div className="mt-2 grid grid-cols-2 gap-2 text-[9px] font-mono sm:grid-cols-4">
                <div className="rounded border border-olympus-gold/10 bg-olympus-bg/30 p-1.5"><div className="text-olympus-text-dim">avg step / req</div><div className="text-olympus-gold tabular-nums">{fmtUsd(stepUsd / data.totalReqs)}</div></div>
                <div className="rounded border border-olympus-gold/10 bg-olympus-bg/30 p-1.5"><div className="text-olympus-text-dim">avg tokens / req</div><div className="text-olympus-cyan tabular-nums">{fmt(Math.round(totalTokens / data.totalReqs))}</div></div>
                <div className="rounded border border-olympus-gold/10 bg-olympus-bg/30 p-1.5"><div className="text-olympus-text-dim">avg in / out</div><div className="text-olympus-text tabular-nums">{fmt(Math.round(data.totalInput / data.totalReqs))} / {fmt(Math.round(data.totalOutput / data.totalReqs))}</div></div>
                <div className="rounded border border-olympus-gold/10 bg-olympus-bg/30 p-1.5"><div className="text-olympus-text-dim">providers</div><div className="text-olympus-text tabular-nums">{providers.length}</div></div>
              </div>
            )}
          </div>

          {data.recent && data.recent.length > 0 && (
            <div className="rounded-lg border border-olympus-gold/15 bg-olympus-card p-3">
              <div className="mb-1.5 flex items-center gap-2">
                <Activity size={11} className="text-olympus-gold" />
                <span className="text-[10px] font-mono uppercase tracking-wide text-olympus-text-dim">{t('cost.recentRequests', language)}</span>
                <span className="ml-auto text-[8px] font-mono text-olympus-text-dim">last {data.recent.length}</span>
              </div>
              <div className="space-y-0.5">
                {data.recent.map((r, i) => (
                  <div key={`${r.ts}-${i}`} className="flex items-center gap-2 text-[8.5px] font-mono">
                    <span className="shrink-0 text-olympus-text-dim">{new Date(r.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    <span className="min-w-0 flex-1 truncate text-olympus-text">{r.provider ? `${r.provider} · ` : ''}{r.model.replace(/^[^/]+\//, '')}</span>
                    <span className="shrink-0 text-olympus-cyan">{fmt(r.input)}/{fmt(r.output)}</span>
                    <span className="shrink-0 text-olympus-text-dim">{fmtUsd(r.stepUsd)} step · {fmtUsd(r.listUsd)} list</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SummaryCard({ icon: Icon, label, value, sub, tone }: { icon: any; label: string; value: string; sub?: string; tone: 'gold' | 'cyan' | 'green' }) {
  const toneMap = {
    gold: 'text-olympus-gold bg-olympus-gold/10 ring-olympus-gold/20',
    cyan: 'text-olympus-cyan bg-olympus-cyan/10 ring-olympus-cyan/20',
    green: 'text-olympus-green bg-olympus-green/10 ring-olympus-green/20',
  } as const;
  return (
    <div className={cn('rounded-lg p-2.5 border border-olympus-gold/10 ring-1', toneMap[tone])}>
      <div className="mb-1 flex items-center justify-between">
        <Icon size={12} />
      </div>
      <div className="text-base font-bold font-mono tabular-nums">{value}</div>
      <div className="mt-0.5 text-[9px] text-olympus-text-dim">{label}</div>
      {sub && <div className="mt-0.5 text-[8px] text-olympus-text-dim">{sub}</div>}
    </div>
  );
}
