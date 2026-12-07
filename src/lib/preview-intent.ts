/**
 * preview-intent.ts — v0.1.32.
 *
 * A preview is auto-started after a frontend artifact lands. That is useful
 * once, and hostile when the user explicitly stopped it: the next hop used to
 * bring it back, so the Live Preview looked impossible to stop. This marker
 * is the user's intent. `start` clears it; the automatic trigger respects it.
 *
 * Stored at ~/.olympus/preview-stopped.json (0600), server-side, so it
 * survives a restart and every caller agrees.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

interface Entry { at: string; reason: string }
type Map = Record<string, Entry>;

function file(): string {
  return path.join(process.env.OLYMPUS_HOME || path.join(os.homedir(), '.olympus'), 'preview-stopped.json');
}

function read(): Map {
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf-8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function write(map: Map): void {
  try {
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    fs.writeFileSync(file(), JSON.stringify(map, null, 2) + '\n', { mode: 0o600 });
  } catch { /* best effort */ }
}

export function markPreviewStopped(slug: string, reason = 'stopped by the user'): void {
  if (!slug) return;
  const map = read();
  map[slug] = { at: new Date().toISOString(), reason };
  write(map);
}

export function clearPreviewStopped(slug: string): void {
  if (!slug) return;
  const map = read();
  if (!(slug in map)) return;
  delete map[slug];
  write(map);
}

export function isPreviewStopped(slug: string): boolean {
  if (!slug) return false;
  return Boolean(read()[slug]);
}

export function previewStopReason(slug: string): string | null {
  return read()[slug]?.reason ?? null;
}
