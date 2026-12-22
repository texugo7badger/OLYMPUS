/**
 * campaign-lock.ts — v0.2.1 (v0.2.11 pause gate): mutable settings lock while
 * execution is active.
 *
 * Presets, strategies, Free routing and other mutable routing choices are
 * locked while a campaign is walking (verdict RUNNING) OR a terminal turn is
 * active (verdict PLANNING). Pausing/parking the execution lifts the lock;
 * the server (strategy-gate.ts) still refuses changes while active as a
 * second line of defense (no client-only bypass).
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useEffect, useState } from 'react';

export interface CampaignLockState {
  locked: boolean;
  verdict: string | null;
  reason: string | null;
}

export function useCampaignLock(active = true, intervalMs = 5000): CampaignLockState {
  const [state, setState] = useState<CampaignLockState>({ locked: false, verdict: null, reason: null });
  useEffect(() => {
    if (!active) return;
    let live = true;
    const check = async () => {
      try {
        const r = await fetch('/api/olympus/run-state', { cache: 'no-store' });
        const d = await r.json().catch(() => null);
        if (!live || !d) return;
        const verdict = String(d.verdict || '');
        const planning = verdict === 'PLANNING' || Boolean(d?.chatTurn);
        const running = verdict === 'RUNNING' || d?.campaign?.state === 'running';
        const locked = running || planning;
        setState({
          locked,
          verdict: verdict || null,
          reason: running
            ? 'Campaign running — pause the campaign to change this setting'
            : planning
              ? 'Terminal turn active — wait until execution is paused to change this setting'
              : null,
        });
      } catch { /* keep last known state */ }
    };
    void check();
    const iv = setInterval(() => { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') void check(); }, intervalMs);
    return () => { live = false; clearInterval(iv); };
  }, [active, intervalMs]);
  return state;
}
