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
import { policyModeFor } from './policy-modes';
import { useOlympus } from './olympus-store';
import { subscribeStrategyLive } from './strategy-live';

/** Human label for a strategy id ('go-balanced' → 'MODERATE', 'go-ultra' → 'BURN'). */
export function strategyLabel(id: string | null | undefined): string {
  if (!id) return '—';
  const mode = policyModeFor(id);
  if (mode) return mode.label;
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
  // v0.1.26 — the chip follows the ACTIVE PROJECT's strategy, not the global
  // record another tab may have changed.
  const projectSlug = useOlympus((s) => s.activeProject?.slug ?? null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      const qs = projectSlug ? `?project=${encodeURIComponent(projectSlug)}` : '';
      fetch(`/api/olympus/strategy${qs}`, { cache: 'no-store' })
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
    const unsubscribe = subscribeStrategyLive(() => load());
    const iv = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') load();
    }, 15_000);
    return () => {
      cancelled = true;
      unsubscribe();
      clearInterval(iv);
    };
  }, [projectSlug]);

  return state;
}
