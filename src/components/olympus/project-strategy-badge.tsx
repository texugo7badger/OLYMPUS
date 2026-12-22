/**
 * project-strategy-badge.tsx — v0.1.30.
 *
 * The user must never be blind about the model a project/hop is spending.
 * This compact badge reads the EFFECTIVE project strategy (global or project
 * override) and shows the active god's model + the tier colour.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useEffect, useState } from 'react';
import { subscribeStrategyLive } from '@/lib/strategy-live';

export function shortModel(model: string | null | undefined): string {
  return String(model || '').replace(/^opencode-go\//, '').replace(/^opencode\//, '') || '—';
}

function tierOf(strategy: string | null | undefined): { label: string; cls: string; dot: string } {
  const s = String(strategy || '');
  if (s.includes('eco')) return { label: 'Eco', cls: 'text-olympus-green ring-olympus-green/30 bg-olympus-green/10', dot: 'bg-olympus-green' };
  if (s.includes('ultra') || s.includes('max-quality')) return { label: 'Ultra', cls: 'text-olympus-red ring-olympus-red/30 bg-olympus-red/10', dot: 'bg-olympus-red' };
  if (s.includes('quality')) return { label: 'Quality', cls: 'text-olympus-amber-soft ring-olympus-amber-soft/30 bg-olympus-amber-soft/10', dot: 'bg-olympus-amber-soft' };
  if (s.includes('budget')) return { label: 'Budget', cls: 'text-olympus-cyan ring-olympus-cyan/30 bg-olympus-cyan/10', dot: 'bg-olympus-cyan' };
  if (s.includes('balanced') || s.includes('moderate')) return { label: 'Moderate', cls: 'text-olympus-blue ring-olympus-blue/30 bg-olympus-blue/10', dot: 'bg-olympus-blue' };
  if (s === 'local') return { label: 'Local', cls: 'text-olympus-purple ring-olympus-purple/30 bg-olympus-purple/10', dot: 'bg-olympus-purple' };
  return { label: s || 'Strategy', cls: 'text-olympus-text-dim ring-olympus-gold/20 bg-olympus-card/60', dot: 'bg-olympus-text-dim' };
}

export default function ProjectStrategyBadge({
  projectSlug,
  god = 'apollo',
  className = '',
}: {
  projectSlug: string | null;
  god?: string;
  className?: string;
}) {
  const [data, setData] = useState<{ strategy?: string; models?: Record<string, string>; displayModels?: Record<string, string>; scoped?: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => {
      const url = projectSlug ? `/api/olympus/strategy?project=${encodeURIComponent(projectSlug)}` : '/api/olympus/strategy';
      fetch(url, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => { if (live && d?.ok) setData(d); })
        .catch(() => { /* the badge hides */ });
    };
    load();
    const iv = setInterval(() => { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') load(); }, 15000);
    const onStrategy = () => load();
    // Local event name kept for existing listeners; subscribeStrategyLive also
    // covers BroadcastChannel + storage across windows/terminals.
    window.addEventListener('olympus:strategy-changed', onStrategy);
    const unsubscribe = subscribeStrategyLive(onStrategy);
    return () => { live = false; clearInterval(iv); window.removeEventListener('olympus:strategy-changed', onStrategy); unsubscribe(); };
  }, [projectSlug]);
  if (!data?.strategy) return null;
  const tier = tierOf(data.strategy);
  const display = data.displayModels || data.models || {};
  const model = shortModel(display[god] ?? display.apollo ?? data.models?.[god]);
  const all = Object.entries(display).map(([g, m]) => `${g}: ${shortModel(m)}`).join('\n');
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[8px] font-mono ring-1 ${tier.cls} ${className}`}
      data-model-live={model}
      data-tip={`Live model · ${data.strategy}${data.scoped ? ' (project override)' : ' (global)'}\n${all}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${tier.dot}`} />
      {tier.label}
      <span className="opacity-60">·</span>
      <span className="whitespace-nowrap">{god} {model}</span>
    </span>
  );
}
