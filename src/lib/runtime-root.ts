/**
 * runtime-root.ts — resolve the directory that actually carries runtime data.
 *
 * Source checkouts use the repository root; packaged Electron sets
 * OLYMPUS_ROOT to the AppImage mount root while the standalone tree (cwd)
 * holds data/, prices/ and docs/guide.html. A candidate only wins when the
 * expected file exists, so a missing mount path never masks the real data.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';

export function resolveRuntimeRoot(marker: string, explicit?: string | null): string {
  const candidates: string[] = [];
  for (const value of [explicit, process.env.OLYMPUS_ROOT, process.cwd()]) {
    if (typeof value === 'string' && value && !candidates.includes(value)) candidates.push(value);
  }
  for (const base of candidates) {
    try {
      if (fs.existsSync(path.join(base, marker))) return base;
    } catch { /* try the next candidate */ }
  }
  return candidates[0] || process.cwd();
}
