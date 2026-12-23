/**
 * Server loader for prices/free-radar.json. Validation/assessment stay pure
 * in free-api-radar.ts; malformed data fails closed (no usable entries).
 * License: AGPL-3.0-or-later.
 */
import fs from 'node:fs';
import path from 'node:path';
import { validateFreeRadar, type FreeRadarDocument } from './free-api-radar';
import { resolveRuntimeRoot } from './runtime-root';

export function freeRadarFile(root?: string): string {
  const base = resolveRuntimeRoot(path.join('prices', 'free-radar.json'), root);
  return path.join(base, 'prices', 'free-radar.json');
}

export function readFreeRadar(root?: string): { ok: boolean; doc: FreeRadarDocument | null; problems: string[] } {
  try {
    const raw = JSON.parse(fs.readFileSync(freeRadarFile(root), 'utf-8'));
    const problems = validateFreeRadar(raw);
    if (problems.length) return { ok: false, doc: null, problems };
    return { ok: true, doc: raw as FreeRadarDocument, problems: [] };
  } catch (e: any) {
    return { ok: false, doc: null, problems: [`free radar unreadable: ${e?.message || e}`] };
  }
}
