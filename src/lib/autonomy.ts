/**
 * autonomy.ts — v0.0.47 (R47) + v0.1.70 project/global scopes.
 *
 * When the user leaves, a prompt can run without a human at the keyboard:
 * the plan-walk gate auto-approves, choices follow the recommended option and
 * a park auto-resumes within the bounded overnight budget. The switch is
 * explicit, persisted and read at SEND time (never a stale closure).
 *
 * v0.1.70: autonomy lives in the Terminal (per project) and in the Apollo
 * Global lane (global), never in Settings. Keys:
 *   - project: `olympus:unattended:project:<slug>`
 *   - global:  `olympus:unattended` (legacy default, Apollo Global)
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
'use client';

const LS_KEY = 'olympus:unattended';
const PROJECT_PREFIX = 'olympus:unattended:project:';
export const UNATTENDED_EVENT = 'olympus:unattended-changed';

export interface AutonomyScope {
  /** Project slug: when present, read/write that project's key. */
  project?: string | null;
}

function keyFor(opts?: AutonomyScope): string {
  const slug = opts?.project ? String(opts.project).trim() : '';
  return slug ? PROJECT_PREFIX + slug : LS_KEY;
}

export function unattendedEnabled(opts?: AutonomyScope): boolean {
  try { return window.localStorage.getItem(keyFor(opts)) === '1'; } catch { return false; }
}

export function setUnattendedEnabled(on: boolean, opts?: AutonomyScope): void {
  try { window.localStorage.setItem(keyFor(opts), on ? '1' : '0'); } catch { /* private */ }
  try { window.dispatchEvent(new CustomEvent(UNATTENDED_EVENT, { detail: { ...opts, on } })); } catch { /* no window */ }
}
