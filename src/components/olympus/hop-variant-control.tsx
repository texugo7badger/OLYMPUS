/**
 * HopVariantControl — v0.1.25: the Optimization lever, visible and persisted.
 *
 * `--variant low` is the measured peak-hour lever (the B5 probe: thinking
 * tokens 161→28 on the same prompt). The switch writes the preference the
 * walker reads at the next hop boundary; the artifact/verification path is
 * unchanged. It never touches a hop already in flight.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { Gauge } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage, t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

type Variant = 'standard' | 'low';

export default function HopVariantControl() {
  const language = useLanguage();
  const [variant, setVariant] = useState<Variant>('standard');
  const [env, setEnv] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch('/api/olympus/hop-variant', { cache: 'no-store' });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d?.ok) {
        setVariant(d.preference === 'standard' ? 'standard' : 'low');
        setEnv(typeof d.env === 'string' ? d.env : null);
      }
    } catch { /* offline: keep the standard default */ }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const save = async (next: Variant) => {
    if (busy || next === variant) return;
    setBusy(true);
    try {
      const r = await fetch('/api/olympus/hop-variant', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variant: next }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.ok) throw new Error(d?.error || `HTTP ${r.status}`);
      setVariant(next);
      setEnv(typeof d.env === 'string' ? d.env : null);
      toast.success(t('surface.hopSaved', language));
    } catch (e: any) {
      toast.error(t('surface.hopError', language), { description: e?.message || String(e) });
    } finally { setBusy(false); }
  };

  return (
    <div className="rounded-lg border border-olympus-gold/15 bg-olympus-card p-3">
      <div className="flex items-center gap-2">
        <Gauge size={12} className="text-olympus-gold" />
        <span className="text-[10px] font-mono text-olympus-text uppercase tracking-wide">{t('surface.hopFast', language)}</span>
        <div className="ml-auto flex items-center gap-1">
          {(['standard', 'low'] as const).map((v) => (
            <button
              key={v}
              type="button"
              disabled={busy}
              aria-pressed={variant === v}
              onClick={() => void save(v)}
              className={cn(
                'rounded px-1.5 py-0.5 text-[9px] font-mono transition-colors disabled:opacity-40',
                variant === v
                  ? 'bg-olympus-gold/15 text-olympus-gold ring-1 ring-olympus-gold/30'
                  : 'text-olympus-text-dim hover:text-olympus-gold',
              )}
            >
              {v === 'standard' ? t('surface.hopStandard', language) : t('surface.hopLow', language)}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-[8px] font-mono leading-relaxed text-olympus-text-dim">{t('surface.hopTip', language)}</p>
      {env && (
        <p className="mt-1 text-[8px] font-mono text-olympus-cyan">{t('surface.hopEnv', language)}: {env}</p>
      )}
    </div>
  );
}
