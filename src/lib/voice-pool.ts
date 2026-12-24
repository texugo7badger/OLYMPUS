/**
 * voice-pool.ts — v0.2.14: deterministic voice-pool ordering and failure cooldown.
 *
 * The free edge-tts lane tries the same-gender pool before falling back to the
 * browser voice. A voice that failed once (NoAudioReceived, retired upstream)
 * should not keep costing a timeout on every request; a short in-memory
 * cooldown demotes it to the end of the candidate list while still keeping it
 * as a last resort if every other voice is cooling.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

/** Round-robin rotation inside the same-gender pool, starting at index. */
export function rotateVoicePool(pool: string[], index: number): string[] {
  if (!Array.isArray(pool) || pool.length === 0) return [];
  const start = ((Math.trunc(index) % pool.length) + pool.length) % pool.length;
  return pool.map((_, i) => pool[(start + i) % pool.length]);
}

/** Healthy voices first, cooling voices last (never dropped). */
export function orderVoiceCandidates(
  pool: string[],
  index: number,
  cooling: (voice: string) => boolean = () => false,
): string[] {
  const rotated = rotateVoicePool(pool, index);
  return [
    ...rotated.filter((voice) => !cooling(voice)),
    ...rotated.filter((voice) => cooling(voice)),
  ];
}

/** In-memory failure cooldown; a success clears the voice immediately. */
export function createVoiceCooldown(now: () => number = Date.now, ttlMs = 5 * 60_000) {
  const until = new Map<string, number>();
  return {
    isCooling(voice: string): boolean {
      return (until.get(voice) ?? 0) > now();
    },
    fail(voice: string): void {
      until.set(voice, now() + ttlMs);
    },
    succeed(voice: string): void {
      until.delete(voice);
    },
    clear(): void {
      until.clear();
    },
  };
}
