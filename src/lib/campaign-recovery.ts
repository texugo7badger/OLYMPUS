/**
 * campaign-recovery.ts — v0.1.11: a restart must not hide a live campaign.
 *
 * The clean boot cleared active-project.json unconditionally. When the app
 * restarted mid-walk, the campaign stayed alive on disk but the UI saw no
 * project: empty Parthenon, IDLE status and a frozen run. This module finds a
 * recoverable campaign from the walk lock or a parked/in-flight hop state.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getVaultRoot } from './vault-root';
import { readWalkLock } from './hop-runtime/walk-lock';

export interface RecoverableCampaign {
  slug: string;
  lane: string;
  status: 'running' | 'parked' | 'state';
  updatedAt: string;
}

function safeRead(file: string): any | null {
  try { return JSON.parse(fs.readFileSync(file, 'utf-8')); } catch { return null; }
}

function candidates(): Array<{ slug: string; lane: string }> {
  const out: Array<{ slug: string; lane: string }> = [];
  const workspace = process.env.OLYMPUS_WORKSPACE_ROOT || path.join(os.homedir(), '.local', 'share', 'olympus', 'workspace');
  const projects = path.join(getVaultRoot(), '02_Projects');
  for (const root of [workspace, projects]) {
    try {
      for (const e of fs.readdirSync(root, { withFileTypes: true })) {
        if (!e.isDirectory()) continue;
        out.push({ slug: e.name, lane: path.join(root, e.name) });
      }
    } catch { /* root absent */ }
  }
  return out;
}

/**
 * The newest campaign worth recovering. A live lock outranks a parked state;
 * a state with inFlight but a dead lock is still recovered so the user can see
 * the lost hop instead of a blank Parthenon.
 */
export function findRecoverableCampaign(): RecoverableCampaign | null {
  let best: RecoverableCampaign | null = null;
  for (const c of candidates()) {
    const lock = (() => { try { return readWalkLock(c.lane); } catch { return null; } })();
    const state = safeRead(path.join(c.lane, '.olympus-hop-state.json'));
    const inFlight = Array.isArray(state?.inFlight) ? state.inFlight : [];
    const parked = state?.parked && typeof state.parked === 'object' ? state.parked : null;
    let status: RecoverableCampaign['status'] | null = null;
    if (lock?.alive) status = 'running';
    else if (parked) status = 'parked';
    else if (inFlight.length > 0) status = 'state';
    if (!status) continue;
    let updatedAt = new Date(0).toISOString();
    try { updatedAt = fs.statSync(path.join(c.lane, '.olympus-hop-state.json')).mtime.toISOString(); } catch { /* lock only */ }
    const item: RecoverableCampaign = { slug: c.slug, lane: c.lane, status, updatedAt };
    if (!best) { best = item; continue; }
    const rank = (s: RecoverableCampaign['status']) => s === 'running' ? 3 : s === 'parked' ? 2 : 1;
    if (rank(item.status) > rank(best.status) || (rank(item.status) === rank(best.status) && item.updatedAt > best.updatedAt)) best = item;
  }
  return best;
}
