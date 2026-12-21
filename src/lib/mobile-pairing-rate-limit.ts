/**
 * Bounded in-memory fixed-window limiter for one-time mobile pairing
 * redemption. Pairing codes already have 256 bits of entropy; this adds a
 * cheap guard against accidental or abusive request floods.
 *
 * License: AGPL-3.0-or-later.
 */

export function createMobilePairingRateLimiter(options: {
  limit?: number;
  windowMs?: number;
  maxKeys?: number;
} = {}) {
  const limit = options.limit ?? 20;
  const windowMs = options.windowMs ?? 60_000;
  const maxKeys = options.maxKeys ?? 256;
  if (![limit, windowMs, maxKeys].every(Number.isSafeInteger) || limit < 1 || windowMs < 1 || maxKeys < 1) {
    throw new Error('invalid mobile pairing rate limit');
  }

  const windows = new Map<string, { startedAt: number; count: number }>();

  return {
    get size() { return windows.size; },
    allow(origin: string, now: number): boolean {
      if (!Number.isFinite(now)) return false;
      try {
        const parsed = new URL(origin);
        const scheme = parsed.protocol === 'https:' || parsed.protocol === 'http:';
        if (!scheme || parsed.origin !== origin || parsed.username || parsed.password) return false;
      } catch {
        return false;
      }

      const current = windows.get(origin);
      if (!current || now - current.startedAt >= windowMs) {
        windows.delete(origin);
        if (windows.size >= maxKeys) {
          for (const [key, window] of windows) {
            if (now >= window.startedAt && now - window.startedAt >= windowMs) windows.delete(key);
          }
          // Do not let a flood of new origins erase an active origin's limit.
          if (windows.size >= maxKeys) return false;
        }
        windows.set(origin, { startedAt: now, count: 1 });
        return true;
      }
      if (now < current.startedAt || current.count >= limit) return false;
      current.count += 1;
      return true;
    },
  };
}
