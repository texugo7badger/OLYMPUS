/**
 * routing-mode-switch.tsx — v0.2.13: the shared ECO / MODERATE / BURN
 * switcher from Apollo Global, reused by the single-project terminals so every
 * terminal shows the same routing controls and reads the same live strategy.
 *
 * It applies the mode with the same pause gate as Settings, persists the
 * matching preset, opens the explicit BURN confirmation dialog and propagates
 * the change to every open surface.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { Flame, Loader2, Shield, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/lib/i18n';
import { notifyStrategyLive, subscribeStrategyLive } from '@/lib/strategy-live';
import BurnConfirmDialog from './burn-confirm-dialog';

export type RoutingMode = 'eco' | 'moderate' | 'burn';
const MODE_OPTIONS: Array<{ id: RoutingMode; label: string; icon: typeof Zap }> = [
  { id: 'eco', label: 'ECO', icon: Zap },
  { id: 'moderate', label: 'MODERATE', icon: Shield },
  { id: 'burn', label: 'BURN', icon: Flame },
];

export default function RoutingModeSwitch({
  active = true,
  className,
}: {
  active?: boolean;
  className?: string;
}) {
  const language = useLanguage();
  const pt = language === 'pt-BR';
  const [mode, setMode] = useState<RoutingMode>('eco');
  const [modeGate, setModeGate] = useState<{ allowed: boolean; reason?: string | null } | null>(null);
  const [modeBusy, setModeBusy] = useState<RoutingMode | null>(null);
  const [burnOpen, setBurnOpen] = useState(false);

  const loadMode = useCallback(async () => {
    try {
      const r = await fetch('/api/olympus/strategy', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      const d = await r.json().catch(() => null);
      if (d?.ok) {
        const next: RoutingMode = d.mode === 'burn' ? 'burn' : d.mode === 'moderate' || d.mode === 'balanced' ? 'moderate' : 'eco';
        setMode(next);
        setModeGate(d.gate ? { allowed: Boolean(d.gate.allowed), reason: d.gate.reason ?? null } : null);
      }
    } catch { /* keep the current mode */ }
  }, []);

  const applyMode = useCallback(async (target: RoutingMode, burnConfirmed = false) => {
    if (target === 'burn' && !burnConfirmed) { setBurnOpen(true); return; }
    if (modeGate && !modeGate.allowed) {
      toast.error(modeGate.reason || 'Execution is active — pause it to change ECO/MODERATE/BURN');
      return;
    }
    setModeBusy(target);
    try {
      const r = await fetch('/api/olympus/strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: target, ...(target === 'burn' ? { burnConfirm: true } : {}) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      const presetId = target === 'moderate' ? 'balanced' : target;
      await fetch('/api/olympus/presets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set-active', id: presetId }),
      }).catch(() => null);
      setMode(target);
      notifyStrategyLive({ strategy: d.strategy, revision: d.revision });
      toast.success(`${pt ? 'Modo de roteamento' : 'Routing mode'}: ${target === 'moderate' ? 'MODERATE' : target.toUpperCase()}`);
      void loadMode();
    } catch (e: any) {
      toast.error(e?.message || 'Could not change routing mode');
    } finally { setModeBusy(null); }
  }, [modeGate, loadMode, pt]);

  useEffect(() => {
    if (!active) return;
    void loadMode();
    const iv = setInterval(() => { if (!document.hidden) void loadMode(); }, 15_000);
    const unsubscribe = subscribeStrategyLive(() => { void loadMode(); });
    return () => { clearInterval(iv); unsubscribe(); };
  }, [active, loadMode]);

  return (
    <>
      <div
        className={cn('flex items-center gap-0.5 rounded-lg border border-olympus-gold/15 bg-olympus-bg/60 p-0.5', className)}
        data-global-mode
        data-routing-mode
        data-global-mode-current={mode}
        data-tip={modeGate && !modeGate.allowed ? modeGate.reason ?? undefined : undefined}
      >
        {MODE_OPTIONS.map(({ id, label, icon: Icon }) => {
          const on = mode === id;
          const busy = modeBusy === id;
          const locked = Boolean(modeGate && !modeGate.allowed);
          return (
            <button
              key={id}
              type="button"
              data-global-mode-option={id}
              data-routing-mode-option={id}
              aria-pressed={on}
              disabled={modeBusy !== null || locked}
              onClick={() => { if (id === 'burn') setBurnOpen(true); else void applyMode(id); }}
              data-tip={locked ? (modeGate?.reason ?? 'Execution active') : label}
              className={cn(
                'flex h-6 items-center gap-1 rounded-md px-1.5 text-[8px] font-mono transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                on ? 'bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30' : 'text-olympus-text-dim hover:text-olympus-text',
              )}
            >
              {busy ? <Loader2 size={9} className="animate-spin" /> : <Icon size={9} />}
              {label}
            </button>
          );
        })}
      </div>
      <BurnConfirmDialog
        open={burnOpen}
        busy={modeBusy === 'burn'}
        onCancel={() => setBurnOpen(false)}
        onConfirm={() => { setBurnOpen(false); void applyMode('burn', true); }}
      />
    </>
  );
}
