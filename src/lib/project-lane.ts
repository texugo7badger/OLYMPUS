/**
 * project-lane.ts — v0.1.52: one safe resolver for a project lane slug.
 *
 * A lane slug is a single path segment under <vault>/02_Projects. The route
 * never trusts the query string: encoded traversal (`%2e%2e`), absolute paths,
 * separators, NUL bytes and symlinks that escape the projects root are all
 * refused. The real path (not the lexical path) is returned so a symlink can
 * never reach a path outside the vault's projects directory.
 *
 * Server-only (fs), pure aside from the injected vault root.
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import path from 'node:path';

export type SafeLane =
  | { ok: true; lane: string; slug: string }
  | { ok: false; status: 400 | 404 };

/** Validate/realpath one project lane. Never traverses outside <vault>/02_Projects. */
export function resolveProjectLane(vaultRoot: string, slugInput: unknown): SafeLane {
  const raw = typeof slugInput === 'string' ? slugInput.trim() : '';
  if (!raw || raw.length > 128 || raw === '.' || raw === '..') return { ok: false, status: 400 };
  if (raw.includes('..') || raw.includes('%') || /[/\\\0-\x1f]/.test(raw)) return { ok: false, status: 400 };
  if (!/^[a-zA-Z0-9._-]+$/.test(raw)) return { ok: false, status: 400 };

  const base = path.resolve(vaultRoot, '02_Projects');
  let baseReal: string;
  try { baseReal = fs.realpathSync(base); } catch { return { ok: false, status: 404 }; }
  if (baseReal !== path.join(fs.realpathSync(vaultRoot), '02_Projects')) return { ok: false, status: 400 };
  const candidate = path.resolve(base, raw);
  if (candidate === base || !candidate.startsWith(base + path.sep)) return { ok: false, status: 400 };

  let laneReal: string;
  try { laneReal = fs.realpathSync(candidate); } catch { return { ok: false, status: 404 }; }
  if (laneReal !== path.join(baseReal, raw)) return { ok: false, status: 400 };
  try {
    if (!fs.statSync(laneReal).isDirectory()) return { ok: false, status: 400 };
  } catch {
    return { ok: false, status: 404 };
  }
  return { ok: true, lane: laneReal, slug: raw };
}

/** Open only regular lane files. Do not follow links to other projects. */
export function readLaneFile(lane: string, name: 'dispatch-plan.json' | '.olympus-hop-state.json' | '.olympus-hop-telemetry.jsonl'): string {
  const file = path.join(lane, name);
  if (!fs.lstatSync(file).isFile()) throw new Error('invalid lane file');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
  try { return fs.readFileSync(fd, 'utf8'); } finally { fs.closeSync(fd); }
}
