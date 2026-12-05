'use client';

/**
 * active-strategy.ts — v0.1.24: ONE active strategy for every client surface.
 *
 * The server's `~/.olympus/strategy.json` is the record (strategy-state.ts).
 * This hook reads it through `/api/olympus/strategy` and exposes the same
 * human label everywhere — Settings, Cost, the statusbar chip and the Apollo
 * interview — so no menu can show a different strategy from another.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { useEffect, useState } from 'react';
import { strategyEntries } from './model-strategies';

/** Human label for a strategy id ('go-balanced' → 'GO Balanced'). */
export function strategyLabel(id: string | null | undefined): string {
  if (!id) return '—';
  return strategyEntries().find((s) => s.id === id)?.label ?? id;
}

export interface ActiveStrategy {
  id: string | null;
  label: string;
  appliedAt: string | null;
}

/**
 * Subscribe to the ONE active strategy. Re-reads on mount and whenever a
 * surface dispatches `olympus:strategy-changed` after an apply.
 */
export function useActiveStrategy(): ActiveStrategy {
  const [state, setState] = useState<ActiveStrategy>({ id: null, label: '—', appliedAt: null });

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      fetch('/api/olympus/strategy', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (cancelled || !d?.ok || !d?.strategy) return;
          setState((prev) => prev.id === d.strategy
            ? prev
            : { id: d.strategy, label: strategyLabel(d.strategy), appliedAt: d.appliedAt ?? null });
        })
        .catch(() => { /* the chip keeps its last good label */ });
    };
    load();
    const onChange = () => load();
    window.addEventListener('olympus:strategy-changed', onChange);
    return () => {
      cancelled = true;
      window.removeEventListener('olympus:strategy-changed', onChange);
    };
  }, []);

  return state;
}
