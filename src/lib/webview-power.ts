/**
 * webview-power.ts — v0.2.5: intelligent power policy for the OLYMPUS browser
 * and live previews (webviews/iframes).
 *
 * Two user-selectable modes:
 *   - dynamic (default): only a surface that is actually open on screen stays
 *     live (unthrottled, 60 FPS target). Hidden browser tabs and off-screen /
 *     minimized previews are suspended and their guest renderer is destroyed,
 *     freeing RAM and CPU for the visible surface.
 *   - all-live: every mounted tab/preview stays live and unthrottled, even
 *     when hidden (uses more RAM/CPU; useful on a workstation).
 *
 * Persisted in localStorage (`olympus:webview-power`) and mirrored on
 * `<html data-webview-power="dynamic|all-live">`.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

import { useEffect, useState, type RefObject } from 'react';

export type WebviewPowerMode = 'dynamic' | 'all-live';

export const WEBVIEW_POWER_KEY = 'olympus:webview-power';
export const WEBVIEW_POWER_EVENT = 'olympus:webview-power';

export function normalizeWebviewPowerMode(value: unknown): WebviewPowerMode {
  return value === 'all-live' ? 'all-live' : 'dynamic';
}

export function getWebviewPowerMode(): WebviewPowerMode {
  try { return normalizeWebviewPowerMode(localStorage.getItem(WEBVIEW_POWER_KEY)); } catch { return 'dynamic'; }
}

export function applyWebviewPowerMode(mode: WebviewPowerMode): void {
  try { document.documentElement.dataset.webviewPower = normalizeWebviewPowerMode(mode); } catch { /* non-DOM */ }
}

export function setWebviewPowerMode(mode: WebviewPowerMode): void {
  const next = normalizeWebviewPowerMode(mode);
  try { localStorage.setItem(WEBVIEW_POWER_KEY, next); } catch { /* private */ }
  applyWebviewPowerMode(next);
  try { window.dispatchEvent(new CustomEvent(WEBVIEW_POWER_EVENT, { detail: { mode: next } })); } catch { /* non-DOM */ }
}

export function bootWebviewPowerMode(): void {
  try { applyWebviewPowerMode(getWebviewPowerMode()); } catch { /* private */ }
}

export function useWebviewPowerMode(): WebviewPowerMode {
  const [mode, setMode] = useState<WebviewPowerMode>('dynamic');
  useEffect(() => {
    const read = () => setMode(getWebviewPowerMode());
    read();
    window.addEventListener(WEBVIEW_POWER_EVENT, read);
    window.addEventListener('storage', read);
    return () => {
      window.removeEventListener(WEBVIEW_POWER_EVENT, read);
      window.removeEventListener('storage', read);
    };
  }, []);
  return mode;
}

/**
 * Pure decision used by BrowserBox and the preview surface.
 * `onScreen` = document visible AND the surface intersects the viewport.
 */
export function webviewPowerDecision(mode: WebviewPowerMode, onScreen: boolean): {
  live: boolean;
  mount: boolean;
  backgroundThrottling: boolean;
} {
  if (normalizeWebviewPowerMode(mode) === 'all-live') {
    return { live: true, mount: true, backgroundThrottling: false };
  }
  return { live: Boolean(onScreen), mount: Boolean(onScreen), backgroundThrottling: !onScreen };
}

/**
 * Tracks whether an element is on screen (IntersectionObserver + document
 * visibility). Defaults to true so SSR/first paint never flashes a suspended
 * placeholder before the observer reports.
 */
export function useOnScreen<T extends Element>(ref: RefObject<T | null>, enabled = true): boolean {
  const [onScreen, setOnScreen] = useState(true);
  useEffect(() => {
    if (!enabled) { setOnScreen(true); return; }
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') { setOnScreen(true); return; }
    const io = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry) setOnScreen(entry.isIntersecting && entry.intersectionRatio > 0);
    }, { threshold: [0, 0.01, 0.25] });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, enabled]);
  return onScreen;
}
