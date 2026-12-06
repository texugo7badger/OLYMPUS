/**
 * atlas-pause.ts — v0.1.26: a pause that survives the warden.
 *
 * Stopping the supervisor pid is not enough: the Atlas warden can resume an
 * opted-in lane on its next tick, and a detached walker can own the lane lock
 * under a stale supervisor file. A pause is a PERSISTENT per-project marker;
 * only an explicit Resume/Start clears it.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface PauseRecord {
  at: string;
  reason: string;
}

const HOME = () => process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus');
const FILE = () => path.join(HOME(), 'atlas-paused.json');

export function readPauses(): Record<string, PauseRecord> {
  try {
    const raw = JSON.parse(fs.readFileSync(FILE(), 'utf-8'));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const out: Record<string, PauseRecord> = {};
    for (const [slug, value] of Object.entries<any>(raw)) {
      if (!slug || !value) continue;
      out[slug] = {
        at: typeof value.at === 'string' ? value.at : new Date(0).toISOString(),
        reason: typeof value.reason === 'string' ? value.reason : 'paused by the user',
      };
    }
    return out;
  } catch { return {}; }
}

function writeAll(all: Record<string, PauseRecord>): void {
  fs.mkdirSync(HOME(), { recursive: true });
  fs.writeFileSync(FILE(), JSON.stringify(all, null, 2) + '\n', { mode: 0o600 });
}

export function isPaused(slug: string | null | undefined): boolean {
  return Boolean(slug && readPauses()[slug]);
}

export function pauseReason(slug: string): string | null {
  return readPauses()[slug]?.reason ?? null;
}

export function setPaused(slug: string, reason = 'paused by the user'): PauseRecord | null {
  if (!slug) return null;
  const all = readPauses();
  const record: PauseRecord = { at: new Date().toISOString(), reason };
  all[slug] = record;
  writeAll(all);
  return record;
}

export function clearPaused(slug: string): boolean {
  const all = readPauses();
  if (!all[slug]) return false;
  delete all[slug];
  writeAll(all);
  return true;
}
