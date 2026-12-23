/**
 * free-lanes-store.ts — server loader for data/free-lanes.json.
 * Validation and assessment stay pure in free-lanes.ts; malformed data fails
 * closed (no usable lanes). License: AGPL-3.0-or-later.
 */
import fs from 'node:fs';
import path from 'node:path';
import { validateFreeLanes, type FreeLanesDocument } from './free-lanes';
import { resolveRuntimeRoot } from './runtime-root';

export function freeLanesFile(root?: string): string {
  const base = resolveRuntimeRoot(path.join('data', 'free-lanes.json'), root);
  return path.join(base, 'data', 'free-lanes.json');
}

export function readFreeLanes(root?: string): { ok: boolean; doc: FreeLanesDocument | null; problems: string[] } {
  try {
    const raw = JSON.parse(fs.readFileSync(freeLanesFile(root), 'utf-8'));
    const problems = validateFreeLanes(raw);
    if (problems.length) return { ok: false, doc: null, problems };
    return { ok: true, doc: raw as FreeLanesDocument, problems: [] };
  } catch (e: any) {
    return { ok: false, doc: null, problems: [`free lanes unreadable: ${e?.message || e}`] };
  }
}
