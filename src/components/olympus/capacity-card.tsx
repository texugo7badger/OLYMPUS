/**
 * capacity-card.tsx — v0.1.32.
 *
 * The definitive "how many projects now?" line, visible in the Parthenon
 * without opening Settings. It shows the number and the two binding reasons
 * (RAM and cost); the detail expands in place. Polls only while visible.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ChevronDown, Gauge } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDocVisible } from '@/lib/use-doc-visible';
import { useLanguage, t } from '@/lib/i18n';

interface Advice {
  walks: number;
  active: number;
  background: number;
  previews: number;
  binding: 'ram' | 'cost' | 'policy' | 'blocked';
  blocked: boolean;
  mode?: 'auto' | 'manual';
  quotaBlocks?: boolean;
  ramBlocked?: boolean;
  quotaWarning?: string | null;
  ram: { availableMb: number; walkMb: number; previewMb: number; floorMb: number; slots: number };
  cost: { monthlyPct: number | null; hardPct: number; dailyToHardUsd: number | null; slots: number };
}

export default function CapacityCard({ active = true }: { active?: boolean }) {
  const language = useLanguage();
  const docVisible = useDocVisible();
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [open, setOpen] = useState(false);
  const [offBusy, setOffBusy] = useState(false);
  const [modeBusy, setModeBusy] = useState(false);

  useEffect(() => {
    // The Parthenon is visible even when another pane owns the keyboard; the
    // capacity line must not disappear with it. Only a hidden document pauses.
    if (!docVisible) return;
    let live = true;
    const load = async () => {
      try {
        const r = await fetch('/api/olympus/resources', { cache: 'no-store' });
        const d = await r.json();
        if (live && d?.capacity) setAdvice(d.capacity);
      } catch { /* the card hides */ }
    };
    void load();
    const iv = setInterval(() => { void load(); }, 30_000);
    return () => { live = false; clearInterval(iv); };
  }, [docVisible]);

  if (!advice) return null;
  const disableGuard = async () => {
    setOffBusy(true);
    try {
      const r = await fetch('/api/olympus/spend-guard', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'config', patch: { enabled: false } }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setAdvice((a) => (a ? { ...a, blocked: false, binding: 'policy' as const } : a));
      toast.success('Spend guard off — Eco stays');
    } catch (e: any) {
      toast.error(e?.message || 'could not disable the guard');
    } finally {
      setOffBusy(false);
    }
  };

  const tone = advice.walks === 0 || advice.ramBlocked
    ? 'border-olympus-red/30 bg-olympus-red/5 text-olympus-red'
    : advice.quotaWarning
      ? 'border-olympus-amber-soft/30 bg-olympus-amber-soft/5 text-olympus-amber-soft'
      : 'border-olympus-green/25 bg-olympus-green/5 text-olympus-green';
  const enableManual = async () => {
    setModeBusy(true);
    try {
      const r = await fetch('/api/olympus/multi-project', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'manual' }),
      });
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setAdvice((a) => (a ? { ...a, mode: 'manual', walks: Math.max(a.walks, a.ram.slots), blocked: false, binding: 'policy' } : a));
      toast.success('Multi-project mode on — local capacity unlocked');
    } catch (e: any) {
      toast.error(e?.message || 'could not enable multi-project mode');
    } finally { setModeBusy(false); }
  };
  const freeGb = (advice.ram.availableMb / 1024).toFixed(1);
  const walkGb = (advice.ram.walkMb / 1024).toFixed(1);
  const daily = advice.cost.dailyToHardUsd == null ? '—' : `$${advice.cost.dailyToHardUsd.toFixed(2)}`;
  const pct = advice.cost.monthlyPct == null ? '—' : String(advice.cost.monthlyPct);

  return (
    <div className={cn('mt-1.5 rounded-lg border px-2 py-1.5', tone)}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 text-left"
      >
        <Gauge size={11} className="shrink-0" />
        <span className="text-[9px] font-semibold">{t('capacity.title', language)}</span>
        <span className="ml-auto rounded bg-olympus-bg/60 px-1.5 py-0.5 text-[8px] font-mono">
          {t('capacity.projects', language, { n: advice.walks })}
        </span>
        <span className="rounded bg-olympus-bg/60 px-1 py-0.5 text-[7px] font-mono uppercase">
          {advice.mode ?? 'auto'}
        </span>
        <ChevronDown size={10} className={cn('shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      <p className="mt-0.5 text-[8px] font-mono text-olympus-text-dim">
        {t('capacity.free', language, { free: freeGb, walk: walkGb, daily })}
      </p>
      {open && (
        <div className="mt-1 space-y-0.5 border-t border-current/10 pt-1 text-[8px] font-mono leading-relaxed text-olympus-text-dim">
          {advice.ramBlocked ? (
            <p className="text-olympus-red">No new project — free RAM is below the {(advice.ram.floorMb / 1024).toFixed(1)} GB floor.</p>
          ) : (
            <>
              <p>{t('capacity.ram', language, { slots: advice.ram.slots, floor: (advice.ram.floorMb / 1024).toFixed(1) })}</p>
              <p>{t('capacity.cost', language, { slots: advice.cost.slots, pct, hard: advice.cost.hardPct })}</p>
            </>
          )}
          {(advice.mode ?? 'auto') === 'auto' ? (
            <p>{t('capacity.policy', language, { preview: (advice.ram.previewMb / 1024).toFixed(1) })}</p>
          ) : (
            <p>Manual: up to {advice.walks} walks · {advice.previews} previews · quota is advisory.</p>
          )}
          {advice.quotaWarning && <p className="text-olympus-amber-soft">{advice.quotaWarning}</p>}
          {(advice.mode ?? 'auto') === 'auto' && (
            <button
              type="button"
              onClick={() => void enableManual()}
              disabled={modeBusy}
              className="mt-1 rounded border border-olympus-cyan/40 bg-olympus-cyan/10 px-1.5 py-0.5 text-[8px] text-olympus-cyan hover:bg-olympus-cyan/20 disabled:opacity-50"
            >
              {modeBusy ? '…' : 'Enable multi-project mode'}
            </button>
          )}
          {advice.blocked && advice.quotaBlocks && (
            <button
              type="button"
              onClick={() => void disableGuard()}
              disabled={offBusy}
              className="mt-1 rounded border border-olympus-amber-soft/40 bg-olympus-amber-soft/10 px-1.5 py-0.5 text-[8px] text-olympus-amber-soft hover:bg-olympus-amber-soft/20 disabled:opacity-50"
            >
              {offBusy ? '…' : 'Turn guard off (keep Eco)'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
