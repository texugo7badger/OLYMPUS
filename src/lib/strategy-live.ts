/**
 * strategy-live.ts — v0.2.11: live strategy/free change propagation.
 *
 * One call notifies:
 *   - this window (CustomEvent `olympus:strategy-changed`);
 *   - other tabs/windows of the same app via BroadcastChannel;
 *   - other surfaces via localStorage `storage` event (fallback).
 * Components subscribe with subscribeStrategyLive() and refetch the server
 * record, so Global, project terminals and other terminals agree live.
 *
 * Client-safe (guards missing window/BroadcastChannel).
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
export const STRATEGY_LIVE_EVENT = 'olympus:strategy-changed';
export const STRATEGY_LIVE_STORAGE_KEY = 'olympus:strategy-live';
export const STRATEGY_LIVE_CHANNEL = 'olympus-strategy-live';

export interface StrategyLiveDetail {
  strategy?: string;
  project?: string | null;
  free?: boolean;
  revision?: string | number;
  [key: string]: unknown;
}

function liveDetail(detail: StrategyLiveDetail): StrategyLiveDetail {
  return { ...detail, at: Date.now() };
}

export function notifyStrategyLive(detail: StrategyLiveDetail = {}): void {
  const payload = liveDetail(detail);
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(STRATEGY_LIVE_EVENT, { detail: payload }));
    }
  } catch { /* non-DOM */ }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STRATEGY_LIVE_STORAGE_KEY, JSON.stringify(payload));
    }
  } catch { /* storage blocked */ }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(STRATEGY_LIVE_CHANNEL);
      channel.postMessage(payload);
      channel.close();
    }
  } catch { /* channel unavailable */ }
}

export function subscribeStrategyLive(callback: (detail?: StrategyLiveDetail) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onEvent = (event: Event) => {
    const detail = (event as CustomEvent<StrategyLiveDetail>).detail;
    callback(detail);
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STRATEGY_LIVE_STORAGE_KEY || !event.newValue) return;
    try { callback(JSON.parse(event.newValue) as StrategyLiveDetail); } catch { callback(); }
  };
  let channel: BroadcastChannel | null = null;
  const onMessage = (event: MessageEvent) => callback(event.data as StrategyLiveDetail);
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(STRATEGY_LIVE_CHANNEL);
      channel.addEventListener('message', onMessage);
    }
  } catch { channel = null; }
  window.addEventListener(STRATEGY_LIVE_EVENT, onEvent);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(STRATEGY_LIVE_EVENT, onEvent);
    window.removeEventListener('storage', onStorage);
    try { channel?.removeEventListener('message', onMessage); channel?.close(); } catch { /* closed */ }
  };
}
