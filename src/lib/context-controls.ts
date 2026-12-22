/**
 * context-controls.ts — v0.2.11: user-facing on/off controls for context
 * windows and limit panels.
 *
 *   - indicator:    show the compact `ctx N%` + speed + handoff strip in
 *                   terminal headers
 *   - autoHandoff:  offer the clean continuation automatically at >=95%
 *   - limits:       show the live limits / free-lanes / budget cards in Cost
 *
 * `limits` only hides the panels — it never disables spend guards, quota
 * gates, or the Cloudflare neuron budget. Persisted in localStorage and
 * broadcast live to every open surface.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useEffect, useState } from 'react';

export interface ContextControls {
  indicator: boolean;
  autoHandoff: boolean;
  limits: boolean;
}

export const CONTEXT_CONTROLS_KEY = 'olympus:context-controls';
export const CONTEXT_CONTROLS_EVENT = 'olympus:context-controls';

export const DEFAULT_CONTEXT_CONTROLS: ContextControls = {
  indicator: true,
  autoHandoff: true,
  limits: true,
};

function normalize(input: unknown): ContextControls {
  const raw = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  return {
    indicator: raw.indicator !== false,
    autoHandoff: raw.autoHandoff !== false,
    limits: raw.limits !== false,
  };
}

export function getContextControls(): ContextControls {
  try {
    const raw = localStorage.getItem(CONTEXT_CONTROLS_KEY);
    return raw ? normalize(JSON.parse(raw)) : { ...DEFAULT_CONTEXT_CONTROLS };
  } catch {
    return { ...DEFAULT_CONTEXT_CONTROLS };
  }
}

export function setContextControls(patch: Partial<ContextControls>): ContextControls {
  const next = normalize({ ...getContextControls(), ...patch });
  try { localStorage.setItem(CONTEXT_CONTROLS_KEY, JSON.stringify(next)); } catch { /* private */ }
  try { window.dispatchEvent(new CustomEvent(CONTEXT_CONTROLS_EVENT, { detail: next })); } catch { /* non-DOM */ }
  return next;
}

export function useContextControls(): [ContextControls, (patch: Partial<ContextControls>) => void] {
  const [controls, setControls] = useState<ContextControls>(() => ({ ...DEFAULT_CONTEXT_CONTROLS }));
  useEffect(() => {
    const read = () => setControls(getContextControls());
    read();
    window.addEventListener(CONTEXT_CONTROLS_EVENT, read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener(CONTEXT_CONTROLS_EVENT, read);
      window.removeEventListener('storage', read);
    };
  }, []);
  const update = (patch: Partial<ContextControls>) => setControls(setContextControls(patch));
  return [controls, update];
}
