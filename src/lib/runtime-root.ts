/**
 * runtime-root.ts — resolve the directory that actually carries runtime data.
 *
 * Source checkouts use the repository root; packaged Electron sets
 * OLYMPUS_ROOT to the AppImage mount root while the standalone tree (cwd)
 * holds data/, prices/ and docs/guide.html. A candidate only wins when the
 * expected file exists, so a missing mount path never masks the real data.
 * When no candidate carries the marker, resolution fails closed with a typed
 * error instead of returning a root that cannot serve the requested source.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';

export class RuntimeRootError extends Error {
  readonly code = 'runtime-root-missing';
  readonly marker: string;
  readonly candidates: string[];
  constructor(marker: string, candidates: string[]) {
    super(`runtime-root: marker '${marker}' not found in any candidate (${candidates.join(', ') || 'none'})`);
    this.name = 'RuntimeRootError';
    this.marker = marker;
    this.candidates = candidates;
  }
}

export function resolveRuntimeRoot(marker: string, explicit?: string | null): string {
  const candidates: string[] = [];
  // An explicit root is authoritative: a missing source there must fail
  // closed instead of silently falling back to the environment or cwd.
  const values = typeof explicit === 'string' && explicit
    ? [explicit]
    : [process.env.OLYMPUS_ROOT, process.cwd()];
  for (const value of values) {
    if (typeof value === 'string' && value && !candidates.includes(value)) candidates.push(value);
  }
  for (const base of candidates) {
    try {
      if (fs.existsSync(path.join(base, marker))) return base;
    } catch { /* try the next candidate */ }
  }
  throw new RuntimeRootError(marker, candidates);
}
