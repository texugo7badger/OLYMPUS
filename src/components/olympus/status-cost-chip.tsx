'use client';

/**
 * status-cost-chip.tsx — v0.1.24: the cost comparison returns to the statusbar.
 *
 * It answers the only honest cost question in one glance: the provider's
 * per-step cost and the public list value, never summed into a fake invoice.
 * The active strategy label comes from the ONE strategy source, so this chip,
 * Settings and Cost can never disagree.
 *
 * Responsive by design: the full label+figures on a wide window, the two
 * figures on a medium one, and the icon alone on a narrow one. The tooltip
 * always carries the full step/list/invoice-unknown ledger.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { useEffect, useState } from 'react';
import { DollarSign } from 'lucide-react';
import { useLanguage, t } from '@/lib/i18n';
import { useOlympus } from '@/lib/olympus-store';
import { useActiveStrategy } from '@/lib/active-strategy';
import { useDocVisible } from '@/lib/use-doc-visible';
import { cn } from '@/lib/utils';

interface CostSummary {
  totalSpendRealUsd?: number;
  totalSpendEstimatedUsd?: number;
  totalReqs?: number;
  window?: { label?: string };
}

function usd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '$0';
  return value < 0.01 ? `$${value.toFixed(4)}` : `$${value.toFixed(2)}`;
}

export default function StatusCostChip({
  compact,
  iconOnly,
}: {
  compact: boolean;
  iconOnly: boolean;
}) {
  const language = useLanguage();
  const docVisible = useDocVisible();
  const setSettingsOpen = useOlympus((s) => s.setSettingsOpen);
  const setLeftPane = useOlympus((s) => s.setLeftPane);
  const strategy = useActiveStrategy();
  const [cost, setCost] = useState<CostSummary | null>(null);

  useEffect(() => {
    if (!docVisible) return;
    let cancelled = false;
    const load = () => {
      fetch('/api/olympus/costs?window=5h', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (!cancelled && d) setCost(d); })
        .catch(() => { /* the last good summary stays */ });
    };
    load();
    const iv = setInterval(load, 30_000);
    return () => { cancelled = true; clearInterval(iv); };
  }, [docVisible]);

  const step = Number(cost?.totalSpendRealUsd) || 0;
  const list = Number(cost?.totalSpendEstimatedUsd) || 0;
  const hasData = (Number(cost?.totalReqs) || 0) > 0;
  const strategyText = strategy.id ? strategy.label : '—';

  const tip = [
    `${t('cost.strategy', language)}: ${strategyText}`,
    `${t('cost.stepCost', language)}: ${usd(step)}`,
    `${t('cost.listValue', language)}: ${usd(list)}`,
    t('cost.invoiceUnknown', language),
  ].join(' · ');

  return (
    <button
      type="button"
      data-testid="status-cost-chip"
      onClick={() => {
        setSettingsOpen(true);
        setLeftPane('provider-settings');
      }}
      aria-label={`${t('cost.title', language)}: ${strategyText} · ${usd(step)} / ${usd(list)}`}
      data-tip={tip}
      className={cn(
        'flex h-5 shrink-0 items-center gap-1 rounded px-1.5 font-mono text-[9px] transition-colors hover:bg-olympus-gold/10',
        hasData ? 'text-olympus-green' : 'text-olympus-text-dim',
      )}
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
    >
      <DollarSign size={11} className={hasData ? 'text-olympus-green' : 'text-olympus-text-dim'} />
      {!iconOnly && (
        <span className="whitespace-nowrap tabular-nums">
          {compact ? (
            <>{usd(step)}<span className="text-olympus-text-dim"> / </span>{usd(list)}</>
          ) : (
            <>
              <span className="text-olympus-gold">{strategyText}</span>
              <span className="text-olympus-text-dim"> · </span>
              {usd(step)}<span className="text-olympus-text-dim"> {t('cost.stepCost', language)} / </span>{usd(list)}<span className="text-olympus-text-dim"> {t('cost.listValue', language)}</span>
            </>
          )}
        </span>
      )}
    </button>
  );
}
