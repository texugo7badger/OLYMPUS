'use client';

/**
 * budget-broker-panel.tsx — v0.1.47: live Chamber of Limits / Budget Broker
 * card for the Cost surface. Read-only: it renders the tightest configured
 * window, the 15/55/30 phase reserve and the 80% Economy Mode breaker.
 *
 * Every displayed number carries its tag (MEASURED for ledger values, SEED
 * for the protocol reserve/breaker). No cap configured is shown honestly as
 * UNKNOWN, never as $0 or unlimited.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { useEffect, useState } from 'react';
import { AlertTriangle, Gauge, ShieldCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDocVisible } from '@/lib/use-doc-visible';

interface BrokerSnapshot {
  ok: boolean;
  capKnown: boolean;
  blocked: boolean;
  reason: string | null;
  reasons: string[];
  degradation: string;
  strategy: string | null;
  effectiveStrategy: string | null;
  window: '5h' | 'weekly' | 'monthly' | null;
  unit: 'usd' | 'tokens';
  cap: number | null;
  spent: number | null;
  remaining: number | null;
  pctUsed: number | null;
  phase: string;
  reserve: { plan: number; write: number; review: number };
  allocations: { plan: number | null; write: number | null; review: number | null };
  breakerPct: number;
  breakerTripped: boolean;
  economyMode: boolean;
  checkedAt: string;
}

function fmtValue(value: number | null, unit: 'usd' | 'tokens'): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (unit === 'tokens') return `${Math.round(value).toLocaleString('en-US')} tok`;
  return `$${value.toFixed(2)}`;
}

function Tag({ children }: { children: string }) {
  return <span className="rounded border border-olympus-gold/15 px-1 py-px text-[8px] font-mono uppercase tracking-wide text-olympus-text-dim">{children}</span>;
}

export default function BudgetBrokerPanel() {
  const docVisible = useDocVisible();
  const [data, setData] = useState<BrokerSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!docVisible) return;
    let cancelled = false;
    const load = () => {
      fetch('/api/olympus/budget-broker', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`http ${r.status}`))))
        .then((d) => { if (!cancelled) { setData(d as BrokerSnapshot); setError(null); } })
        .catch((e) => { if (!cancelled) setError(String(e?.message || e)); });
    };
    load();
    const iv = setInterval(load, 15_000);
    return () => { cancelled = true; clearInterval(iv); };
  }, [docVisible]);

  if (error && !data) {
    return (
      <div className="mb-3 rounded-lg border border-olympus-gold/15 bg-olympus-card p-3 text-[10px] font-mono text-olympus-text-dim">
        <div className="flex items-center gap-2"><Gauge size={12} className="text-olympus-gold" /><span className="font-semibold text-olympus-gold">Budget Broker</span></div>
        <p className="mt-1">Snapshot unavailable: {error}</p>
      </div>
    );
  }
  if (!data) return null;

  if (!data.capKnown) {
    return (
      <div className="mb-3 rounded-lg border border-olympus-gold/15 bg-olympus-card p-3 text-[10px] font-mono">
        <div className="flex flex-wrap items-center gap-2">
          <Gauge size={12} className="text-olympus-gold" />
          <span className="font-semibold text-olympus-gold">Chamber of Limits · Budget Broker</span>
          <span className="ml-auto rounded border border-olympus-amber-soft/30 px-1.5 py-0.5 text-[8px] text-olympus-amber-soft">no cap configured</span>
          <Tag>UNKNOWN</Tag>
        </div>
        <p className="mt-1 leading-relaxed text-olympus-text-dim">
          Caps are opt-in. Add a budget in Settings or <code className="text-olympus-cyan">cost-caps.json</code> to activate the 15/55/30 reserve and the 80% breaker. No number is invented here.
        </p>
      </div>
    );
  }

  const pct = Math.max(0, Math.min(100, data.pctUsed ?? 0));
  const windowLabel = data.window === 'weekly' ? 'weekly' : data.window === 'monthly' ? 'monthly' : data.window === '5h' ? '5h' : 'window';

  return (
    <div className={cn('mb-3 rounded-lg border bg-olympus-card p-3 font-mono', data.economyMode ? 'border-olympus-amber-soft/40' : 'border-olympus-gold/15')} data-testid="budget-broker-panel">
      <div className="flex flex-wrap items-center gap-2 text-[10px]">
        <Gauge size={12} className={data.economyMode ? 'text-olympus-amber-soft' : 'text-olympus-gold'} />
        <span className="font-semibold text-olympus-gold">Chamber of Limits · Budget Broker</span>
        <span className="rounded border border-olympus-gold/15 px-1.5 py-0.5 text-[8px] text-olympus-text-dim">{windowLabel}</span>
        <Tag>SEED</Tag>
        {data.economyMode ? (
          <span className="ml-auto inline-flex items-center gap-1 rounded border border-olympus-amber-soft/40 bg-olympus-amber-soft/10 px-1.5 py-0.5 text-[8px] text-olympus-amber-soft">
            <AlertTriangle size={9} /> Economy Mode
          </span>
        ) : (
          <span className="ml-auto inline-flex items-center gap-1 rounded border border-olympus-green/30 px-1.5 py-0.5 text-[8px] text-olympus-green">
            <ShieldCheck size={9} /> inside reserve
          </span>
        )}
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2 text-[10px]">
        <div className="rounded border border-olympus-gold/10 bg-olympus-bg/40 px-2 py-1.5">
          <div className="text-[8px] text-olympus-text-dim">spent / cap</div>
          <div className="tabular-nums text-olympus-text">{fmtValue(data.spent, data.unit)} <span className="text-olympus-text-dim">/ {fmtValue(data.cap, data.unit)}</span></div>
          <Tag>MEASURED</Tag>
        </div>
        <div className="rounded border border-olympus-gold/10 bg-olympus-bg/40 px-2 py-1.5">
          <div className="text-[8px] text-olympus-text-dim">remaining</div>
          <div className="tabular-nums text-olympus-text">{fmtValue(data.remaining, data.unit)}</div>
          <Tag>MEASURED</Tag>
        </div>
        <div className="rounded border border-olympus-gold/10 bg-olympus-bg/40 px-2 py-1.5">
          <div className="text-[8px] text-olympus-text-dim">used</div>
          <div className="tabular-nums text-olympus-text">{data.pctUsed === null ? '—' : `${data.pctUsed.toFixed(1)}%`}</div>
          <Tag>MEASURED</Tag>
        </div>
      </div>

      <div className="mt-2">
        <div className="relative h-1.5 overflow-hidden rounded-full bg-olympus-bg">
          <div className={cn('h-full rounded-full', data.economyMode ? 'bg-olympus-amber-soft' : 'bg-olympus-gold')} style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-1 flex items-center justify-between text-[8px] text-olympus-text-dim">
          <span>review reserve protected: 30% of cap <Tag>SEED</Tag></span>
          <span>breaker {data.breakerPct}% <Tag>SEED</Tag></span>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2 text-[9px]">
        {(['plan', 'write', 'review'] as const).map((phase) => (
          <div key={phase} className="rounded border border-olympus-gold/10 px-2 py-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-olympus-text-dim">{phase}</span>
              <span className="text-olympus-text-dim">{Math.round(data.reserve[phase] * 100)}% <Tag>SEED</Tag></span>
            </div>
            <div className="tabular-nums text-olympus-text">{fmtValue(data.allocations[phase], data.unit)}</div>
          </div>
        ))}
      </div>

      {data.economyMode && (
        <p className="mt-2 flex items-start gap-1.5 text-[9px] leading-relaxed text-olympus-amber-soft">
          <AlertTriangle size={10} className="mt-0.5 shrink-0" />
          <span>{data.breakerTripped ? `Breaker at ${data.breakerPct}% tripped` : 'Economy Mode is active'} — non-eco strategies degrade to eco; the review reserve stays protected.</span>
        </p>
      )}
      {data.blocked && data.reason && (
        <p className="mt-1 text-[9px] text-olympus-amber-soft">blocked: {data.reason}</p>
      )}
    </div>
  );
}
